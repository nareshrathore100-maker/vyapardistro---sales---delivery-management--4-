import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  evaluateCompanyVillageVisibility,
  evaluateProductVillageVisibility,
  resolveVillageContext,
} from '../src/utils/villageVisibility.ts';
import { getUnifiedVillageList, loadVillageVisibilityRules } from './villageVisibilityRoutes.ts';
import {
  SEED_USERS,
  SEED_BEATS,
  SEED_RETAILERS,
  SEED_PRODUCTS,
  SEED_SCHEMES,
  SEED_ORDERS,
  SEED_PAYMENTS,
  SEED_RETURNS,
  SEED_COMPLAINTS,
  SEED_SUPPLIERS,
  SEED_PURCHASES,
  SEED_STOCK_LEDGER,
  SEED_MFG_MATERIALS,
  SEED_MFG_BATCHES,
  SEED_EXPENSES,
  SEED_ATTENDANCE,
  SEED_NOTIFICATIONS,
  SEED_COMPANY_SETTINGS,
  SEED_AUDIT_LOGS,
  SEED_SHOP_VISITS,
  SEED_FOLLOW_UPS,
  SEED_MISSED_VISITS,
  SEED_SHOP_NOTES,
  SEED_PACKING_REQUESTS,
  SEED_SHORTAGE_REPORTS,
  SEED_WAREHOUSE_DAMAGE_REPORTS,
  SEED_SECURITY_POLICY,
  SEED_BRANCHES,
  SEED_WAREHOUSES,
  SEED_CMS_STATE,
  SEED_LEAVE_REQUESTS,
  SEED_SYSTEM_ALERTS,
  SEED_COMPANY_HOLIDAYS,
  SEED_ATTENDANCE_POLICY,
  SEED_SALARY_ADVANCES,
  SEED_PAYROLL_RECORDS,
  SEED_CUSTOMER_ENQUIRIES,
  SEED_THEME_SETTINGS,
  SEED_INTEGRATION_SETTINGS,
  SEED_STAFF_WORK_ASSIGNMENTS,
  SEED_DELIVERY_DAY_CLOSINGS,
  SEED_SMART_NOTIFICATIONS,
  SEED_TERMS_VERSIONS,
  SEED_CONTACT_SETTINGS,
  SEED_COMPANY_DISPLAY_SETTINGS,
  SEED_SHOPKEEPER_RESTRICTIONS,
  SEED_PRODUCT_VISIBILITY_SETTINGS,
  SEED_EXPENSE_CATEGORIES,
  SEED_EXPENSE_POLICY,
  SEED_MENU_PERMISSIONS,
  SEED_VILLAGES,
  SEED_VILLAGE_HISTORY,
  SEED_EMPLOYEE_COLLECTION_CLOSINGS,
  SEED_DELIVERY_DISCREPANCIES,
  SEED_CREDIT_AGREEMENTS,
  SEED_PAYMENT_REMINDERS,
  SEED_CONTACT_SETTINGS_HISTORY,
  SEED_CMS_POLICY_DOCUMENTS,
  SEED_SCHEME_TEMPLATES,
  SEED_PROFILE_UPDATE_REQUESTS,
  SEED_WEBSITE_BANNERS,
  SEED_PRODUCT_CATEGORIES,
  SEED_BRANDS,
  SEED_BANK_ACCOUNTS,
  SEED_UPI_ACCOUNTS,
  SEED_CATALOGUE_PDFS,
  SEED_APPROVAL_RULES,
  SEED_AREAS,
  SEED_SALESMAN_AREA_ASSIGNMENTS,
  SEED_SALESMAN_ASSIGNMENT_HISTORY,
  createDefaultBillerPermissions,
  createDefaultDesignManagerPermissions,
  hashPassword,
  verifyPassword,
  type StoredUser,
} from './seedData.ts';
import {
  isAdminRole,
  resolveEffectivePermissions,
  hasModulePermission,
  canViewField,
} from './rbac.ts';
import {
  DEFAULT_DESIGNER_STUDIO_CONFIG,
  DEFAULT_MANAGED_TERMS,
  type DesignerStudioConfig,
  type DesignerStudioVersionRecord,
  type ManagedTermsDocument,
  type ManagedTermsAcceptanceRecord,
  type TermsScopeKey,
  type UserIdChangeHistoryRecord,
} from '../src/types/designerStudio.ts';
import type { UploadedMediaSummary } from '../src/types/homePageBuilder.ts';
import {
  mergeHomePageBuilderWithDefaults,
  resolvePublicHomePagePayload,
} from './homePageBuilderEngine.ts';
export type { StoredUser };
import type {
  User,
  Beat,
  Retailer,
  Product,
  PromoScheme,
  Order,
  PaymentCollection,
  ReturnEntry,
  ComplaintEntry,
  SupplierEntry,
  PurchaseEntry,
  StockLedgerEntry,
  ManufacturingMaterial,
  ManufacturingBatch,
  StaffExpenseEntry,
  AttendanceEntry,
  NilVisitEntry,
  CallbackReminder,
  DayClosingReport,
  AppNotification,
  CompanySettings,
  AuditLogEntry,
  ShopVisitEntry,
  FollowUpEntry,
  MissedVisitEntry,
  ShopNoteEntry,
  PackingModificationRequest,
  PackingShortageReport,
  WarehouseDamageReport,
  ShopkeeperNotice,
  BillCorrectionRecord,
  PaymentCorrectionRecord,
  ProductChangeRequest,
  TemporaryPermissionGrant,
  AccessHistoryEntry,
  SystemAlert,
  CreditDebitNote,
  LeaveRequest,
  TargetedAnnouncement,
  CmsState,
  SecurityPolicy,
  DatabaseBackupRecord,
  SalesmanDaySession,
  ShopKycUpdateRequest,
  ShopKycRequest,
  ShopProfileUpdateRequest,
  ShopProductIssueReport,
  ShopExpiryReport,
  SalesmanFieldDayClosing,
  DbHealthStats,
  Warehouse,
  StockTransfer,
  Branch,
  ActiveSessionInfo,
  EffectivePermissionSummary,
  CompanyHoliday,
  AttendanceRulePolicy,
  SalaryAdvance,
  PayrollRecord,
  CustomerEnquiry,
  ThemeSettings,
  IntegrationSettings,
  StaffWorkAssignment,
  DeliveryDayClosing,
  SmartNotification,
  NotificationReadRecord,
  NotificationActionRecord,
  ShopkeeperRestriction,
  TermsVersion,
  TermsAcceptanceRecord,
  ContactSettings,
  CompanyDisplaySetting,
  ProductViewRecord,
  ShopFollowUpTask,
  DeliveryProofRecord,
  DeliveryStatusHistoryEntry,
  OrderModificationRequest,
  ProductSubstitutionRequest,
  PackingActivityLog,
  DeliveryAssignmentRecord,
  DeliveryAssignmentHistoryEntry,
  DeliveryOtpAttempt,
  CreditApprovalRequest,
  DeliveryCollectionEntry,
  BillerPermissionAuditEntry,
  VisibilityRoleKey,
  VisibilityRoleFlags,
  ProductVisibilitySettings,
  SalesmanCollectionEntry,
  CashHandoverRecord,
  CollectionCorrectionRequest,
  BusyReconciliationRecord,
  InvoiceUpdateHistoryEntry,
  ExpenseCategoryConfig,
  ExpensePolicySettings,
  ExpenseCorrectionRequest,
  MenuPermissionSettings,
  VillageRecord,
  VillageAssignmentHistoryEntry,
  EmployeeCollectionClosing,
  DeliveryDiscrepancyRecord,
  CreditAgreementRecord,
  PaymentReminderRecord,
  ContactSettingsVersion,
  CmsPolicyDocument,
  SchemeTemplateRecord,
  ShopkeeperProfileUpdateRequest,
  WebsiteBannerItem,
  BankAccountConfig,
  UpiAccountConfig,
  ProductCategoryConfig,
  BrandConfig,
  CataloguePdfItem,
  CentralApprovalRuleSettings,
  GenericApprovalRequest,
  AreaRecord,
  SalesmanAreaAssignment,
  SalesmanAssignmentHistoryEntry,
  BillerWorkPermissionProfile,
  ImportHistoryRecord,
  OpeningBalanceHistoryEntry,
  BankingConfigHistoryEntry,
  PaymentVerificationHistoryEntry,
  CompanyMasterRecord,
  PackingSessionProgress,
  EmergencyDeliveryOverride,
  ShopkeeperDeliveryQuery,
  EmployeeLocationPing,
  EmployeeLiveStatus,
  KycDocumentSummary,
  KycDocType,
  KycDocRequirementMode,
  ShopKycVerificationStatus,
  WelcomeEmailLog,
  PasswordResetRequestRecord,
  PasswordResetLog,
  EmployeeActivityLog,
  EmployeeActivityType,
  PaymentGatewayProvider,
  PaymentGatewayConfigSafe,
  PaymentGatewayLog,
  DynamicQrIntent,
  ShopkeeperOutstandingSummary,
  EmployeeKycStatus,
  EmployeeKycDocType,
  EmployeeKycDocumentSummary,
  EmployeeKycAccessLog,
  EmployeeKycRuleConfig,
  TermsTargetRole,
  ImpersonationSessionInfo,
  OrderDiscussionStatus,
  DispatchSelectionRequest,
  ExternalUpiSubmission,
  BillerCashHandoverRegisterEntry,
  BillRegisterEntry,
  StockAdjustmentRecord,
  AccountAdjustmentRecord,
  CatalogueVersionRecord,
  OfflineSyncLogEntry,
  DeliveryDaySession,
  UserRole,
} from '../src/types/index.ts';

export interface DbState {
  users: StoredUser[];
  beats: Beat[];
  retailers: Retailer[];
  products: Product[];
  schemes: PromoScheme[];
  orders: Order[];
  payments: PaymentCollection[];
  returns: ReturnEntry[];
  complaints: ComplaintEntry[];
  suppliers: SupplierEntry[];
  purchases: PurchaseEntry[];
  stockLedger: StockLedgerEntry[];
  mfgMaterials: ManufacturingMaterial[];
  mfgBatches: ManufacturingBatch[];
  staffExpenses: StaffExpenseEntry[];
  attendance: AttendanceEntry[];
  nilVisits: NilVisitEntry[];
  callbacks: CallbackReminder[];
  dayClosings: DayClosingReport[];
  shopVisits: ShopVisitEntry[];
  followUps: FollowUpEntry[];
  missedVisits: MissedVisitEntry[];
  shopNotes: ShopNoteEntry[];
  packingRequests: PackingModificationRequest[];
  shortageReports: PackingShortageReport[];
  warehouseDamageReports: WarehouseDamageReport[];
  shopkeeperNotices: ShopkeeperNotice[];
  billCorrections: BillCorrectionRecord[];
  paymentCorrections: PaymentCorrectionRecord[];
  productChangeRequests: ProductChangeRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  companySettings: CompanySettings;
  // Enterprise Super Admin collections
  temporaryPermissions: TemporaryPermissionGrant[];
  accessHistory: AccessHistoryEntry[];
  systemAlerts: SystemAlert[];
  creditDebitNotes: CreditDebitNote[];
  leaveRequests: LeaveRequest[];
  targetedAnnouncements: TargetedAnnouncement[];
  cmsState: CmsState;
  securityPolicy: SecurityPolicy;
  backups: DatabaseBackupRecord[];
  warehouses: Warehouse[];
  stockTransfers: StockTransfer[];
  branches: Branch[];
  companyHolidays: CompanyHoliday[];
  attendancePolicy: AttendanceRulePolicy;
  salaryAdvances: SalaryAdvance[];
  payrollRecords: PayrollRecord[];
  customerEnquiries: CustomerEnquiry[];
  themeSettings: ThemeSettings;
  integrationSettings: IntegrationSettings;
  workAssignments: StaffWorkAssignment[];
  deliveryDayClosings: DeliveryDayClosing[];
  // Advanced Shopkeeper, Smart Notifications, Delivery Proof & Admin Controls
  smartNotifications: SmartNotification[];
  notificationReads: NotificationReadRecord[];
  notificationActions: NotificationActionRecord[];
  shopkeeperRestrictions: ShopkeeperRestriction[];
  termsVersions: TermsVersion[];
  termsAcceptances: TermsAcceptanceRecord[];
  contactSettings: ContactSettings;
  companyDisplaySettings: CompanyDisplaySetting[];
  productViews: ProductViewRecord[];
  followUpTasks: ShopFollowUpTask[];
  deliveryProofs: DeliveryProofRecord[];
  deliveryStatusHistory: DeliveryStatusHistoryEntry[];
  orderModificationRequests: OrderModificationRequest[];
  productSubstitutionRequests: ProductSubstitutionRequest[];
  // Direct Billing, Self Packing, Delivery Assignment & Credit Customer Controls
  packingActivityLogs: PackingActivityLog[];
  deliveryAssignments: DeliveryAssignmentRecord[];
  deliveryAssignmentHistory: DeliveryAssignmentHistoryEntry[];
  deliveryOtpAttempts: DeliveryOtpAttempt[];
  creditApprovalRequests: CreditApprovalRequest[];
  deliveryCollectionEntries: DeliveryCollectionEntry[];
  billerPermissionAudits: BillerPermissionAuditEntry[];
  // Stock & Rate Visibility + Salesman/Delivery Collection + Reconciliation
  productVisibilitySettings: ProductVisibilitySettings;
  salesmanCollectionEntries: SalesmanCollectionEntry[];
  cashHandoverRecords: CashHandoverRecord[];
  collectionCorrectionRequests: CollectionCorrectionRequest[];
  busyReconciliationRecords: BusyReconciliationRecord[];
  invoiceUpdateHistory: InvoiceUpdateHistoryEntry[];
  // Operational Expenses, Approval Hierarchy & Menu Permissions
  expenseCategories: ExpenseCategoryConfig[];
  expensePolicySettings: ExpensePolicySettings;
  expenseCorrectionRequests: ExpenseCorrectionRequest[];
  menuPermissionSettings: MenuPermissionSettings;
  // 14-Section ERP Operational Extensions
  villages: VillageRecord[];
  villageAssignmentHistory: VillageAssignmentHistoryEntry[];
  employeeCollectionClosings: EmployeeCollectionClosing[];
  deliveryDiscrepancies: DeliveryDiscrepancyRecord[];
  creditAgreements: CreditAgreementRecord[];
  paymentReminders: PaymentReminderRecord[];
  contactSettingsHistory: ContactSettingsVersion[];
  cmsPolicyDocuments: CmsPolicyDocument[];
  // Design Manager & Website Studio extensions
  schemeTemplates: SchemeTemplateRecord[];
  profileUpdateRequests: ShopkeeperProfileUpdateRequest[];
  websiteBanners: WebsiteBannerItem[];
  // Complete Super Admin Control Centre extensions
  productCategories: ProductCategoryConfig[];
  brands: BrandConfig[];
  bankAccounts: BankAccountConfig[];
  upiAccounts: UpiAccountConfig[];
  cataloguePdfs: CataloguePdfItem[];
  approvalRules: CentralApprovalRuleSettings;
  genericApprovalRequests: GenericApprovalRequest[];
  // Area, Beat, Village & Salesman Territory Assignments
  areas: AreaRecord[];
  salesmanAreaAssignments: SalesmanAreaAssignment[];
  salesmanAssignmentHistory: SalesmanAssignmentHistoryEntry[];
  // Bulk Import Logs, Opening Balance History, Banking & Payment Audit Trails
  importHistoryLogs: ImportHistoryRecord[];
  openingBalanceHistory: OpeningBalanceHistoryEntry[];
  bankingConfigHistory: BankingConfigHistoryEntry[];
  paymentVerificationHistory: PaymentVerificationHistoryEntry[];
  // Complete System Upgrade: Company Master, Emergency Overrides, 24h Queries, Employee GPS
  companies: CompanyMasterRecord[];
  emergencyDeliveryOverrides: EmergencyDeliveryOverride[];
  shopkeeperDeliveryQueries: ShopkeeperDeliveryQuery[];
  employeeLocationPings: EmployeeLocationPing[];
  // Part B: Live Activity Timeline, Welcome Emails & Password Reset Management
  employeeActivities: EmployeeActivityLog[];
  welcomeEmailLogs: WelcomeEmailLog[];
  passwordResetRequests: PasswordResetRequestRecord[];
  passwordResetLogs: PasswordResetLog[];
  // Employee KYC Rules & Role-based Terms
  employeeKycRules: EmployeeKycRuleConfig;
  // Salesman Field App Upgrade (Backward-Compatible Collections)
  salesmanDaySessions: SalesmanDaySession[];
  shopKycUpdateRequests: ShopKycUpdateRequest[];
  shopKycRequests: ShopKycRequest[];
  shopProfileUpdateRequests: ShopProfileUpdateRequest[];
  shopProductIssues: ShopProductIssueReport[];
  shopExpiryReports: ShopExpiryReport[];
  salesmanFieldDayClosings: SalesmanFieldDayClosing[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'monika_erp.db');
const INVOICES_DIR = path.join(DATA_DIR, 'invoices');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const CATALOGUES_DIR = path.join(DATA_DIR, 'catalogues');
export const CHAT_UPLOADS_DIR = path.join(DATA_DIR, 'chat_uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(INVOICES_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(CATALOGUES_DIR, { recursive: true });
fs.mkdirSync(CHAT_UPLOADS_DIR, { recursive: true });

function salvageCorruptedDatabase(corruptDbPath: string): void {
  const rebuiltPath = `${corruptDbPath}.rebuilt`;
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(BACKUPS_DIR, `corrupt_auto_${ts}`);

  for (const suffix of ['', '-wal', '-shm']) {
    const f = rebuiltPath + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }

  // Step 1: Isolate main .db file WITHOUT stale/mismatched -wal/-shm sidecars.
  // Often the main .db file is 100% intact and only a mismatched -wal file caused the error.
  const isolatedCopyPath = `${corruptDbPath}.isolated.tmp`;
  for (const suffix of ['', '-wal', '-shm']) {
    const f = isolatedCopyPath + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  let recoveredCleanly = false;
  try {
    if (fs.existsSync(corruptDbPath)) {
      fs.copyFileSync(corruptDbPath, isolatedCopyPath);
      const isoConn = new DatabaseSync(isolatedCopyPath);
      try {
        isoConn.exec('PRAGMA journal_mode = DELETE;');
        const check = isoConn.prepare('PRAGMA integrity_check;').all() as Array<{ integrity_check: string }>;
        if (check.length === 1 && check[0].integrity_check === 'ok') {
          const hasKv = isoConn
            .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='kv_state'")
            .get() as { name?: string } | undefined;
          if (hasKv?.name) {
            const keys = isoConn.prepare('SELECT key FROM kv_state').all() as Array<{ key: string }>;
            for (const { key } of keys) {
              isoConn.prepare('SELECT length(value) FROM kv_state WHERE key = ?').get(key);
            }
          }
          recoveredCleanly = true;
        }
      } finally {
        try { isoConn.close(); } catch { /* ignore */ }
      }
      if (recoveredCleanly) {
        fs.renameSync(isolatedCopyPath, rebuiltPath);
        console.warn('[DB Recovery] Main SQLite file was intact; discarded mismatched WAL/SHM sidecars without data loss.');
      }
    }
  } catch {
    recoveredCleanly = false;
  }

  // Step 2: If isolated main DB still failed integrity check, salvage table-by-table from isolated copy
  if (!recoveredCleanly) {
    try {
      const salvageSourcePath = fs.existsSync(isolatedCopyPath) ? isolatedCopyPath : corruptDbPath;
      const src = new DatabaseSync(salvageSourcePath, { readOnly: true });
      const dst = new DatabaseSync(rebuiltPath);
      try {
        dst.exec('PRAGMA foreign_keys = OFF;');
        dst.exec('PRAGMA journal_mode = DELETE;');

        const tables = src
          .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL")
          .all() as Array<{ name: string; sql: string }>;

        for (const t of tables) {
          dst.exec(`${t.sql};`);
        }

        for (const t of tables) {
          const name = t.name;
          if (name === 'kv_state') {
            try {
              const keys = (src.prepare('SELECT key FROM kv_state').all() as Array<{ key: string }>).map((r) => r.key);
              const ins = dst.prepare('INSERT OR REPLACE INTO kv_state (key, value, updated_at) VALUES (?, ?, ?)');
              dst.exec('BEGIN');
              for (const k of keys) {
                try {
                  const row = src.prepare('SELECT key, value, updated_at FROM kv_state WHERE key = ?').get(k) as
                    | { key: string; value: string; updated_at: string }
                    | undefined;
                  if (!row) continue;
                  JSON.parse(row.value);
                  ins.run(row.key, row.value, row.updated_at);
                } catch {
                  // Skip corrupted kv_state row; defaults will hydrate cleanly
                }
              }
              dst.exec('COMMIT');
            } catch {
              try { dst.exec('ROLLBACK'); } catch { /* ignore */ }
            }
            continue;
          }

          try {
            const cols = (src.prepare(`PRAGMA table_info("${name}")`).all() as Array<{ name: string }>).map((c) => c.name);
            if (cols.length === 0) continue;
            const colList = cols.map((c) => `"${c}"`).join(', ');
            const placeholders = cols.map(() => '?').join(', ');
            const ins = dst.prepare(`INSERT OR IGNORE INTO "${name}" (${colList}) VALUES (${placeholders})`);

            let rows: Array<Record<string, unknown>> = [];
            try {
              rows = src.prepare(`SELECT ${colList} FROM "${name}"`).all() as Array<Record<string, unknown>>;
            } catch {
              const rids = src.prepare(`SELECT rowid FROM "${name}"`).all() as Array<{ rowid: number }>;
              for (const { rowid } of rids) {
                try {
                  const r = src.prepare(`SELECT ${colList} FROM "${name}" WHERE rowid = ?`).get(rowid) as
                    | Record<string, unknown>
                    | undefined;
                  if (r) rows.push(r);
                } catch {
                  // Skip unreadable row
                }
              }
            }

            dst.exec('BEGIN');
            for (const row of rows) {
              ins.run(...cols.map((c) => row[c] as never));
            }
            dst.exec('COMMIT');
          } catch {
            try { dst.exec('ROLLBACK'); } catch { /* ignore */ }
          }
        }

        const extras = src
          .prepare("SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger', 'view') AND sql IS NOT NULL")
          .all() as Array<{ sql: string }>;
        for (const ex of extras) {
          try {
            dst.exec(`${ex.sql};`);
          } catch {
            // Non-critical index/trigger recreate skip
          }
        }

        const check = dst.prepare('PRAGMA integrity_check;').all() as Array<{ integrity_check: string }>;
        if (check.length !== 1 || check[0].integrity_check !== 'ok') {
          throw new Error('Salvaged SQLite DB failed integrity check');
        }
      } finally {
        try { src.close(); } catch { /* ignore */ }
        try { dst.close(); } catch { /* ignore */ }
      }
    } catch (err) {
      console.error('[DB Recovery] Salvage fallback to fresh database:', err);
      for (const suffix of ['', '-wal', '-shm']) {
        const f = rebuiltPath + suffix;
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
  }

  for (const suffix of ['', '-wal', '-shm']) {
    const f = isolatedCopyPath + suffix;
    if (fs.existsSync(f)) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
  }

  fs.mkdirSync(backupDir, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    const f = corruptDbPath + suffix;
    if (fs.existsSync(f)) {
      fs.renameSync(f, path.join(backupDir, path.basename(corruptDbPath) + suffix));
    }
  }
  if (fs.existsSync(rebuiltPath)) {
    fs.renameSync(rebuiltPath, corruptDbPath);
  }
  console.warn(`[DB Recovery] Corrupted SQLite files archived to ${backupDir} and healthy database restored.`);
}

function openHealthyDatabase(targetDbPath: string): DatabaseSync {
  const configurePragmas = (conn: DatabaseSync) => {
    conn.exec('PRAGMA busy_timeout = 5000;');
    conn.exec('PRAGMA journal_mode = WAL;');
    conn.exec('PRAGMA synchronous = NORMAL;');
    conn.exec('PRAGMA wal_autocheckpoint = 200;');
    conn.exec('PRAGMA foreign_keys = ON;');
  };

  let needsRecovery = false;
  try {
    const conn = new DatabaseSync(targetDbPath);
    configurePragmas(conn);
    const qc = conn.prepare('PRAGMA quick_check;').all() as Array<{ quick_check: string }>;
    if (qc.length !== 1 || qc[0].quick_check !== 'ok') {
      needsRecovery = true;
    } else {
      const hasKv = conn
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='kv_state'")
        .get() as { name?: string } | undefined;
      if (hasKv?.name) {
        const keys = conn.prepare('SELECT key FROM kv_state').all() as Array<{ key: string }>;
        for (const { key } of keys) {
          conn.prepare('SELECT length(value) FROM kv_state WHERE key = ?').get(key);
        }
      }
    }
    if (!needsRecovery) return conn;
    try { conn.close(); } catch { /* ignore */ }
  } catch (err) {
    console.error('[DB Startup Check] SQLite error detected, triggering automatic recovery:', err);
    needsRecovery = true;
  }

  if (needsRecovery) {
    salvageCorruptedDatabase(targetDbPath);
  }
  const freshConn = new DatabaseSync(targetDbPath);
  configurePragmas(freshConn);
  return freshConn;
}

const db = openHealthyDatabase(DB_PATH);

let dbClosed = false;
const closeDbGracefully = () => {
  if (dbClosed) return;
  dbClosed = true;
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore checkpoint errors during shutdown
  }
  try {
    db.close();
  } catch {
    // Ignore close errors during shutdown
  }
};
process.once('SIGINT', () => {
  closeDbGracefully();
  process.exit(0);
});
process.once('SIGTERM', () => {
  closeDbGracefully();
  process.exit(0);
});
process.once('beforeExit', closeDbGracefully);

db.exec(`
  CREATE TABLE IF NOT EXISTS kv_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    device_info TEXT DEFAULT 'Web Browser',
    ip_address TEXT DEFAULT '127.0.0.1',
    login_method TEXT DEFAULT 'PASSWORD',
    last_active_at TEXT,
    impersonated_by_id TEXT,
    impersonated_by_name TEXT,
    impersonated_by_role TEXT,
    impersonation_started_at TEXT
  );

  CREATE TABLE IF NOT EXISTS login_attempts (
    identifier TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS login_security_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    username TEXT,
    role TEXT,
    attempted_identifier TEXT NOT NULL,
    event_type TEXT NOT NULL,
    ip_address TEXT NOT NULL,
    device_info TEXT NOT NULL,
    failure_reason TEXT,
    attempt_number INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_login_sec_events_created ON login_security_events(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_login_sec_events_ip ON login_security_events(ip_address, created_at DESC);

  CREATE TABLE IF NOT EXISTS account_lock_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT,
    user_name TEXT,
    user_role TEXT,
    action TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT,
    actor_role TEXT,
    reason TEXT NOT NULL,
    ip_address TEXT,
    device_info TEXT,
    locked_until TEXT,
    failed_attempts_at_event INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_acc_lock_hist_created ON account_lock_history(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_acc_lock_hist_user ON account_lock_history(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS unique_user_ids (
    user_id TEXT PRIMARY KEY,
    normalized_user_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_user_id TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_user_ids_norm ON unique_user_ids(normalized_user_id COLLATE NOCASE);

  CREATE TABLE IF NOT EXISTS user_id_change_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    account_name TEXT NOT NULL,
    account_role TEXT NOT NULL,
    old_user_id TEXT NOT NULL,
    new_user_id TEXT NOT NULL,
    changed_by_id TEXT NOT NULL,
    changed_by_name TEXT NOT NULL,
    changed_by_role TEXT NOT NULL,
    reason TEXT NOT NULL,
    notification_channel TEXT NOT NULL,
    notification_status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_uid_change_hist_created ON user_id_change_history(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_uid_change_hist_user ON user_id_change_history(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS designer_studio_state (
    slot TEXT PRIMARY KEY,
    config_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS designer_studio_versions (
    id TEXT PRIMARY KEY,
    version_label TEXT NOT NULL,
    published_at TEXT NOT NULL,
    published_by TEXT NOT NULL,
    note TEXT NOT NULL,
    diff_summary_json TEXT NOT NULL,
    snapshot_json TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_ds_versions_pub ON designer_studio_versions(published_at DESC);

  CREATE TABLE IF NOT EXISTS managed_terms_documents (
    id TEXT PRIMARY KEY,
    scope TEXT NOT NULL UNIQUE,
    doc_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS terms_acceptance_records (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    retailer_id TEXT,
    user_name TEXT NOT NULL,
    scope TEXT NOT NULL,
    terms_doc_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    accepted_title TEXT NOT NULL,
    accepted_snapshot_json TEXT NOT NULL,
    accepted_at TEXT NOT NULL,
    context_ref TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_terms_acc_user ON terms_acceptance_records(user_id, scope, accepted_at DESC);

  CREATE TABLE IF NOT EXISTS otp_tokens (
    phone TEXT PRIMARY KEY,
    otp TEXT NOT NULL,
    purpose TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    email TEXT,
    created_by TEXT,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invoice_pdfs (
    order_id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_path TEXT NOT NULL,
    uploaded_by TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    uploaded_by TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS catalogue_pdf_files (
    catalogue_id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    uploaded_by TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS company_master (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    code TEXT NOT NULL,
    hindi_name TEXT,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS packing_sessions (
    order_id TEXT PRIMARY KEY,
    packer_id TEXT NOT NULL,
    current_item_index INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    last_saved_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS delivery_otp_records (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    otp_date TEXT NOT NULL,
    otp_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    expires_at TEXT,
    created_at TEXT NOT NULL,
    verified_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_delivery_otp_order_date ON delivery_otp_records(order_id, otp_date);

  CREATE TABLE IF NOT EXISTS emergency_delivery_overrides (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    override_reason TEXT NOT NULL,
    receiver_name TEXT NOT NULL,
    overridden_at TEXT NOT NULL,
    review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    payload_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_emergency_override_order ON emergency_delivery_overrides(order_id);

  CREATE TABLE IF NOT EXISTS shopkeeper_delivery_queries (
    id TEXT PRIMARY KEY,
    query_number TEXT NOT NULL,
    order_id TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    category TEXT NOT NULL,
    product_id TEXT,
    shortage_qty REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDING',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_delivery_query_retailer ON shopkeeper_delivery_queries(retailer_id, status);

  CREATE TABLE IF NOT EXISTS employee_location_records (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    duty_status TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    accuracy REAL,
    address TEXT,
    recorded_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_emp_loc_user_time ON employee_location_records(user_id, recorded_at);

  CREATE TABLE IF NOT EXISTS erp_notifications (
    id TEXT PRIMARY KEY,
    target_role TEXT,
    target_user_id TEXT,
    notif_type TEXT NOT NULL,
    title TEXT NOT NULL,
    related_id TEXT,
    created_at TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS server_secrets (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kyc_documents (
    id TEXT PRIMARY KEY,
    retailer_id TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    encrypted_blob BLOB NOT NULL,
    status TEXT NOT NULL DEFAULT 'UPLOADED',
    remarks TEXT,
    uploaded_at TEXT NOT NULL,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT,
    version_number INTEGER NOT NULL DEFAULT 1,
    is_current INTEGER NOT NULL DEFAULT 1,
    replaced_by_id TEXT,
    re_kyc_request_id TEXT,
    submission_ref TEXT,
    uploaded_by_id TEXT,
    uploaded_by_name TEXT,
    uploaded_by_role TEXT,
    retention_until TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_kyc_docs_retailer ON kyc_documents(retailer_id, doc_type);

  CREATE TABLE IF NOT EXISTS kyc_doc_requirements (
    doc_type TEXT PRIMARY KEY,
    mode TEXT NOT NULL DEFAULT 'OPTIONAL_REGISTRATION',
    updated_by TEXT,
    updated_at TEXT
  );

  CREATE TABLE IF NOT EXISTS shop_visits (
    id TEXT PRIMARY KEY,
    shop_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    village TEXT DEFAULT '',
    salesman_id TEXT NOT NULL,
    salesman_name TEXT NOT NULL,
    beat_id TEXT DEFAULT '',
    actual_beat_name TEXT DEFAULT '',
    actual_route_name TEXT DEFAULT '',
    visit_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT DEFAULT '',
    duration_minutes INTEGER DEFAULT 0,
    visit_purpose TEXT DEFAULT '',
    visit_status TEXT NOT NULL DEFAULT 'COMPLETED',
    result TEXT NOT NULL DEFAULT 'OTHER',
    visit_type TEXT DEFAULT 'BEAT',
    order_id TEXT,
    order_number TEXT,
    order_reference TEXT,
    payment_id TEXT,
    payment_recorded_amount REAL,
    gps_lat REAL,
    gps_lng REAL,
    gps_address TEXT,
    gps_verified INTEGER DEFAULT 0,
    photo_url TEXT,
    reason TEXT,
    notes TEXT,
    remarks TEXT,
    shopkeeper_feedback TEXT,
    next_follow_up_date TEXT,
    next_follow_up_time TEXT,
    follow_up_method TEXT,
    is_productive INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_shop_visits_shop ON shop_visits(shop_id, visit_date DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_shop_visits_salesman ON shop_visits(salesman_id, visit_date DESC);

  CREATE TABLE IF NOT EXISTS shop_rekyc_requests (
    id TEXT PRIMARY KEY,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    requested_docs_json TEXT NOT NULL,
    reason TEXT NOT NULL,
    instructions TEXT,
    deadline TEXT,
    priority TEXT NOT NULL DEFAULT 'NORMAL',
    status TEXT NOT NULL DEFAULT 'REQUESTED',
    requested_by_id TEXT NOT NULL,
    requested_by_name TEXT NOT NULL,
    requested_by_role TEXT NOT NULL,
    requested_at TEXT NOT NULL,
    submission_ref TEXT,
    submitted_at TEXT,
    submitted_docs_json TEXT,
    shopkeeper_remarks TEXT,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_by_role TEXT,
    reviewed_at TEXT,
    review_remarks TEXT,
    review_decision TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_shop_rekyc_ret ON shop_rekyc_requests(retailer_id, requested_at DESC);

  CREATE TABLE IF NOT EXISTS shop_change_history (
    id TEXT PRIMARY KEY,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    category TEXT NOT NULL,
    field_name TEXT NOT NULL,
    field_label TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    reason TEXT,
    verification_triggered INTEGER NOT NULL DEFAULT 0,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_shop_change_hist_ret ON shop_change_history(retailer_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS shop_account_activity (
    id TEXT PRIMARY KEY,
    retailer_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    action_label TEXT NOT NULL,
    previous_value TEXT,
    new_value TEXT,
    remarks TEXT,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_shop_acct_act_ret ON shop_account_activity(retailer_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS kyc_document_access_logs (
    id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    access_type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_kyc_access_ret ON kyc_document_access_logs(retailer_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS employee_activities (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_role TEXT NOT NULL,
    activity_type TEXT NOT NULL,
    activity_date TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_emp_act_emp_date ON employee_activities(employee_id, activity_date);

  CREATE TABLE IF NOT EXISTS receipt_sequences (
    seq_key TEXT PRIMARY KEY,
    financial_year TEXT NOT NULL,
    last_number INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS numbering_series_config (
    series_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    prefix TEXT NOT NULL,
    suffix TEXT NOT NULL DEFAULT '',
    start_number INTEGER NOT NULL DEFAULT 1,
    current_number INTEGER NOT NULL DEFAULT 0,
    padding_digits INTEGER NOT NULL DEFAULT 5,
    year_format TEXT NOT NULL DEFAULT 'FY',
    reset_frequency TEXT NOT NULL DEFAULT 'FINANCIAL_YEAR',
    last_reset_period TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    updated_by TEXT
  );

  CREATE TABLE IF NOT EXISTS numbering_audit_history (
    id TEXT PRIMARY KEY,
    series_key TEXT NOT NULL,
    action TEXT NOT NULL,
    old_value_json TEXT,
    new_value_json TEXT,
    changed_by_id TEXT NOT NULL,
    changed_by_name TEXT NOT NULL,
    changed_by_role TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_numbering_audit_key ON numbering_audit_history(series_key, changed_at);

  CREATE TABLE IF NOT EXISTS packing_locks (
    order_id TEXT PRIMARY KEY,
    packer_id TEXT NOT NULL,
    packer_name TEXT NOT NULL,
    lock_status TEXT NOT NULL DEFAULT 'LOCKED',
    locked_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_packing_locks_packer ON packing_locks(packer_id, lock_status);

  CREATE TABLE IF NOT EXISTS order_operation_idempotency (
    op_key TEXT PRIMARY KEY,
    op_type TEXT NOT NULL,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_gateway_configs (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'RAZORPAY',
    mode TEXT NOT NULL DEFAULT 'TEST',
    merchant_id TEXT,
    merchant_name TEXT,
    key_id TEXT,
    has_api_secret INTEGER NOT NULL DEFAULT 0,
    has_webhook_secret INTEGER NOT NULL DEFAULT 0,
    webhook_url TEXT,
    success_url TEXT,
    failure_url TEXT,
    is_active INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_gateway_logs (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    event_type TEXT NOT NULL,
    gateway_order_id TEXT,
    gateway_payment_id TEXT,
    dynamic_qr_id TEXT,
    payment_id TEXT,
    retailer_id TEXT,
    salesman_id TEXT,
    amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    signature_verified INTEGER NOT NULL DEFAULT 0,
    payload_summary TEXT,
    error_message TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_gw_logs_time ON payment_gateway_logs(created_at DESC);

  CREATE TABLE IF NOT EXISTS salesman_qr_intents (
    id TEXT PRIMARY KEY,
    intent_code TEXT NOT NULL UNIQUE,
    salesman_id TEXT NOT NULL,
    salesman_name TEXT,
    retailer_id TEXT NOT NULL,
    retailer_name TEXT,
    amount REAL NOT NULL,
    provider TEXT,
    mode TEXT,
    gateway_order_id TEXT,
    gateway_qr_id TEXT,
    qr_payload TEXT,
    qr_image_url TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    allocated_invoices_json TEXT,
    invalidated_reason TEXT,
    paid_payment_id TEXT,
    final_receipt_number TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_qr_salesman_ret ON salesman_qr_intents(salesman_id, retailer_id, status);

  CREATE TABLE IF NOT EXISTS employee_kyc_documents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    doc_number_masked TEXT,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    encrypted_blob BLOB NOT NULL,
    consent_given INTEGER NOT NULL DEFAULT 0,
    consent_at TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
    remarks TEXT,
    uploaded_at TEXT NOT NULL,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_emp_kyc_user ON employee_kyc_documents(user_id, doc_type);

  CREATE TABLE IF NOT EXISTS employee_kyc_access_logs (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    ip_address TEXT,
    timestamp TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_emp_kyc_acc_target ON employee_kyc_access_logs(target_user_id, timestamp DESC);

  CREATE TABLE IF NOT EXISTS stock_inward_sessions (
    id TEXT PRIMARY KEY,
    inward_number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'DRAFT',
    entry_datetime TEXT NOT NULL,
    date_edited_flag INTEGER NOT NULL DEFAULT 0,
    entered_by_id TEXT NOT NULL,
    entered_by_name TEXT NOT NULL,
    entered_by_role TEXT NOT NULL,
    items_json TEXT NOT NULL,
    total_units REAL NOT NULL DEFAULT 0,
    total_cost_value REAL NOT NULL DEFAULT 0,
    notes TEXT,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT,
    review_reason TEXT,
    correction_history_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_stock_inward_status_dt ON stock_inward_sessions(status, entry_datetime DESC);

  CREATE TABLE IF NOT EXISTS product_rate_history (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    purchase_rate REAL NOT NULL,
    sale_rate REAL NOT NULL,
    qty_added REAL NOT NULL DEFAULT 0,
    prev_weighted_avg REAL NOT NULL DEFAULT 0,
    new_weighted_avg REAL NOT NULL DEFAULT 0,
    source_type TEXT NOT NULL,
    source_ref TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    recorded_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_prod_rate_hist_pid ON product_rate_history(product_id, recorded_at DESC);

  CREATE TABLE IF NOT EXISTS product_stock_ledger_units (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    movement_type TEXT NOT NULL,
    qty_delta_units REAL NOT NULL,
    balance_units_after REAL NOT NULL,
    unit_cost REAL NOT NULL DEFAULT 0,
    total_cost REAL NOT NULL DEFAULT 0,
    unit_sale_rate REAL NOT NULL DEFAULT 0,
    source_ref TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    reason TEXT,
    timestamp TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_prod_unit_ledger_pid ON product_stock_ledger_units(product_id, timestamp DESC);

  CREATE TABLE IF NOT EXISTS day_book_openings (
    date TEXT PRIMARY KEY,
    opening_cash REAL NOT NULL DEFAULT 0,
    previous_verified_closing_cash REAL NOT NULL DEFAULT 0,
    difference_from_carry_forward REAL NOT NULL DEFAULT 0,
    remarks TEXT,
    confirmed_by_id TEXT NOT NULL,
    confirmed_by_name TEXT NOT NULL,
    confirmed_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'CONFIRMED'
  );

  CREATE TABLE IF NOT EXISTS day_book_entries (
    id TEXT PRIMARY KEY,
    txn_number TEXT NOT NULL UNIQUE,
    idempotency_key TEXT UNIQUE,
    entry_date TEXT NOT NULL,
    entry_datetime TEXT NOT NULL,
    direction TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    payment_mode TEXT NOT NULL,
    party_name TEXT NOT NULL,
    employee_id TEXT,
    reason TEXT NOT NULL,
    utr_ref TEXT,
    attachment_url TEXT,
    entered_by_id TEXT NOT NULL,
    entered_by_name TEXT NOT NULL,
    approval_status TEXT NOT NULL DEFAULT 'APPROVED',
    source_type TEXT NOT NULL DEFAULT 'MANUAL',
    source_ref_id TEXT,
    is_internal_transfer INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_day_book_date ON day_book_entries(entry_date, entry_datetime DESC);

  CREATE TABLE IF NOT EXISTS employee_daily_closings_v2 (
    id TEXT PRIMARY KEY,
    report_number TEXT NOT NULL UNIQUE,
    date TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    employee_code TEXT,
    employee_name TEXT NOT NULL,
    employee_role TEXT NOT NULL,
    opening_cash REAL NOT NULL DEFAULT 0,
    cash_collected REAL NOT NULL DEFAULT 0,
    other_cash_received REAL NOT NULL DEFAULT 0,
    cash_expenses_approved REAL NOT NULL DEFAULT 0,
    online_upi REAL NOT NULL DEFAULT 0,
    online_phonepe REAL NOT NULL DEFAULT 0,
    online_bank REAL NOT NULL DEFAULT 0,
    online_other REAL NOT NULL DEFAULT 0,
    total_online REAL NOT NULL DEFAULT 0,
    expected_closing_cash REAL NOT NULL DEFAULT 0,
    cash_handed_over REAL NOT NULL DEFAULT 0,
    denomination_json TEXT,
    handed_over_to_id TEXT,
    handed_over_to_name TEXT,
    handed_over_at TEXT,
    actual_cash_received REAL,
    cash_difference REAL NOT NULL DEFAULT 0,
    cash_difference_reason TEXT,
    status TEXT NOT NULL DEFAULT 'NOT_STARTED',
    locked INTEGER NOT NULL DEFAULT 0,
    remarks TEXT,
    snapshot_json TEXT NOT NULL,
    audit_history_json TEXT NOT NULL DEFAULT '[]',
    submitted_at TEXT,
    verified_by_name TEXT,
    verified_at TEXT,
    UNIQUE(date, employee_id)
  );
  CREATE INDEX IF NOT EXISTS idx_emp_daily_closings_date ON employee_daily_closings_v2(date DESC, employee_role);

  CREATE TABLE IF NOT EXISTS employee_cash_handovers_v2 (
    id TEXT PRIMARY KEY,
    handover_number TEXT NOT NULL UNIQUE,
    idempotency_key TEXT UNIQUE,
    date TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    employee_role TEXT NOT NULL,
    submitted_amount REAL NOT NULL DEFAULT 0,
    denomination_json TEXT,
    expected_cash_from_closing REAL NOT NULL DEFAULT 0,
    actual_received_amount REAL,
    difference_amount REAL NOT NULL DEFAULT 0,
    difference_reason TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    day_book_entry_id TEXT,
    remarks TEXT,
    submitted_at TEXT NOT NULL,
    verified_by_id TEXT,
    verified_by_name TEXT,
    verified_at TEXT,
    history_json TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS idx_emp_handovers_v2_date ON employee_cash_handovers_v2(date DESC, status);

  CREATE TABLE IF NOT EXISTS office_daily_closings (
    id TEXT PRIMARY KEY,
    report_number TEXT NOT NULL UNIQUE,
    date TEXT NOT NULL UNIQUE,
    opening_cash REAL NOT NULL DEFAULT 0,
    direct_shop_cash REAL NOT NULL DEFAULT 0,
    employee_handover_cash REAL NOT NULL DEFAULT 0,
    other_cash_in REAL NOT NULL DEFAULT 0,
    approved_cash_expenses REAL NOT NULL DEFAULT 0,
    other_cash_out REAL NOT NULL DEFAULT 0,
    expected_closing_cash REAL NOT NULL DEFAULT 0,
    actual_physical_cash REAL NOT NULL DEFAULT 0,
    cash_difference REAL NOT NULL DEFAULT 0,
    cash_difference_reason TEXT,
    total_online_collection REAL NOT NULL DEFAULT 0,
    online_breakdown_json TEXT NOT NULL,
    total_approved_expenses REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'NOT_STARTED',
    submitted_by_id TEXT,
    submitted_by_name TEXT,
    submitted_at TEXT,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT,
    review_reason TEXT,
    consolidated_snapshot_json TEXT NOT NULL,
    version_history_json TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS idx_office_closings_date ON office_daily_closings(date DESC);

  CREATE TABLE IF NOT EXISTS saved_reports (
    id TEXT PRIMARY KEY,
    report_number TEXT NOT NULL UNIQUE,
    report_type TEXT NOT NULL,
    title TEXT NOT NULL,
    business_name TEXT NOT NULL DEFAULT 'Monika Industries',
    report_date TEXT NOT NULL,
    employee_id TEXT,
    employee_name TEXT,
    generated_by_id TEXT NOT NULL,
    generated_by_name TEXT NOT NULL,
    generated_at TEXT NOT NULL,
    total_cash REAL NOT NULL DEFAULT 0,
    total_online REAL NOT NULL DEFAULT 0,
    total_expenses REAL NOT NULL DEFAULT 0,
    closing_balance REAL NOT NULL DEFAULT 0,
    verification_status TEXT NOT NULL DEFAULT 'SUBMITTED',
    payload_json TEXT NOT NULL,
    version_number INTEGER NOT NULL DEFAULT 1,
    version_history_json TEXT NOT NULL DEFAULT '[]',
    is_locked INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS idx_saved_reports_type_date ON saved_reports(report_type, report_date DESC);

  CREATE TABLE IF NOT EXISTS chat_groups (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    photo_url TEXT,
    category TEXT NOT NULL DEFAULT 'CUSTOM',
    admin_only_send INTEGER NOT NULL DEFAULT 0,
    is_announcement_only INTEGER NOT NULL DEFAULT 0,
    is_system_default INTEGER NOT NULL DEFAULT 0,
    retention_days INTEGER NOT NULL DEFAULT 365,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT
  );

  CREATE TABLE IF NOT EXISTS chat_group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    is_group_admin INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_chat_group_members_user ON chat_group_members(user_id);

  CREATE TABLE IF NOT EXISTS chat_direct_threads (
    id TEXT PRIMARY KEY,
    user_a_id TEXT NOT NULL,
    user_b_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_a_id, user_b_id)
  );

  CREATE TABLE IF NOT EXISTS chat_order_threads (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE,
    order_number TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    order_source TEXT,
    order_status TEXT,
    created_by_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    thread_type TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'TEXT',
    body TEXT NOT NULL DEFAULT '',
    attachment_id TEXT,
    reply_to_message_id TEXT,
    forwarded_from_message_id TEXT,
    forwarded_from_sender_name TEXT,
    order_id TEXT,
    order_number TEXT,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    pinned_by_name TEXT,
    pinned_at TEXT,
    reactions_json TEXT NOT NULL DEFAULT '[]',
    delivered_to_json TEXT NOT NULL DEFAULT '[]',
    edited_at TEXT,
    deleted_at TEXT,
    deleted_by_id TEXT,
    deleted_by_name TEXT,
    delete_reason TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_type, thread_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS chat_message_reads (
    thread_type TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    last_read_message_id TEXT,
    last_read_at TEXT NOT NULL,
    PRIMARY KEY (thread_type, thread_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS chat_attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT,
    thread_type TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    original_name TEXT NOT NULL,
    storage_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    kind TEXT NOT NULL,
    uploaded_by_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_user_preferences (
    user_id TEXT PRIMARY KEY,
    global_muted INTEGER NOT NULL DEFAULT 0,
    muted_thread_keys_json TEXT NOT NULL DEFAULT '[]',
    desktop_notifs_enabled INTEGER NOT NULL DEFAULT 1,
    sound_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_moderation_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    thread_type TEXT,
    thread_id TEXT,
    message_id TEXT,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_user_access (
    user_id TEXT PRIMARY KEY,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    is_member_of_team_chat INTEGER NOT NULL DEFAULT 1,
    disabled_reason TEXT,
    updated_by_id TEXT,
    updated_by_name TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS packing_records (
    id TEXT PRIMARY KEY,
    packing_ref_number TEXT NOT NULL,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    retailer_name TEXT NOT NULL,
    packing_type TEXT NOT NULL DEFAULT 'PACKER',
    packing_method TEXT NOT NULL DEFAULT 'DIGITAL_ITEMS',
    packed_by_id TEXT NOT NULL,
    packed_by_name TEXT NOT NULL,
    packed_by_role TEXT NOT NULL,
    order_version_packed INTEGER NOT NULL DEFAULT 1,
    carton_count INTEGER NOT NULL DEFAULT 0,
    thaila_count INTEGER NOT NULL DEFAULT 0,
    katta_count INTEGER NOT NULL DEFAULT 0,
    loose_count INTEGER NOT NULL DEFAULT 0,
    total_packages INTEGER NOT NULL DEFAULT 0,
    remarks TEXT,
    photo_url TEXT,
    items_snapshot_json TEXT NOT NULL DEFAULT '[]',
    started_at TEXT,
    completed_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_packing_records_order ON packing_records(order_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS dispatch_assignments (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    invoice_number TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    retailer_name TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    assigned_by_id TEXT NOT NULL,
    assigned_by_name TEXT NOT NULL,
    assigned_by_role TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'BILLER_ASSIGNED',
    selection_request_id TEXT,
    vehicle_number TEXT,
    remarks TEXT,
    is_reassignment INTEGER NOT NULL DEFAULT 0,
    reassign_reason TEXT,
    assigned_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_dispatch_assign_order ON dispatch_assignments(order_id, assigned_at DESC);
  CREATE INDEX IF NOT EXISTS idx_dispatch_assign_db ON dispatch_assignments(delivery_boy_id, date DESC);

  CREATE TABLE IF NOT EXISTS dispatch_selection_requests (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    delivery_boy_employee_id TEXT,
    order_ids_json TEXT NOT NULL,
    order_numbers_json TEXT NOT NULL,
    remarks TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING_BILLER_APPROVAL',
    requested_at TEXT NOT NULL,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_by_role TEXT,
    reviewed_at TEXT,
    review_reason TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_dispatch_sel_req_status ON dispatch_selection_requests(status, requested_at DESC);

  CREATE TABLE IF NOT EXISTS out_for_delivery_records (
    id TEXT PRIMARY KEY,
    route_batch_id TEXT NOT NULL,
    date TEXT NOT NULL,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    started_at TEXT NOT NULL,
    lat REAL,
    lng REAL,
    location_label TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_ofd_records_db_date ON out_for_delivery_records(delivery_boy_id, date DESC);

  CREATE TABLE IF NOT EXISTS delivery_confirmations (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    retailer_name TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    delivery_status TEXT NOT NULL,
    otp_verified INTEGER NOT NULL DEFAULT 0,
    otp_override_used INTEGER NOT NULL DEFAULT 0,
    otp_override_reason TEXT,
    receiver_name TEXT,
    receiver_phone TEXT,
    proof_photo_url TEXT,
    remarks TEXT,
    delivered_items_json TEXT NOT NULL DEFAULT '[]',
    lat REAL,
    lng REAL,
    confirmed_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_delivery_conf_order ON delivery_confirmations(order_id, confirmed_at DESC);

  CREATE TABLE IF NOT EXISTS delivery_pending_items (
    id TEXT PRIMARY KEY,
    confirmation_id TEXT NOT NULL,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    packed_qty REAL NOT NULL DEFAULT 0,
    delivered_qty REAL NOT NULL DEFAULT 0,
    pending_qty REAL NOT NULL DEFAULT 0,
    unit TEXT,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING_REDELIVERY',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_delivery_pending_order ON delivery_pending_items(order_id);

  CREATE TABLE IF NOT EXISTS external_upi_submissions (
    id TEXT PRIMARY KEY,
    receipt_ref TEXT NOT NULL,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    invoice_number TEXT,
    retailer_id TEXT NOT NULL,
    retailer_name TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    delivery_boy_employee_id TEXT,
    amount REAL NOT NULL,
    utr_number TEXT NOT NULL,
    upi_reference TEXT,
    payment_timestamp TEXT NOT NULL,
    screenshot_url TEXT,
    remarks TEXT,
    verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
    verified_by_id TEXT,
    verified_by_name TEXT,
    verified_by_role TEXT,
    verified_at TEXT,
    verification_note TEXT,
    linked_payment_id TEXT,
    linked_delivery_collection_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ext_upi_status ON external_upi_submissions(verification_status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_ext_upi_utr ON external_upi_submissions(utr_number);

  CREATE TABLE IF NOT EXISTS biller_cash_handover_register (
    id TEXT PRIMARY KEY,
    handover_ref_number TEXT NOT NULL UNIQUE,
    closing_id TEXT NOT NULL,
    closing_report_number TEXT,
    date TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    delivery_boy_employee_id TEXT,
    biller_id TEXT NOT NULL,
    biller_name TEXT NOT NULL,
    biller_role TEXT NOT NULL,
    declared_cash REAL NOT NULL DEFAULT 0,
    physically_counted_cash REAL NOT NULL DEFAULT 0,
    difference_amount REAL NOT NULL DEFAULT 0,
    difference_reason TEXT,
    status TEXT NOT NULL DEFAULT 'VERIFIED',
    remarks TEXT,
    verified_at TEXT NOT NULL,
    reopened_at TEXT,
    reopened_by_name TEXT,
    reopen_reason TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_biller_ho_reg_date ON biller_cash_handover_register(date DESC, created_at DESC);

  CREATE TABLE IF NOT EXISTS bill_register (
    id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL UNIQUE,
    order_id TEXT NOT NULL UNIQUE,
    order_number TEXT NOT NULL,
    invoice_date TEXT NOT NULL,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT '',
    order_source TEXT NOT NULL DEFAULT 'SALESMAN',
    salesman_id TEXT,
    salesman_name TEXT,
    packer_id TEXT,
    packer_name TEXT,
    biller_id TEXT,
    biller_name TEXT,
    item_count INTEGER NOT NULL DEFAULT 0,
    invoice_amount REAL NOT NULL DEFAULT 0,
    discount_adjustment REAL NOT NULL DEFAULT 0,
    outstanding_amount REAL NOT NULL DEFAULT 0,
    delivery_status TEXT NOT NULL DEFAULT 'BILLED_DISPATCHED',
    payment_status TEXT NOT NULL DEFAULT 'UNPAID',
    remarks TEXT,
    is_finalized INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_bill_register_date ON bill_register(invoice_date DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_bill_register_ret ON bill_register(retailer_id);

  CREATE TABLE IF NOT EXISTS stock_adjustments (
    id TEXT PRIMARY KEY,
    adjustment_number TEXT NOT NULL UNIQUE,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    adjustment_type TEXT NOT NULL,
    quantity_units REAL NOT NULL DEFAULT 0,
    previous_units REAL NOT NULL DEFAULT 0,
    new_units REAL NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    reference_note TEXT,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_stock_adjustments_pid ON stock_adjustments(product_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS account_adjustments (
    id TEXT PRIMARY KEY,
    adjustment_number TEXT NOT NULL UNIQUE,
    idempotency_key TEXT UNIQUE,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    adjustment_type TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    previous_outstanding REAL NOT NULL DEFAULT 0,
    new_outstanding REAL NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    reference_invoice TEXT,
    approval_status TEXT NOT NULL DEFAULT 'AUTO_APPLIED',
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_by_role TEXT NOT NULL,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT,
    review_reason TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_account_adjustments_ret ON account_adjustments(retailer_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS catalogue_versions (
    id TEXT PRIMARY KEY,
    catalogue_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    filename TEXT,
    mime_type TEXT,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    file_path TEXT,
    snapshot_json TEXT NOT NULL,
    action TEXT NOT NULL,
    note TEXT,
    saved_by_id TEXT,
    saved_by_name TEXT,
    saved_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_catalogue_versions_cid ON catalogue_versions(catalogue_id, version_number DESC);

  CREATE TABLE IF NOT EXISTS retailer_announcement_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS retailer_announcement_members (
    retailer_id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    owner_name TEXT,
    village TEXT,
    retailer_status TEXT,
    membership_status TEXT NOT NULL DEFAULT 'ACTIVE',
    inclusion_mode TEXT NOT NULL DEFAULT 'AUTO',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_ret_ann_members_group ON retailer_announcement_members(group_id, membership_status);

  CREATE TABLE IF NOT EXISTS retailer_announcement_messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    title TEXT,
    message_type TEXT NOT NULL DEFAULT 'NOTICE',
    body TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    attachment_json TEXT,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ret_ann_msgs_group ON retailer_announcement_messages(group_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS retailer_announcement_reads (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    retailer_id TEXT,
    read_at TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS offline_sync_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    retailer_id TEXT,
    shop_name TEXT,
    action_type TEXT NOT NULL,
    idempotency_key TEXT,
    local_order_id TEXT,
    server_order_id TEXT,
    server_order_number TEXT,
    pending_count INTEGER NOT NULL DEFAULT 0,
    synced_count INTEGER NOT NULL DEFAULT 0,
    conflict_count INTEGER NOT NULL DEFAULT 0,
    details TEXT,
    device_ref TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_offline_sync_logs_user ON offline_sync_logs(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS offline_order_idempotency (
    idempotency_key TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    retailer_id TEXT,
    local_order_id TEXT,
    server_order_id TEXT NOT NULL,
    server_order_number TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS delivery_day_sessions (
    id TEXT PRIMARY KEY,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    date TEXT NOT NULL,
    duty_status TEXT NOT NULL DEFAULT 'NOT_STARTED',
    duty_start_time TEXT,
    duty_end_time TEXT,
    last_synced_at TEXT,
    acknowledged_order_ids_json TEXT NOT NULL DEFAULT '[]',
    closing_id TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(delivery_boy_id, date)
  );
  CREATE INDEX IF NOT EXISTS idx_delivery_day_sessions_date ON delivery_day_sessions(date DESC, delivery_boy_id);

  CREATE TABLE IF NOT EXISTS recovery_followups (
    id TEXT PRIMARY KEY,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    village TEXT,
    spoke_with_shopkeeper INTEGER NOT NULL DEFAULT 1,
    promise_date TEXT,
    promise_amount REAL DEFAULT 0,
    actual_received_amount REAL DEFAULT 0,
    remarks TEXT NOT NULL,
    next_follow_up_date TEXT,
    assigned_salesman_id TEXT,
    assigned_salesman_name TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN',
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_recovery_followups_retailer ON recovery_followups(retailer_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS stock_audits (
    id TEXT PRIMARY KEY,
    audit_number TEXT NOT NULL UNIQUE,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    company TEXT,
    unit TEXT,
    system_stock REAL NOT NULL,
    physical_stock REAL NOT NULL,
    difference REAL NOT NULL,
    category TEXT NOT NULL,
    reason TEXT NOT NULL,
    photo_url TEXT,
    batch_number TEXT,
    expiry_date TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    applied_adjustment_id TEXT,
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_by_role TEXT NOT NULL,
    created_at TEXT NOT NULL,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT,
    review_remarks TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_stock_audits_product ON stock_audits(product_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS delivery_route_plans (
    id TEXT PRIMARY KEY,
    route_code TEXT NOT NULL UNIQUE,
    delivery_date TEXT NOT NULL,
    village TEXT NOT NULL,
    delivery_boy_id TEXT NOT NULL,
    delivery_boy_name TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'NORMAL',
    order_ids_json TEXT NOT NULL DEFAULT '[]',
    stops_json TEXT NOT NULL DEFAULT '[]',
    total_orders INTEGER NOT NULL DEFAULT 0,
    total_packages INTEGER NOT NULL DEFAULT 0,
    total_invoice_amount REAL NOT NULL DEFAULT 0,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'PLANNED',
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_delivery_route_plans_date ON delivery_route_plans(delivery_date DESC, delivery_boy_id);

  CREATE TABLE IF NOT EXISTS rate_change_history (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    company TEXT,
    field_changed TEXT NOT NULL,
    previous_value REAL NOT NULL,
    new_value REAL NOT NULL,
    changed_by_id TEXT NOT NULL,
    changed_by_name TEXT NOT NULL,
    changed_by_role TEXT NOT NULL,
    reason TEXT NOT NULL,
    approval_status TEXT NOT NULL DEFAULT 'APPROVED',
    approved_by_name TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rate_change_history_prod ON rate_change_history(product_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS credit_limit_requests (
    id TEXT PRIMARY KEY,
    request_number TEXT NOT NULL UNIQUE,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    village TEXT,
    action_type TEXT NOT NULL,
    current_limit REAL NOT NULL DEFAULT 0,
    requested_limit REAL,
    extension_amount REAL,
    extension_valid_until TEXT,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING_ADMIN',
    requested_by_id TEXT NOT NULL,
    requested_by_name TEXT NOT NULL,
    requested_by_role TEXT NOT NULL,
    reviewed_by_id TEXT,
    reviewed_by_name TEXT,
    reviewed_at TEXT,
    review_remarks TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_credit_limit_requests_ret ON credit_limit_requests(retailer_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS duplicate_order_reviews (
    pair_key TEXT PRIMARY KEY,
    order_a_id TEXT NOT NULL,
    order_b_id TEXT NOT NULL,
    decision TEXT NOT NULL,
    reason TEXT,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS document_expiry_records (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    village_or_role TEXT,
    document_type TEXT NOT NULL,
    document_number TEXT,
    expiry_date TEXT NOT NULL,
    reminder_days_before INTEGER NOT NULL DEFAULT 30,
    status TEXT NOT NULL DEFAULT 'VALID',
    re_kyc_requested_at TEXT,
    re_kyc_requested_by TEXT,
    updated_doc_url TEXT,
    history_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_doc_expiry_entity ON document_expiry_records(entity_type, entity_id);

  CREATE TABLE IF NOT EXISTS phase2_configs (
    config_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_reminder_reads (
    reminder_id TEXT PRIMARY KEY,
    retailer_id TEXT NOT NULL,
    delivered_at TEXT NOT NULL,
    read_at TEXT,
    read_by_name TEXT
  );

  CREATE TABLE IF NOT EXISTS shopkeeper_restrictions (
    id TEXT PRIMARY KEY,
    restriction_number TEXT NOT NULL UNIQUE,
    retailer_id TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    village TEXT,
    salesman_id TEXT,
    salesman_name TEXT,
    restriction_type TEXT NOT NULL,
    reason_category TEXT NOT NULL,
    reason_details TEXT NOT NULL,
    outstanding_amount REAL DEFAULT 0,
    related_ref_number TEXT,
    start_datetime TEXT NOT NULL,
    expiry_datetime TEXT,
    is_indefinite INTEGER NOT NULL DEFAULT 1,
    unlock_condition TEXT NOT NULL,
    auto_unlock_enabled INTEGER NOT NULL DEFAULT 0,
    auto_unlock_max_due REAL DEFAULT 0,
    allow_prepaid_orders INTEGER NOT NULL DEFAULT 0,
    custom_features_json TEXT NOT NULL DEFAULT '[]',
    internal_notes TEXT,
    notification_message TEXT NOT NULL,
    notification_delivery_status TEXT NOT NULL DEFAULT 'DELIVERED_IN_APP',
    popup_acknowledged_at TEXT,
    admin_only_unlock INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    applied_by_id TEXT NOT NULL,
    applied_by_name TEXT NOT NULL,
    applied_by_role TEXT NOT NULL,
    applied_at TEXT NOT NULL,
    unlocked_by_id TEXT,
    unlocked_by_name TEXT,
    unlocked_by_role TEXT,
    unlocked_at TEXT,
    unlock_reason TEXT,
    history_json TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS idx_shop_restrictions_ret ON shopkeeper_restrictions(retailer_id, status, applied_at DESC);

  CREATE TABLE IF NOT EXISTS issued_document_numbers (
    doc_number TEXT PRIMARY KEY,
    series_key TEXT NOT NULL,
    financial_year TEXT NOT NULL,
    entity_type TEXT,
    issued_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_issued_doc_series ON issued_document_numbers(series_key, financial_year);

  CREATE TABLE IF NOT EXISTS financial_year_series_archive (
    id TEXT PRIMARY KEY,
    series_key TEXT NOT NULL,
    financial_year TEXT NOT NULL,
    prefix TEXT NOT NULL,
    separator TEXT NOT NULL DEFAULT '/',
    last_issued_number INTEGER NOT NULL DEFAULT 0,
    last_formatted_number TEXT,
    archived_at TEXT NOT NULL,
    archived_by TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_fy_archive_series ON financial_year_series_archive(series_key, financial_year);

  CREATE TABLE IF NOT EXISTS payment_qr_codes (
    id TEXT PRIMARY KEY,
    display_title TEXT NOT NULL,
    upi_id TEXT NOT NULL,
    merchant_name TEXT NOT NULL DEFAULT 'Monika Industries',
    qr_image_url TEXT NOT NULL,
    linked_bank_account_id TEXT,
    linked_bank_name TEXT,
    instructions TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0,
    show_to_shopkeeper INTEGER NOT NULL DEFAULT 1,
    show_on_payment_page INTEGER NOT NULL DEFAULT 1,
    show_on_receipt INTEGER NOT NULL DEFAULT 0,
    show_on_invoice INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    replaced_by_id TEXT,
    replaced_from_id TEXT,
    replaced_at TEXT,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_payment_qr_active ON payment_qr_codes(is_archived, is_active, is_default);

  CREATE TABLE IF NOT EXISTS business_config_settings (
    config_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS business_config_audit_logs (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    setting_name TEXT NOT NULL,
    entity_id TEXT,
    action TEXT NOT NULL,
    previous_value_json TEXT,
    new_value_json TEXT,
    change_reason TEXT NOT NULL,
    admin_user_id TEXT NOT NULL,
    admin_name TEXT NOT NULL,
    admin_role TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_biz_cfg_audit_time ON business_config_audit_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_biz_cfg_audit_cat ON business_config_audit_logs(category, created_at DESC);
`);

// Safely migrate existing sessions and upgraded module tables
(() => {
  const cols = db.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>;
  const existing = new Set(cols.map((c) => c.name));
  if (!existing.has('device_info')) db.exec("ALTER TABLE sessions ADD COLUMN device_info TEXT DEFAULT 'Web Browser'");
  if (!existing.has('ip_address')) db.exec("ALTER TABLE sessions ADD COLUMN ip_address TEXT DEFAULT '127.0.0.1'");
  if (!existing.has('login_method')) db.exec("ALTER TABLE sessions ADD COLUMN login_method TEXT DEFAULT 'PASSWORD'");
  if (!existing.has('last_active_at')) db.exec('ALTER TABLE sessions ADD COLUMN last_active_at TEXT');
  if (!existing.has('impersonated_by_id')) db.exec('ALTER TABLE sessions ADD COLUMN impersonated_by_id TEXT');
  if (!existing.has('impersonated_by_name')) db.exec('ALTER TABLE sessions ADD COLUMN impersonated_by_name TEXT');
  if (!existing.has('impersonated_by_role')) db.exec('ALTER TABLE sessions ADD COLUMN impersonated_by_role TEXT');
  if (!existing.has('impersonation_started_at')) db.exec('ALTER TABLE sessions ADD COLUMN impersonation_started_at TEXT');

  const cgCols = new Set((db.prepare('PRAGMA table_info(chat_groups)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!cgCols.has('allow_docs_send')) db.exec('ALTER TABLE chat_groups ADD COLUMN allow_docs_send INTEGER NOT NULL DEFAULT 1');
  if (!cgCols.has('allow_announcements')) db.exec('ALTER TABLE chat_groups ADD COLUMN allow_announcements INTEGER NOT NULL DEFAULT 1');

  const cotCols = new Set((db.prepare('PRAGMA table_info(chat_order_threads)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!cotCols.has('raised_by_id')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN raised_by_id TEXT');
  if (!cotCols.has('raised_by_name')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN raised_by_name TEXT');

  const nscCols = new Set((db.prepare('PRAGMA table_info(numbering_series_config)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!nscCols.has('financial_year')) db.exec("ALTER TABLE numbering_series_config ADD COLUMN financial_year TEXT DEFAULT ''");
  if (!nscCols.has('separator')) db.exec("ALTER TABLE numbering_series_config ADD COLUMN separator TEXT DEFAULT '/'");
  if (!nscCols.has('busy_controlled')) db.exec('ALTER TABLE numbering_series_config ADD COLUMN busy_controlled INTEGER NOT NULL DEFAULT 0');

  const nahCols = new Set((db.prepare('PRAGMA table_info(numbering_audit_history)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!nahCols.has('change_reason')) db.exec("ALTER TABLE numbering_audit_history ADD COLUMN change_reason TEXT DEFAULT ''");

  const pgCols = new Set((db.prepare('PRAGMA table_info(payment_gateway_configs)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!pgCols.has('display_name')) db.exec('ALTER TABLE payment_gateway_configs ADD COLUMN display_name TEXT');
  if (!pgCols.has('client_id')) db.exec('ALTER TABLE payment_gateway_configs ADD COLUMN client_id TEXT');
  if (!pgCols.has('merchant_account_details')) db.exec('ALTER TABLE payment_gateway_configs ADD COLUMN merchant_account_details TEXT');
  if (!pgCols.has('is_default')) db.exec('ALTER TABLE payment_gateway_configs ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0');
  if (!pgCols.has('created_at')) db.exec('ALTER TABLE payment_gateway_configs ADD COLUMN created_at TEXT');
  if (!cotCols.has('raised_by_role')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN raised_by_role TEXT');
  if (!cotCols.has('target_roles_json')) db.exec("ALTER TABLE chat_order_threads ADD COLUMN target_roles_json TEXT DEFAULT '[]'");
  if (!cotCols.has('target_employee_ids_json')) db.exec("ALTER TABLE chat_order_threads ADD COLUMN target_employee_ids_json TEXT DEFAULT '[]'");
  if (!cotCols.has('assigned_responder_id')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN assigned_responder_id TEXT');
  if (!cotCols.has('assigned_responder_name')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN assigned_responder_name TEXT');
  if (!cotCols.has('assigned_responder_role')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN assigned_responder_role TEXT');
  if (!cotCols.has('status')) db.exec("ALTER TABLE chat_order_threads ADD COLUMN status TEXT NOT NULL DEFAULT 'PENDING_DISCUSSION'");
  if (!cotCols.has('solved_by_id')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN solved_by_id TEXT');
  if (!cotCols.has('solved_by_name')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN solved_by_name TEXT');
  if (!cotCols.has('solved_at')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN solved_at TEXT');
  if (!cotCols.has('resolution_note')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN resolution_note TEXT');
  if (!cotCols.has('reopen_reason')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN reopen_reason TEXT');
  if (!cotCols.has('reopened_by_id')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN reopened_by_id TEXT');
  if (!cotCols.has('reopened_by_name')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN reopened_by_name TEXT');
  if (!cotCols.has('reopened_at')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN reopened_at TEXT');
  if (!cotCols.has('last_activity_at')) db.exec('ALTER TABLE chat_order_threads ADD COLUMN last_activity_at TEXT');

  const sqiCols = new Set((db.prepare('PRAGMA table_info(salesman_qr_intents)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!sqiCols.has('collector_role')) db.exec("ALTER TABLE salesman_qr_intents ADD COLUMN collector_role TEXT DEFAULT 'SALESMAN'");
  if (!sqiCols.has('order_id')) db.exec('ALTER TABLE salesman_qr_intents ADD COLUMN order_id TEXT');

  const cmCols = new Set((db.prepare('PRAGMA table_info(company_master)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!cmCols.has('display_order')) db.exec('ALTER TABLE company_master ADD COLUMN display_order INTEGER NOT NULL DEFAULT 999');
  if (!cmCols.has('logo_url')) db.exec('ALTER TABLE company_master ADD COLUMN logo_url TEXT');

  const kycCols = new Set((db.prepare('PRAGMA table_info(kyc_documents)').all() as Array<{ name: string }>).map((c) => c.name));
  if (!kycCols.has('version_number')) db.exec('ALTER TABLE kyc_documents ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1');
  if (!kycCols.has('is_current')) db.exec('ALTER TABLE kyc_documents ADD COLUMN is_current INTEGER NOT NULL DEFAULT 1');
  if (!kycCols.has('replaced_by_id')) db.exec('ALTER TABLE kyc_documents ADD COLUMN replaced_by_id TEXT');
  if (!kycCols.has('re_kyc_request_id')) db.exec('ALTER TABLE kyc_documents ADD COLUMN re_kyc_request_id TEXT');
  if (!kycCols.has('submission_ref')) db.exec('ALTER TABLE kyc_documents ADD COLUMN submission_ref TEXT');
  if (!kycCols.has('uploaded_by_id')) db.exec('ALTER TABLE kyc_documents ADD COLUMN uploaded_by_id TEXT');
  if (!kycCols.has('uploaded_by_name')) db.exec('ALTER TABLE kyc_documents ADD COLUMN uploaded_by_name TEXT');
  if (!kycCols.has('uploaded_by_role')) db.exec('ALTER TABLE kyc_documents ADD COLUMN uploaded_by_role TEXT');
  if (!kycCols.has('retention_until')) db.exec('ALTER TABLE kyc_documents ADD COLUMN retention_until TEXT');
})();

function getInitialState(): DbState {
  return {
    users: structuredClone(SEED_USERS),
    beats: structuredClone(SEED_BEATS),
    retailers: structuredClone(SEED_RETAILERS),
    products: structuredClone(SEED_PRODUCTS),
    schemes: structuredClone(SEED_SCHEMES),
    orders: structuredClone(SEED_ORDERS),
    payments: structuredClone(SEED_PAYMENTS),
    returns: structuredClone(SEED_RETURNS),
    complaints: structuredClone(SEED_COMPLAINTS),
    suppliers: structuredClone(SEED_SUPPLIERS),
    purchases: structuredClone(SEED_PURCHASES),
    stockLedger: structuredClone(SEED_STOCK_LEDGER),
    mfgMaterials: structuredClone(SEED_MFG_MATERIALS),
    mfgBatches: structuredClone(SEED_MFG_BATCHES),
    staffExpenses: structuredClone(SEED_EXPENSES),
    attendance: structuredClone(SEED_ATTENDANCE),
    nilVisits: [],
    callbacks: [],
    dayClosings: [],
    shopVisits: structuredClone(SEED_SHOP_VISITS),
    followUps: structuredClone(SEED_FOLLOW_UPS),
    missedVisits: structuredClone(SEED_MISSED_VISITS),
    shopNotes: structuredClone(SEED_SHOP_NOTES),
    packingRequests: structuredClone(SEED_PACKING_REQUESTS),
    shortageReports: structuredClone(SEED_SHORTAGE_REPORTS),
    warehouseDamageReports: structuredClone(SEED_WAREHOUSE_DAMAGE_REPORTS),
    shopkeeperNotices: [],
    billCorrections: [],
    paymentCorrections: [],
    productChangeRequests: [],
    notifications: structuredClone(SEED_NOTIFICATIONS),
    auditLogs: structuredClone(SEED_AUDIT_LOGS),
    companySettings: structuredClone(SEED_COMPANY_SETTINGS),
    temporaryPermissions: [],
    accessHistory: [],
    systemAlerts: structuredClone(SEED_SYSTEM_ALERTS),
    creditDebitNotes: [],
    leaveRequests: structuredClone(SEED_LEAVE_REQUESTS),
    targetedAnnouncements: [],
    cmsState: structuredClone(SEED_CMS_STATE),
    securityPolicy: structuredClone(SEED_SECURITY_POLICY),
    backups: [],
    warehouses: structuredClone(SEED_WAREHOUSES),
    stockTransfers: [],
    branches: structuredClone(SEED_BRANCHES),
    companyHolidays: structuredClone(SEED_COMPANY_HOLIDAYS),
    attendancePolicy: structuredClone(SEED_ATTENDANCE_POLICY),
    salaryAdvances: structuredClone(SEED_SALARY_ADVANCES),
    payrollRecords: structuredClone(SEED_PAYROLL_RECORDS),
    customerEnquiries: structuredClone(SEED_CUSTOMER_ENQUIRIES),
    themeSettings: structuredClone(SEED_THEME_SETTINGS),
    integrationSettings: structuredClone(SEED_INTEGRATION_SETTINGS),
    workAssignments: structuredClone(SEED_STAFF_WORK_ASSIGNMENTS),
    deliveryDayClosings: structuredClone(SEED_DELIVERY_DAY_CLOSINGS),
    smartNotifications: structuredClone(SEED_SMART_NOTIFICATIONS),
    notificationReads: [],
    notificationActions: [],
    shopkeeperRestrictions: structuredClone(SEED_SHOPKEEPER_RESTRICTIONS),
    termsVersions: structuredClone(SEED_TERMS_VERSIONS),
    termsAcceptances: [],
    contactSettings: structuredClone(SEED_CONTACT_SETTINGS),
    companyDisplaySettings: structuredClone(SEED_COMPANY_DISPLAY_SETTINGS),
    productViews: [],
    followUpTasks: [],
    deliveryProofs: [],
    deliveryStatusHistory: [],
    orderModificationRequests: [],
    productSubstitutionRequests: [],
    packingActivityLogs: [],
    deliveryAssignments: [],
    deliveryAssignmentHistory: [],
    deliveryOtpAttempts: [],
    creditApprovalRequests: [],
    deliveryCollectionEntries: [],
    billerPermissionAudits: [],
    productVisibilitySettings: structuredClone(SEED_PRODUCT_VISIBILITY_SETTINGS),
    salesmanCollectionEntries: [],
    cashHandoverRecords: [],
    collectionCorrectionRequests: [],
    busyReconciliationRecords: [],
    invoiceUpdateHistory: [],
    expenseCategories: structuredClone(SEED_EXPENSE_CATEGORIES),
    expensePolicySettings: structuredClone(SEED_EXPENSE_POLICY),
    expenseCorrectionRequests: [],
    menuPermissionSettings: structuredClone(SEED_MENU_PERMISSIONS),
    villages: structuredClone(SEED_VILLAGES),
    villageAssignmentHistory: structuredClone(SEED_VILLAGE_HISTORY),
    employeeCollectionClosings: structuredClone(SEED_EMPLOYEE_COLLECTION_CLOSINGS),
    deliveryDiscrepancies: structuredClone(SEED_DELIVERY_DISCREPANCIES),
    creditAgreements: structuredClone(SEED_CREDIT_AGREEMENTS),
    paymentReminders: structuredClone(SEED_PAYMENT_REMINDERS),
    contactSettingsHistory: structuredClone(SEED_CONTACT_SETTINGS_HISTORY),
    cmsPolicyDocuments: structuredClone(SEED_CMS_POLICY_DOCUMENTS),
    schemeTemplates: structuredClone(SEED_SCHEME_TEMPLATES),
    profileUpdateRequests: structuredClone(SEED_PROFILE_UPDATE_REQUESTS),
    websiteBanners: structuredClone(SEED_WEBSITE_BANNERS),
    productCategories: structuredClone(SEED_PRODUCT_CATEGORIES),
    brands: structuredClone(SEED_BRANDS),
    bankAccounts: structuredClone(SEED_BANK_ACCOUNTS),
    upiAccounts: structuredClone(SEED_UPI_ACCOUNTS),
    cataloguePdfs: structuredClone(SEED_CATALOGUE_PDFS),
    approvalRules: structuredClone(SEED_APPROVAL_RULES),
    genericApprovalRequests: [],
    areas: structuredClone(SEED_AREAS),
    salesmanAreaAssignments: structuredClone(SEED_SALESMAN_AREA_ASSIGNMENTS),
    salesmanAssignmentHistory: structuredClone(SEED_SALESMAN_ASSIGNMENT_HISTORY),
    importHistoryLogs: [],
    openingBalanceHistory: [],
    bankingConfigHistory: [],
    paymentVerificationHistory: [],
    companies: [],
    emergencyDeliveryOverrides: [],
    shopkeeperDeliveryQueries: [],
    employeeLocationPings: [],
    employeeActivities: [],
    welcomeEmailLogs: [],
    passwordResetRequests: [],
    passwordResetLogs: [],
    employeeKycRules: createDefaultEmployeeKycRules(),
    salesmanDaySessions: [],
    shopKycUpdateRequests: [],
    shopKycRequests: [],
    shopProfileUpdateRequests: [],
    shopProductIssues: [],
    shopExpiryReports: [],
    salesmanFieldDayClosings: [],
  };
}

export function createDefaultEmployeeKycRules(): EmployeeKycRuleConfig {
  return {
    requireKycForActivation: false,
    rolesConfig: {
      SALESMAN: {
        requiredDocs: ['AADHAAR_FRONT', 'AADHAAR_BACK', 'PAN_CARD', 'PASSPORT_PHOTO'],
        optionalDocs: ['DRIVING_LICENCE', 'POLICE_VERIFICATION', 'CANCELLED_CHEQUE'],
        requireConsent: true,
      },
      DELIVERY_BOY: {
        requiredDocs: ['AADHAAR_FRONT', 'AADHAAR_BACK', 'DRIVING_LICENCE', 'PASSPORT_PHOTO'],
        optionalDocs: ['PAN_CARD', 'POLICE_VERIFICATION', 'CANCELLED_CHEQUE'],
        requireConsent: true,
      },
      BILLER: {
        requiredDocs: ['AADHAAR_FRONT', 'AADHAAR_BACK', 'PAN_CARD', 'PASSPORT_PHOTO'],
        optionalDocs: ['POLICE_VERIFICATION', 'CANCELLED_CHEQUE'],
        requireConsent: true,
      },
      PACKER: {
        requiredDocs: ['AADHAAR_FRONT', 'AADHAAR_BACK', 'PASSPORT_PHOTO'],
        optionalDocs: ['PAN_CARD', 'POLICE_VERIFICATION'],
        requireConsent: true,
      },
    },
    retentionDaysAfterExit: 180,
    autoPurgeExpiredDocs: false,
  };
}

const lastKvJsonCache = new Map<string, string>();

function readKey<T>(key: string, fallback: T): T {
  try {
    const row = db.prepare('SELECT value FROM kv_state WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    if (!row) return fallback;
    lastKvJsonCache.set(key, row.value);
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

function writeKey<T>(key: string, val: T): void {
  const serialized = JSON.stringify(val);
  if (lastKvJsonCache.get(key) === serialized) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO kv_state (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, serialized, now);
  lastKvJsonCache.set(key, serialized);
}

let unifiedAdminMigrationChecked = false;
const LEGACY_SUPER_ADMIN_ROLE = 'SUPER_ADMIN';

function normalizeLegacyRoleDeep(val: unknown): { value: unknown; changed: boolean } {
  if (val === LEGACY_SUPER_ADMIN_ROLE) {
    return { value: 'ADMIN', changed: true };
  }
  if (Array.isArray(val)) {
    let changed = false;
    const mapped = val.map((item) => {
      const res = normalizeLegacyRoleDeep(item);
      if (res.changed) changed = true;
      return res.value;
    });
    if (changed && mapped.every((x) => typeof x === 'string')) {
      const deduped = Array.from(new Set(mapped as string[]));
      return { value: deduped, changed: true };
    }
    return { value: mapped, changed };
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const res = normalizeLegacyRoleDeep(v);
      if (res.changed) changed = true;
      out[k] = res.value;
    }
    return { value: out, changed };
  }
  return { value: val, changed: false };
}

export function migrateSuperAdminToUnifiedAdmin(force = false): {
  migratedUsers: number;
  migratedTables: Record<string, number>;
  migratedKvKeys: string[];
} {
  const result = {
    migratedUsers: 0,
    migratedTables: {} as Record<string, number>,
    migratedKvKeys: [] as string[],
  };
  if (unifiedAdminMigrationChecked && !force) return result;
  const markerV2 = db.prepare('SELECT value FROM kv_state WHERE key = ?').get('migration_unified_admin_v2') as
    | { value: string }
    | undefined;
  if (markerV2 && !force) {
    unifiedAdminMigrationChecked = true;
    return result;
  }

  const now = new Date().toISOString();
  const identRe = /^[A-Za-z_][A-Za-z0-9_]*$/;

  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Migrate all SQLite relational tables with role or JSON columns
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'kv_state'`)
      .all() as Array<{ name: string }>;

    for (const { name: tbl } of tables) {
      if (!identRe.test(tbl)) continue;
      const cols = db.prepare(`PRAGMA table_info("${tbl}")`).all() as Array<{ name: string; type: string }>;
      let tableChanges = 0;
      for (const col of cols) {
        if (!identRe.test(col.name)) continue;
        const colLower = col.name.toLowerCase();
        const isRoleCol = colLower.includes('role');
        const isJsonCol = colLower.includes('json');
        if (!isRoleCol && !isJsonCol) continue;

        if (isRoleCol) {
          const directInfo = db
            .prepare(`UPDATE "${tbl}" SET "${col.name}" = ? WHERE "${col.name}" = ?`)
            .run('ADMIN', LEGACY_SUPER_ADMIN_ROLE);
          tableChanges += Number(directInfo.changes || 0);
        }

        if (isJsonCol || colLower.includes('roles')) {
          const rows = db
            .prepare(`SELECT rowid, "${col.name}" as val FROM "${tbl}" WHERE "${col.name}" LIKE ?`)
            .all(`%${LEGACY_SUPER_ADMIN_ROLE}%`) as Array<{ rowid: number; val: string }>;
          for (const r of rows) {
            try {
              const parsed = JSON.parse(r.val);
              const normalized = normalizeLegacyRoleDeep(parsed);
              if (normalized.changed) {
                db.prepare(`UPDATE "${tbl}" SET "${col.name}" = ? WHERE rowid = ?`).run(
                  JSON.stringify(normalized.value),
                  r.rowid
                );
                tableChanges += 1;
              }
            } catch {
              const replaced = String(r.val).replaceAll(LEGACY_SUPER_ADMIN_ROLE, 'ADMIN');
              if (replaced !== r.val) {
                db.prepare(`UPDATE "${tbl}" SET "${col.name}" = ? WHERE rowid = ?`).run(replaced, r.rowid);
                tableChanges += 1;
              }
            }
          }
        }
      }
      if (tableChanges > 0) {
        result.migratedTables[tbl] = tableChanges;
      }
    }

    // 2. Migrate kv_state JSON collections while preserving every existing user, credential, and historical record
    const kvRows = db
      .prepare(`SELECT key, value FROM kv_state WHERE key != 'migration_unified_admin_v1'`)
      .all() as Array<{ key: string; value: string }>;

    const updateKvStmt = db.prepare(
      `INSERT INTO kv_state (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );

    for (const row of kvRows) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(row.value);
      } catch {
        continue;
      }

      if (row.key === 'users' && Array.isArray(parsed)) {
        let changed = false;
        const migrated = parsed.map((rawUser: Record<string, unknown>) => {
          const u = { ...rawUser };
          if (u.role === LEGACY_SUPER_ADMIN_ROLE) {
            u.role = 'ADMIN';
            result.migratedUsers += 1;
            changed = true;
            if (u.designation === 'Managing Director & Super Admin') {
              u.designation = 'Managing Director & Admin';
            }
          }
          if (u.role === 'ADMIN' && u.permissionProfile && typeof u.permissionProfile === 'object') {
            const prof = { ...(u.permissionProfile as Record<string, unknown>) };
            if (prof.templateKey === 'LIMITED_ADMIN') {
              prof.templateKey = 'FULL_ADMIN';
              u.permissionProfile = prof;
              changed = true;
            }
          }
          const deepRes = normalizeLegacyRoleDeep(u);
          if (deepRes.changed) {
            changed = true;
            return deepRes.value as Record<string, unknown>;
          }
          return u;
        });
        if (changed) {
          const serialized = JSON.stringify(migrated);
          updateKvStmt.run(row.key, serialized, now);
          lastKvJsonCache.set(row.key, serialized);
          result.migratedKvKeys.push(row.key);
        }
        continue;
      }

      if (row.key === 'menuPermissionSettings' && parsed && typeof parsed === 'object') {
        const settings = { ...(parsed as Record<string, unknown>) };
        const roleDefaults = settings.roleDefaults && typeof settings.roleDefaults === 'object'
          ? { ...(settings.roleDefaults as Record<string, unknown>) }
          : null;
        if (roleDefaults && LEGACY_SUPER_ADMIN_ROLE in roleDefaults) {
          const legacyNode = (roleDefaults[LEGACY_SUPER_ADMIN_ROLE] || {}) as Record<string, unknown>;
          const adminNode = (roleDefaults.ADMIN || {}) as Record<string, unknown>;
          roleDefaults.ADMIN = { ...legacyNode, ...adminNode };
          delete roleDefaults[LEGACY_SUPER_ADMIN_ROLE];
          settings.roleDefaults = roleDefaults;
          const serialized = JSON.stringify(settings);
          updateKvStmt.run(row.key, serialized, now);
          lastKvJsonCache.set(row.key, serialized);
          result.migratedKvKeys.push(row.key);
        }
        continue;
      }

      if (row.key === 'productVisibilitySettings' && parsed && typeof parsed === 'object') {
        const vis = { ...(parsed as Record<string, unknown>) };
        let changed = false;
        const cleanRoleMap = (mapObj: unknown) => {
          if (!mapObj || typeof mapObj !== 'object') return mapObj;
          const copy = { ...(mapObj as Record<string, unknown>) };
          if (LEGACY_SUPER_ADMIN_ROLE in copy) {
            copy.ADMIN = { ...(copy[LEGACY_SUPER_ADMIN_ROLE] as Record<string, unknown>), ...(copy.ADMIN as Record<string, unknown> || {}) };
            delete copy[LEGACY_SUPER_ADMIN_ROLE];
            changed = true;
          }
          return copy;
        };
        vis.roleDefaults = cleanRoleMap(vis.roleDefaults);
        if (vis.productOverrides && typeof vis.productOverrides === 'object') {
          const po: Record<string, unknown> = {};
          for (const [pid, rmap] of Object.entries(vis.productOverrides as Record<string, unknown>)) {
            po[pid] = cleanRoleMap(rmap);
          }
          vis.productOverrides = po;
        }
        if (vis.companyOverrides && typeof vis.companyOverrides === 'object') {
          const co: Record<string, unknown> = {};
          for (const [cid, rmap] of Object.entries(vis.companyOverrides as Record<string, unknown>)) {
            co[cid] = cleanRoleMap(rmap);
          }
          vis.companyOverrides = co;
        }
        if (changed) {
          const serialized = JSON.stringify(vis);
          updateKvStmt.run(row.key, serialized, now);
          lastKvJsonCache.set(row.key, serialized);
          result.migratedKvKeys.push(row.key);
        }
        continue;
      }

      if (row.key === 'expensePolicySettings' && parsed && typeof parsed === 'object') {
        const pol = { ...(parsed as Record<string, unknown>) };
        let changed = false;
        if (pol.roleLimits && typeof pol.roleLimits === 'object') {
          const limits = { ...(pol.roleLimits as Record<string, Record<string, number>>) };
          if (LEGACY_SUPER_ADMIN_ROLE in limits) {
            const legacyLim = limits[LEGACY_SUPER_ADMIN_ROLE] || {};
            const adminLim = limits.ADMIN || {};
            limits.ADMIN = {
              dailyLimit: Math.max(Number(adminLim.dailyLimit || 0), Number(legacyLim.dailyLimit || 0)),
              weeklyLimit: Math.max(Number(adminLim.weeklyLimit || 0), Number(legacyLim.weeklyLimit || 0)),
              monthlyLimit: Math.max(Number(adminLim.monthlyLimit || 0), Number(legacyLim.monthlyLimit || 0)),
            };
            delete limits[LEGACY_SUPER_ADMIN_ROLE];
            pol.roleLimits = limits;
            changed = true;
          }
        }
        if (pol.requireSuperAdminForAdminExpense === true) {
          pol.requireSuperAdminForAdminExpense = false;
          changed = true;
        }
        if (changed) {
          const serialized = JSON.stringify(pol);
          updateKvStmt.run(row.key, serialized, now);
          lastKvJsonCache.set(row.key, serialized);
          result.migratedKvKeys.push(row.key);
        }
        continue;
      }

      if (row.value.includes(LEGACY_SUPER_ADMIN_ROLE)) {
        const normalized = normalizeLegacyRoleDeep(parsed);
        if (normalized.changed) {
          const serialized = JSON.stringify(normalized.value);
          updateKvStmt.run(row.key, serialized, now);
          lastKvJsonCache.set(row.key, serialized);
          result.migratedKvKeys.push(row.key);
        }
      }
    }

    // 3. Append a migration audit log entry once without removing any historical audit logs
    const auditRow = db.prepare(`SELECT value FROM kv_state WHERE key = 'auditLogs'`).get() as
      | { value: string }
      | undefined;
    if (auditRow) {
      try {
        const existingLogs = JSON.parse(auditRow.value);
        if (Array.isArray(existingLogs) && !existingLogs.some((l: Record<string, unknown>) => l?.badge === 'UNIFIED_ADMIN_ROLE_MIGRATION' || l?.action === 'UNIFIED_ADMIN_ROLE_MIGRATION')) {
          existingLogs.unshift({
            id: `aud-mig-unified-admin-${Date.now()}`,
            timestamp: new Date(now).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
            serverTime: now,
            actorId: 'system-migration',
            actorName: 'System Migration',
            actorRole: 'ADMIN',
            module: 'ROLES',
            actionType: 'POLICY_UPDATE',
            changeType: 'SECURITY',
            badge: 'UNIFIED_ADMIN_ROLE_MIGRATION',
            targetTitle: 'Unified Admin Role Migration',
            description: `Unified legacy Super Admin and Admin roles into single ADMIN role (users migrated: ${result.migratedUsers}, tables updated: ${Object.keys(result.migratedTables).length}, state keys updated: ${result.migratedKvKeys.length}). All existing accounts and history preserved.`,
          });
          const serializedLogs = JSON.stringify(existingLogs);
          updateKvStmt.run('auditLogs', serializedLogs, now);
          lastKvJsonCache.set('auditLogs', serializedLogs);
        }
      } catch {
        // Keep existing logs untouched if unparseable
      }
    }

    // 4. Mark migration completed idempotently
    updateKvStmt.run(
      'migration_unified_admin_v1',
      JSON.stringify({ completedAt: now, ...result }),
      now
    );
    updateKvStmt.run(
      'migration_unified_admin_v2',
      JSON.stringify({ completedAt: now, ...result }),
      now
    );

    db.exec('COMMIT');
    unifiedAdminMigrationChecked = true;
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function ensureSeeded(): void {
  const existing = db.prepare('SELECT key FROM kv_state WHERE key = ?').get('users') as
    | { key: string }
    | undefined;
  if (!existing) {
    saveState(getInitialState());
  }
  migrateSuperAdminToUnifiedAdmin();
}

export function loadState(): DbState {
  ensureSeeded();
  const defaults = getInitialState();
  const rawUsers = readKey('users', defaults.users);
  const hasSecondaryAdmin = rawUsers.some((u) => u.id === 'u-admin-2' || (u.role === 'ADMIN' && u.id !== 'u-admin-1'));
  const admin2Seed = defaults.users.find((su) => su.id === 'u-admin-2');
  let augmentedUsers = !hasSecondaryAdmin && admin2Seed ? [rawUsers[0], admin2Seed, ...rawUsers.slice(1)] : rawUsers;
  const hasDesignManagerSeed = augmentedUsers.some((u) => u.id === 'u-design-1' || u.role === 'DESIGN_MANAGER');
  const designSeed = defaults.users.find((su) => su.id === 'u-design-1');
  if (!hasDesignManagerSeed && designSeed) {
    augmentedUsers = [...augmentedUsers, designSeed];
  }
  const hydratedUsers = augmentedUsers.map((u) => {
    const seedMatch = defaults.users.find((su) => su.id === u.id);
    // Normalize any legacy SUPER_ADMIN role seamlessly into unified ADMIN
    const normalizedRole = ((u.role as string) === LEGACY_SUPER_ADMIN_ROLE ? 'ADMIN' : u.role) as UserRole;
    return {
      ...u,
      role: normalizedRole,
      employeeId: u.employeeId || seedMatch?.employeeId,
      email: u.email || seedMatch?.email,
      designation: u.designation || seedMatch?.designation,
      department: u.department || seedMatch?.department,
      assignedWarehouseId: u.assignedWarehouseId || seedMatch?.assignedWarehouseId || (normalizedRole !== 'RETAILER' ? 'wh-main' : undefined),
      assignedBranchId: u.assignedBranchId || seedMatch?.assignedBranchId || (normalizedRole !== 'RETAILER' ? 'br-hq' : undefined),
      assignedAreaIds: u.assignedAreaIds || seedMatch?.assignedAreaIds,
      assignedRoute: u.assignedRoute || seedMatch?.assignedRoute,
      assignedDeliveryAreaIds: u.assignedDeliveryAreaIds || seedMatch?.assignedDeliveryAreaIds,
      billerPermissions: {
        ...(normalizedRole === 'BILLER'
          ? createDefaultBillerPermissions(u.id === 'u-biller-1' ? 'STANDARD' : 'RESTRICTED')
          : {}),
        ...(seedMatch?.billerPermissions || {}),
        ...(u.billerPermissions || {}),
      } as BillerWorkPermissionProfile | undefined,
      designPermissions: (() => {
        if (normalizedRole !== 'DESIGN_MANAGER') return u.designPermissions;
        const basePerms = createDefaultDesignManagerPermissions();
        const existingPerms = u.designPermissions || seedMatch?.designPermissions;
        if (!existingPerms) return basePerms;
        // Upgrade System Default profile on EMP-DM-001 so full Designer Management (including live publish) is merged into this ID
        const isEmpDm001 = (u.employeeId || seedMatch?.employeeId) === 'EMP-DM-001' || u.id === 'u-design-1';
        if (isEmpDm001 && (!existingPerms.updatedBy || existingPerms.updatedBy === 'System Default')) {
          return {
            ...basePerms,
            ...existingPerms,
            publishContent: true,
          };
        }
        return {
          ...basePerms,
          ...existingPerms,
        };
      })(),
    };
  });

  const rawProducts = readKey('products', defaults.products);
  const hydratedProducts = rawProducts.map((p) => {
    const seedMatch = defaults.products.find((sp) => sp.id === p.id);
    const cp = Math.max(1, Number(p.casePack || 1));
    const currentCases = Number(p.stockCases ?? 0);
    const derivedUnits = Number((currentCases * cp).toFixed(2));
    const hasUnitTracking = p.openingStockUnits !== undefined && p.currentAvailableUnits !== undefined;
    const openingUnits = hasUnitTracking ? Number(p.openingStockUnits) : derivedUnits;
    const stockReceivedUnits = Number(p.stockReceivedUnits ?? 0);
    const soldUnits = Number(p.soldUnits ?? 0);
    const returnedUnits = Number(p.returnedUnits ?? 0);
    const damagedWastageUnits = Number(p.damagedWastageUnits ?? 0);
    const adjustedUnits = Number(p.adjustedUnits ?? 0);
    const currentAvailableUnits = hasUnitTracking
      ? Math.max(0, Number((openingUnits + stockReceivedUnits + returnedUnits - soldUnits - adjustedUnits - damagedWastageUnits).toFixed(2)))
      : derivedUnits;
    const basePurch = Number(p.purchaseRate ?? seedMatch?.purchaseRate ?? 0);
    const avgCost = Number(p.weightedAvgPurchaseRate ?? basePurch);
    const lastPurch = Number(p.lastPurchaseRate ?? basePurch);
    const valuation = Number((currentAvailableUnits * avgCost).toFixed(2));
    return {
      ...p,
      productCode: p.productCode || seedMatch?.productCode,
      barcode: p.barcode || seedMatch?.barcode,
      quarantineCases: p.quarantineCases ?? 0,
      isActive: p.isActive ?? (p.availability !== 'DISCONTINUED'),
      openingStockUnits: openingUnits,
      stockReceivedUnits,
      soldUnits,
      returnedUnits,
      damagedWastageUnits,
      adjustedUnits,
      currentAvailableUnits,
      lastPurchaseRate: lastPurch,
      weightedAvgPurchaseRate: avgCost,
      stockValuation: valuation,
    };
  });
  const storedSettings = readKey('companySettings', defaults.companySettings);
  const defaultOrderWorkflow = {
    whoCanCreateOrders: ['RETAILER', 'SALESMAN', 'BILLER', 'ADMIN'] as Array<'RETAILER' | 'SALESMAN' | 'BILLER' | 'ADMIN'>,
    whoCanEditBeforeLock: ['SALESMAN', 'BILLER', 'ADMIN'] as Array<'SALESMAN' | 'BILLER' | 'ADMIN'>,
    autoLockWhenBilled: true,
    autoLockWhenPackingStarts: true,
    lockAfterDelivered: true,
    whoCanApproveCorrections: ['BILLER', 'ADMIN'] as Array<'BILLER' | 'ADMIN'>,
    whoCanUnlockOrders: ['ADMIN'] as Array<'ADMIN'>,
    shopkeeperSelfOrderEnabled: storedSettings.rolePermissions?.retailerCanSelfOrder ?? true,
    salesmanOrderBookingEnabled: true,
    billerOrderCreationEnabled: storedSettings.rolePermissions?.billerCanCreatePhoneOrder ?? true,
    minOrderValue: storedSettings.minOrderValue ?? 2000,
    maxOrderValueWithoutApproval: 200000,
  };
  const defaultBillingPacking = {
    packerMode: 'HYBRID_SELF_PACK_ALLOWED' as const,
    selfPackingEnabled: true,
    allowedSelfPackingBillerIds: hydratedUsers
      .filter((u) => u.role === 'BILLER' && u.billerPermissions?.selfPacking !== false)
      .map((u) => u.id),
    mandatoryPackingVerificationBeforeDispatch: false,
    billerCanReopenPacking: true,
    packingPhotoRequired: false,
    requireNagCount: storedSettings.rolePermissions?.packerRequireNagCount ?? true,
    requireBusyInvoiceBeforeDelivery: true,
  };
  const defaultDeliverySettings = {
    otpEnabled: true,
    otpExpiryMinutes: 5,
    otpRetryLimit: 5,
    otpResendCooldownSeconds: 60,
    photoProofRule: (storedSettings.rolePermissions?.deliveryRequirePhotoProof ? 'MANDATORY' : 'OPTIONAL') as 'MANDATORY' | 'OPTIONAL' | 'DISABLED',
    signatureRule: 'OPTIONAL' as const,
    receiverNameRule: 'MANDATORY' as const,
    gpsRule: 'OPTIONAL' as const,
    partialDeliveryAllowed: true,
    rescheduleRequiresApproval: true,
    cashCollectionOnDeliveryAllowed: storedSettings.rolePermissions?.deliveryCanCollectPayment ?? true,
    allowEmergencyOtpOverrideByDeliveryBoy: true,
    allowedOtpOverrideRoles: ['ADMIN', 'BILLER'] as UserRole[],
    allowedOtpOverrideUserIds: [] as string[],
    deliveryBoyCanSelectDispatchShops: storedSettings.rolePermissions?.deliveryBoyCanSelectDispatchShops ?? false,
    liveTrackingEnabled: true,
    dutyStartHour: 7,
    dutyEndHour: 22,
  };
  const defaultCollectionClosing = {
    whoCanCollectPayments: ['SALESMAN', 'DELIVERY_BOY', 'BILLER', 'ADMIN'] as Array<'SALESMAN' | 'DELIVERY_BOY' | 'BILLER' | 'ADMIN'>,
    upiProofRequired: false,
    bankTransferProofRequired: false,
    chequePhotoRequired: false,
    dailyCashClosingRequired: true,
    billerVerificationRequired: true,
    reopenClosedAccountRoles: ['ADMIN'] as Array<'ADMIN' | 'BILLER'>,
  };
  const defaultShopkeeperCreditPolicy = {
    creditFacilityDefaultEnabled: true,
    defaultCreditDays: 15,
    showPaymentDueToShopkeeper: true,
    showOpeningBalanceToShopkeeper: false,
    autoHoldOnOverdue: false,
    allowCashOnlyWhenOnCreditHold: true,
    creditTermsSummaryHi: 'आधिकारिक लेज़र व अंतिम बकाया केवल BUSY बिलिंग रिकॉर्ड के अनुसार मान्य है।',
    creditTermsSummaryEn: 'Official ledger and due balance follow verified BUSY ERP records.',
  };

  const defaultShopkeeperPortalSettings = {
    easyModeAvailable: true,
    defaultUiMode: 'STANDARD' as 'EASY' | 'STANDARD',
    showSchemesOnHome: true,
    showFeaturedProductsOnHome: true,
    showRecentProductsOnHome: true,
    showFrequentProductsOnHome: true,
    showNewLaunchesOnHome: true,
    showNoticesOnHome: true,
    showQuickSupportOnHome: true,
    featuredCategoryNames: [] as string[],
    featuredProductIds: [] as string[],
    homeWelcomeMessageEn: 'Order genuine FMCG stock directly from Monika Industries, Sojat City.',
    homeWelcomeMessageHi: 'मोनिका इंडस्ट्रीज, सोजत सिटी से सीधे असली FMCG स्टॉक ऑर्डर करें।',
  };

  const mergedSettings: CompanySettings = {
    ...defaults.companySettings,
    ...storedSettings,
    manufacturingEnabled: storedSettings.manufacturingEnabled ?? true,
    rolePermissions: {
      ...defaults.companySettings.rolePermissions!,
      ...(storedSettings.rolePermissions || {}),
    },
    orderWorkflowSettings: {
      ...defaultOrderWorkflow,
      ...(storedSettings.orderWorkflowSettings || {}),
    },
    billingPackingSettings: {
      ...defaultBillingPacking,
      ...(storedSettings.billingPackingSettings || {}),
    },
    deliverySettings: {
      ...defaultDeliverySettings,
      ...(storedSettings.deliverySettings || {}),
    },
    collectionClosingSettings: {
      ...defaultCollectionClosing,
      ...(storedSettings.collectionClosingSettings || {}),
    },
    shopkeeperCreditPolicy: {
      ...defaultShopkeeperCreditPolicy,
      ...(storedSettings.shopkeeperCreditPolicy || {}),
    },
    shopkeeperPortalSettings: {
      ...defaultShopkeeperPortalSettings,
      ...(storedSettings.shopkeeperPortalSettings || {}),
    },
  };

  const storedSecurity = readKey('securityPolicy', defaults.securityPolicy);
  const rawLockoutMinutes = Number(storedSecurity?.lockoutMinutes || 0);
  const upgradedLockoutMinutes =
    rawLockoutMinutes <= 15 ? 1440 : rawLockoutMinutes;
  const mergedSecurity: SecurityPolicy = {
    ...defaults.securityPolicy,
    ...storedSecurity,
    maxLoginAttempts: Math.min(5, Math.max(3, Number(storedSecurity?.maxLoginAttempts || 5))),
    lockoutMinutes: upgradedLockoutMinutes,
    smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
    smtpStatusNote:
      process.env.SMTP_HOST && process.env.SMTP_USER
        ? 'SMTP Gateway Connected'
        : 'SMTP Credentials Pending (Email OTP & Reset Links generate local audit-logged tokens ready for SMTP relay)',
  };

  const storedAreas = readKey('areas', defaults.areas);
  const hydratedAreas: AreaRecord[] = storedAreas.length > 0 ? storedAreas : defaults.areas;
  const areaNameById = new Map(hydratedAreas.map((a) => [a.id, a.areaName]));

  const rawBeats = readKey('beats', defaults.beats);
  const hydratedBeats = rawBeats.map((b, idx) => {
    const seedMatch = defaults.beats.find((sb) => sb.id === b.id);
    const areaId = b.areaId || seedMatch?.areaId || hydratedAreas[0]?.id;
    return {
      ...b,
      beatCode: b.beatCode || seedMatch?.beatCode || `BT-${String(idx + 1).padStart(2, '0')}`,
      areaId,
      areaName: b.areaName || (areaId ? areaNameById.get(areaId) : undefined) || seedMatch?.areaName,
      visitFrequency: b.visitFrequency || seedMatch?.visitFrequency || 'WEEKLY',
      routeSequence: b.routeSequence ?? seedMatch?.routeSequence ?? idx + 1,
      isActive: b.isActive ?? true,
    };
  });
  const beatById = new Map(hydratedBeats.map((b) => [b.id, b]));

  const rawVillages = readKey('villages', defaults.villages);
  const hydratedVillages = rawVillages.map((v, idx) => {
    const seedMatch = defaults.villages.find((sv) => sv.id === v.id);
    const matchedBeat = v.beatId
      ? beatById.get(v.beatId)
      : hydratedBeats.find((bt) => bt.villageList.some((vn) => vn.toLowerCase() === v.name.toLowerCase()));
    const areaId = v.areaId || seedMatch?.areaId || matchedBeat?.areaId;
    const beatId = v.beatId || seedMatch?.beatId || matchedBeat?.id;
    return {
      ...v,
      villageCode: v.villageCode || seedMatch?.villageCode || `VLG-${String(idx + 1).padStart(3, '0')}`,
      areaId,
      areaName: v.areaName || (areaId ? areaNameById.get(areaId) : undefined) || seedMatch?.areaName,
      beatId,
      beatName: v.beatName || (beatId ? beatById.get(beatId)?.name : undefined) || seedMatch?.beatName,
    };
  });
  const villageByName = new Map(hydratedVillages.map((v) => [v.name.trim().toLowerCase(), v]));

  const rawRetailers = readKey('retailers', defaults.retailers);
  const hydratedRetailers = rawRetailers.map((r) => {
    const seedMatch = defaults.retailers.find((sr) => sr.id === r.id);
    const matchedBeat = r.beatId ? beatById.get(r.beatId) : undefined;
    const areaId = r.areaId || seedMatch?.areaId || matchedBeat?.areaId;
    const matchedVillage = r.villageId
      ? hydratedVillages.find((v) => v.id === r.villageId)
      : r.village
      ? villageByName.get(r.village.trim().toLowerCase())
      : undefined;
    return {
      ...r,
      villageId: r.villageId || matchedVillage?.id,
      areaId,
      areaName: r.areaName || (areaId ? areaNameById.get(areaId) : undefined) || seedMatch?.areaName,
    };
  });

  return {
    users: hydratedUsers,
    beats: hydratedBeats,
    retailers: hydratedRetailers,
    products: hydratedProducts,
    schemes: readKey('schemes', defaults.schemes),
    orders: readKey('orders', defaults.orders),
    payments: readKey('payments', defaults.payments),
    returns: readKey('returns', defaults.returns),
    complaints: readKey('complaints', defaults.complaints),
    suppliers: readKey('suppliers', defaults.suppliers),
    purchases: readKey('purchases', defaults.purchases),
    stockLedger: readKey('stockLedger', defaults.stockLedger),
    mfgMaterials: readKey('mfgMaterials', defaults.mfgMaterials),
    mfgBatches: readKey('mfgBatches', defaults.mfgBatches),
    staffExpenses: readKey('staffExpenses', defaults.staffExpenses),
    attendance: readKey('attendance', defaults.attendance),
    nilVisits: readKey('nilVisits', defaults.nilVisits),
    callbacks: readKey('callbacks', defaults.callbacks),
    dayClosings: readKey('dayClosings', defaults.dayClosings),
    shopVisits: readKey('shopVisits', defaults.shopVisits),
    followUps: readKey('followUps', defaults.followUps),
    missedVisits: readKey('missedVisits', defaults.missedVisits),
    shopNotes: readKey('shopNotes', defaults.shopNotes),
    packingRequests: readKey('packingRequests', defaults.packingRequests),
    shortageReports: readKey('shortageReports', defaults.shortageReports),
    warehouseDamageReports: readKey('warehouseDamageReports', defaults.warehouseDamageReports),
    shopkeeperNotices: readKey('shopkeeperNotices', defaults.shopkeeperNotices),
    billCorrections: readKey('billCorrections', defaults.billCorrections),
    paymentCorrections: readKey('paymentCorrections', defaults.paymentCorrections),
    productChangeRequests: readKey('productChangeRequests', defaults.productChangeRequests),
    notifications: readKey('notifications', defaults.notifications),
    auditLogs: readKey('auditLogs', defaults.auditLogs).map((raw) => {
      const r = raw as unknown as Record<string, unknown>;
      return {
        ...raw,
        actorId: (r.actorId || r.userId || 'system') as string,
        actorName: (r.actorName || r.userName || 'System') as string,
        actorRole: (((r.actorRole || r.userRole || 'ADMIN') as string) === LEGACY_SUPER_ADMIN_ROLE ? 'ADMIN' : (r.actorRole || r.userRole || 'ADMIN')) as UserRole,
        actionType: (r.actionType || 'POLICY_UPDATE') as AuditLogEntry['actionType'],
        targetTitle: (r.targetTitle || r.action || 'System Activity') as string,
        description: (r.description || r.details || '') as string,
        badge: (r.badge || (r.action === 'UNIFIED_ADMIN_ROLE_MIGRATION' ? 'UNIFIED_ADMIN_ROLE_MIGRATION' : undefined)) as string | undefined,
        timestamp: (r.timestamp || new Date().toISOString()) as string,
      };
    }),
    companySettings: mergedSettings,
    temporaryPermissions: readKey('temporaryPermissions', defaults.temporaryPermissions),
    accessHistory: readKey('accessHistory', defaults.accessHistory),
    systemAlerts: readKey('systemAlerts', defaults.systemAlerts),
    creditDebitNotes: readKey('creditDebitNotes', defaults.creditDebitNotes),
    leaveRequests: readKey('leaveRequests', defaults.leaveRequests),
    targetedAnnouncements: readKey('targetedAnnouncements', defaults.targetedAnnouncements),
    cmsState: readKey('cmsState', defaults.cmsState),
    securityPolicy: mergedSecurity,
    backups: readKey('backups', defaults.backups),
    warehouses: readKey('warehouses', defaults.warehouses),
    stockTransfers: readKey('stockTransfers', defaults.stockTransfers),
    branches: readKey('branches', defaults.branches),
    companyHolidays: readKey('companyHolidays', defaults.companyHolidays),
    attendancePolicy: { ...defaults.attendancePolicy, ...readKey('attendancePolicy', defaults.attendancePolicy) },
    salaryAdvances: readKey('salaryAdvances', defaults.salaryAdvances),
    payrollRecords: readKey('payrollRecords', defaults.payrollRecords),
    customerEnquiries: readKey('customerEnquiries', defaults.customerEnquiries),
    themeSettings: { ...defaults.themeSettings, ...readKey('themeSettings', defaults.themeSettings) },
    integrationSettings: { ...defaults.integrationSettings, ...readKey('integrationSettings', defaults.integrationSettings) },
    workAssignments: readKey('workAssignments', defaults.workAssignments),
    deliveryDayClosings: readKey('deliveryDayClosings', defaults.deliveryDayClosings),
    smartNotifications: readKey('smartNotifications', defaults.smartNotifications),
    notificationReads: readKey('notificationReads', defaults.notificationReads),
    notificationActions: readKey('notificationActions', defaults.notificationActions),
    shopkeeperRestrictions: readKey('shopkeeperRestrictions', defaults.shopkeeperRestrictions),
    termsVersions: readKey('termsVersions', defaults.termsVersions),
    termsAcceptances: readKey('termsAcceptances', defaults.termsAcceptances),
    contactSettings: { ...defaults.contactSettings, ...readKey('contactSettings', defaults.contactSettings) },
    companyDisplaySettings: readKey('companyDisplaySettings', defaults.companyDisplaySettings),
    productViews: readKey('productViews', defaults.productViews),
    followUpTasks: readKey('followUpTasks', defaults.followUpTasks),
    deliveryProofs: readKey('deliveryProofs', defaults.deliveryProofs),
    deliveryStatusHistory: readKey('deliveryStatusHistory', defaults.deliveryStatusHistory),
    orderModificationRequests: readKey('orderModificationRequests', defaults.orderModificationRequests),
    productSubstitutionRequests: readKey('productSubstitutionRequests', defaults.productSubstitutionRequests),
    packingActivityLogs: readKey('packingActivityLogs', defaults.packingActivityLogs),
    deliveryAssignments: readKey('deliveryAssignments', defaults.deliveryAssignments),
    deliveryAssignmentHistory: readKey('deliveryAssignmentHistory', defaults.deliveryAssignmentHistory),
    deliveryOtpAttempts: readKey('deliveryOtpAttempts', defaults.deliveryOtpAttempts),
    creditApprovalRequests: readKey('creditApprovalRequests', defaults.creditApprovalRequests),
    deliveryCollectionEntries: readKey('deliveryCollectionEntries', defaults.deliveryCollectionEntries),
    billerPermissionAudits: readKey('billerPermissionAudits', defaults.billerPermissionAudits),
    productVisibilitySettings: (() => {
      const stored = readKey('productVisibilitySettings', defaults.productVisibilitySettings);
      const mergedDefaults = { ...defaults.productVisibilitySettings.roleDefaults };
      for (const rk of Object.keys(mergedDefaults) as VisibilityRoleKey[]) {
        const storedRole = stored?.roleDefaults?.[rk];
        if (!storedRole) continue;
        // One-time safe migration if old pre-upgrade DB had no 11-control amount keys yet:
        if (rk === 'RETAILER' && storedRole.showOrderItemAmount === undefined) {
          mergedDefaults.RETAILER = {
            ...defaults.productVisibilitySettings.roleDefaults.RETAILER,
            showSkuCode: storedRole.showSkuCode ?? true,
            showSchemeBenefit: storedRole.showSchemeBenefit ?? true,
            showCartonQuantity: storedRole.showCartonQuantity ?? true,
          };
        } else {
          mergedDefaults[rk] = {
            ...defaults.productVisibilitySettings.roleDefaults[rk],
            ...storedRole,
          };
        }
      }
      return {
        ...defaults.productVisibilitySettings,
        ...stored,
        roleDefaults: mergedDefaults,
        productOverrides: stored?.productOverrides || {},
        companyOverrides: stored?.companyOverrides || {},
      };
    })(),
    salesmanCollectionEntries: readKey('salesmanCollectionEntries', defaults.salesmanCollectionEntries),
    cashHandoverRecords: readKey('cashHandoverRecords', defaults.cashHandoverRecords),
    collectionCorrectionRequests: readKey('collectionCorrectionRequests', defaults.collectionCorrectionRequests),
    busyReconciliationRecords: readKey('busyReconciliationRecords', defaults.busyReconciliationRecords),
    invoiceUpdateHistory: readKey('invoiceUpdateHistory', defaults.invoiceUpdateHistory),
    expenseCategories: readKey('expenseCategories', defaults.expenseCategories),
    expensePolicySettings: (() => {
      const stored = readKey('expensePolicySettings', defaults.expensePolicySettings);
      return {
        ...defaults.expensePolicySettings,
        ...stored,
        roleLimits: {
          ...defaults.expensePolicySettings.roleLimits,
          ...(stored?.roleLimits || {}),
        },
        employeeLimits: stored?.employeeLimits || {},
      };
    })(),
    expenseCorrectionRequests: readKey('expenseCorrectionRequests', defaults.expenseCorrectionRequests),
    menuPermissionSettings: (() => {
      const stored = readKey('menuPermissionSettings', defaults.menuPermissionSettings);
      return {
        ...defaults.menuPermissionSettings,
        ...stored,
        roleDefaults: stored?.roleDefaults || {},
        userOverrides: stored?.userOverrides || {},
      };
    })(),
    villages: hydratedVillages,
    villageAssignmentHistory: readKey('villageAssignmentHistory', defaults.villageAssignmentHistory),
    employeeCollectionClosings: readKey('employeeCollectionClosings', defaults.employeeCollectionClosings),
    deliveryDiscrepancies: readKey('deliveryDiscrepancies', defaults.deliveryDiscrepancies),
    creditAgreements: readKey('creditAgreements', defaults.creditAgreements),
    paymentReminders: readKey('paymentReminders', defaults.paymentReminders),
    contactSettingsHistory: readKey('contactSettingsHistory', defaults.contactSettingsHistory),
    cmsPolicyDocuments: readKey('cmsPolicyDocuments', defaults.cmsPolicyDocuments),
    schemeTemplates: (() => {
      const todayIso = new Date().toISOString().slice(0, 10);
      return readKey('schemeTemplates', defaults.schemeTemplates).map((st) =>
        st.endDate && st.endDate < todayIso && (st.status === 'PUBLISHED' || st.status === 'APPROVED')
          ? { ...st, status: 'EXPIRED' as const }
          : st
      );
    })(),
    profileUpdateRequests: readKey('profileUpdateRequests', defaults.profileUpdateRequests),
    websiteBanners: (() => {
      const todayIso = new Date().toISOString().slice(0, 10);
      return readKey('websiteBanners', defaults.websiteBanners).map((wb) =>
        wb.endDate && wb.endDate < todayIso && (wb.approvalStatus === 'PUBLISHED' || wb.approvalStatus === 'APPROVED')
          ? { ...wb, approvalStatus: 'EXPIRED' as const, isActive: false }
          : wb
      );
    })(),
    productCategories: readKey('productCategories', defaults.productCategories),
    brands: readKey('brands', defaults.brands),
    bankAccounts: readKey('bankAccounts', defaults.bankAccounts),
    upiAccounts: readKey('upiAccounts', defaults.upiAccounts),
    cataloguePdfs: readKey('cataloguePdfs', defaults.cataloguePdfs),
    approvalRules: {
      ...defaults.approvalRules,
      ...readKey('approvalRules', defaults.approvalRules),
    },
    genericApprovalRequests: readKey('genericApprovalRequests', defaults.genericApprovalRequests),
    areas: hydratedAreas,
    salesmanAreaAssignments: readKey('salesmanAreaAssignments', defaults.salesmanAreaAssignments),
    salesmanAssignmentHistory: readKey('salesmanAssignmentHistory', defaults.salesmanAssignmentHistory),
    importHistoryLogs: readKey('importHistoryLogs', defaults.importHistoryLogs),
    openingBalanceHistory: readKey('openingBalanceHistory', defaults.openingBalanceHistory),
    bankingConfigHistory: readKey('bankingConfigHistory', defaults.bankingConfigHistory),
    paymentVerificationHistory: readKey('paymentVerificationHistory', defaults.paymentVerificationHistory),
    companies: (() => {
      const stored = readKey<CompanyMasterRecord[]>('companies', []);
      const storedBrands = readKey<BrandConfig[]>('brands', defaults.brands);
      if (stored.length > 0) {
        return stored.map((c) => ({
          ...c,
          linkedProductsCount: hydratedProducts.filter(
            (p) => !p.isArchived && (p.company || p.brand || '').trim().toLowerCase() === c.name.trim().toLowerCase()
          ).length,
        }));
      }
      // Auto-seed Company Master from existing products & brands without mutating existing records
      const nowIso = new Date().toISOString();
      const map = new Map<string, CompanyMasterRecord>();
      let seq = 1;
      const registerName = (rawName?: string) => {
        const clean = String(rawName || '').trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (map.has(key)) return;
        const codeBase = clean.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'COMP';
        map.set(key, {
          id: `comp-${seq}`,
          name: clean,
          code: `${codeBase}-${String(seq).padStart(2, '0')}`,
          status: 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: 'System Migration',
        });
        seq += 1;
      };
      hydratedProducts.forEach((p) => {
        registerName(p.company);
        registerName(p.brand);
      });
      storedBrands.forEach((b) => {
        registerName(b.companyName);
        registerName(b.name);
      });
      if (map.size === 0) registerName('Monika Industries');
      const dispList = readKey('companyDisplaySettings', defaults.companyDisplaySettings);
      return Array.from(map.values())
        .map((c, idx) => {
          const disp = dispList.find((d) => d.companyName.trim().toLowerCase() === c.name.trim().toLowerCase());
          return {
            ...c,
            displayOrder: c.displayOrder ?? disp?.displayOrder ?? idx + 1,
            logoUrl: c.logoUrl || disp?.logoUrl,
            linkedProductsCount: hydratedProducts.filter(
              (p) => !p.isArchived && (p.company || p.brand || '').trim().toLowerCase() === c.name.trim().toLowerCase()
            ).length,
          };
        })
        .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999) || a.name.localeCompare(b.name));
    })(),
    emergencyDeliveryOverrides: readKey('emergencyDeliveryOverrides', []),
    shopkeeperDeliveryQueries: readKey('shopkeeperDeliveryQueries', []),
    employeeLocationPings: readKey('employeeLocationPings', []),
    employeeActivities: readKey('employeeActivities', []),
    welcomeEmailLogs: readKey('welcomeEmailLogs', []),
    passwordResetRequests: readKey('passwordResetRequests', []),
    passwordResetLogs: readKey('passwordResetLogs', []),
    employeeKycRules: (() => {
      const defRules = createDefaultEmployeeKycRules();
      const storedRules = readKey<EmployeeKycRuleConfig>('employeeKycRules', defRules);
      return {
        ...defRules,
        ...storedRules,
        rolesConfig: {
          ...defRules.rolesConfig,
          ...(storedRules?.rolesConfig || {}),
        },
      };
    })(),
    salesmanDaySessions: readKey('salesmanDaySessions', []),
    shopKycUpdateRequests: readKey('shopKycUpdateRequests', []),
    shopKycRequests: readKey('shopKycRequests', []),
    shopProfileUpdateRequests: readKey('shopProfileUpdateRequests', []),
    shopProductIssues: readKey('shopProductIssues', []),
    shopExpiryReports: readKey('shopExpiryReports', []),
    salesmanFieldDayClosings: readKey('salesmanFieldDayClosings', []),
  };
}

export function syncCompanyRow(c: CompanyMasterRecord): void {
  db.prepare(
    `INSERT INTO company_master (id, name, code, hindi_name, description, display_order, logo_url, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, code = excluded.code, hindi_name = excluded.hindi_name, description = excluded.description, display_order = excluded.display_order, logo_url = excluded.logo_url, status = excluded.status, updated_at = excluded.updated_at`
  ).run(c.id, c.name, c.code, c.hindiName || null, c.description || null, c.displayOrder ?? 999, c.logoUrl || null, c.status, c.createdAt, c.updatedAt);
}

export function resolveCanonicalOrderSourceLabel(o: Order): 'Shopkeeper Self Order' | 'Salesman Order' | 'Biller Created Order' {
  if (o.orderSourceLabel) return o.orderSourceLabel;
  if (o.orderSource === 'BILLER_DIRECT' || o.placedByRole === 'BILLER') return 'Biller Created Order';
  if (o.orderSource === 'SHOPKEEPER_SELF' || o.placedByRole === 'RETAILER' || o.placedByRole === 'REORDER') {
    return 'Shopkeeper Self Order';
  }
  return 'Salesman Order';
}

export function upsertBillRegisterFromOrder(
  order: Order,
  state?: DbState
): BillRegisterEntry | null {
  if (!order.busyInvoiceNumber) return null;
  const now = new Date().toISOString();
  const invAmt = Number(order.busyInvoiceAmount ?? order.totalAmount ?? 0);
  const discAdj = Number(order.schemeDiscount || 0);
  let paidForInv = 0;
  let retailerDue = 0;
  if (state) {
    const ret = state.retailers.find((r) => r.id === order.retailerId);
    retailerDue = Number(ret?.busyOutstandingAmount ?? ret?.currentDue ?? 0);
    state.payments
      .filter((p) => p.retailerId === order.retailerId && p.status === 'VERIFIED' && p.verificationStatus !== 'REVERSED')
      .forEach((p) => {
        if (Array.isArray(p.allocatedInvoices) && p.allocatedInvoices.length > 0) {
          p.allocatedInvoices.forEach((ai) => {
            if (ai.orderId === order.id) paidForInv += Number(ai.amount || 0);
          });
        } else if (p.orderId === order.id || p.invoiceNumber === order.busyInvoiceNumber) {
          paidForInv += Number(p.amount || 0);
        }
      });
  }
  const paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' =
    paidForInv >= invAmt - 0.01 && invAmt > 0 ? 'PAID' : paidForInv > 0 ? 'PARTIAL' : 'UNPAID';
  const outstandingAmount = Number(Math.max(0, retailerDue > 0 ? Math.min(retailerDue, Math.max(0, invAmt - paidForInv)) : Math.max(0, invAmt - paidForInv)).toFixed(2));
  const id = `br-${order.id}`;
  const sourceLabel = resolveCanonicalOrderSourceLabel(order);
  const packerName = order.selfPackingByName ? `${order.selfPackingByName} (Self-Pack)` : (order.packerName || undefined);
  const packerId = order.selfPackingById || order.packerId || undefined;
  const invDate = (order.busyInvoiceDate || order.busyBilledDate || order.billingCompletedAt || order.createdAt).slice(0, 10);

  db.prepare(
    `INSERT INTO bill_register (
      id, invoice_number, order_id, order_number, invoice_date, retailer_id, shop_name, village,
      order_source, salesman_id, salesman_name, packer_id, packer_name, biller_id, biller_name,
      item_count, invoice_amount, discount_adjustment, outstanding_amount, delivery_status, payment_status,
      remarks, is_finalized, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(order_id) DO UPDATE SET
      invoice_number = excluded.invoice_number,
      invoice_date = excluded.invoice_date,
      packer_id = excluded.packer_id,
      packer_name = excluded.packer_name,
      biller_id = excluded.biller_id,
      biller_name = excluded.biller_name,
      item_count = excluded.item_count,
      invoice_amount = excluded.invoice_amount,
      discount_adjustment = excluded.discount_adjustment,
      outstanding_amount = excluded.outstanding_amount,
      delivery_status = excluded.delivery_status,
      payment_status = excluded.payment_status,
      remarks = excluded.remarks,
      updated_at = excluded.updated_at`
  ).run(
    id,
    order.busyInvoiceNumber,
    order.id,
    order.orderNumber,
    invDate,
    order.retailerId,
    order.retailerName,
    order.village || '',
    sourceLabel,
    order.salesmanId || null,
    order.salesmanName || null,
    packerId || null,
    packerName || null,
    order.billerId || null,
    order.billerName || null,
    order.items.length,
    invAmt,
    discAdj,
    outstandingAmount,
    order.status,
    paymentStatus,
    order.billRemarks || order.busyBillingRemarks || null,
    order.billingCompletedAt || order.createdAt || now,
    now
  );

  return {
    id,
    invoiceNumber: order.busyInvoiceNumber,
    orderId: order.id,
    orderNumber: order.orderNumber,
    invoiceDate: invDate,
    retailerId: order.retailerId,
    shopName: order.retailerName,
    village: order.village || '',
    orderSource: sourceLabel,
    salesmanId: order.salesmanId,
    salesmanName: order.salesmanName,
    packerId,
    packerName,
    billerId: order.billerId,
    billerName: order.billerName,
    itemCount: order.items.length,
    invoiceAmount: invAmt,
    discountAdjustment: discAdj,
    outstandingAmount,
    deliveryStatus: order.status,
    paymentStatus,
    remarks: order.billRemarks || order.busyBillingRemarks,
    isFinalized: true,
    createdAt: order.billingCompletedAt || order.createdAt || now,
    updatedAt: now,
  };
}

export function syncBillRegisterForState(state: DbState): BillRegisterEntry[] {
  for (const ord of state.orders) {
    if (ord.busyInvoiceNumber) {
      upsertBillRegisterFromOrder(ord, state);
    }
  }
  return listBillRegister();
}

export function listBillRegister(): BillRegisterEntry[] {
  const rows = db.prepare('SELECT * FROM bill_register ORDER BY invoice_date DESC, created_at DESC LIMIT 500').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    invoiceNumber: String(r.invoice_number),
    orderId: String(r.order_id),
    orderNumber: String(r.order_number),
    invoiceDate: String(r.invoice_date),
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    village: String(r.village || ''),
    orderSource: String(r.order_source),
    salesmanId: r.salesman_id ? String(r.salesman_id) : undefined,
    salesmanName: r.salesman_name ? String(r.salesman_name) : undefined,
    packerId: r.packer_id ? String(r.packer_id) : undefined,
    packerName: r.packer_name ? String(r.packer_name) : undefined,
    billerId: r.biller_id ? String(r.biller_id) : undefined,
    billerName: r.biller_name ? String(r.biller_name) : undefined,
    itemCount: Number(r.item_count || 0),
    invoiceAmount: Number(r.invoice_amount || 0),
    discountAdjustment: Number(r.discount_adjustment || 0),
    outstandingAmount: Number(r.outstanding_amount || 0),
    deliveryStatus: String(r.delivery_status),
    paymentStatus: (String(r.payment_status || 'UNPAID') as 'UNPAID' | 'PARTIAL' | 'PAID'),
    remarks: r.remarks ? String(r.remarks) : undefined,
    isFinalized: Boolean(r.is_finalized),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function insertStockAdjustmentRow(rec: StockAdjustmentRecord): void {
  db.prepare(
    `INSERT INTO stock_adjustments (
      id, adjustment_number, product_id, product_name, adjustment_type, quantity_units,
      previous_units, new_units, reason, reference_note, actor_id, actor_name, actor_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.adjustmentNumber,
    rec.productId,
    rec.productName,
    rec.adjustmentType,
    rec.quantityUnits,
    rec.previousUnits,
    rec.newUnits,
    rec.reason,
    rec.referenceNote || null,
    rec.actorId,
    rec.actorName,
    rec.actorRole,
    rec.createdAt
  );
}

export function listStockAdjustments(limit = 200): StockAdjustmentRecord[] {
  const rows = db.prepare('SELECT * FROM stock_adjustments ORDER BY created_at DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    adjustmentNumber: String(r.adjustment_number),
    productId: String(r.product_id),
    productName: String(r.product_name),
    adjustmentType: String(r.adjustment_type) as 'ADD' | 'LESS',
    quantityUnits: Number(r.quantity_units || 0),
    previousUnits: Number(r.previous_units || 0),
    newUnits: Number(r.new_units || 0),
    reason: String(r.reason),
    referenceNote: r.reference_note ? String(r.reference_note) : undefined,
    actorId: String(r.actor_id),
    actorName: String(r.actor_name),
    actorRole: String(r.actor_role) as UserRole,
    createdAt: String(r.created_at),
  }));
}

export function insertAccountAdjustmentRow(rec: AccountAdjustmentRecord): void {
  db.prepare(
    `INSERT INTO account_adjustments (
      id, adjustment_number, idempotency_key, retailer_id, shop_name, adjustment_type,
      amount, previous_outstanding, new_outstanding, reason, reference_invoice,
      approval_status, created_by_id, created_by_name, created_by_role,
      reviewed_by_id, reviewed_by_name, reviewed_at, review_reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.adjustmentNumber,
    rec.idempotencyKey || null,
    rec.retailerId,
    rec.shopName,
    rec.adjustmentType,
    rec.amount,
    rec.previousOutstanding,
    rec.newOutstanding,
    rec.reason,
    rec.referenceInvoice || null,
    rec.approvalStatus,
    rec.createdById,
    rec.createdByName,
    rec.createdByRole,
    rec.reviewedById || null,
    rec.reviewedByName || null,
    rec.reviewedAt || null,
    rec.reviewReason || null,
    rec.createdAt
  );
}

export function updateAccountAdjustmentRow(rec: AccountAdjustmentRecord): void {
  db.prepare(
    `UPDATE account_adjustments SET
      previous_outstanding = ?, new_outstanding = ?, approval_status = ?,
      reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?, review_reason = ?
     WHERE id = ?`
  ).run(
    rec.previousOutstanding,
    rec.newOutstanding,
    rec.approvalStatus,
    rec.reviewedById || null,
    rec.reviewedByName || null,
    rec.reviewedAt || null,
    rec.reviewReason || null,
    rec.id
  );
}

export function listAccountAdjustments(retailerId?: string): AccountAdjustmentRecord[] {
  const rows = retailerId
    ? (db.prepare('SELECT * FROM account_adjustments WHERE retailer_id = ? ORDER BY created_at DESC LIMIT 300').all(retailerId) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM account_adjustments ORDER BY created_at DESC LIMIT 300').all() as Array<Record<string, unknown>>);
  return rows.map((r) => ({
    id: String(r.id),
    adjustmentNumber: String(r.adjustment_number),
    idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : undefined,
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    adjustmentType: String(r.adjustment_type) as AccountAdjustmentRecord['adjustmentType'],
    amount: Number(r.amount || 0),
    previousOutstanding: Number(r.previous_outstanding || 0),
    newOutstanding: Number(r.new_outstanding || 0),
    reason: String(r.reason),
    referenceInvoice: r.reference_invoice ? String(r.reference_invoice) : undefined,
    approvalStatus: String(r.approval_status) as AccountAdjustmentRecord['approvalStatus'],
    createdById: String(r.created_by_id),
    createdByName: String(r.created_by_name),
    createdByRole: String(r.created_by_role) as UserRole,
    reviewedById: r.reviewed_by_id ? String(r.reviewed_by_id) : undefined,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    reviewReason: r.review_reason ? String(r.review_reason) : undefined,
    createdAt: String(r.created_at),
  }));
}

export function syncPackingSessionRow(orderId: string, packerId: string, progress?: PackingSessionProgress): void {
  if (!progress) {
    db.prepare('DELETE FROM packing_sessions WHERE order_id = ?').run(orderId);
    return;
  }
  db.prepare(
    `INSERT INTO packing_sessions (order_id, packer_id, current_item_index, started_at, last_saved_at, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(order_id) DO UPDATE SET packer_id = excluded.packer_id, current_item_index = excluded.current_item_index, last_saved_at = excluded.last_saved_at, payload_json = excluded.payload_json`
  ).run(orderId, packerId, progress.currentItemIndex || 0, progress.startedAt, progress.lastSavedAt, JSON.stringify(progress));
}

export function syncDeliveryOtpRow(params: {
  orderId: string;
  retailerId: string;
  otpDate: string;
  otpCode: string;
  status: 'ACTIVE' | 'VERIFIED' | 'OVERRIDDEN' | 'EXPIRED';
  expiresAt?: string;
}): void {
  const id = `otp-${params.orderId}-${params.otpDate}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO delivery_otp_records (id, order_id, retailer_id, otp_date, otp_code, status, expires_at, created_at, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET otp_code = excluded.otp_code, status = excluded.status, expires_at = excluded.expires_at, verified_at = excluded.verified_at`
  ).run(
    id,
    params.orderId,
    params.retailerId,
    params.otpDate,
    params.otpCode,
    params.status,
    params.expiresAt || null,
    now,
    params.status === 'VERIFIED' || params.status === 'OVERRIDDEN' ? now : null
  );
}

export function syncEmergencyOverrideRow(ov: EmergencyDeliveryOverride): void {
  db.prepare(
    `INSERT INTO emergency_delivery_overrides (id, order_id, retailer_id, delivery_boy_id, override_reason, receiver_name, overridden_at, review_status, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET review_status = excluded.review_status, payload_json = excluded.payload_json`
  ).run(
    ov.id,
    ov.orderId,
    ov.retailerId,
    ov.deliveryBoyId,
    ov.overrideReason,
    ov.receiverName,
    ov.overriddenAt,
    ov.reviewStatus,
    JSON.stringify(ov)
  );
}

export function syncDeliveryQueryRow(q: ShopkeeperDeliveryQuery): void {
  db.prepare(
    `INSERT INTO shopkeeper_delivery_queries (id, query_number, order_id, retailer_id, category, product_id, shortage_qty, status, created_at, expires_at, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET status = excluded.status, expires_at = excluded.expires_at, payload_json = excluded.payload_json`
  ).run(
    q.id,
    q.queryNumber,
    q.orderId,
    q.retailerId,
    q.category,
    q.productId || null,
    q.shortageQty || 0,
    q.status,
    q.createdAt,
    q.expiresAt,
    JSON.stringify(q)
  );
}

export function insertEmployeeLocationRow(ping: EmployeeLocationPing): void {
  db.prepare(
    `INSERT OR REPLACE INTO employee_location_records (id, user_id, role, duty_status, lat, lng, accuracy, address, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ping.id,
    ping.userId,
    ping.role,
    ping.dutyStatus,
    ping.lat,
    ping.lng,
    ping.accuracy ?? null,
    ping.address || null,
    ping.timestamp
  );
}

export function getKycEncryptionKey(): Buffer {
  const envKey = (process.env.KYC_ENCRYPTION_KEY || '').trim();
  if (envKey) {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
      return Buffer.from(envKey, 'hex');
    }
    return crypto.createHash('sha256').update(envKey).digest();
  }
  const existing = db.prepare('SELECT value FROM server_secrets WHERE key = ?').get('kyc_master_key') as
    | { value: string }
    | undefined;
  if (existing?.value && /^[0-9a-fA-F]{64}$/.test(existing.value)) {
    return Buffer.from(existing.value, 'hex');
  }
  const generatedHex = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT OR REPLACE INTO server_secrets (key, value, created_at) VALUES (?, ?, ?)`
  ).run('kyc_master_key', generatedHex, new Date().toISOString());
  return Buffer.from(generatedHex, 'hex');
}

export function saveEncryptedKycDoc(params: {
  id?: string;
  retailerId: string;
  docType: KycDocType;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  reKycRequestId?: string;
  submissionRef?: string;
  uploadedById?: string;
  uploadedByName?: string;
  uploadedByRole?: string;
  remarks?: string;
}): KycDocumentSummary {
  const key = getKycEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(params.buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const docId = params.id || `kyc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const nowIso = new Date().toISOString();
  // Default 5-year regulatory KYC document retention policy
  const retentionDate = new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // NEVER delete historical KYC submissions — archive previous active version(s) and bump version_number
  const prevRow = db
    .prepare(
      `SELECT MAX(version_number) AS max_ver FROM kyc_documents WHERE retailer_id = ? AND doc_type = ?`
    )
    .get(params.retailerId, params.docType) as { max_ver?: number | null } | undefined;
  const nextVersion = Number(prevRow?.max_ver || 0) + 1;

  db.prepare(
    `UPDATE kyc_documents SET is_current = 0, replaced_by_id = ?
     WHERE retailer_id = ? AND doc_type = ? AND is_current = 1`
  ).run(docId, params.retailerId, params.docType);

  db.prepare(
    `INSERT INTO kyc_documents (
      id, retailer_id, doc_type, original_name, mime_type, size_bytes,
      iv, auth_tag, encrypted_blob, status, remarks, uploaded_at,
      version_number, is_current, re_kyc_request_id, submission_ref,
      uploaded_by_id, uploaded_by_name, uploaded_by_role, retention_until
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UPLOADED', ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`
  ).run(
    docId,
    params.retailerId,
    params.docType,
    params.originalName,
    params.mimeType,
    params.buffer.length,
    iv.toString('hex'),
    authTag.toString('hex'),
    encrypted,
    params.remarks ? String(params.remarks).trim().slice(0, 500) : null,
    nowIso,
    nextVersion,
    params.reKycRequestId || null,
    params.submissionRef || null,
    params.uploadedById || null,
    params.uploadedByName || null,
    params.uploadedByRole || null,
    retentionDate
  );

  return {
    id: docId,
    retailerId: params.retailerId,
    docType: params.docType,
    originalName: params.originalName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    status: 'UPLOADED',
    remarks: params.remarks ? String(params.remarks).trim().slice(0, 500) : undefined,
    uploadedAt: nowIso,
    versionNumber: nextVersion,
    isCurrent: true,
    reKycRequestId: params.reKycRequestId,
    submissionRef: params.submissionRef,
    uploadedByName: params.uploadedByName,
    uploadedByRole: params.uploadedByRole,
    retentionUntil: retentionDate,
  };
}

export function listKycDocSummariesForRetailer(
  retailerId: string,
  includeHistory = false
): KycDocumentSummary[] {
  const sql = includeHistory
    ? `SELECT id, retailer_id, doc_type, original_name, mime_type, size_bytes, status, remarks,
              uploaded_at, reviewed_by_name, reviewed_at, version_number, is_current, replaced_by_id,
              re_kyc_request_id, submission_ref, uploaded_by_name, uploaded_by_role, retention_until
       FROM kyc_documents WHERE retailer_id = ? ORDER BY is_current DESC, uploaded_at DESC`
    : `SELECT id, retailer_id, doc_type, original_name, mime_type, size_bytes, status, remarks,
              uploaded_at, reviewed_by_name, reviewed_at, version_number, is_current, replaced_by_id,
              re_kyc_request_id, submission_ref, uploaded_by_name, uploaded_by_role, retention_until
       FROM kyc_documents WHERE retailer_id = ? AND is_current = 1 ORDER BY uploaded_at DESC`;
  const rows = db.prepare(sql).all(retailerId) as Array<{
    id: string;
    retailer_id: string;
    doc_type: KycDocType;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    status: KycDocumentSummary['status'];
    remarks?: string;
    uploaded_at: string;
    reviewed_by_name?: string;
    reviewed_at?: string;
    version_number?: number;
    is_current?: number;
    replaced_by_id?: string;
    re_kyc_request_id?: string;
    submission_ref?: string;
    uploaded_by_name?: string;
    uploaded_by_role?: string;
    retention_until?: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    retailerId: r.retailer_id,
    docType: r.doc_type,
    originalName: r.original_name,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes || 0),
    status: r.status || 'UPLOADED',
    remarks: r.remarks || undefined,
    uploadedAt: r.uploaded_at,
    reviewedByName: r.reviewed_by_name || undefined,
    reviewedAt: r.reviewed_at || undefined,
    versionNumber: Number(r.version_number || 1),
    isCurrent: r.is_current !== 0,
    replacedById: r.replaced_by_id || undefined,
    reKycRequestId: r.re_kyc_request_id || undefined,
    submissionRef: r.submission_ref || undefined,
    uploadedByName: r.uploaded_by_name || undefined,
    uploadedByRole: r.uploaded_by_role || undefined,
    retentionUntil: r.retention_until || undefined,
  }));
}

export function getDecryptedKycDoc(docId: string): {
  id: string;
  retailerId: string;
  docType: KycDocType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  buffer: Buffer;
} | null {
  const row = db
    .prepare(
      `SELECT id, retailer_id, doc_type, original_name, mime_type, size_bytes, iv, auth_tag, encrypted_blob, status
       FROM kyc_documents WHERE id = ?`
    )
    .get(docId) as
    | {
        id: string;
        retailer_id: string;
        doc_type: KycDocType;
        original_name: string;
        mime_type: string;
        size_bytes: number;
        iv: string;
        auth_tag: string;
        encrypted_blob: Uint8Array | Buffer;
        status: string;
      }
    | undefined;
  if (!row) return null;
  const key = getKycEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(row.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(row.auth_tag, 'hex'));
  const rawCipher = Buffer.isBuffer(row.encrypted_blob)
    ? row.encrypted_blob
    : Buffer.from(row.encrypted_blob);
  const decrypted = Buffer.concat([decipher.update(rawCipher), decipher.final()]);
  return {
    id: row.id,
    retailerId: row.retailer_id,
    docType: row.doc_type,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes || decrypted.length),
    status: row.status,
    buffer: decrypted,
  };
}

export function updateKycDocReviewStatus(
  retailerId: string,
  docType: KycDocType | 'ALL',
  status: KycDocumentSummary['status'],
  reviewerId: string,
  reviewerName: string,
  remarks?: string
): void {
  const nowIso = new Date().toISOString();
  if (docType === 'ALL') {
    db.prepare(
      `UPDATE kyc_documents SET status = ?, remarks = COALESCE(?, remarks), reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?
       WHERE retailer_id = ? AND is_current = 1`
    ).run(status, remarks || null, reviewerId, reviewerName, nowIso, retailerId);
  } else {
    db.prepare(
      `UPDATE kyc_documents SET status = ?, remarks = COALESCE(?, remarks), reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?
       WHERE retailer_id = ? AND doc_type = ? AND is_current = 1`
    ).run(status, remarks || null, reviewerId, reviewerName, nowIso, retailerId, docType);
  }
}

export function updateKycDocByIdStatus(
  docId: string,
  status: KycDocumentSummary['status'],
  reviewerId: string,
  reviewerName: string,
  remarks?: string
): void {
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE kyc_documents SET status = ?, remarks = COALESCE(?, remarks), reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?
     WHERE id = ?`
  ).run(status, remarks || null, reviewerId, reviewerName, nowIso, docId);
}

export function logKycDocumentAccess(params: {
  docId: string;
  retailerId: string;
  accessType: 'VIEW' | 'DOWNLOAD';
  actorId: string;
  actorName: string;
  actorRole: string;
}): void {
  const id = `kycacc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  db.prepare(
    `INSERT INTO kyc_document_access_logs (id, doc_id, retailer_id, access_type, actor_id, actor_name, actor_role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, params.docId, params.retailerId, params.accessType, params.actorId, params.actorName, params.actorRole, new Date().toISOString());
}

export function createShopReKycRequest(params: {
  retailerId: string;
  shopName: string;
  requestedDocs: KycDocType[];
  reason: string;
  instructions?: string;
  deadline?: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  actorId: string;
  actorName: string;
  actorRole: User['role'];
}) {
  const id = `rekyc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO shop_rekyc_requests (
      id, retailer_id, shop_name, requested_docs_json, reason, instructions, deadline, priority,
      status, requested_by_id, requested_by_name, requested_by_role, requested_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?, ?, ?)`
  ).run(
    id,
    params.retailerId,
    params.shopName,
    JSON.stringify(params.requestedDocs),
    params.reason,
    params.instructions || null,
    params.deadline || null,
    params.priority,
    params.actorId,
    params.actorName,
    params.actorRole,
    nowIso
  );
  return {
    id,
    retailerId: params.retailerId,
    shopName: params.shopName,
    requestedDocs: params.requestedDocs,
    reason: params.reason,
    instructions: params.instructions,
    deadline: params.deadline,
    priority: params.priority,
    status: 'REQUESTED' as const,
    requestedById: params.actorId,
    requestedByName: params.actorName,
    requestedByRole: params.actorRole,
    requestedAt: nowIso,
  };
}

export function listShopReKycRequests(retailerId?: string) {
  const rows = (
    retailerId
      ? db.prepare(`SELECT * FROM shop_rekyc_requests WHERE retailer_id = ? ORDER BY requested_at DESC`).all(retailerId)
      : db.prepare(`SELECT * FROM shop_rekyc_requests ORDER BY requested_at DESC LIMIT 500`).all()
  ) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    requestedDocs: JSON.parse(String(r.requested_docs_json || '[]')) as KycDocType[],
    reason: String(r.reason || ''),
    instructions: r.instructions ? String(r.instructions) : undefined,
    deadline: r.deadline ? String(r.deadline) : undefined,
    priority: (String(r.priority || 'NORMAL') as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'),
    status: String(r.status || 'REQUESTED') as 'REQUESTED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUIRED',
    requestedById: String(r.requested_by_id),
    requestedByName: String(r.requested_by_name),
    requestedByRole: String(r.requested_by_role) as User['role'],
    requestedAt: String(r.requested_at),
    submissionRef: r.submission_ref ? String(r.submission_ref) : undefined,
    submittedAt: r.submitted_at ? String(r.submitted_at) : undefined,
    submittedDocs: r.submitted_docs_json ? (JSON.parse(String(r.submitted_docs_json)) as KycDocType[]) : undefined,
    shopkeeperRemarks: r.shopkeeper_remarks ? String(r.shopkeeper_remarks) : undefined,
    reviewedById: r.reviewed_by_id ? String(r.reviewed_by_id) : undefined,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : undefined,
    reviewedByRole: r.reviewed_by_role ? (String(r.reviewed_by_role) as User['role']) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    reviewRemarks: r.review_remarks ? String(r.review_remarks) : undefined,
    reviewDecision: r.review_decision ? String(r.review_decision) : undefined,
  }));
}

export function markShopReKycSubmitted(params: {
  requestId: string;
  submissionRef: string;
  submittedDocs: KycDocType[];
  shopkeeperRemarks?: string;
}): void {
  db.prepare(
    `UPDATE shop_rekyc_requests
     SET status = 'SUBMITTED', submission_ref = ?, submitted_at = ?, submitted_docs_json = ?, shopkeeper_remarks = ?
     WHERE id = ?`
  ).run(
    params.submissionRef,
    new Date().toISOString(),
    JSON.stringify(params.submittedDocs),
    params.shopkeeperRemarks || null,
    params.requestId
  );
}

export function reviewShopReKycRequest(params: {
  requestId: string;
  status: 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUIRED';
  decision: string;
  remarks?: string;
  actorId: string;
  actorName: string;
  actorRole: User['role'];
}): void {
  db.prepare(
    `UPDATE shop_rekyc_requests
     SET status = ?, review_decision = ?, review_remarks = ?, reviewed_by_id = ?, reviewed_by_name = ?, reviewed_by_role = ?, reviewed_at = ?
     WHERE id = ?`
  ).run(
    params.status,
    params.decision,
    params.remarks || null,
    params.actorId,
    params.actorName,
    params.actorRole,
    new Date().toISOString(),
    params.requestId
  );
}

export function recordShopChangeHistory(entry: {
  retailerId: string;
  shopName: string;
  category: 'PROFILE_EDIT' | 'GST_EDIT' | 'USER_ID_CHANGE' | 'ACCOUNT_STATUS' | 'KYC_RESTRICTION' | 'ASSIGNMENT';
  fieldName: string;
  fieldLabel: string;
  oldValue: string;
  newValue: string;
  reason?: string;
  verificationTriggered?: boolean;
  actorId: string;
  actorName: string;
  actorRole: string;
}) {
  const id = `sch-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO shop_change_history (
      id, retailer_id, shop_name, category, field_name, field_label, old_value, new_value,
      reason, verification_triggered, actor_id, actor_name, actor_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.retailerId,
    entry.shopName,
    entry.category,
    entry.fieldName,
    entry.fieldLabel,
    entry.oldValue,
    entry.newValue,
    entry.reason || null,
    entry.verificationTriggered ? 1 : 0,
    entry.actorId,
    entry.actorName,
    entry.actorRole,
    createdAt
  );
  return { ...entry, id, createdAt };
}

export function listShopChangeHistory(retailerId: string) {
  const rows = db
    .prepare(`SELECT * FROM shop_change_history WHERE retailer_id = ? ORDER BY created_at DESC LIMIT 300`)
    .all(retailerId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    retailerId: String(r.retailer_id),
    shopName: String(r.shop_name),
    category: String(r.category) as 'PROFILE_EDIT' | 'GST_EDIT' | 'USER_ID_CHANGE' | 'ACCOUNT_STATUS' | 'KYC_RESTRICTION' | 'ASSIGNMENT',
    fieldName: String(r.field_name),
    fieldLabel: String(r.field_label),
    oldValue: String(r.old_value ?? ''),
    newValue: String(r.new_value ?? ''),
    reason: r.reason ? String(r.reason) : undefined,
    verificationTriggered: Number(r.verification_triggered || 0) === 1,
    actorId: String(r.actor_id),
    actorName: String(r.actor_name),
    actorRole: String(r.actor_role) as User['role'],
    createdAt: String(r.created_at),
  }));
}

export function recordShopAccountActivity(entry: {
  retailerId: string;
  eventType:
    | 'REGISTRATION'
    | 'INITIAL_KYC_SUBMISSION'
    | 'INITIAL_APPROVAL'
    | 'SHOP_REJECTED'
    | 'SHOP_HELD'
    | 'RE_KYC_REQUEST'
    | 'RE_KYC_SUBMISSION'
    | 'DOC_REPLACEMENT'
    | 'KYC_APPROVAL'
    | 'KYC_REJECTION'
    | 'PROFILE_EDIT'
    | 'USER_ID_CHANGE'
    | 'ACCOUNT_STATUS_CHANGE'
    | 'KYC_RESTRICTION_CHANGE';
  actionLabel: string;
  previousValue?: string;
  newValue?: string;
  remarks?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
}) {
  const id = `sact-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO shop_account_activity (
      id, retailer_id, event_type, action_label, previous_value, new_value, remarks,
      actor_id, actor_name, actor_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.retailerId,
    entry.eventType,
    entry.actionLabel,
    entry.previousValue || null,
    entry.newValue || null,
    entry.remarks || null,
    entry.actorId,
    entry.actorName,
    entry.actorRole,
    createdAt
  );
  return { ...entry, id, createdAt };
}

export function listShopAccountActivity(retailerId: string) {
  const rows = db
    .prepare(`SELECT * FROM shop_account_activity WHERE retailer_id = ? ORDER BY created_at DESC LIMIT 300`)
    .all(retailerId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    retailerId: String(r.retailer_id),
    eventType: String(r.event_type),
    actionLabel: String(r.action_label),
    previousValue: r.previous_value ? String(r.previous_value) : undefined,
    newValue: r.new_value ? String(r.new_value) : undefined,
    remarks: r.remarks ? String(r.remarks) : undefined,
    actorId: String(r.actor_id),
    actorName: String(r.actor_name),
    actorRole: String(r.actor_role),
    createdAt: String(r.created_at),
  }));
}

// ============================================================================
// ATOMIC SEQUENTIAL RECEIPT NUMBERS (MI/RCPT/YYYY-YY/XXXXXX & MI/SC/YYYY-YY/XXXXXX)
// ============================================================================

let txDepth = 0;

export function withDbTransaction<T>(fn: () => T): T {
  const isOuter = txDepth === 0;
  const spName = `sp_erp_${txDepth}`;
  if (isOuter) {
    db.exec('BEGIN IMMEDIATE');
  } else {
    db.exec(`SAVEPOINT ${spName}`);
  }
  txDepth += 1;
  try {
    const result = fn();
    txDepth -= 1;
    if (isOuter) {
      db.exec('COMMIT');
    } else {
      db.exec(`RELEASE SAVEPOINT ${spName}`);
    }
    return result;
  } catch (err) {
    txDepth -= 1;
    try {
      if (isOuter) {
        db.exec('ROLLBACK');
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${spName}`);
        db.exec(`RELEASE SAVEPOINT ${spName}`);
      }
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

export function getIndianFinancialYearLabel(date: Date = new Date()): string {
  const month = date.getMonth(); // 0-indexed: Apr is 3
  const year = date.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

export function getShortFinancialYearCode(date: Date = new Date()): string {
  const month = date.getMonth();
  const year = date.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  return `${String(startYear % 100).padStart(2, '0')}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export interface FinancialYearPolicyRow {
  activeFinancialYear: string;
  fullLabel: string;
  startMonth: number;
  autoRolloverOnApril1: boolean;
  preservePreviousFyHistory: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export function getFinancialYearPolicy(): FinancialYearPolicyRow {
  const defaultShort = getShortFinancialYearCode();
  const defaultFull = getIndianFinancialYearLabel();
  const row = db
    .prepare('SELECT payload_json, updated_by, updated_at FROM business_config_settings WHERE config_key = ?')
    .get('financial_year_policy') as { payload_json: string; updated_by?: string; updated_at?: string } | undefined;
  if (!row) {
    return {
      activeFinancialYear: defaultShort,
      fullLabel: defaultFull,
      startMonth: 4,
      autoRolloverOnApril1: true,
      preservePreviousFyHistory: true,
    };
  }
  try {
    const parsed = JSON.parse(row.payload_json) as Partial<FinancialYearPolicyRow>;
    const shortFy = String(parsed.activeFinancialYear || defaultShort).trim() || defaultShort;
    const autoRollover = parsed.autoRolloverOnApril1 !== false;
    // If auto-rollover is enabled and current system FY is strictly newer than stored FY, roll over naturally
    const effectiveShort = autoRollover && defaultShort > shortFy ? defaultShort : shortFy;
    const fullLabel =
      effectiveShort === defaultShort
        ? defaultFull
        : parsed.fullLabel || (effectiveShort.includes('-') ? `20${effectiveShort}` : effectiveShort);
    return {
      activeFinancialYear: effectiveShort,
      fullLabel,
      startMonth: Number(parsed.startMonth || 4),
      autoRolloverOnApril1: autoRollover,
      preservePreviousFyHistory: parsed.preservePreviousFyHistory !== false,
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    };
  } catch {
    return {
      activeFinancialYear: defaultShort,
      fullLabel: defaultFull,
      startMonth: 4,
      autoRolloverOnApril1: true,
      preservePreviousFyHistory: true,
    };
  }
}

export function saveFinancialYearPolicy(
  input: Partial<FinancialYearPolicyRow>,
  actor: { id: string; name: string; role: string }
): { policy: FinancialYearPolicyRow; archivedSeriesCount: number } {
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    ensureDefaultNumberingSeries();
    const prev = getFinancialYearPolicy();
    const rawFy = String(input.activeFinancialYear || prev.activeFinancialYear).trim();
    if (!/^\d{2}-\d{2}$/.test(rawFy) && !/^\d{4}-\d{2}$/.test(rawFy)) {
      throw new Error('Financial Year must be formatted like 26-27 or 2026-27.');
    }
    const shortFy = rawFy.length === 7 ? `${rawFy.slice(2, 4)}-${rawFy.slice(5, 7)}` : rawFy;
    const fullLabel = rawFy.length === 7 ? rawFy : `20${shortFy}`;

    const nextPolicy: FinancialYearPolicyRow = {
      activeFinancialYear: shortFy,
      fullLabel,
      startMonth: Math.max(1, Math.min(12, Number(input.startMonth ?? prev.startMonth ?? 4))),
      autoRolloverOnApril1: input.autoRolloverOnApril1 ?? prev.autoRolloverOnApril1,
      preservePreviousFyHistory: input.preservePreviousFyHistory ?? true,
      updatedAt: nowIso,
      updatedBy: actor.name,
    };

    db.prepare(
      `INSERT INTO business_config_settings (config_key, payload_json, updated_by, updated_at)
       VALUES ('financial_year_policy', ?, ?, ?)
       ON CONFLICT(config_key) DO UPDATE SET payload_json = excluded.payload_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    ).run(JSON.stringify(nextPolicy), actor.name, nowIso);

    let archivedSeriesCount = 0;
    if (shortFy !== prev.activeFinancialYear) {
      const allSeries = db.prepare('SELECT * FROM numbering_series_config').all() as Array<Record<string, unknown>>;
      for (const s of allSeries) {
        const rawPrevFy = String(s.financial_year || '').trim() || prev.activeFinancialYear;
        const mapped = mapSeriesRow(s);
        if (mapped.resetFrequency === 'FINANCIAL_YEAR') {
          const prevFy = rawPrevFy;
          // Preserve old FY snapshot in archive table
          const archId = `fyarch-${mapped.seriesKey}-${prevFy}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const lastFormatted =
            mapped.currentNumber > 0
              ? formatSeriesNumber(
                  {
                    prefix: mapped.prefix,
                    financialYear: prevFy,
                    separator: mapped.separator,
                    suffix: mapped.suffix,
                    paddingDigits: mapped.paddingDigits,
                    yearFormat: mapped.yearFormat,
                  },
                  mapped.currentNumber
                )
              : null;
          db.prepare(
            `INSERT INTO financial_year_series_archive
             (id, series_key, financial_year, prefix, separator, last_issued_number, last_formatted_number, archived_at, archived_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            archId,
            mapped.seriesKey,
            prevFy,
            mapped.prefix,
            mapped.separator || '/',
            mapped.currentNumber,
            lastFormatted,
            nowIso,
            actor.name
          );
          // Check if target FY already had issued numbers in archive or issued_document_numbers so we never collide
          const existingIssued = db
            .prepare('SELECT COUNT(*) as cnt FROM issued_document_numbers WHERE series_key = ? AND financial_year = ?')
            .get(mapped.seriesKey, shortFy) as { cnt: number };
          const prevArchiveForTarget = db
            .prepare(
              'SELECT MAX(last_issued_number) as mx FROM financial_year_series_archive WHERE series_key = ? AND financial_year = ?'
            )
            .get(mapped.seriesKey, shortFy) as { mx: number | null };
          const restoredCurrent = Math.max(Number(existingIssued?.cnt || 0), Number(prevArchiveForTarget?.mx || 0));

          db.prepare(
            `UPDATE numbering_series_config
             SET financial_year = ?, current_number = ?, last_reset_period = ?, updated_at = ?, updated_by = ?
             WHERE series_key = ?`
          ).run(shortFy, restoredCurrent, `FY:${shortFy}`, nowIso, actor.name, mapped.seriesKey);
          archivedSeriesCount += 1;
        }
      }
    }

    return { policy: nextPolicy, archivedSeriesCount };
  });
}

export function listFinancialYearArchive(limit = 100): Array<{
  id: string;
  seriesKey: string;
  financialYear: string;
  prefix: string;
  separator: string;
  lastIssuedNumber: number;
  lastFormattedNumber?: string;
  archivedAt: string;
  archivedBy: string;
}> {
  const rows = db
    .prepare('SELECT * FROM financial_year_series_archive ORDER BY archived_at DESC LIMIT ?')
    .all(Math.max(1, Math.min(500, limit))) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    seriesKey: String(r.series_key),
    financialYear: String(r.financial_year),
    prefix: String(r.prefix),
    separator: String(r.separator || '/'),
    lastIssuedNumber: Number(r.last_issued_number || 0),
    lastFormattedNumber: r.last_formatted_number ? String(r.last_formatted_number) : undefined,
    archivedAt: String(r.archived_at),
    archivedBy: String(r.archived_by || 'SYSTEM'),
  }));
}

export interface NumberingSeriesRow {
  seriesKey: string;
  label: string;
  prefix: string;
  financialYear: string;
  separator: string;
  suffix: string;
  startNumber: number;
  currentNumber: number;
  nextNumber: number;
  paddingDigits: number;
  yearFormat: 'FY' | 'CY' | 'NONE';
  resetFrequency: 'NEVER' | 'FINANCIAL_YEAR' | 'CALENDAR_YEAR' | 'MONTHLY';
  lastResetPeriod: string;
  busyControlled: boolean;
  isActive: boolean;
  updatedAt: string;
  updatedBy?: string;
  nextPreview: string;
}

function getSeriesPeriodKey(resetFrequency: string, date: Date = new Date(), customFy?: string): string {
  if (resetFrequency === 'FINANCIAL_YEAR') {
    const fy = customFy || getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode(date);
    return `FY:${fy}`;
  }
  if (resetFrequency === 'CALENDAR_YEAR') return `CY:${date.getFullYear()}`;
  if (resetFrequency === 'MONTHLY') {
    return `M:${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }
  return 'NEVER';
}

export function formatSeriesNumber(
  cfg: {
    prefix: string;
    financialYear?: string;
    separator?: string;
    suffix?: string;
    paddingDigits: number;
    yearFormat: 'FY' | 'CY' | 'NONE';
  },
  seqNum: number,
  date: Date = new Date()
): string {
  const cleanPrefix = String(cfg.prefix || '').trim().replace(/[/\-]+$/, '');
  const sep = cfg.separator !== undefined && cfg.separator !== null && String(cfg.separator).length > 0 ? String(cfg.separator) : '/';
  const pad = Math.min(10, Math.max(0, Math.floor(Number(cfg.paddingDigits ?? 0))));
  const rawSeq = String(Math.max(1, Math.floor(seqNum)));
  const numPart = pad > 1 ? rawSeq.padStart(pad, '0') : rawSeq;
  const cleanSuffix = String(cfg.suffix || '').trim();

  let head = cleanPrefix;
  if (cfg.yearFormat === 'FY') {
    const fyCode = String(cfg.financialYear || '').trim() || getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode(date);
    head = head ? `${head}-${fyCode}` : fyCode;
  } else if (cfg.yearFormat === 'CY') {
    const cyCode = String(date.getFullYear());
    head = head ? `${head}-${cyCode}` : cyCode;
  }

  let out = head ? `${head}${sep}${numPart}` : numPart;
  if (cleanSuffix) {
    out = `${out}${cleanSuffix}`;
  }
  return out;
}

export function ensureDefaultNumberingSeries(): void {
  const nowIso = new Date().toISOString();
  const activeFy = getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode();
  const fyPeriod = `FY:${activeFy}`;

  // Upgrade unmodified legacy SYSTEM default series (when zero docs issued) to Monika Industries standard pattern MI-SO-26-27/1 & MI-RN-26-27/1
  const legacyMigrations: Array<[string, string, string, string]> = [
    ['SALES_ORDER', 'MI/SO', 'MI-SO', 'Sales Order Number'],
    ['PAYMENT_RECEIPT', 'MI/RC', 'MI-RN', 'Receipt Number'],
    ['CASH_RECEIPT', 'MI/CR', 'MI-CR', 'Payment Receipt Number'],
    ['SALESMAN_COLLECTION', 'MI/SC', 'MI-SC', 'Salesman Collection Receipt'],
    ['CREDIT_NOTE', 'MI/CRN', 'MI-CN', 'Credit Note Reference (ERP Operational)'],
  ];
  for (const [key, oldPrefix, newPrefix, newLabel] of legacyMigrations) {
    db.prepare(
      `UPDATE numbering_series_config
       SET prefix = ?, label = ?, financial_year = ?, separator = '/', padding_digits = 0, last_reset_period = ?,
           busy_controlled = CASE WHEN series_key = 'CREDIT_NOTE' THEN 1 ELSE busy_controlled END
       WHERE series_key = ? AND prefix = ? AND updated_by = 'SYSTEM'`
    ).run(newPrefix, newLabel, activeFy, fyPeriod, key, oldPrefix);
  }
  // Ensure every existing series row has financial_year & separator populated
  db.prepare(
    `UPDATE numbering_series_config
     SET financial_year = CASE WHEN financial_year IS NULL OR TRIM(financial_year) = '' THEN ? ELSE financial_year END,
         separator = CASE WHEN separator IS NULL OR TRIM(separator) = '' THEN '/' ELSE separator END`
  ).run(activeFy);

  const defaults: Array<[string, string, string, string, string, string, number, number, number, string, string, string, number]> = [
    ['SALES_ORDER', 'Sales Order Number', 'MI-SO', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['PAYMENT_RECEIPT', 'Receipt Number', 'MI-RN', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['PURCHASE_ORDER', 'Purchase Order Number', 'MI-PO', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['SALES_INVOICE_REF', 'Sales Invoice Reference (ERP Ref / BUSY Controlled)', 'MI-INV', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 1],
    ['CASH_RECEIPT', 'Payment Receipt Number (Cash / Direct)', 'MI-CR', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['DELIVERY_CHALLAN', 'Delivery Challan Number', 'MI-DC', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['RETURN_NUMBER', 'Return Number', 'MI-RT', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['EXPENSE_VOUCHER', 'Expense Voucher Number', 'MI-EX', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
    ['CREDIT_NOTE', 'Credit Note Reference (ERP Ref / BUSY Controlled)', 'MI-CN', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 1],
    ['SALESMAN_COLLECTION', 'Salesman Collection Receipt Number', 'MI-SC', activeFy, '/', '', 1, 0, 0, 'FY', 'FINANCIAL_YEAR', fyPeriod, 0],
  ];
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO numbering_series_config
     (series_key, label, prefix, financial_year, separator, suffix, start_number, current_number, padding_digits, year_format, reset_frequency, last_reset_period, busy_controlled, is_active, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'SYSTEM')`
  );
  for (const row of defaults) {
    stmt.run(...row, nowIso);
  }
}

function mapSeriesRow(raw: Record<string, unknown>): NumberingSeriesRow {
  const yearFormat = (raw.year_format === 'CY' || raw.year_format === 'NONE' ? raw.year_format : 'FY') as 'FY' | 'CY' | 'NONE';
  const rawReset = String(raw.reset_frequency || 'FINANCIAL_YEAR');
  const resetFrequency = (rawReset === 'NEVER' || rawReset === 'CALENDAR_YEAR' || rawReset === 'MONTHLY'
    ? rawReset
    : 'FINANCIAL_YEAR') as 'NEVER' | 'FINANCIAL_YEAR' | 'CALENDAR_YEAR' | 'MONTHLY';
  const activeFy = getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode();
  const financialYear = String(raw.financial_year || '').trim() || activeFy;
  const separator = raw.separator !== undefined && raw.separator !== null && String(raw.separator).length > 0 ? String(raw.separator) : '/';
  const startNumber = Math.max(1, Number(raw.start_number || 1));
  const currentNumber = Math.max(0, Number(raw.current_number || 0));
  const paddingDigits = Math.min(10, Math.max(0, Number(raw.padding_digits ?? 0)));
  const lastResetPeriod = String(raw.last_reset_period || '');
  const nowPeriod = getSeriesPeriodKey(resetFrequency, new Date(), financialYear);
  const needsReset = resetFrequency !== 'NEVER' && lastResetPeriod !== '' && lastResetPeriod !== nowPeriod;
  const nextNumber = needsReset ? startNumber : Math.max(startNumber, currentNumber + 1);
  return {
    seriesKey: String(raw.series_key),
    label: String(raw.label || raw.series_key),
    prefix: String(raw.prefix || ''),
    financialYear,
    separator,
    suffix: String(raw.suffix || ''),
    startNumber,
    currentNumber,
    nextNumber,
    paddingDigits,
    yearFormat,
    resetFrequency,
    lastResetPeriod,
    busyControlled: Number(raw.busy_controlled || 0) === 1,
    isActive: Number(raw.is_active) !== 0,
    updatedAt: String(raw.updated_at || ''),
    updatedBy: raw.updated_by ? String(raw.updated_by) : undefined,
    nextPreview: formatSeriesNumber(
      { prefix: String(raw.prefix || ''), financialYear, separator, suffix: String(raw.suffix || ''), paddingDigits, yearFormat },
      nextNumber
    ),
  };
}

export function listNumberingSeriesConfigs(): NumberingSeriesRow[] {
  ensureDefaultNumberingSeries();
  const rows = db.prepare('SELECT * FROM numbering_series_config ORDER BY series_key ASC').all() as Array<Record<string, unknown>>;
  return rows.map(mapSeriesRow);
}

export function listNumberingAuditHistory(limit = 100): Array<{
  id: string;
  seriesKey: string;
  action: string;
  oldValue: unknown;
  newValue: unknown;
  changeReason?: string;
  changedById: string;
  changedByName: string;
  changedByRole: string;
  changedAt: string;
}> {
  const rows = db
    .prepare('SELECT * FROM numbering_audit_history ORDER BY changed_at DESC LIMIT ?')
    .all(Math.max(1, Math.min(500, limit))) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    seriesKey: String(r.series_key),
    action: String(r.action),
    oldValue: r.old_value_json ? JSON.parse(String(r.old_value_json)) : null,
    newValue: r.new_value_json ? JSON.parse(String(r.new_value_json)) : null,
    changeReason: r.change_reason ? String(r.change_reason) : undefined,
    changedById: String(r.changed_by_id),
    changedByName: String(r.changed_by_name),
    changedByRole: String(r.changed_by_role),
    changedAt: String(r.changed_at),
  }));
}

export function createCustomNumberingSeries(
  input: {
    seriesKey: string;
    label: string;
    prefix: string;
    financialYear?: string;
    separator?: string;
    suffix?: string;
    startNumber?: number;
    paddingDigits?: number;
    yearFormat?: 'FY' | 'CY' | 'NONE';
    resetFrequency?: 'NEVER' | 'FINANCIAL_YEAR' | 'CALENDAR_YEAR' | 'MONTHLY';
    busyControlled?: boolean;
    isActive?: boolean;
    changeReason?: string;
  },
  actor: { id: string; name: string; role: string }
): NumberingSeriesRow {
  ensureDefaultNumberingSeries();
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const cleanKey = String(input.seriesKey || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .slice(0, 40);
    if (!cleanKey || cleanKey.length < 3) {
      throw new Error('Document Type Key must be at least 3 alphanumeric characters.');
    }
    const exists = db.prepare('SELECT series_key FROM numbering_series_config WHERE series_key = ?').get(cleanKey);
    if (exists) {
      throw new Error(`Document series "${cleanKey}" already exists.`);
    }
    const prefix = String(input.prefix || '').trim().toUpperCase().slice(0, 24);
    if (!prefix) throw new Error('Prefix is required.');
    const label = String(input.label || cleanKey).trim().slice(0, 90);
    const activeFy = String(input.financialYear || getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode()).trim();
    const separator = input.separator && String(input.separator).length <= 4 ? String(input.separator) : '/';
    const suffix = String(input.suffix || '').trim().toUpperCase().slice(0, 16);
    const startNumber = Math.max(1, Math.floor(Number(input.startNumber || 1)));
    const paddingDigits = Math.min(8, Math.max(0, Math.floor(Number(input.paddingDigits || 0))));
    const yearFormat = input.yearFormat === 'CY' || input.yearFormat === 'NONE' ? input.yearFormat : 'FY';
    const resetFrequency =
      input.resetFrequency === 'NEVER' || input.resetFrequency === 'CALENDAR_YEAR' || input.resetFrequency === 'MONTHLY'
        ? input.resetFrequency
        : 'FINANCIAL_YEAR';
    const isActive = input.isActive !== false;
    const resetPeriod = getSeriesPeriodKey(resetFrequency, new Date(), activeFy);

    const dup = db
      .prepare('SELECT series_key FROM numbering_series_config WHERE UPPER(prefix) = UPPER(?) AND UPPER(suffix) = UPPER(?) AND is_active = 1')
      .get(prefix, suffix) as { series_key: string } | undefined;
    if (isActive && dup) {
      throw new Error(`Prefix "${prefix}" is already used by active series ${dup.series_key}.`);
    }

    db.prepare(
      `INSERT INTO numbering_series_config
       (series_key, label, prefix, financial_year, separator, suffix, start_number, current_number, padding_digits, year_format, reset_frequency, last_reset_period, busy_controlled, is_active, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      cleanKey,
      label,
      prefix,
      activeFy,
      separator,
      suffix,
      startNumber,
      paddingDigits,
      yearFormat,
      resetFrequency,
      resetPeriod,
      input.busyControlled ? 1 : 0,
      isActive ? 1 : 0,
      nowIso,
      actor.name
    );

    const createdRaw = db.prepare('SELECT * FROM numbering_series_config WHERE series_key = ?').get(cleanKey) as Record<string, unknown>;
    const mapped = mapSeriesRow(createdRaw);
    db.prepare(
      `INSERT INTO numbering_audit_history
       (id, series_key, action, old_value_json, new_value_json, change_reason, changed_by_id, changed_by_name, changed_by_role, changed_at)
       VALUES (?, ?, 'SERIES_CREATED', NULL, ?, ?, ?, ?, ?, ?)`
    ).run(
      `numaud-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      cleanKey,
      JSON.stringify(mapped),
      String(input.changeReason || 'Created custom document series'),
      actor.id,
      actor.name,
      actor.role,
      nowIso
    );
    return mapped;
  });
}

export function updateNumberingSeriesConfig(
  seriesKey: string,
  patch: {
    label?: string;
    prefix?: string;
    financialYear?: string;
    separator?: string;
    suffix?: string;
    startNumber?: number;
    currentNumber?: number;
    nextNumber?: number;
    paddingDigits?: number;
    yearFormat?: 'FY' | 'CY' | 'NONE';
    resetFrequency?: 'NEVER' | 'FINANCIAL_YEAR' | 'CALENDAR_YEAR' | 'MONTHLY';
    busyControlled?: boolean;
    isActive?: boolean;
    changeReason?: string;
  },
  actor: { id: string; name: string; role: string }
): NumberingSeriesRow {
  ensureDefaultNumberingSeries();
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const existingRaw = db
      .prepare('SELECT * FROM numbering_series_config WHERE series_key = ?')
      .get(seriesKey) as Record<string, unknown> | undefined;
    if (!existingRaw) {
      throw new Error(`Unknown numbering series: ${seriesKey}`);
    }
    const oldMapped = mapSeriesRow(existingRaw);
    const nextPrefix = patch.prefix !== undefined ? String(patch.prefix).trim().toUpperCase().slice(0, 24) : oldMapped.prefix;
    if (!nextPrefix) throw new Error('Series prefix cannot be empty.');
    const nextFy = patch.financialYear !== undefined ? String(patch.financialYear).trim().slice(0, 12) : oldMapped.financialYear;
    const nextSeparator =
      patch.separator !== undefined && String(patch.separator).length > 0 && String(patch.separator).length <= 4
        ? String(patch.separator)
        : oldMapped.separator || '/';
    const nextSuffix = patch.suffix !== undefined ? String(patch.suffix).trim().toUpperCase().slice(0, 16) : oldMapped.suffix;
    const nextLabel = patch.label !== undefined ? String(patch.label).trim().slice(0, 90) : oldMapped.label;
    const nextStart = patch.startNumber !== undefined ? Math.max(1, Math.floor(Number(patch.startNumber))) : oldMapped.startNumber;
    let nextCurrent =
      patch.currentNumber !== undefined ? Math.max(0, Math.floor(Number(patch.currentNumber))) : oldMapped.currentNumber;
    if (patch.nextNumber !== undefined && Number.isFinite(Number(patch.nextNumber))) {
      nextCurrent = Math.max(0, Math.floor(Number(patch.nextNumber)) - 1);
    }
    const nextPadding =
      patch.paddingDigits !== undefined ? Math.min(8, Math.max(0, Math.floor(Number(patch.paddingDigits)))) : oldMapped.paddingDigits;
    const nextYearFmt = patch.yearFormat || oldMapped.yearFormat;
    const nextResetFreq = patch.resetFrequency || oldMapped.resetFrequency;
    const nextBusyCtrl = patch.busyControlled !== undefined ? Boolean(patch.busyControlled) : oldMapped.busyControlled;
    const nextActive = patch.isActive !== undefined ? Boolean(patch.isActive) : oldMapped.isActive;
    const nextResetPeriod = getSeriesPeriodKey(nextResetFreq, new Date(), nextFy);

    // Ensure no two active series share the identical prefix+suffix combination
    const dup = db
      .prepare('SELECT series_key FROM numbering_series_config WHERE series_key != ? AND UPPER(prefix) = UPPER(?) AND UPPER(suffix) = UPPER(?) AND is_active = 1')
      .get(seriesKey, nextPrefix, nextSuffix) as { series_key: string } | undefined;
    if (nextActive && dup) {
      throw new Error(`Prefix "${nextPrefix}" is already used by active series ${dup.series_key}.`);
    }

    db.prepare(
      `UPDATE numbering_series_config
       SET label = ?, prefix = ?, financial_year = ?, separator = ?, suffix = ?, start_number = ?, current_number = ?, padding_digits = ?,
           year_format = ?, reset_frequency = ?, last_reset_period = ?, busy_controlled = ?, is_active = ?, updated_at = ?, updated_by = ?
       WHERE series_key = ?`
    ).run(
      nextLabel,
      nextPrefix,
      nextFy,
      nextSeparator,
      nextSuffix,
      nextStart,
      nextCurrent,
      nextPadding,
      nextYearFmt,
      nextResetFreq,
      nextResetPeriod,
      nextBusyCtrl ? 1 : 0,
      nextActive ? 1 : 0,
      nowIso,
      actor.name,
      seriesKey
    );

    const updatedRaw = db.prepare('SELECT * FROM numbering_series_config WHERE series_key = ?').get(seriesKey) as Record<string, unknown>;
    const newMapped = mapSeriesRow(updatedRaw);
    const auditId = `numaud-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    db.prepare(
      `INSERT INTO numbering_audit_history
       (id, series_key, action, old_value_json, new_value_json, change_reason, changed_by_id, changed_by_name, changed_by_role, changed_at)
       VALUES (?, ?, 'CONFIG_UPDATED', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      auditId,
      seriesKey,
      JSON.stringify(oldMapped),
      JSON.stringify(newMapped),
      String(patch.changeReason || 'Updated document number series'),
      actor.id,
      actor.name,
      actor.role,
      nowIso
    );
    return newMapped;
  });
}

export function generateNextSeriesNumber(
  seriesKey:
    | 'SALES_ORDER'
    | 'PAYMENT_RECEIPT'
    | 'PURCHASE_ORDER'
    | 'SALES_INVOICE_REF'
    | 'CASH_RECEIPT'
    | 'DELIVERY_CHALLAN'
    | 'RETURN_NUMBER'
    | 'EXPENSE_VOUCHER'
    | 'SALESMAN_COLLECTION'
    | 'CREDIT_NOTE'
    | string,
  fallbackPrefix?: string
): string {
  ensureDefaultNumberingSeries();
  const now = new Date();
  const nowIso = now.toISOString();
  const activePolicyFy = getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode(now);

  return withDbTransaction(() => {
    const raw = db
      .prepare('SELECT * FROM numbering_series_config WHERE series_key = ?')
      .get(seriesKey) as Record<string, unknown> | undefined;
    if (!raw || Number(raw.is_active) === 0) {
      // Fallback to monotonic receipt_sequences when series is inactive or unconfigured, still enforced unique
      const pref = fallbackPrefix || (seriesKey === 'SALES_ORDER' ? 'MI-SO' : 'MI-RN');
      const seqKey = `FALLBACK:${pref}:${activePolicyFy}`;
      const r = db.prepare('SELECT last_number FROM receipt_sequences WHERE seq_key = ?').get(seqKey) as { last_number: number } | undefined;
      let nextNum = (r?.last_number || 0) + 1;
      let candidate = `${pref}-${activePolicyFy}/${nextNum}`;
      while (db.prepare('SELECT 1 FROM issued_document_numbers WHERE doc_number = ?').get(candidate)) {
        nextNum += 1;
        candidate = `${pref}-${activePolicyFy}/${nextNum}`;
      }
      db.prepare(
        `INSERT INTO receipt_sequences (seq_key, financial_year, last_number, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(seq_key) DO UPDATE SET last_number = excluded.last_number, updated_at = excluded.updated_at`
      ).run(seqKey, activePolicyFy, nextNum, nowIso);
      db.prepare(
        `INSERT INTO issued_document_numbers (doc_number, series_key, financial_year, entity_type, issued_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(candidate, seriesKey, activePolicyFy, seriesKey, nowIso);
      return candidate;
    }

    const mapped = mapSeriesRow(raw);
    const effectiveFy = mapped.financialYear || activePolicyFy;
    const nowPeriod = getSeriesPeriodKey(mapped.resetFrequency, now, effectiveFy);
    const needsReset = mapped.resetFrequency !== 'NEVER' && mapped.lastResetPeriod !== '' && mapped.lastResetPeriod !== nowPeriod;
    let nextNum = needsReset ? mapped.startNumber : Math.max(mapped.startNumber, mapped.currentNumber + 1);

    // Guarantee absolute uniqueness and zero reuse (even if previous doc was cancelled or FY changed)
    let formatted = formatSeriesNumber(
      {
        prefix: mapped.prefix,
        financialYear: effectiveFy,
        separator: mapped.separator,
        suffix: mapped.suffix,
        paddingDigits: mapped.paddingDigits,
        yearFormat: mapped.yearFormat,
      },
      nextNum,
      now
    );

    const checkIssuedStmt = db.prepare('SELECT 1 FROM issued_document_numbers WHERE doc_number = ?');
    let safetyGuards = 0;
    while (checkIssuedStmt.get(formatted) && safetyGuards < 5000) {
      nextNum += 1;
      safetyGuards += 1;
      formatted = formatSeriesNumber(
        {
          prefix: mapped.prefix,
          financialYear: effectiveFy,
          separator: mapped.separator,
          suffix: mapped.suffix,
          paddingDigits: mapped.paddingDigits,
          yearFormat: mapped.yearFormat,
        },
        nextNum,
        now
      );
    }

    db.prepare(
      `UPDATE numbering_series_config
       SET current_number = ?, last_reset_period = ?, updated_at = ?
       WHERE series_key = ?`
    ).run(nextNum, nowPeriod, nowIso, seriesKey);

    db.prepare(
      `INSERT INTO issued_document_numbers (doc_number, series_key, financial_year, entity_type, issued_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(formatted, seriesKey, effectiveFy, seriesKey, nowIso);

    return formatted;
  });
}

export function nextFinancialYearReceiptNumber(
  prefix: 'MI/RCPT' | 'MI/SC' | 'MI/RPT' | 'MI/SI' | 'MI/DB' | 'MI/OC' | 'MI/HO' | 'MI/DLR' | 'MI/CRN' | 'MI/CR' | 'MI/PO' | 'MI/DC' | 'MI/RT' | 'MI/EX' = 'MI/RCPT'
): string {
  const seriesMap: Record<string, string> = {
    'MI/RCPT': 'PAYMENT_RECEIPT',
    'MI/CR': 'CASH_RECEIPT',
    'MI/SC': 'SALESMAN_COLLECTION',
    'MI/CRN': 'CREDIT_NOTE',
    'MI/PO': 'PURCHASE_ORDER',
    'MI/DC': 'DELIVERY_CHALLAN',
    'MI/RT': 'RETURN_NUMBER',
    'MI/EX': 'EXPENSE_VOUCHER',
  };
  if (seriesMap[prefix]) {
    try {
      ensureDefaultNumberingSeries();
      const row = db
        .prepare('SELECT is_active FROM numbering_series_config WHERE series_key = ?')
        .get(seriesMap[prefix]) as { is_active: number } | undefined;
      if (row && Number(row.is_active) === 1) {
        return generateNextSeriesNumber(seriesMap[prefix], prefix);
      }
    } catch {
      // fall through to legacy sequence
    }
  }
  const fy = getFinancialYearPolicy().activeFinancialYear || getShortFinancialYearCode();
  const seqKey = `${prefix}:${fy}`;
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const row = db
      .prepare('SELECT last_number FROM receipt_sequences WHERE seq_key = ?')
      .get(seqKey) as { last_number: number } | undefined;
    let nextNum = (row?.last_number || 0) + 1;
    let candidate = `${prefix}/${fy}/${String(nextNum).padStart(6, '0')}`;
    while (db.prepare('SELECT 1 FROM issued_document_numbers WHERE doc_number = ?').get(candidate)) {
      nextNum += 1;
      candidate = `${prefix}/${fy}/${String(nextNum).padStart(6, '0')}`;
    }
    db.prepare(
      `INSERT INTO receipt_sequences (seq_key, financial_year, last_number, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(seq_key) DO UPDATE SET last_number = excluded.last_number, updated_at = excluded.updated_at`
    ).run(seqKey, fy, nextNum, nowIso);
    db.prepare(
      `INSERT INTO issued_document_numbers (doc_number, series_key, financial_year, entity_type, issued_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(candidate, prefix, fy, prefix, nowIso);
    return candidate;
  });
}

// ============================================================================
// ATOMIC SQLITE PACKING LOCKS & IDEMPOTENCY ENGINE
// ============================================================================

export interface PackingLockRow {
  orderId: string;
  packerId: string;
  packerName: string;
  lockStatus: string;
  lockedAt: string;
  updatedAt: string;
}

export function getPackingLock(orderId: string): PackingLockRow | null {
  const row = db
    .prepare('SELECT order_id, packer_id, packer_name, lock_status, locked_at, updated_at FROM packing_locks WHERE order_id = ?')
    .get(orderId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    orderId: String(row.order_id),
    packerId: String(row.packer_id),
    packerName: String(row.packer_name),
    lockStatus: String(row.lock_status),
    lockedAt: String(row.locked_at),
    updatedAt: String(row.updated_at),
  };
}

export function listAllPackingLocks(): PackingLockRow[] {
  const rows = db
    .prepare('SELECT order_id, packer_id, packer_name, lock_status, locked_at, updated_at FROM packing_locks ORDER BY locked_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    orderId: String(row.order_id),
    packerId: String(row.packer_id),
    packerName: String(row.packer_name),
    lockStatus: String(row.lock_status),
    lockedAt: String(row.locked_at),
    updatedAt: String(row.updated_at),
  }));
}

export function acquireAtomicPackingLock(
  orderId: string,
  packerId: string,
  packerName: string
): { acquired: boolean; alreadyOwned?: boolean; lock: PackingLockRow } {
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const existing = getPackingLock(orderId);
    if (existing) {
      if (existing.packerId === packerId) {
        db.prepare('UPDATE packing_locks SET lock_status = ?, updated_at = ? WHERE order_id = ?').run('LOCKED', nowIso, orderId);
        return { acquired: true, alreadyOwned: true, lock: { ...existing, lockStatus: 'LOCKED', updatedAt: nowIso } };
      }
      return { acquired: false, lock: existing };
    }
    db.prepare(
      `INSERT INTO packing_locks (order_id, packer_id, packer_name, lock_status, locked_at, updated_at)
       VALUES (?, ?, ?, 'LOCKED', ?, ?)`
    ).run(orderId, packerId, packerName, nowIso, nowIso);
    return {
      acquired: true,
      alreadyOwned: false,
      lock: { orderId, packerId, packerName, lockStatus: 'LOCKED', lockedAt: nowIso, updatedAt: nowIso },
    };
  });
}

export function transferAtomicPackingLock(
  orderId: string,
  fromPackerId: string | undefined,
  toPackerId: string,
  toPackerName: string,
  allowAdminOverride = false
): { ok: boolean; error?: string; lock?: PackingLockRow } {
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const existing = getPackingLock(orderId);
    if (existing && !allowAdminOverride && fromPackerId && existing.packerId !== fromPackerId) {
      return { ok: false, error: `Order lock is currently owned by ${existing.packerName}.` };
    }
    db.prepare(
      `INSERT INTO packing_locks (order_id, packer_id, packer_name, lock_status, locked_at, updated_at)
       VALUES (?, ?, ?, 'LOCKED', ?, ?)
       ON CONFLICT(order_id) DO UPDATE SET packer_id = excluded.packer_id, packer_name = excluded.packer_name, lock_status = 'LOCKED', updated_at = excluded.updated_at`
    ).run(orderId, toPackerId, toPackerName, existing?.lockedAt || nowIso, nowIso);
    return {
      ok: true,
      lock: { orderId, packerId: toPackerId, packerName: toPackerName, lockStatus: 'LOCKED', lockedAt: existing?.lockedAt || nowIso, updatedAt: nowIso },
    };
  });
}

export function updatePackingLockStatus(orderId: string, lockStatus: string): void {
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE packing_locks SET lock_status = ?, updated_at = ? WHERE order_id = ?').run(lockStatus, nowIso, orderId);
}

export function releasePackingLock(orderId: string): void {
  db.prepare('DELETE FROM packing_locks WHERE order_id = ?').run(orderId);
}

export function closeOrderChatThreadsOnDelivery(orderId: string, actorName = 'Delivery System'): void {
  const nowIso = new Date().toISOString();
  try {
    db.prepare(
      `UPDATE chat_order_threads
       SET status = 'CLOSED',
           order_status = 'DELIVERED',
           solved_by_name = COALESCE(solved_by_name, ?),
           solved_at = COALESCE(solved_at, ?),
           resolution_note = COALESCE(resolution_note, 'Auto-closed automatically when order was marked Delivered'),
           updated_at = ?,
           last_activity_at = ?
       WHERE order_id = ? AND status != 'CLOSED'`
    ).run(actorName, nowIso, nowIso, nowIso, orderId);
  } catch {
    // chat_order_threads may not have matching row yet — safe no-op
  }
}

export function getIdempotentOpResult<T = unknown>(opKey: string): T | null {
  const row = db
    .prepare('SELECT result_json FROM order_operation_idempotency WHERE op_key = ?')
    .get(opKey) as { result_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.result_json) as T;
  } catch {
    return null;
  }
}

export function saveIdempotentOpResult(opKey: string, opType: string, result: unknown): void {
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO order_operation_idempotency (op_key, op_type, result_json, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(opKey, opType, JSON.stringify(result), nowIso);
}

// ============================================================================
// AUTHORITATIVE SHOPKEEPER CURRENT OUTSTANDING ENGINE
// Formula: Opening Balance + Verified Invoice Dues - Verified Payments - Approved Credit/Debit Adjustments
// ============================================================================

export function calculateShopkeeperOutstanding(state: DbState, retailerId: string): ShopkeeperOutstandingSummary {
  const retailer = state.retailers.find((r) => r.id === retailerId);
  const rawOpening = Number(retailer?.openingBalance || 0);
  const openingType = retailer?.openingBalanceType || (rawOpening > 0 ? 'DEBIT' : 'NONE');
  const netOpening =
    openingType === 'CREDIT' ? -Math.abs(rawOpening) : openingType === 'DEBIT' ? Math.abs(rawOpening) : 0;

  const eligibleOrders = state.orders.filter(
    (o) =>
      o.retailerId === retailerId &&
      !o.isMergedChild &&
      !['CANCELLED', 'REJECTED'].includes(o.status) &&
      (Boolean(o.busyInvoiceNumber) || Number(o.busyInvoiceAmount || 0) > 0)
  );
  const verifiedInvoiceDues = eligibleOrders.reduce(
    (sum, o) => sum + Number(o.busyInvoiceAmount ?? o.totalAmount ?? 0),
    0
  );

  // Strictly VERIFIED payments only (never PENDING, UNDER_VERIFICATION, SUCCESS_UNDER_VERIFICATION, PENDING_CLOSING, REJECTED, FAILED, REVERSED)
  const verifiedPayments = state.payments
    .filter((p) => p.retailerId === retailerId && p.status === 'VERIFIED' && p.verificationStatus !== 'REVERSED' && p.verificationStatus !== 'REFUNDED')
    .sort((a, b) => Date.parse(b.verifiedAt || b.timestamp) - Date.parse(a.verifiedAt || a.timestamp));
  const verifiedPaymentsTotal = verifiedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const pendingPayments = state.payments.filter(
    (p) => p.retailerId === retailerId && p.status === 'PENDING_APPROVAL'
  );
  const pendingVerificationAmount = pendingPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  // Approved credit/debit adjustments
  const approvedNotes = (state.creditDebitNotes || []).filter(
    (n) => n.retailerId === retailerId && n.status === 'APPLIED'
  );
  const approvedAdjustmentsNet = approvedNotes.reduce((sum, n) => {
    const amt = Number(n.amount || 0);
    return n.type === 'CREDIT_NOTE' ? sum + amt : sum - amt;
  }, 0);

  // Calculate pending invoices count
  let pendingInvoicesCount = 0;
  eligibleOrders.forEach((ord) => {
    const billed = Number(ord.busyInvoiceAmount ?? ord.totalAmount ?? 0);
    let paid = 0;
    verifiedPayments.forEach((p) => {
      if (Array.isArray(p.allocatedInvoices) && p.allocatedInvoices.length > 0) {
        p.allocatedInvoices.forEach((ai) => {
          if (ai.orderId === ord.id) paid += Number(ai.amount || 0);
        });
      } else if (p.orderId === ord.id || (ord.busyInvoiceNumber && p.invoiceNumber === ord.busyInvoiceNumber)) {
        paid += Number(p.amount || 0);
      }
    });
    if (billed - paid > 0.01) pendingInvoicesCount += 1;
  });

  const computedBalance = netOpening + verifiedInvoiceDues - verifiedPaymentsTotal - approvedAdjustmentsNet;
  // If BUSY official closing override exists with no newer ERP invoices/verified payments after update, keep computed as truth when transactions exist; otherwise respect retailer.currentDue fallback only if no invoices/opening exist
  const hasStructuredLedger = eligibleOrders.length > 0 || rawOpening > 0 || verifiedPayments.length > 0 || approvedNotes.length > 0;
  const currentOutstanding = hasStructuredLedger
    ? Math.max(0, Number(computedBalance.toFixed(2)))
    : Math.max(0, Number((retailer?.currentDue || 0).toFixed(2)));
  const advanceBalance = hasStructuredLedger
    ? Math.max(0, Number((-computedBalance).toFixed(2)))
    : 0;

  const lastVerified = verifiedPayments[0];
  return {
    retailerId,
    openingBalance: Math.abs(rawOpening),
    openingBalanceType: openingType,
    verifiedInvoiceDues: Number(verifiedInvoiceDues.toFixed(2)),
    verifiedPaymentsTotal: Number(verifiedPaymentsTotal.toFixed(2)),
    approvedAdjustmentsNet: Number(approvedAdjustmentsNet.toFixed(2)),
    pendingVerificationAmount: Number(pendingVerificationAmount.toFixed(2)),
    totalPendingInvoicesCount: pendingInvoicesCount,
    currentOutstanding,
    advanceBalance,
    lastVerifiedPaymentDate: lastVerified ? (lastVerified.paymentDate || (lastVerified.verifiedAt || lastVerified.timestamp).slice(0, 10)) : undefined,
    lastVerifiedPaymentAmount: lastVerified ? Number(lastVerified.amount) : undefined,
  };
}

export function syncRetailerOutstandingFromLedger(state: DbState, retailerId: string): number {
  const ret = state.retailers.find((r) => r.id === retailerId);
  if (!ret) return 0;
  const summary = calculateShopkeeperOutstanding(state, retailerId);
  ret.currentDue = summary.currentOutstanding;
  return summary.currentOutstanding;
}

// ============================================================================
// ENCRYPTED PAYMENT GATEWAY CONFIG & LOGS + SALESMAN DYNAMIC QR INTENTS
// ============================================================================

function encryptSecretString(plain: string): string {
  const key = getKycEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(Buffer.from(plain, 'utf8')), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecretString(payload?: string): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  try {
    const key = getKycEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[0], 'hex'));
    decipher.setAuthTag(Buffer.from(parts[1], 'hex'));
    const dec = Buffer.concat([decipher.update(Buffer.from(parts[2], 'hex')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

function getGatewaySecretKeys(gatewayId: string): { apiKey: string; webhookKey: string } {
  if (!gatewayId || gatewayId === 'default') {
    return { apiKey: 'pg_api_secret', webhookKey: 'pg_webhook_secret' };
  }
  return { apiKey: `pg_api_secret:${gatewayId}`, webhookKey: `pg_webhook_secret:${gatewayId}` };
}

export function getDecryptedGatewaySecrets(gatewayId?: string): { apiSecret: string; webhookSecret: string } {
  let targetId = gatewayId;
  if (!targetId) {
    const defRow = db
      .prepare(
        `SELECT id FROM payment_gateway_configs
         ORDER BY CASE WHEN is_default = 1 AND is_active = 1 THEN 0 WHEN is_default = 1 THEN 1 WHEN is_active = 1 THEN 2 ELSE 3 END, updated_at DESC
         LIMIT 1`
      )
      .get() as { id: string } | undefined;
    targetId = defRow?.id || 'default';
  }
  const keys = getGatewaySecretKeys(targetId);
  const apiRow = db.prepare('SELECT value FROM server_secrets WHERE key = ?').get(keys.apiKey) as { value: string } | undefined;
  const whRow = db.prepare('SELECT value FROM server_secrets WHERE key = ?').get(keys.webhookKey) as { value: string } | undefined;
  return {
    apiSecret: decryptSecretString(apiRow?.value),
    webhookSecret: decryptSecretString(whRow?.value),
  };
}

function mapGatewayRowToSafe(row: Record<string, unknown> | undefined): PaymentGatewayConfigSafe {
  const id = row ? String(row.id) : 'default';
  const provider = (row?.provider ? String(row.provider) : 'RAZORPAY') as PaymentGatewayProvider;
  const mode = (row?.mode === 'LIVE' ? 'LIVE' : 'TEST') as 'TEST' | 'LIVE';
  const secrets = getDecryptedGatewaySecrets(id);
  const hasApi = Boolean(Number(row?.has_api_secret || 0) && secrets.apiSecret);
  const hasWebhook = Boolean(Number(row?.has_webhook_secret || 0) && secrets.webhookSecret);
  const isActive = Boolean(Number(row?.is_active || 0));
  const isDefault = Boolean(Number(row?.is_default || 0));
  const keyId = String(row?.key_id || '');
  const merchantId = String(row?.merchant_id || '');
  const clientId = String(row?.client_id || '');
  const isManualUpi = provider === 'MANUAL_UPI';
  const isLiveReady = isManualUpi
    ? Boolean(isActive && (merchantId || keyId))
    : Boolean(isActive && (keyId || clientId) && hasApi && merchantId);
  const maskSecret = (s: string) => (s.length > 4 ? `••••••••${s.slice(-4)}` : s ? '••••' : undefined);
  return {
    id,
    displayName: row?.display_name ? String(row.display_name) : `${provider} (${mode})`,
    provider,
    mode,
    merchantId,
    clientId,
    merchantName: row?.merchant_name ? String(row.merchant_name) : 'Monika Industries',
    merchantAccountDetails: row?.merchant_account_details ? String(row.merchant_account_details) : '',
    keyId,
    hasApiSecret: hasApi,
    apiSecretMasked: hasApi ? maskSecret(secrets.apiSecret) : undefined,
    hasWebhookSecret: hasWebhook,
    webhookSecretMasked: hasWebhook ? maskSecret(secrets.webhookSecret) : undefined,
    webhookUrl: row?.webhook_url ? String(row.webhook_url) : `/api/gateway/webhook/${provider.toLowerCase()}`,
    successUrl: row?.success_url ? String(row.success_url) : '',
    failureUrl: row?.failure_url ? String(row.failure_url) : '',
    isActive,
    isDefault,
    isLiveReady,
    configurationMessage: isLiveReady
      ? `${provider} (${mode}) is active and ready.`
      : isActive
      ? `${provider} (${mode}) is active but missing required credentials.`
      : `${provider} (${mode}) is currently inactive.`,
    createdAt: row?.created_at ? String(row.created_at) : undefined,
    updatedBy: row?.updated_by ? String(row.updated_by) : undefined,
    updatedAt: row?.updated_at ? String(row.updated_at) : undefined,
  };
}

export function listPaymentGatewayConfigs(): PaymentGatewayConfigSafe[] {
  const rows = db
    .prepare('SELECT * FROM payment_gateway_configs ORDER BY is_default DESC, is_active DESC, updated_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => mapGatewayRowToSafe(r));
}

export function getPaymentGatewayConfigById(id: string): PaymentGatewayConfigSafe | null {
  const row = db.prepare('SELECT * FROM payment_gateway_configs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapGatewayRowToSafe(row) : null;
}

export function getSafePaymentGatewayConfig(): PaymentGatewayConfigSafe {
  const row = db
    .prepare(
      `SELECT * FROM payment_gateway_configs
       ORDER BY CASE WHEN is_default = 1 AND is_active = 1 THEN 0 WHEN is_default = 1 THEN 1 WHEN is_active = 1 THEN 2 ELSE 3 END, updated_at DESC
       LIMIT 1`
    )
    .get() as Record<string, unknown> | undefined;
  return mapGatewayRowToSafe(row);
}

export function upsertPaymentGatewayProfile(input: {
  id?: string;
  displayName?: string;
  provider: PaymentGatewayProvider;
  mode: 'TEST' | 'LIVE';
  merchantId: string;
  clientId?: string;
  merchantName: string;
  merchantAccountDetails?: string;
  keyId: string;
  apiSecret?: string;
  webhookSecret?: string;
  webhookUrl?: string;
  successUrl?: string;
  failureUrl?: string;
  isActive: boolean;
  isDefault?: boolean;
  updatedBy: string;
}): PaymentGatewayConfigSafe {
  const nowIso = new Date().toISOString();
  const id = (input.id || '').trim() || `gw-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  return withDbTransaction(() => {
    const existing = getPaymentGatewayConfigById(id);
    let hasApiSecret = existing?.hasApiSecret ?? false;
    let hasWebhookSecret = existing?.hasWebhookSecret ?? false;
    const keys = getGatewaySecretKeys(id);

    if (input.apiSecret && !input.apiSecret.includes('••••')) {
      db.prepare('INSERT OR REPLACE INTO server_secrets (key, value, created_at) VALUES (?, ?, ?)').run(
        keys.apiKey,
        encryptSecretString(input.apiSecret.trim()),
        nowIso
      );
      hasApiSecret = true;
    }
    if (input.webhookSecret && !input.webhookSecret.includes('••••')) {
      db.prepare('INSERT OR REPLACE INTO server_secrets (key, value, created_at) VALUES (?, ?, ?)').run(
        keys.webhookKey,
        encryptSecretString(input.webhookSecret.trim()),
        nowIso
      );
      hasWebhookSecret = true;
    }

    const totalCount = (db.prepare('SELECT COUNT(*) as cnt FROM payment_gateway_configs').get() as { cnt: number }).cnt;
    const shouldBeDefault = input.isDefault !== undefined ? Boolean(input.isDefault) : existing?.isDefault ?? totalCount === 0;
    if (shouldBeDefault) {
      db.prepare('UPDATE payment_gateway_configs SET is_default = 0 WHERE id != ?').run(id);
    }

    const webhookUrl =
      (input.webhookUrl || '').trim() || `/api/gateway/webhook/${input.provider.toLowerCase()}`;
    const displayName = (input.displayName || '').trim() || `${input.provider} (${input.mode})`;

    db.prepare(
      `INSERT INTO payment_gateway_configs (
        id, display_name, provider, mode, merchant_id, client_id, merchant_name, merchant_account_details, key_id,
        has_api_secret, has_webhook_secret, webhook_url, success_url, failure_url,
        is_active, is_default, created_at, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        display_name = excluded.display_name,
        provider = excluded.provider,
        mode = excluded.mode,
        merchant_id = excluded.merchant_id,
        client_id = excluded.client_id,
        merchant_name = excluded.merchant_name,
        merchant_account_details = excluded.merchant_account_details,
        key_id = excluded.key_id,
        has_api_secret = excluded.has_api_secret,
        has_webhook_secret = excluded.has_webhook_secret,
        webhook_url = excluded.webhook_url,
        success_url = excluded.success_url,
        failure_url = excluded.failure_url,
        is_active = excluded.is_active,
        is_default = excluded.is_default,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at`
    ).run(
      id,
      displayName,
      input.provider,
      input.mode,
      input.merchantId.trim(),
      (input.clientId || '').trim() || null,
      input.merchantName.trim() || 'Monika Industries',
      (input.merchantAccountDetails || '').trim() || null,
      input.keyId.trim(),
      hasApiSecret ? 1 : 0,
      hasWebhookSecret ? 1 : 0,
      webhookUrl,
      (input.successUrl || '').trim() || null,
      (input.failureUrl || '').trim() || null,
      input.isActive ? 1 : 0,
      shouldBeDefault ? 1 : 0,
      existing?.createdAt || nowIso,
      input.updatedBy,
      nowIso
    );

    return getPaymentGatewayConfigById(id)!;
  });
}

export function setDefaultPaymentGatewayById(id: string, updatedBy: string): PaymentGatewayConfigSafe {
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const target = getPaymentGatewayConfigById(id);
    if (!target) throw new Error('Payment gateway configuration not found.');
    if (!target.isActive) {
      throw new Error('Cannot set an inactive payment gateway as default. Please activate it first.');
    }
    db.prepare('UPDATE payment_gateway_configs SET is_default = 0').run();
    db.prepare('UPDATE payment_gateway_configs SET is_default = 1, updated_by = ?, updated_at = ? WHERE id = ?').run(
      updatedBy,
      nowIso,
      id
    );
    return getPaymentGatewayConfigById(id)!;
  });
}

export function togglePaymentGatewayActiveById(id: string, isActive: boolean, updatedBy: string): PaymentGatewayConfigSafe {
  const nowIso = new Date().toISOString();
  return withDbTransaction(() => {
    const target = getPaymentGatewayConfigById(id);
    if (!target) throw new Error('Payment gateway configuration not found.');
    db.prepare('UPDATE payment_gateway_configs SET is_active = ?, is_default = CASE WHEN ? = 0 THEN 0 ELSE is_default END, updated_by = ?, updated_at = ? WHERE id = ?').run(
      isActive ? 1 : 0,
      isActive ? 1 : 0,
      updatedBy,
      nowIso,
      id
    );
    return getPaymentGatewayConfigById(id)!;
  });
}

export function savePaymentGatewayConfig(input: {
  provider: PaymentGatewayProvider;
  mode: 'TEST' | 'LIVE';
  merchantId: string;
  merchantName: string;
  keyId: string;
  apiSecret?: string;
  webhookSecret?: string;
  webhookUrl?: string;
  successUrl?: string;
  failureUrl?: string;
  isActive: boolean;
  updatedBy: string;
}): PaymentGatewayConfigSafe {
  const currentDefault = getSafePaymentGatewayConfig();
  return upsertPaymentGatewayProfile({
    id: currentDefault.id || 'default',
    ...input,
    isDefault: true,
  });
}

export function insertPaymentGatewayLog(entry: Omit<PaymentGatewayLog, 'id' | 'createdAt'>): PaymentGatewayLog {
  const id = `gwlog-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO payment_gateway_logs (
      id, provider, event_type, gateway_order_id, gateway_payment_id, dynamic_qr_id,
      payment_id, retailer_id, salesman_id, amount, status, signature_verified,
      payload_summary, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.provider,
    entry.eventType,
    entry.gatewayOrderId || null,
    entry.gatewayPaymentId || null,
    entry.dynamicQrId || null,
    entry.paymentId || null,
    entry.retailerId || null,
    entry.salesmanId || null,
    Number(entry.amount || 0),
    entry.status,
    entry.signatureVerified ? 1 : 0,
    entry.payloadSummary || null,
    entry.errorMessage || null,
    createdAt
  );
  return { ...entry, id, createdAt };
}

export function listPaymentGatewayLogs(limit = 200): PaymentGatewayLog[] {
  const rows = db
    .prepare('SELECT * FROM payment_gateway_logs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<{
    id: string;
    provider: string;
    event_type: string;
    gateway_order_id: string | null;
    gateway_payment_id: string | null;
    dynamic_qr_id: string | null;
    payment_id: string | null;
    retailer_id: string | null;
    salesman_id: string | null;
    amount: number;
    status: string;
    signature_verified: number;
    payload_summary: string | null;
    error_message: string | null;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    eventType: r.event_type,
    gatewayOrderId: r.gateway_order_id || undefined,
    gatewayPaymentId: r.gateway_payment_id || undefined,
    dynamicQrId: r.dynamic_qr_id || undefined,
    paymentId: r.payment_id || undefined,
    retailerId: r.retailer_id || undefined,
    salesmanId: r.salesman_id || undefined,
    amount: Number(r.amount || 0),
    status: r.status,
    signatureVerified: Boolean(r.signature_verified),
    payloadSummary: r.payload_summary || undefined,
    errorMessage: r.error_message || undefined,
    createdAt: r.created_at,
  }));
}

export function saveDynamicQrIntent(intent: DynamicQrIntent): void {
  db.prepare(
    `INSERT INTO salesman_qr_intents (
      id, intent_code, salesman_id, salesman_name, retailer_id, retailer_name,
      amount, provider, mode, gateway_order_id, gateway_qr_id, qr_payload, qr_image_url,
      status, allocated_invoices_json, invalidated_reason, paid_payment_id, final_receipt_number,
      collector_role, order_id, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      invalidated_reason = excluded.invalidated_reason,
      paid_payment_id = excluded.paid_payment_id,
      final_receipt_number = excluded.final_receipt_number,
      collector_role = COALESCE(excluded.collector_role, salesman_qr_intents.collector_role),
      order_id = COALESCE(excluded.order_id, salesman_qr_intents.order_id),
      updated_at = excluded.updated_at`
  ).run(
    intent.id,
    intent.intentCode,
    intent.salesmanId,
    intent.salesmanName || null,
    intent.retailerId,
    intent.retailerName || null,
    intent.amount,
    intent.provider || null,
    intent.mode || null,
    intent.gatewayOrderId || null,
    intent.gatewayQrId || null,
    intent.qrPayload || null,
    intent.qrImageUrl || null,
    intent.status,
    intent.allocatedInvoices ? JSON.stringify(intent.allocatedInvoices) : null,
    intent.invalidatedReason || null,
    intent.paidPaymentId || null,
    intent.finalReceiptNumber || null,
    intent.collectorRole || 'SALESMAN',
    intent.orderId || null,
    intent.expiresAt || null,
    intent.createdAt,
    intent.updatedAt
  );
}

export function invalidateOpenDynamicQrIntents(salesmanId: string, retailerId: string, reason: string): number {
  const nowIso = new Date().toISOString();
  const info = db
    .prepare(
      `UPDATE salesman_qr_intents SET status = 'INVALIDATED', invalidated_reason = ?, updated_at = ?
       WHERE salesman_id = ? AND retailer_id = ? AND status = 'PENDING'`
    )
    .run(reason, nowIso, salesmanId, retailerId);
  return Number(info.changes || 0);
}

function mapQrRow(r: Record<string, unknown>): DynamicQrIntent {
  let allocated;
  try {
    allocated = r.allocated_invoices_json ? JSON.parse(String(r.allocated_invoices_json)) : undefined;
  } catch {
    allocated = undefined;
  }
  return {
    id: String(r.id),
    intentCode: String(r.intent_code),
    salesmanId: String(r.salesman_id),
    salesmanName: r.salesman_name ? String(r.salesman_name) : undefined,
    retailerId: String(r.retailer_id),
    retailerName: r.retailer_name ? String(r.retailer_name) : undefined,
    amount: Number(r.amount || 0),
    provider: r.provider ? (String(r.provider) as DynamicQrIntent['provider']) : undefined,
    mode: r.mode ? (String(r.mode) as 'TEST' | 'LIVE') : undefined,
    gatewayOrderId: r.gateway_order_id ? String(r.gateway_order_id) : undefined,
    gatewayQrId: r.gateway_qr_id ? String(r.gateway_qr_id) : undefined,
    qrPayload: r.qr_payload ? String(r.qr_payload) : undefined,
    qrImageUrl: r.qr_image_url ? String(r.qr_image_url) : undefined,
    status: String(r.status) as DynamicQrIntent['status'],
    allocatedInvoices: allocated,
    invalidatedReason: r.invalidated_reason ? String(r.invalidated_reason) : undefined,
    paidPaymentId: r.paid_payment_id ? String(r.paid_payment_id) : undefined,
    finalReceiptNumber: r.final_receipt_number ? String(r.final_receipt_number) : undefined,
    collectorRole: r.collector_role ? (String(r.collector_role) as 'SALESMAN' | 'DELIVERY_BOY') : 'SALESMAN',
    orderId: r.order_id ? String(r.order_id) : undefined,
    expiresAt: r.expires_at ? String(r.expires_at) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function getDynamicQrIntent(idOrCode: string): DynamicQrIntent | null {
  const row = db
    .prepare('SELECT * FROM salesman_qr_intents WHERE id = ? OR intent_code = ? OR gateway_order_id = ?')
    .get(idOrCode, idOrCode, idOrCode) as Record<string, unknown> | undefined;
  return row ? mapQrRow(row) : null;
}

export function listDynamicQrIntentsForViewer(salesmanId?: string): DynamicQrIntent[] {
  const rows = salesmanId
    ? (db.prepare('SELECT * FROM salesman_qr_intents WHERE salesman_id = ? ORDER BY created_at DESC LIMIT 100').all(salesmanId) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM salesman_qr_intents ORDER BY created_at DESC LIMIT 200').all() as Array<Record<string, unknown>>);
  return rows.map(mapQrRow);
}

// ============================================================================
// NORMALIZED STAGE RECORDS, DISPATCH SELECTION, EXTERNAL UPI & CASH HANDOVER REGISTER
// ============================================================================

export function insertPackingRecordRow(rec: {
  id: string;
  packingRefNumber: string;
  orderId: string;
  orderNumber: string;
  retailerId: string;
  retailerName: string;
  packingType: 'PACKER' | 'SELF_PACK';
  packingMethod: string;
  packedById: string;
  packedByName: string;
  packedByRole: string;
  orderVersionPacked: number;
  cartonCount: number;
  thailaCount: number;
  kattaCount: number;
  looseCount: number;
  totalPackages: number;
  remarks?: string;
  photoUrl?: string;
  itemsSnapshot: unknown[];
  startedAt?: string;
  completedAt: string;
}): void {
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO packing_records (
      id, packing_ref_number, order_id, order_number, retailer_id, retailer_name,
      packing_type, packing_method, packed_by_id, packed_by_name, packed_by_role,
      order_version_packed, carton_count, thaila_count, katta_count, loose_count,
      total_packages, remarks, photo_url, items_snapshot_json, started_at, completed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.packingRefNumber,
    rec.orderId,
    rec.orderNumber,
    rec.retailerId,
    rec.retailerName,
    rec.packingType,
    rec.packingMethod,
    rec.packedById,
    rec.packedByName,
    rec.packedByRole,
    rec.orderVersionPacked,
    rec.cartonCount,
    rec.thailaCount,
    rec.kattaCount,
    rec.looseCount,
    rec.totalPackages,
    rec.remarks || null,
    rec.photoUrl || null,
    JSON.stringify(rec.itemsSnapshot || []),
    rec.startedAt || null,
    rec.completedAt,
    nowIso
  );
}

export function insertDispatchAssignmentRow(rec: {
  id: string;
  date: string;
  orderId: string;
  orderNumber: string;
  invoiceNumber: string;
  retailerId: string;
  retailerName: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  assignedById: string;
  assignedByName: string;
  assignedByRole: string;
  sourceType?: string;
  selectionRequestId?: string;
  vehicleNumber?: string;
  remarks?: string;
  isReassignment?: boolean;
  reassignReason?: string;
  assignedAt: string;
}): void {
  db.prepare(
    `INSERT INTO dispatch_assignments (
      id, date, order_id, order_number, invoice_number, retailer_id, retailer_name,
      delivery_boy_id, delivery_boy_name, assigned_by_id, assigned_by_name, assigned_by_role,
      source_type, selection_request_id, vehicle_number, remarks, is_reassignment, reassign_reason, assigned_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.date,
    rec.orderId,
    rec.orderNumber,
    rec.invoiceNumber,
    rec.retailerId,
    rec.retailerName,
    rec.deliveryBoyId,
    rec.deliveryBoyName,
    rec.assignedById,
    rec.assignedByName,
    rec.assignedByRole,
    rec.sourceType || 'BILLER_ASSIGNED',
    rec.selectionRequestId || null,
    rec.vehicleNumber || null,
    rec.remarks || null,
    rec.isReassignment ? 1 : 0,
    rec.reassignReason || null,
    rec.assignedAt
  );
}

export function saveDispatchSelectionRequest(reqItem: DispatchSelectionRequest): void {
  db.prepare(
    `INSERT INTO dispatch_selection_requests (
      id, date, delivery_boy_id, delivery_boy_name, delivery_boy_employee_id,
      order_ids_json, order_numbers_json, remarks, status, requested_at,
      reviewed_by_id, reviewed_by_name, reviewed_by_role, reviewed_at, review_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      reviewed_by_id = excluded.reviewed_by_id,
      reviewed_by_name = excluded.reviewed_by_name,
      reviewed_by_role = excluded.reviewed_by_role,
      reviewed_at = excluded.reviewed_at,
      review_reason = excluded.review_reason`
  ).run(
    reqItem.id,
    reqItem.date,
    reqItem.deliveryBoyId,
    reqItem.deliveryBoyName,
    reqItem.deliveryBoyEmployeeId || null,
    JSON.stringify(reqItem.orderIds || []),
    JSON.stringify(reqItem.orderNumbers || []),
    reqItem.remarks || null,
    reqItem.status,
    reqItem.requestedAt,
    reqItem.reviewedById || null,
    reqItem.reviewedByName || null,
    reqItem.reviewedByRole || null,
    reqItem.reviewedAt || null,
    reqItem.reviewReason || null
  );
}

export function listDispatchSelectionRequests(deliveryBoyId?: string): DispatchSelectionRequest[] {
  const rows = deliveryBoyId
    ? (db.prepare('SELECT * FROM dispatch_selection_requests WHERE delivery_boy_id = ? ORDER BY requested_at DESC LIMIT 100').all(deliveryBoyId) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM dispatch_selection_requests ORDER BY requested_at DESC LIMIT 200').all() as Array<Record<string, unknown>>);
  return rows.map((r) => ({
    id: String(r.id),
    date: String(r.date),
    deliveryBoyId: String(r.delivery_boy_id),
    deliveryBoyName: String(r.delivery_boy_name),
    deliveryBoyEmployeeId: r.delivery_boy_employee_id ? String(r.delivery_boy_employee_id) : undefined,
    orderIds: JSON.parse(String(r.order_ids_json || '[]')),
    orderNumbers: JSON.parse(String(r.order_numbers_json || '[]')),
    remarks: r.remarks ? String(r.remarks) : undefined,
    status: String(r.status) as DispatchSelectionRequest['status'],
    requestedAt: String(r.requested_at),
    reviewedById: r.reviewed_by_id ? String(r.reviewed_by_id) : undefined,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : undefined,
    reviewedByRole: r.reviewed_by_role ? (String(r.reviewed_by_role) as UserRole) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    reviewReason: r.review_reason ? String(r.review_reason) : undefined,
  }));
}

export function insertOutForDeliveryRecordRow(rec: {
  id: string;
  routeBatchId: string;
  date: string;
  orderId: string;
  orderNumber: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  startedAt: string;
  lat?: number;
  lng?: number;
  locationLabel?: string;
}): void {
  db.prepare(
    `INSERT INTO out_for_delivery_records (
      id, route_batch_id, date, order_id, order_number, delivery_boy_id, delivery_boy_name,
      started_at, lat, lng, location_label
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.routeBatchId,
    rec.date,
    rec.orderId,
    rec.orderNumber,
    rec.deliveryBoyId,
    rec.deliveryBoyName,
    rec.startedAt,
    rec.lat ?? null,
    rec.lng ?? null,
    rec.locationLabel || null
  );
}

export function insertDeliveryConfirmationRow(rec: {
  id: string;
  orderId: string;
  orderNumber: string;
  retailerId: string;
  retailerName: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  deliveryStatus: string;
  otpVerified: boolean;
  otpOverrideUsed: boolean;
  otpOverrideReason?: string;
  receiverName?: string;
  receiverPhone?: string;
  proofPhotoUrl?: string;
  remarks?: string;
  deliveredItems: unknown[];
  lat?: number;
  lng?: number;
  confirmedAt: string;
}): void {
  db.prepare(
    `INSERT INTO delivery_confirmations (
      id, order_id, order_number, retailer_id, retailer_name, delivery_boy_id, delivery_boy_name,
      delivery_status, otp_verified, otp_override_used, otp_override_reason, receiver_name,
      receiver_phone, proof_photo_url, remarks, delivered_items_json, lat, lng, confirmed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.orderId,
    rec.orderNumber,
    rec.retailerId,
    rec.retailerName,
    rec.deliveryBoyId,
    rec.deliveryBoyName,
    rec.deliveryStatus,
    rec.otpVerified ? 1 : 0,
    rec.otpOverrideUsed ? 1 : 0,
    rec.otpOverrideReason || null,
    rec.receiverName || null,
    rec.receiverPhone || null,
    rec.proofPhotoUrl || null,
    rec.remarks || null,
    JSON.stringify(rec.deliveredItems || []),
    rec.lat ?? null,
    rec.lng ?? null,
    rec.confirmedAt
  );
}

export function insertDeliveryPendingItemRow(rec: {
  id: string;
  confirmationId: string;
  orderId: string;
  orderNumber: string;
  retailerId: string;
  productId: string;
  productName: string;
  packedQty: number;
  deliveredQty: number;
  pendingQty: number;
  unit?: string;
  reason?: string;
  createdAt: string;
}): void {
  db.prepare(
    `INSERT INTO delivery_pending_items (
      id, confirmation_id, order_id, order_number, retailer_id, product_id, product_name,
      packed_qty, delivered_qty, pending_qty, unit, reason, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REDELIVERY', ?)`
  ).run(
    rec.id,
    rec.confirmationId,
    rec.orderId,
    rec.orderNumber,
    rec.retailerId,
    rec.productId,
    rec.productName,
    rec.packedQty,
    rec.deliveredQty,
    rec.pendingQty,
    rec.unit || null,
    rec.reason || null,
    rec.createdAt
  );
}

export function saveExternalUpiSubmission(item: ExternalUpiSubmission): void {
  db.prepare(
    `INSERT INTO external_upi_submissions (
      id, receipt_ref, order_id, order_number, invoice_number, retailer_id, retailer_name,
      delivery_boy_id, delivery_boy_name, delivery_boy_employee_id, amount, utr_number,
      upi_reference, payment_timestamp, screenshot_url, remarks, verification_status,
      verified_by_id, verified_by_name, verified_by_role, verified_at, verification_note,
      linked_payment_id, linked_delivery_collection_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      verification_status = excluded.verification_status,
      verified_by_id = excluded.verified_by_id,
      verified_by_name = excluded.verified_by_name,
      verified_by_role = excluded.verified_by_role,
      verified_at = excluded.verified_at,
      verification_note = excluded.verification_note,
      linked_payment_id = COALESCE(excluded.linked_payment_id, external_upi_submissions.linked_payment_id),
      linked_delivery_collection_id = COALESCE(excluded.linked_delivery_collection_id, external_upi_submissions.linked_delivery_collection_id)`
  ).run(
    item.id,
    item.receiptRef,
    item.orderId,
    item.orderNumber,
    item.invoiceNumber || null,
    item.retailerId,
    item.retailerName,
    item.deliveryBoyId,
    item.deliveryBoyName,
    item.deliveryBoyEmployeeId || null,
    item.amount,
    item.utrNumber,
    item.upiReference || null,
    item.paymentTimestamp,
    item.screenshotUrl || null,
    item.remarks || null,
    item.verificationStatus,
    item.verifiedById || null,
    item.verifiedByName || null,
    item.verifiedByRole || null,
    item.verifiedAt || null,
    item.verificationNote || null,
    item.linkedPaymentId || null,
    item.linkedDeliveryCollectionId || null,
    item.createdAt
  );
}

export function listExternalUpiSubmissions(deliveryBoyId?: string): ExternalUpiSubmission[] {
  const rows = deliveryBoyId
    ? (db.prepare('SELECT * FROM external_upi_submissions WHERE delivery_boy_id = ? ORDER BY created_at DESC LIMIT 200').all(deliveryBoyId) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM external_upi_submissions ORDER BY created_at DESC LIMIT 300').all() as Array<Record<string, unknown>>);
  return rows.map((r) => ({
    id: String(r.id),
    receiptRef: String(r.receipt_ref),
    orderId: String(r.order_id),
    orderNumber: String(r.order_number),
    invoiceNumber: r.invoice_number ? String(r.invoice_number) : undefined,
    retailerId: String(r.retailer_id),
    retailerName: String(r.retailer_name),
    deliveryBoyId: String(r.delivery_boy_id),
    deliveryBoyName: String(r.delivery_boy_name),
    deliveryBoyEmployeeId: r.delivery_boy_employee_id ? String(r.delivery_boy_employee_id) : undefined,
    amount: Number(r.amount || 0),
    utrNumber: String(r.utr_number),
    upiReference: r.upi_reference ? String(r.upi_reference) : undefined,
    paymentTimestamp: String(r.payment_timestamp),
    screenshotUrl: r.screenshot_url ? String(r.screenshot_url) : undefined,
    remarks: r.remarks ? String(r.remarks) : undefined,
    verificationStatus: String(r.verification_status) as ExternalUpiSubmission['verificationStatus'],
    verifiedById: r.verified_by_id ? String(r.verified_by_id) : undefined,
    verifiedByName: r.verified_by_name ? String(r.verified_by_name) : undefined,
    verifiedByRole: r.verified_by_role ? (String(r.verified_by_role) as UserRole) : undefined,
    verifiedAt: r.verified_at ? String(r.verified_at) : undefined,
    verificationNote: r.verification_note ? String(r.verification_note) : undefined,
    linkedPaymentId: r.linked_payment_id ? String(r.linked_payment_id) : undefined,
    linkedDeliveryCollectionId: r.linked_delivery_collection_id ? String(r.linked_delivery_collection_id) : undefined,
    createdAt: String(r.created_at),
  }));
}

export function getExternalUpiByUtr(utrNumber: string): ExternalUpiSubmission | null {
  const row = db
    .prepare("SELECT * FROM external_upi_submissions WHERE LOWER(TRIM(utr_number)) = LOWER(TRIM(?)) AND verification_status != 'REJECTED' LIMIT 1")
    .get(utrNumber) as Record<string, unknown> | undefined;
  if (!row) return null;
  return listExternalUpiSubmissions().find((x) => x.id === String(row.id)) || null;
}

export function saveBillerCashHandoverRegisterEntry(entry: BillerCashHandoverRegisterEntry): void {
  db.prepare(
    `INSERT INTO biller_cash_handover_register (
      id, handover_ref_number, closing_id, closing_report_number, date,
      delivery_boy_id, delivery_boy_name, delivery_boy_employee_id,
      biller_id, biller_name, biller_role, declared_cash, physically_counted_cash,
      difference_amount, difference_reason, status, remarks, verified_at,
      reopened_at, reopened_by_name, reopen_reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      declared_cash = excluded.declared_cash,
      physically_counted_cash = excluded.physically_counted_cash,
      difference_amount = excluded.difference_amount,
      difference_reason = excluded.difference_reason,
      status = excluded.status,
      remarks = excluded.remarks,
      verified_at = excluded.verified_at,
      reopened_at = excluded.reopened_at,
      reopened_by_name = excluded.reopened_by_name,
      reopen_reason = excluded.reopen_reason`
  ).run(
    entry.id,
    entry.handoverRefNumber,
    entry.closingId,
    entry.closingReportNumber || null,
    entry.date,
    entry.deliveryBoyId,
    entry.deliveryBoyName,
    entry.deliveryBoyEmployeeId || null,
    entry.billerId,
    entry.billerName,
    entry.billerRole,
    entry.declaredCash,
    entry.physicallyCountedCash,
    entry.differenceAmount,
    entry.differenceReason || null,
    entry.status,
    entry.remarks || null,
    entry.verifiedAt,
    entry.reopenedAt || null,
    entry.reopenedByName || null,
    entry.reopenReason || null,
    entry.createdAt
  );
}

export function listBillerCashHandoverRegister(deliveryBoyId?: string, date?: string): BillerCashHandoverRegisterEntry[] {
  let sql = 'SELECT * FROM biller_cash_handover_register WHERE 1=1';
  const params: string[] = [];
  if (deliveryBoyId) {
    sql += ' AND delivery_boy_id = ?';
    params.push(deliveryBoyId);
  }
  if (date) {
    sql += ' AND date = ?';
    params.push(date);
  }
  sql += ' ORDER BY created_at DESC LIMIT 300';
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    handoverRefNumber: String(r.handover_ref_number),
    closingId: String(r.closing_id),
    closingReportNumber: r.closing_report_number ? String(r.closing_report_number) : undefined,
    date: String(r.date),
    deliveryBoyId: String(r.delivery_boy_id),
    deliveryBoyName: String(r.delivery_boy_name),
    deliveryBoyEmployeeId: r.delivery_boy_employee_id ? String(r.delivery_boy_employee_id) : undefined,
    billerId: String(r.biller_id),
    billerName: String(r.biller_name),
    billerRole: String(r.biller_role) as UserRole,
    declaredCash: Number(r.declared_cash || 0),
    physicallyCountedCash: Number(r.physically_counted_cash || 0),
    differenceAmount: Number(r.difference_amount || 0),
    differenceReason: r.difference_reason ? String(r.difference_reason) : undefined,
    status: String(r.status) as BillerCashHandoverRegisterEntry['status'],
    remarks: r.remarks ? String(r.remarks) : undefined,
    verifiedAt: String(r.verified_at),
    reopenedAt: r.reopened_at ? String(r.reopened_at) : undefined,
    reopenedByName: r.reopened_by_name ? String(r.reopened_by_name) : undefined,
    reopenReason: r.reopen_reason ? String(r.reopen_reason) : undefined,
    createdAt: String(r.created_at),
  }));
}

// ============================================================================
// AES-256-GCM ENCRYPTED EMPLOYEE KYC VAULT & ACCESS AUDIT LOGS
// ============================================================================

export function saveEncryptedEmployeeKycDoc(params: {
  id?: string;
  userId: string;
  docType: EmployeeKycDocType;
  docNumberMasked?: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  consentGiven: boolean;
  consentAt?: string;
}): EmployeeKycDocumentSummary {
  const key = getKycEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(params.buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const docId = params.id || `ekyc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const nowIso = new Date().toISOString();

  db.prepare('DELETE FROM employee_kyc_documents WHERE user_id = ? AND doc_type = ?').run(
    params.userId,
    params.docType
  );
  db.prepare(
    `INSERT INTO employee_kyc_documents (
      id, user_id, doc_type, doc_number_masked, original_name, mime_type, size_bytes,
      iv, auth_tag, encrypted_blob, consent_given, consent_at, status, uploaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', ?)`
  ).run(
    docId,
    params.userId,
    params.docType,
    params.docNumberMasked || null,
    params.originalName,
    params.mimeType,
    params.buffer.length,
    iv.toString('hex'),
    authTag.toString('hex'),
    encrypted,
    params.consentGiven ? 1 : 0,
    params.consentAt || (params.consentGiven ? nowIso : null),
    nowIso
  );

  return {
    id: docId,
    userId: params.userId,
    docType: params.docType,
    docNumberMasked: params.docNumberMasked,
    originalName: params.originalName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    consentGiven: params.consentGiven,
    consentAt: params.consentAt || (params.consentGiven ? nowIso : undefined),
    status: 'PENDING_VERIFICATION',
    uploadedAt: nowIso,
  };
}

export function listEmployeeKycDocsForUser(userId: string): EmployeeKycDocumentSummary[] {
  const rows = db
    .prepare(
      `SELECT id, user_id, doc_type, doc_number_masked, original_name, mime_type, size_bytes,
              consent_given, consent_at, status, remarks, uploaded_at, reviewed_by_name, reviewed_at
       FROM employee_kyc_documents WHERE user_id = ? ORDER BY uploaded_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    user_id: string;
    doc_type: EmployeeKycDocType;
    doc_number_masked: string | null;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    consent_given: number;
    consent_at: string | null;
    status: EmployeeKycDocumentSummary['status'];
    remarks: string | null;
    uploaded_at: string;
    reviewed_by_name: string | null;
    reviewed_at: string | null;
  }>;
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    docType: r.doc_type,
    docNumberMasked: r.doc_number_masked || undefined,
    originalName: r.original_name,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes || 0),
    consentGiven: Boolean(r.consent_given),
    consentAt: r.consent_at || undefined,
    status: r.status || 'PENDING_VERIFICATION',
    remarks: r.remarks || undefined,
    uploadedAt: r.uploaded_at,
    reviewedByName: r.reviewed_by_name || undefined,
    reviewedAt: r.reviewed_at || undefined,
  }));
}

export function getDecryptedEmployeeKycDoc(docId: string): {
  id: string;
  userId: string;
  docType: EmployeeKycDocType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  buffer: Buffer;
} | null {
  const row = db
    .prepare(
      `SELECT id, user_id, doc_type, original_name, mime_type, size_bytes, iv, auth_tag, encrypted_blob, status
       FROM employee_kyc_documents WHERE id = ?`
    )
    .get(docId) as
    | {
        id: string;
        user_id: string;
        doc_type: EmployeeKycDocType;
        original_name: string;
        mime_type: string;
        size_bytes: number;
        iv: string;
        auth_tag: string;
        encrypted_blob: Uint8Array | Buffer;
        status: string;
      }
    | undefined;
  if (!row) return null;
  const key = getKycEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(row.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(row.auth_tag, 'hex'));
  const rawCipher = Buffer.isBuffer(row.encrypted_blob)
    ? row.encrypted_blob
    : Buffer.from(row.encrypted_blob);
  const decrypted = Buffer.concat([decipher.update(rawCipher), decipher.final()]);
  return {
    id: row.id,
    userId: row.user_id,
    docType: row.doc_type,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes || decrypted.length),
    status: row.status,
    buffer: decrypted,
  };
}

export function updateEmployeeKycDocReviewStatus(
  userId: string,
  docType: EmployeeKycDocType | 'ALL',
  status: EmployeeKycDocumentSummary['status'],
  reviewerId: string,
  reviewerName: string,
  remarks?: string
): void {
  const nowIso = new Date().toISOString();
  if (docType === 'ALL') {
    db.prepare(
      `UPDATE employee_kyc_documents SET status = ?, remarks = COALESCE(?, remarks), reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?
       WHERE user_id = ?`
    ).run(status, remarks || null, reviewerId, reviewerName, nowIso, userId);
  } else {
    db.prepare(
      `UPDATE employee_kyc_documents SET status = ?, remarks = COALESCE(?, remarks), reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?
       WHERE user_id = ? AND doc_type = ?`
    ).run(status, remarks || null, reviewerId, reviewerName, nowIso, userId, docType);
  }
}

export function logEmployeeKycAccess(entry: Omit<EmployeeKycAccessLog, 'id' | 'timestamp'>): EmployeeKycAccessLog {
  const id = `eklog-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const timestamp = new Date().toISOString();
  db.prepare(
    `INSERT INTO employee_kyc_access_logs (id, document_id, target_user_id, actor_id, actor_name, actor_role, action, ip_address, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.documentId,
    entry.targetUserId,
    entry.actorId,
    entry.actorName,
    entry.actorRole,
    entry.action,
    entry.ipAddress || null,
    timestamp
  );
  return { ...entry, id, timestamp };
}

export function listEmployeeKycAccessLogs(limit = 200): EmployeeKycAccessLog[] {
  const rows = db
    .prepare('SELECT * FROM employee_kyc_access_logs ORDER BY timestamp DESC LIMIT ?')
    .all(limit) as Array<{
    id: string;
    document_id: string;
    target_user_id: string;
    actor_id: string;
    actor_name: string;
    actor_role: User['role'];
    action: EmployeeKycAccessLog['action'];
    ip_address: string | null;
    timestamp: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    targetUserId: r.target_user_id,
    actorId: r.actor_id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    action: r.action,
    ipAddress: r.ip_address || undefined,
    timestamp: r.timestamp,
  }));
}

export function purgeEmployeeKycDocsForUserIds(userIds: string[]): number {
  if (!userIds.length) return 0;
  let totalRemoved = 0;
  const stmt = db.prepare('DELETE FROM employee_kyc_documents WHERE user_id = ?');
  for (const uid of userIds) {
    const info = stmt.run(uid);
    totalRemoved += Number(info.changes || 0);
  }
  return totalRemoved;
}


// ============================================================================
// ROLE-BASED MANDATORY TERMS COMPLIANCE HELPER
// ============================================================================

export function getPendingMandatoryTermsForUser(state: DbState, viewer: StoredUser): TermsVersion | null {
  if (isAdminRole(viewer.role) || viewer.termsOverrideActive) return null;
  const published = (state.termsVersions || []).filter((tv) => tv.status === 'PUBLISHED');
  if (viewer.role === 'RETAILER') {
    const match = published.find(
      (tv) =>
        (tv.scope === 'ALL_SHOPKEEPERS' ||
          (tv.scope === 'SELECTED_SHOPKEEPERS' && viewer.retailerId && tv.targetRetailerIds?.includes(viewer.retailerId)) ||
          (tv.scope === 'ROLE_BASED' && tv.targetRole === 'RETAILER')) &&
        Boolean(tv.requireAcceptanceOnLogin || tv.requireAcceptanceBeforeOrder)
    );
    if (!match) return null;
    const accepted = state.termsAcceptances.some(
      (ta) => ta.termsVersionId === match.id && (ta.userId === viewer.id || (viewer.retailerId && ta.retailerId === viewer.retailerId))
    );
    return accepted ? null : match;
  }

  const roleTargets: TermsTargetRole[] = [viewer.role as TermsTargetRole, 'ALL_EMPLOYEES'];
  const match =
    published.find(
      (tv) =>
        tv.scope === 'ROLE_BASED' &&
        tv.targetRole === viewer.role &&
        Boolean(tv.requireAcceptanceOnLogin ?? true)
    ) ||
    published.find(
      (tv) =>
        tv.scope === 'ROLE_BASED' &&
        tv.targetRole === 'ALL_EMPLOYEES' &&
        roleTargets.includes('ALL_EMPLOYEES') &&
        Boolean(tv.requireAcceptanceOnLogin ?? true)
    );
  if (!match) return null;
  const accepted = state.termsAcceptances.some(
    (ta) => ta.termsVersionId === match.id && (ta.userId === viewer.id || ta.acceptedByUserId === viewer.id)
  );
  return accepted ? null : match;
}

export function recordEmployeeActivity(
  state: DbState,
  input: {
    employeeId: string;
    employeeCode?: string;
    employeeName: string;
    employeeRole: 'SALESMAN' | 'DELIVERY_BOY';
    activityType: EmployeeActivityType;
    lat?: number;
    lng?: number;
    address?: string;
    retailerId?: string;
    retailerName?: string;
    shopName?: string;
    village?: string;
    beatId?: string;
    beatName?: string;
    orderId?: string;
    orderNumber?: string;
    orderDetails?: string;
    collectionAmount?: number;
    paymentMode?: string;
    visitDurationSeconds?: number;
    otpVerified?: boolean;
    deliveryStartTime?: string;
    deliveryCompletionTime?: string;
    status?: string;
    remarks?: string;
    timestamp?: string;
  }
): EmployeeActivityLog {
  const ts = input.timestamp || new Date().toISOString();
  const dateStr = ts.slice(0, 10);
  const entry: EmployeeActivityLog = {
    id: `eact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    employeeId: input.employeeId,
    employeeCode: input.employeeCode,
    employeeName: input.employeeName,
    employeeRole: input.employeeRole,
    activityType: input.activityType,
    timestamp: ts,
    date: dateStr,
    lat: input.lat,
    lng: input.lng,
    address: input.address,
    retailerId: input.retailerId,
    retailerName: input.retailerName,
    shopName: input.shopName || input.retailerName,
    village: input.village,
    beatId: input.beatId,
    beatName: input.beatName,
    orderId: input.orderId,
    orderNumber: input.orderNumber,
    orderDetails: input.orderDetails,
    collectionAmount: input.collectionAmount,
    paymentMode: input.paymentMode,
    visitDurationSeconds: input.visitDurationSeconds,
    otpVerified: input.otpVerified,
    deliveryStartTime: input.deliveryStartTime,
    deliveryCompletionTime: input.deliveryCompletionTime,
    status: input.status,
    remarks: input.remarks,
  };
  if (!Array.isArray(state.employeeActivities)) state.employeeActivities = [];
  state.employeeActivities.unshift(entry);
  if (state.employeeActivities.length > 3000) {
    state.employeeActivities = state.employeeActivities.slice(0, 3000);
  }

  db.prepare(
    `INSERT OR REPLACE INTO employee_activities (id, employee_id, employee_role, activity_type, activity_date, timestamp, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(entry.id, entry.employeeId, entry.employeeRole, entry.activityType, entry.date, entry.timestamp, JSON.stringify(entry));

  const uIdx = state.users.findIndex((u) => u.id === input.employeeId);
  if (uIdx !== -1) {
    const labelParts = [input.activityType.replace(/_/g, ' ')];
    if (entry.shopName) labelParts.push(`@ ${entry.shopName}`);
    if (entry.orderNumber) labelParts.push(`(${entry.orderNumber})`);
    state.users[uIdx] = {
      ...state.users[uIdx],
      lastActivityType: input.activityType,
      lastActivitySummary: labelParts.join(' '),
      lastActivityAt: ts,
      currentTaskLabel: labelParts.join(' '),
    };
  }
  return entry;
}

export function buildEmployeeLiveLocations(state: DbState): EmployeeLiveStatus[] {
  const nowMs = Date.now();
  const ONLINE_WINDOW_MS = 10 * 60 * 1000;
  const today = new Date().toISOString().slice(0, 10);
  const activities = state.employeeActivities || [];
  return state.users
    .filter((u) => (u.role === 'SALESMAN' || u.role === 'DELIVERY_BOY') && !u.isDisabled)
    .map((u) => {
      const updatedMs = u.currentLocation?.updatedAt ? Date.parse(u.currentLocation.updatedAt) : 0;
      const isOnline =
        u.dutyStatus === 'ON' &&
        Boolean(u.gpsConsentGiven) &&
        updatedMs > 0 &&
        nowMs - updatedMs <= ONLINE_WINDOW_MS;
      const visitedRetailerIds = Array.from(
        new Set(
          u.role === 'SALESMAN'
            ? state.shopVisits
                .filter((v) => v.salesmanId === u.id && v.visitDate === today)
                .map((v) => v.retailerId)
            : state.orders
                .filter(
                  (o) =>
                    o.deliveryBoyId === u.id &&
                    (o.deliveredAt || '').slice(0, 10) === today &&
                    ['DELIVERED', 'PARTIALLY_DELIVERED'].includes(o.status)
                )
                .map((o) => o.retailerId)
        )
      );
      const latestAct = activities.find((a) => a.employeeId === u.id);
      return {
        userId: u.id,
        userName: u.name,
        employeeId: u.employeeId,
        role: u.role as 'SALESMAN' | 'DELIVERY_BOY',
        phone: u.phone,
        dutyStatus: u.dutyStatus || 'OFF',
        consentGiven: Boolean(u.gpsConsentGiven),
        consentAt: u.gpsConsentAt,
        lat: u.currentLocation?.lat,
        lng: u.currentLocation?.lng,
        accuracy: u.currentLocation?.accuracy,
        address: u.currentLocation?.address,
        isOnline,
        lastUpdatedAt: u.currentLocation?.updatedAt || u.dutyUpdatedAt,
        assignedRoute: u.assignedRoute,
        assignedBeat: u.assignedBeat,
        visitedRetailerIds,
        currentActivity:
          latestAct?.activityType ||
          u.lastActivityType ||
          (u.dutyStatus === 'ON' ? 'DUTY_STARTED' : 'DUTY_COMPLETED'),
        currentActivityAt: latestAct?.timestamp || u.lastActivityAt || u.dutyUpdatedAt,
        currentShopName: latestAct?.shopName,
        currentOrderNumber: latestAct?.orderNumber,
      };
    });
}

export function saveState(state: DbState): void {
  withDbTransaction(() => {
    (Object.keys(state) as Array<keyof DbState>).forEach((k) => {
      writeKey(k, state[k]);
    });
  });
}

export function recalculateOrderTotalsServer(_order: Order, _state: DbState, _usePackedQty = false) {
  // Operational ERP policy: Monika Industries uses BUSY Enterprises 21 for rates, GST, and financial totals.
  return {
    subtotal: 0,
    schemeDiscount: 0,
    taxAmount: 0,
    totalAmount: 0,
  };
}

export function resetStateToSeed(): DbState {
  const fresh = getInitialState();
  saveState(fresh);
  db.prepare('DELETE FROM login_attempts').run();
  return fresh;
}

// ============================================================================
// SESSIONS, REVOCATION, PASSWORD RESET TOKENS & LOCKOUT
// ============================================================================
export function createSession(
  user: StoredUser,
  meta?: {
    deviceInfo?: string;
    ipAddress?: string;
    loginMethod?: string;
    expiryHours?: number;
    impersonatedBy?: { id: string; name: string; role: User['role']; startedAt?: string } | null;
  }
): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  const state = loadState();
  const hours = meta?.expiryHours || state.securityPolicy?.sessionExpiryHours || 168;
  const expiresAt = Date.now() + 1000 * 60 * 60 * hours;
  const imp = meta?.impersonatedBy || null;
  db.prepare(
    `INSERT INTO sessions (token, user_id, role, created_at, expires_at, device_info, ip_address, login_method, last_active_at, impersonated_by_id, impersonated_by_name, impersonated_by_role, impersonation_started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    token,
    user.id,
    user.role,
    now,
    expiresAt,
    (meta?.deviceInfo || 'Web Browser').slice(0, 120),
    meta?.ipAddress || '127.0.0.1',
    meta?.loginMethod || 'PASSWORD',
    now,
    imp?.id || null,
    imp?.name || null,
    imp?.role || null,
    imp ? imp.startedAt || now : null
  );
  return token;
}

export function getSessionImpersonation(token: string | undefined, state?: DbState): ImpersonationSessionInfo | null {
  if (!token) return null;
  const row = db
    .prepare(
      'SELECT impersonated_by_id, impersonated_by_name, impersonated_by_role, impersonation_started_at, expires_at FROM sessions WHERE token = ?'
    )
    .get(token) as
    | {
        impersonated_by_id: string | null;
        impersonated_by_name: string | null;
        impersonated_by_role: User['role'] | null;
        impersonation_started_at: string | null;
        expires_at: number;
      }
    | undefined;
  if (!row || Date.now() > row.expires_at || !row.impersonated_by_id || !row.impersonated_by_role) {
    return null;
  }
  const st = state || loadState();
  const orig = st.users.find((u) => u.id === row.impersonated_by_id);
  if (!orig || !isAdminRole(orig.role) || isUserAccountBlocked(orig, st)) {
    return null;
  }
  return {
    impersonatedById: orig.id,
    impersonatedByName: orig.name || row.impersonated_by_name || 'Admin',
    impersonatedByRole: orig.role,
    originalRole: orig.role,
    startedAt: row.impersonation_started_at || new Date().toISOString(),
  };
}

export function resolveChatUploadPath(storageName: string): string {
  const safeBase = path.basename(String(storageName || '').trim());
  const root = path.resolve(CHAT_UPLOADS_DIR);
  const full = path.resolve(root, safeBase);
  if (!safeBase || !full.startsWith(root + path.sep)) {
    throw new Error('Invalid chat upload path');
  }
  return full;
}

export function seedChatGroupsForState(state: DbState): void {
  const admins = state.users.filter((u) => isAdminRole(u.role) && !isUserAccountBlocked(u, state));
  const creator = admins.find((u) => u.id === 'u-admin-1') || admins[0] || state.users[0];
  const creatorId = creator?.id || 'u-admin-1';
  const creatorName = creator?.name || 'Admin';
  const now = new Date().toISOString();

  const defaultGroups: Array<{
    id: string;
    slug: string;
    name: string;
    description: string;
    category: string;
    adminOnlySend: boolean;
    isAnnouncementOnly: boolean;
    roles: Array<User['role']>;
  }> = [
    {
      id: 'grp-general',
      slug: 'general-staff',
      name: 'General Staff Group',
      description: 'All Monika Industries internal staff & operations team',
      category: 'GENERAL',
      adminOnlySend: false,
      isAnnouncementOnly: false,
      roles: ['ADMIN', 'BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY', 'DESIGN_MANAGER', 'CUSTOM_EMPLOYEE'],
    },
    {
      id: 'grp-sales',
      slug: 'sales-team',
      name: 'Sales Team Group',
      description: 'Salesmen, Beat coordination, Biller & Admin',
      category: 'SALES',
      adminOnlySend: false,
      isAnnouncementOnly: false,
      roles: ['ADMIN', 'BILLER', 'SALESMAN'],
    },
    {
      id: 'grp-packing',
      slug: 'packing-team',
      name: 'Packing Team Group',
      description: 'Warehouse Packers, Dispatch coordinators, Billers & Admin',
      category: 'PACKING',
      adminOnlySend: false,
      isAnnouncementOnly: false,
      roles: ['ADMIN', 'BILLER', 'PACKER'],
    },
    {
      id: 'grp-delivery',
      slug: 'delivery-team',
      name: 'Delivery Team Group',
      description: 'Delivery Boys, Dispatch Billers & Admin',
      category: 'DELIVERY',
      adminOnlySend: false,
      isAnnouncementOnly: false,
      roles: ['ADMIN', 'BILLER', 'DELIVERY_BOY'],
    },
    {
      id: 'grp-office',
      slug: 'office-biller',
      name: 'Office / Biller Group',
      description: 'Billing Desk, Accounts, Management & Design',
      category: 'OFFICE',
      adminOnlySend: false,
      isAnnouncementOnly: false,
      roles: ['ADMIN', 'BILLER', 'DESIGN_MANAGER'],
    },
    {
      id: 'grp-announcements',
      slug: 'admin-announcements',
      name: 'Admin Announcements Group',
      description: 'Official announcements & circulars (Admins only send)',
      category: 'ANNOUNCEMENT',
      adminOnlySend: true,
      isAnnouncementOnly: true,
      roles: ['ADMIN', 'BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY', 'DESIGN_MANAGER', 'CUSTOM_EMPLOYEE'],
    },
  ];

  const insertGroup = db.prepare(
    `INSERT OR IGNORE INTO chat_groups (id, slug, name, description, category, admin_only_send, is_announcement_only, is_system_default, retention_days, is_archived, created_by_id, created_by_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 365, 0, ?, ?, ?, ?)`
  );
  const insertMember = db.prepare(
    `INSERT OR IGNORE INTO chat_group_members (group_id, user_id, is_group_admin, joined_at)
     VALUES (?, ?, ?, ?)`
  );

  for (const g of defaultGroups) {
    insertGroup.run(
      g.id,
      g.slug,
      g.name,
      g.description,
      g.category,
      g.adminOnlySend ? 1 : 0,
      g.isAnnouncementOnly ? 1 : 0,
      creatorId,
      creatorName,
      now,
      now
    );
    const eligibleStaff = state.users.filter(
      (u) => u.role !== 'RETAILER' && !isUserAccountBlocked(u, state) && g.roles.includes(u.role)
    );
    for (const stUser of eligibleStaff) {
      insertMember.run(g.id, stUser.id, isAdminRole(stUser.role) ? 1 : 0, now);
    }
  }
}

export function isUserAccountBlocked(user: StoredUser, state: DbState): boolean {
  if (user.isBlocked || user.isDisabled) return true;
  if (user.status === 'INACTIVE') return true;
  if (user.employmentStatus === 'SUSPENDED' || user.employmentStatus === 'RESIGNED' || user.employmentStatus === 'INACTIVE') {
    return true;
  }
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) return true;
  if (user.role === 'RETAILER' && user.retailerId) {
    const ret = state.retailers.find((r) => r.id === user.retailerId);
    if (
      ret &&
      (ret.status === 'BLOCKED' ||
        ret.fullLoginLocked ||
        ret.holdMode === 'LOGIN_BLOCK' ||
        ret.holdMode === 'INACTIVE_CLOSED')
    ) {
      return true;
    }
  }
  return false;
}

export function getSessionUser(token: string | undefined): StoredUser | null {
  if (!token) return null;
  const row = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token = ?')
    .get(token) as { user_id: string; expires_at: number } | undefined;
  if (!row) return null;
  if (Date.now() > row.expires_at) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const state = loadState();
  const user = state.users.find((u) => u.id === row.user_id) || null;
  if (!user || isUserAccountBlocked(user, state)) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  // Touch last_active_at
  db.prepare('UPDATE sessions SET last_active_at = ? WHERE token = ?').run(new Date().toISOString(), token);
  return user;
}

export function deleteSession(token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function listActiveSessions(state: DbState): ActiveSessionInfo[] {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  const rows = db
    .prepare('SELECT token, user_id, role, created_at, expires_at, device_info, ip_address, login_method, last_active_at FROM sessions ORDER BY created_at DESC')
    .all() as Array<{
    token: string;
    user_id: string;
    role: User['role'];
    created_at: string;
    expires_at: number;
    device_info: string;
    ip_address: string;
    login_method: string;
    last_active_at: string;
  }>;
  return rows.map((r) => {
    const u = state.users.find((usr) => usr.id === r.user_id);
    const sid = crypto.createHash('sha256').update(r.token).digest('hex').slice(0, 12);
    return {
      sessionId: sid,
      tokenPreview: `${r.token.slice(0, 6)}...${r.token.slice(-4)}`,
      userId: r.user_id,
      userName: u?.name || r.user_id,
      role: (u?.role || r.role) as User['role'],
      deviceInfo: r.device_info || 'Web Browser',
      ipAddress: r.ip_address || '127.0.0.1',
      loginMethod: r.login_method || 'PASSWORD',
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at || r.created_at,
      expiresAt: r.expires_at,
    };
  });
}

export function revokeSessionById(sessionId: string): boolean {
  const rows = db.prepare('SELECT token FROM sessions').all() as Array<{ token: string }>;
  for (const r of rows) {
    const sid = crypto.createHash('sha256').update(r.token).digest('hex').slice(0, 12);
    if (sid === sessionId || r.token === sessionId) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(r.token);
      return true;
    }
  }
  return false;
}

export function revokeAllUserSessions(userId: string): number {
  const res = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  return Number(res.changes || 0);
}

export const ACCOUNT_LOCKED_MESSAGE =
  'Your account has been locked due to multiple unsuccessful login attempts. Please contact Admin/Biller or try after the lock period.';

export interface LoginSecurityEventRow {
  id: string;
  userId?: string;
  username?: string;
  role?: string;
  attemptedIdentifier: string;
  eventType:
    | 'LOGIN_SUCCESS'
    | 'LOGIN_FAILED'
    | 'LOGIN_LOCKED_5_FAILS'
    | 'LOGIN_BLOCKED_LOCKED'
    | 'LOGIN_BLOCKED_STATUS'
    | 'OTP_LOGIN_FAILED'
    | 'OTP_LOGIN_BLOCKED_LOCKED'
    | 'OTP_LOGIN_SUCCESS'
    | 'SUSPICIOUS_PATTERN'
    | 'RATE_LIMITED'
    | 'PASSWORD_RESET_SUCCESS'
    | 'PASSWORD_CHANGED';
  ipAddress: string;
  deviceInfo: string;
  failureReason?: string;
  attemptNumber: number;
  createdAt: string;
}

export interface AccountLockHistoryRow {
  id: string;
  userId: string;
  username?: string;
  userName?: string;
  userRole?: string;
  action:
    | 'AUTO_LOCKED_5_FAILS'
    | 'LOCK_EXPIRED_CLEARED'
    | 'MANUAL_UNLOCK'
    | 'RESET_PASSWORD_AND_UNLOCK'
    | 'SUSPENDED'
    | 'REACTIVATED';
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  reason: string;
  ipAddress?: string;
  deviceInfo?: string;
  lockedUntil?: string;
  failedAttemptsAtEvent: number;
  createdAt: string;
}

export function getCanonicalLockKey(userId: string): string {
  return `uid:${userId.trim().toLowerCase()}`;
}

export function getRawAttemptKey(identifier: string): string {
  return `id:${identifier.trim().toLowerCase()}`;
}

export function logLoginSecurityEvent(entry: Omit<LoginSecurityEventRow, 'id' | 'createdAt'> & { createdAt?: string }): LoginSecurityEventRow {
  const id = `lse-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = entry.createdAt || new Date().toISOString();
  db.prepare(
    `INSERT INTO login_security_events
      (id, user_id, username, role, attempted_identifier, event_type, ip_address, device_info, failure_reason, attempt_number, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.userId || null,
    entry.username || null,
    entry.role || null,
    String(entry.attemptedIdentifier || '').slice(0, 140),
    entry.eventType,
    String(entry.ipAddress || '127.0.0.1').slice(0, 80),
    String(entry.deviceInfo || 'Web Browser').slice(0, 220),
    entry.failureReason ? String(entry.failureReason).slice(0, 240) : null,
    Number(entry.attemptNumber || 0),
    createdAt
  );
  return {
    id,
    ...entry,
    createdAt,
  };
}

export function logAccountLockHistory(entry: Omit<AccountLockHistoryRow, 'id' | 'createdAt'> & { createdAt?: string }): AccountLockHistoryRow {
  const id = `alh-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = entry.createdAt || new Date().toISOString();
  db.prepare(
    `INSERT INTO account_lock_history
      (id, user_id, username, user_name, user_role, action, actor_id, actor_name, actor_role, reason, ip_address, device_info, locked_until, failed_attempts_at_event, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.userId,
    entry.username || null,
    entry.userName || null,
    entry.userRole || null,
    entry.action,
    entry.actorId || null,
    entry.actorName || null,
    entry.actorRole || null,
    String(entry.reason || '').slice(0, 300),
    entry.ipAddress ? String(entry.ipAddress).slice(0, 80) : null,
    entry.deviceInfo ? String(entry.deviceInfo).slice(0, 220) : null,
    entry.lockedUntil || null,
    Number(entry.failedAttemptsAtEvent || 0),
    createdAt
  );
  return {
    id,
    ...entry,
    createdAt,
  };
}

export function listLoginSecurityEvents(options?: {
  limit?: number;
  userIds?: string[];
  eventType?: string;
}): LoginSecurityEventRow[] {
  const limit = Math.min(500, Math.max(10, Number(options?.limit || 150)));
  const rows = db
    .prepare(
      `SELECT id, user_id, username, role, attempted_identifier, event_type, ip_address, device_info, failure_reason, attempt_number, created_at
       FROM login_security_events
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    user_id: string | null;
    username: string | null;
    role: string | null;
    attempted_identifier: string;
    event_type: LoginSecurityEventRow['eventType'];
    ip_address: string;
    device_info: string;
    failure_reason: string | null;
    attempt_number: number;
    created_at: string;
  }>;
  const allowedSet = options?.userIds ? new Set(options.userIds) : null;
  return rows
    .filter((r) => (!allowedSet || (r.user_id && allowedSet.has(r.user_id))) && (!options?.eventType || r.event_type === options.eventType))
    .map((r) => ({
      id: r.id,
      userId: r.user_id || undefined,
      username: r.username || undefined,
      role: r.role || undefined,
      attemptedIdentifier: r.attempted_identifier,
      eventType: r.event_type,
      ipAddress: r.ip_address,
      deviceInfo: r.device_info,
      failureReason: r.failure_reason || undefined,
      attemptNumber: Number(r.attempt_number || 0),
      createdAt: r.created_at,
    }));
}

export function listAccountLockHistory(options?: {
  limit?: number;
  userIds?: string[];
}): AccountLockHistoryRow[] {
  const limit = Math.min(500, Math.max(10, Number(options?.limit || 150)));
  const rows = db
    .prepare(
      `SELECT id, user_id, username, user_name, user_role, action, actor_id, actor_name, actor_role, reason, ip_address, device_info, locked_until, failed_attempts_at_event, created_at
       FROM account_lock_history
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    user_id: string;
    username: string | null;
    user_name: string | null;
    user_role: string | null;
    action: AccountLockHistoryRow['action'];
    actor_id: string | null;
    actor_name: string | null;
    actor_role: string | null;
    reason: string;
    ip_address: string | null;
    device_info: string | null;
    locked_until: string | null;
    failed_attempts_at_event: number;
    created_at: string;
  }>;
  const allowedSet = options?.userIds ? new Set(options.userIds) : null;
  return rows
    .filter((r) => !allowedSet || allowedSet.has(r.user_id))
    .map((r) => ({
      id: r.id,
      userId: r.user_id,
      username: r.username || undefined,
      userName: r.user_name || undefined,
      userRole: r.user_role || undefined,
      action: r.action,
      actorId: r.actor_id || undefined,
      actorName: r.actor_name || undefined,
      actorRole: r.actor_role || undefined,
      reason: r.reason,
      ipAddress: r.ip_address || undefined,
      deviceInfo: r.device_info || undefined,
      lockedUntil: r.locked_until || undefined,
      failedAttemptsAtEvent: Number(r.failed_attempts_at_event || 0),
      createdAt: r.created_at,
    }));
}

export function detectSuspiciousIpPattern(ipAddress: string): {
  suspicious: boolean;
  distinctTargets: number;
  recentFailures: number;
} {
  const sinceIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COUNT(DISTINCT LOWER(attempted_identifier)) AS distinct_targets
       FROM login_security_events
       WHERE ip_address = ?
         AND created_at >= ?
         AND event_type IN ('LOGIN_FAILED', 'LOGIN_LOCKED_5_FAILS', 'OTP_LOGIN_FAILED')`
    )
    .get(ipAddress, sinceIso) as { cnt: number; distinct_targets: number } | undefined;
  const recentFailures = Number(row?.cnt || 0);
  const distinctTargets = Number(row?.distinct_targets || 0);
  const suspicious = distinctTargets >= 3 || recentFailures >= 10;
  return { suspicious, distinctTargets, recentFailures };
}

export function checkLoginLockout(identifier: string): { locked: boolean; remainingSeconds: number; lockedUntil?: string; attempts?: number } {
  const norm = identifier.trim().toLowerCase();
  const candidates = Array.from(new Set([norm, `id:${norm}`]));
  for (const key of candidates) {
    const row = db
      .prepare('SELECT attempts, locked_until FROM login_attempts WHERE identifier = ?')
      .get(key) as { attempts: number; locked_until: number } | undefined;
    if (row && row.locked_until && row.locked_until > Date.now()) {
      return {
        locked: true,
        remainingSeconds: Math.ceil((row.locked_until - Date.now()) / 1000),
        lockedUntil: new Date(row.locked_until).toISOString(),
        attempts: row.attempts,
      };
    }
  }
  return { locked: false, remainingSeconds: 0 };
}

export function checkCanonicalAccountLock(
  user: StoredUser | undefined,
  rawIdentifier: string,
  state?: DbState
): { locked: boolean; remainingSeconds: number; lockedUntil?: string; attempts: number } {
  const now = Date.now();

  if (user) {
    const uidKey = getCanonicalLockKey(user.id);
    const row = db
      .prepare('SELECT attempts, locked_until FROM login_attempts WHERE identifier = ?')
      .get(uidKey) as { attempts: number; locked_until: number } | undefined;

    const userLockedMs = user.lockedUntil ? Date.parse(user.lockedUntil) : 0;
    const dbLockedMs = row?.locked_until || 0;
    const effectiveLockedMs = Math.max(Number.isFinite(userLockedMs) ? userLockedMs : 0, dbLockedMs);

    if (effectiveLockedMs > now) {
      return {
        locked: true,
        remainingSeconds: Math.ceil((effectiveLockedMs - now) / 1000),
        lockedUntil: new Date(effectiveLockedMs).toISOString(),
        attempts: Math.max(row?.attempts || 0, user.failedLoginAttempts || 0),
      };
    }

    // Lock has expired naturally — cleanly reset stale lock metadata so user gets a fresh 5-attempt window
    if ((userLockedMs > 0 && userLockedMs <= now) || (dbLockedMs > 0 && dbLockedMs <= now)) {
      db.prepare('DELETE FROM login_attempts WHERE identifier = ?').run(uidKey);
      if (state) {
        const stateUser = state.users.find((u) => u.id === user.id);
        if (stateUser && (stateUser.lockedUntil || (stateUser.failedLoginAttempts || 0) > 0)) {
          stateUser.lockedUntil = undefined;
          stateUser.lockedAt = undefined;
          stateUser.lockReason = undefined;
          stateUser.failedLoginAttempts = 0;
          saveState(state);
        }
      }
      logAccountLockHistory({
        userId: user.id,
        username: user.username,
        userName: user.name,
        userRole: user.role,
        action: 'LOCK_EXPIRED_CLEARED',
        actorName: 'System Security Policy',
        actorRole: 'SYSTEM',
        reason: '24-hour automatic lock period elapsed and account lock was cleared.',
        failedAttemptsAtEvent: 0,
      });
      return { locked: false, remainingSeconds: 0, attempts: 0 };
    }

    return {
      locked: false,
      remainingSeconds: 0,
      attempts: Math.max(row?.attempts || 0, user.failedLoginAttempts || 0),
    };
  }

  // Unknown identifier fallback (tracked without leaking account existence)
  const rawKey = getRawAttemptKey(rawIdentifier);
  const rawRow = db
    .prepare('SELECT attempts, locked_until FROM login_attempts WHERE identifier = ?')
    .get(rawKey) as { attempts: number; locked_until: number } | undefined;
  if (rawRow && rawRow.locked_until && rawRow.locked_until > now) {
    return {
      locked: true,
      remainingSeconds: Math.ceil((rawRow.locked_until - now) / 1000),
      lockedUntil: new Date(rawRow.locked_until).toISOString(),
      attempts: rawRow.attempts,
    };
  }
  return { locked: false, remainingSeconds: 0, attempts: rawRow?.attempts || 0 };
}

export function recordCanonicalFailedAttempt(params: {
  user?: StoredUser;
  rawIdentifier: string;
  ipAddress: string;
  deviceInfo: string;
  failureReason: string;
  state: DbState;
  eventType?: 'LOGIN_FAILED' | 'OTP_LOGIN_FAILED';
}): {
  locked: boolean;
  justLocked: boolean;
  attempts: number;
  maxAttempts: number;
  attemptsLeft: number;
  lockedUntil?: string;
  lockoutMinutes: number;
  revokedSessions: number;
} {
  const { user, rawIdentifier, ipAddress, deviceInfo, failureReason, state } = params;
  const maxAttempts = Math.min(5, Math.max(3, state.securityPolicy?.maxLoginAttempts || 5));
  const lockoutMinutes = Math.max(60, state.securityPolicy?.lockoutMinutes || 1440);
  const now = Date.now();
  const key = user ? getCanonicalLockKey(user.id) : getRawAttemptKey(rawIdentifier);

  const row = db
    .prepare('SELECT attempts, locked_until FROM login_attempts WHERE identifier = ?')
    .get(key) as { attempts: number; locked_until: number } | undefined;

  const prevAttempts = row && (!row.locked_until || row.locked_until <= now) ? row.attempts : 0;
  const nextAttempts = prevAttempts + 1;
  const triggeredLock = nextAttempts >= maxAttempts;
  const lockedUntilMs = triggeredLock ? now + lockoutMinutes * 60 * 1000 : 0;
  const lockedUntilIso = lockedUntilMs > 0 ? new Date(lockedUntilMs).toISOString() : undefined;

  db.prepare(
    `INSERT INTO login_attempts (identifier, attempts, locked_until) VALUES (?, ?, ?)
     ON CONFLICT(identifier) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until`
  ).run(key, nextAttempts, lockedUntilMs);

  let revokedSessions = 0;

  if (user) {
    const stateUser = state.users.find((u) => u.id === user.id);
    if (stateUser) {
      stateUser.failedLoginAttempts = nextAttempts;
      if (triggeredLock && lockedUntilIso) {
        stateUser.lockedUntil = lockedUntilIso;
        stateUser.lockedAt = new Date(now).toISOString();
        stateUser.lockReason = `Automatic 24-hour security lock after ${nextAttempts} consecutive unsuccessful login attempts`;
        revokedSessions = revokeAllUserSessions(stateUser.id);
      }
      saveState(state);
    }

    if (triggeredLock && lockedUntilIso) {
      logAccountLockHistory({
        userId: user.id,
        username: user.username,
        userName: user.name,
        userRole: user.role,
        action: 'AUTO_LOCKED_5_FAILS',
        actorName: 'System Security Policy',
        actorRole: 'SYSTEM',
        reason: `Account automatically locked for ${Math.round(lockoutMinutes / 60)} hours after ${nextAttempts} consecutive failed login attempts.`,
        ipAddress,
        deviceInfo,
        lockedUntil: lockedUntilIso,
        failedAttemptsAtEvent: nextAttempts,
      });
    }
  }

  logLoginSecurityEvent({
    userId: user?.id,
    username: user?.username,
    role: user?.role,
    attemptedIdentifier: rawIdentifier,
    eventType: triggeredLock ? 'LOGIN_LOCKED_5_FAILS' : (params.eventType || 'LOGIN_FAILED'),
    ipAddress,
    deviceInfo,
    failureReason,
    attemptNumber: nextAttempts,
  });

  return {
    locked: triggeredLock,
    justLocked: triggeredLock,
    attempts: nextAttempts,
    maxAttempts,
    attemptsLeft: Math.max(0, maxAttempts - nextAttempts),
    lockedUntil: lockedUntilIso,
    lockoutMinutes,
    revokedSessions,
  };
}

// ============================================================================
// CENTRALIZED UNIQUE USER ID SYSTEM (ATOMIC DB-LEVEL UNIQUENESS + AUDIT)
// ============================================================================
export const DUPLICATE_USER_ID_MESSAGE =
  'This User ID is already taken. Please choose another User ID.';

export function normalizeUserId(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function validateUserIdFormat(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeUserId(raw);
  if (!normalized || normalized.length < 3 || normalized.length > 48) {
    return {
      valid: false,
      normalized,
      error: 'User ID must be between 3 and 48 characters (letters, numbers, dot, underscore, or hyphen).',
    };
  }
  if (!/^[a-z0-9._-]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'User ID may only contain letters, numbers, dots (.), underscores (_), and hyphens (-).',
    };
  }
  return { valid: true, normalized };
}

export function syncUniqueUserIdRegistry(state?: DbState): {
  syncedCount: number;
  resolvedDuplicates: Array<{ userId: string; oldUserId: string; newUserId: string }>;
} {
  const st = state || loadState();
  const now = new Date().toISOString();
  const resolvedDuplicates: Array<{ userId: string; oldUserId: string; newUserId: string }> = [];
  let stateModified = false;

  const seenNormalized = new Set<string>();
  const assignments: Array<{ userId: string; normalized: string; display: string }> = [];

  for (const u of st.users) {
    const rawCandidate = String(u.username || u.employeeId || u.id || '').trim();
    let candidate = normalizeUserId(rawCandidate);
    if (!candidate) {
      candidate = normalizeUserId(u.id);
    }
    const originalCandidate = candidate;
    let suffix = 2;
    while (seenNormalized.has(candidate)) {
      candidate = `${originalCandidate}-${suffix}`;
      suffix += 1;
    }
    if (candidate !== normalizeUserId(u.username || '')) {
      const oldUid = String(u.username || '(unassigned)');
      u.username = candidate;
      stateModified = true;
      if (originalCandidate && originalCandidate !== candidate) {
        resolvedDuplicates.push({ userId: u.id, oldUserId: oldUid, newUserId: candidate });
        db.prepare(
          `INSERT INTO user_id_change_history
            (id, user_id, account_name, account_role, old_user_id, new_user_id, changed_by_id, changed_by_name, changed_by_role, reason, notification_channel, notification_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `uidh-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          u.id,
          u.name,
          u.role,
          oldUid,
          candidate,
          'system',
          'System Uniqueness Migration',
          'SYSTEM',
          'Duplicate User ID safely resolved without deleting any account prior to enforcing unique DB constraint.',
          'INTERNAL_AUDIT',
          'RECORDED',
          now
        );
      }
    }
    seenNormalized.add(candidate);
    assignments.push({ userId: u.id, normalized: candidate, display: candidate });
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM unique_user_ids').run();
    const ins = db.prepare(
      `INSERT INTO unique_user_ids (user_id, normalized_user_id, display_user_id, updated_at)
       VALUES (?, ?, ?, ?)`
    );
    for (const a of assignments) {
      ins.run(a.userId, a.normalized, a.display, now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (stateModified) {
    saveState(st);
  }
  return { syncedCount: assignments.length, resolvedDuplicates };
}

export function checkUserIdAvailability(
  candidateRaw: string,
  excludeUserId?: string,
  state?: DbState
): { available: boolean; normalized: string; error?: string; conflictUserId?: string } {
  const fmt = validateUserIdFormat(candidateRaw);
  if (!fmt.valid) {
    return { available: false, normalized: fmt.normalized, error: fmt.error };
  }
  const st = state || loadState();
  const row = db
    .prepare('SELECT user_id FROM unique_user_ids WHERE normalized_user_id = ? COLLATE NOCASE')
    .get(fmt.normalized) as { user_id: string } | undefined;
  if (row && row.user_id !== excludeUserId) {
    return {
      available: false,
      normalized: fmt.normalized,
      error: DUPLICATE_USER_ID_MESSAGE,
      conflictUserId: row.user_id,
    };
  }
  const stateConflict = st.users.find(
    (u) => u.id !== excludeUserId && normalizeUserId(u.username || '') === fmt.normalized
  );
  if (stateConflict) {
    return {
      available: false,
      normalized: fmt.normalized,
      error: DUPLICATE_USER_ID_MESSAGE,
      conflictUserId: stateConflict.id,
    };
  }
  // Also prevent claiming a pending shopkeeper's reserved code or requested/assigned loginId if different account
  const pendingRetConflict = st.retailers.find(
    (r) =>
      r.status !== 'APPROVED' &&
      (normalizeUserId(r.retailerCode || '') === fmt.normalized ||
        normalizeUserId(r.requestedUsername || '') === fmt.normalized ||
        normalizeUserId(r.loginId || '') === fmt.normalized) &&
      !st.users.some((u) => u.id === excludeUserId && u.retailerId === r.id)
  );
  if (pendingRetConflict) {
    return {
      available: false,
      normalized: fmt.normalized,
      error: DUPLICATE_USER_ID_MESSAGE,
    };
  }
  return { available: true, normalized: fmt.normalized };
}

export function claimUniqueUserIdAtomic(
  userId: string,
  candidateRaw: string
): { ok: true; normalized: string } | { ok: false; error: string } {
  const fmt = validateUserIdFormat(candidateRaw);
  if (!fmt.valid) {
    return { ok: false, error: fmt.error || 'Invalid User ID.' };
  }
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const existingOwner = db
      .prepare('SELECT user_id FROM unique_user_ids WHERE normalized_user_id = ? COLLATE NOCASE')
      .get(fmt.normalized) as { user_id: string } | undefined;
    if (existingOwner && existingOwner.user_id !== userId) {
      db.exec('ROLLBACK');
      return { ok: false, error: DUPLICATE_USER_ID_MESSAGE };
    }
    db.prepare(
      `INSERT INTO unique_user_ids (user_id, normalized_user_id, display_user_id, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         normalized_user_id = excluded.normalized_user_id,
         display_user_id = excluded.display_user_id,
         updated_at = excluded.updated_at`
    ).run(userId, fmt.normalized, fmt.normalized, now);
    db.exec('COMMIT');
    return { ok: true, normalized: fmt.normalized };
  } catch (err: unknown) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    const msg = String((err as Error)?.message || '');
    if (msg.toLowerCase().includes('unique')) {
      return { ok: false, error: DUPLICATE_USER_ID_MESSAGE };
    }
    return { ok: false, error: msg || DUPLICATE_USER_ID_MESSAGE };
  }
}

export function changeUniqueUserIdAtomic(params: {
  targetUser: StoredUser;
  newRawUserId: string;
  actor: { id: string; name: string; role: string };
  reason: string;
  notificationChannel: string;
  notificationStatus: string;
  state: DbState;
}): { ok: true; oldUserId: string; newUserId: string; historyRecord: UserIdChangeHistoryRecord } | { ok: false; error: string } {
  const { targetUser, newRawUserId, actor, reason, notificationChannel, notificationStatus, state } = params;
  const fmt = validateUserIdFormat(newRawUserId);
  if (!fmt.valid) {
    return { ok: false, error: fmt.error || 'Invalid User ID format.' };
  }
  const oldUserId = normalizeUserId(targetUser.username || targetUser.employeeId || targetUser.id);
  if (fmt.normalized === oldUserId) {
    return { ok: false, error: 'New User ID must be different from the current User ID.' };
  }

  // Ensure no conflict in state.users as well
  const conflictInState = state.users.find(
    (u) => u.id !== targetUser.id && normalizeUserId(u.username || '') === fmt.normalized
  );
  if (conflictInState) {
    return { ok: false, error: DUPLICATE_USER_ID_MESSAGE };
  }

  const now = new Date().toISOString();
  const histId = `uidh-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    const existingOwner = db
      .prepare('SELECT user_id FROM unique_user_ids WHERE normalized_user_id = ? COLLATE NOCASE')
      .get(fmt.normalized) as { user_id: string } | undefined;
    if (existingOwner && existingOwner.user_id !== targetUser.id) {
      db.exec('ROLLBACK');
      return { ok: false, error: DUPLICATE_USER_ID_MESSAGE };
    }

    db.prepare(
      `INSERT INTO unique_user_ids (user_id, normalized_user_id, display_user_id, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         normalized_user_id = excluded.normalized_user_id,
         display_user_id = excluded.display_user_id,
         updated_at = excluded.updated_at`
    ).run(targetUser.id, fmt.normalized, fmt.normalized, now);

    db.prepare(
      `INSERT INTO user_id_change_history
        (id, user_id, account_name, account_role, old_user_id, new_user_id, changed_by_id, changed_by_name, changed_by_role, reason, notification_channel, notification_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      histId,
      targetUser.id,
      targetUser.name,
      targetUser.role,
      oldUserId,
      fmt.normalized,
      actor.id,
      actor.name,
      actor.role,
      reason.slice(0, 300),
      notificationChannel,
      notificationStatus,
      now
    );

    db.exec('COMMIT');
  } catch (err: unknown) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    const msg = String((err as Error)?.message || '');
    if (msg.toLowerCase().includes('unique')) {
      return { ok: false, error: DUPLICATE_USER_ID_MESSAGE };
    }
    return { ok: false, error: msg || DUPLICATE_USER_ID_MESSAGE };
  }

  // Update the SAME internal account (preserving user.id & all orders/payments/attendance/salary/history)
  targetUser.username = fmt.normalized;
  if (targetUser.role === 'RETAILER' && targetUser.retailerId) {
    const ret = state.retailers.find((r) => r.id === targetUser.retailerId);
    if (ret) {
      ret.loginId = fmt.normalized;
    }
  }
  targetUser.editHistory = [
    {
      id: histId,
      editedBy: actor.name,
      editedByRole: actor.role as User['role'],
      field: 'username',
      oldValue: oldUserId,
      newValue: fmt.normalized,
      reason,
      timestamp: now,
    },
    ...(targetUser.editHistory || []),
  ].slice(0, 80);

  // Revoke existing sessions so old User ID sessions cannot persist
  revokeAllUserSessions(targetUser.id);
  clearCanonicalLoginLock(targetUser, state, [oldUserId]);
  saveState(state);

  return {
    ok: true,
    oldUserId,
    newUserId: fmt.normalized,
    historyRecord: {
      id: histId,
      userId: targetUser.id,
      accountName: targetUser.name,
      accountRole: targetUser.role,
      oldUserId,
      newUserId: fmt.normalized,
      changedById: actor.id,
      changedByName: actor.name,
      changedByRole: actor.role,
      reason,
      notificationChannel,
      notificationStatus,
      createdAt: now,
    },
  };
}

export function listUserIdChangeHistory(options?: {
  limit?: number;
  userIds?: string[];
}): UserIdChangeHistoryRecord[] {
  const limit = Math.min(300, Math.max(10, Number(options?.limit || 120)));
  const rows = db
    .prepare(
      `SELECT id, user_id, account_name, account_role, old_user_id, new_user_id, changed_by_id, changed_by_name, changed_by_role, reason, notification_channel, notification_status, created_at
       FROM user_id_change_history
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    user_id: string;
    account_name: string;
    account_role: string;
    old_user_id: string;
    new_user_id: string;
    changed_by_id: string;
    changed_by_name: string;
    changed_by_role: string;
    reason: string;
    notification_channel: string;
    notification_status: string;
    created_at: string;
  }>;
  const allow = options?.userIds ? new Set(options.userIds) : null;
  return rows
    .filter((r) => !allow || allow.has(r.user_id))
    .map((r) => ({
      id: r.id,
      userId: r.user_id,
      accountName: r.account_name,
      accountRole: r.account_role,
      oldUserId: r.old_user_id,
      newUserId: r.new_user_id,
      changedById: r.changed_by_id,
      changedByName: r.changed_by_name,
      changedByRole: r.changed_by_role,
      reason: r.reason,
      notificationChannel: r.notification_channel,
      notificationStatus: r.notification_status,
      createdAt: r.created_at,
    }));
}

// ============================================================================
// DESIGNER MANAGER STUDIO PERSISTENCE & VERSION HISTORY
// ============================================================================
function mergeDesignerStudioWithDefaults(raw: Partial<DesignerStudioConfig> | undefined): DesignerStudioConfig {
  const d = structuredClone(DEFAULT_DESIGNER_STUDIO_CONFIG);
  if (!raw || typeof raw !== 'object') return d;
  return {
    ...d,
    ...raw,
    colors: { ...d.colors, ...(raw.colors || {}) },
    customPresets: Array.isArray(raw.customPresets) ? raw.customPresets : d.customPresets,
    typography: { ...d.typography, ...(raw.typography || {}) },
    layout: { ...d.layout, ...(raw.layout || {}) },
    responsive: { ...d.responsive, ...(raw.responsive || {}) },
    homeSections: Array.isArray(raw.homeSections) && raw.homeSections.length > 0 ? raw.homeSections : d.homeSections,
    productCatalogueDisplay: { ...d.productCatalogueDisplay, ...(raw.productCatalogueDisplay || {}) },
    companyCategoryDisplay: {
      ...d.companyCategoryDisplay,
      ...(raw.companyCategoryDisplay || {}),
      companyOverrides: Array.isArray(raw.companyCategoryDisplay?.companyOverrides)
        ? raw.companyCategoryDisplay!.companyOverrides
        : d.companyCategoryDisplay.companyOverrides,
      categoryOverrides: Array.isArray(raw.companyCategoryDisplay?.categoryOverrides)
        ? raw.companyCategoryDisplay!.categoryOverrides
        : d.companyCategoryDisplay.categoryOverrides,
    },
    contactControl: {
      ...d.contactControl,
      ...(raw.contactControl || {}),
      fields:
        Array.isArray(raw.contactControl?.fields) && raw.contactControl!.fields.length > 0
          ? raw.contactControl!.fields
          : d.contactControl.fields,
    },
    shopkeeperPortalDesign: {
      ...d.shopkeeperPortalDesign,
      ...(raw.shopkeeperPortalDesign || {}),
      sections: {
        ...d.shopkeeperPortalDesign.sections,
        ...(raw.shopkeeperPortalDesign?.sections || {}),
      },
    },
    shopkeeperContactDisplay: { ...d.shopkeeperContactDisplay, ...(raw.shopkeeperContactDisplay || {}) },
    banners: Array.isArray(raw.banners) ? raw.banners : d.banners,
    navigationItems: Array.isArray(raw.navigationItems) && raw.navigationItems.length > 0 ? raw.navigationItems : d.navigationItems,
    appAppearance: { ...d.appAppearance, ...(raw.appAppearance || {}) },
    homePageBuilder: mergeHomePageBuilderWithDefaults(raw.homePageBuilder),
  };
}

// ============================================================================
// MANAGED TERMS & CONDITIONS + HISTORICAL ACCEPTANCE PRESERVATION
// ============================================================================
export function listManagedTermsDocuments(): ManagedTermsDocument[] {
  const rows = db.prepare('SELECT id, scope, doc_json FROM managed_terms_documents').all() as Array<{
    id: string;
    scope: string;
    doc_json: string;
  }>;
  const byScope = new Map<string, ManagedTermsDocument>();
  for (const def of DEFAULT_MANAGED_TERMS) {
    byScope.set(def.scope, structuredClone(def));
  }
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.doc_json) as ManagedTermsDocument;
      if (parsed && parsed.scope) byScope.set(parsed.scope, parsed);
    } catch {
      // skip corrupted
    }
  }
  return Array.from(byScope.values());
}

export function saveManagedTermsDocument(params: {
  scope: TermsScopeKey;
  titleEn: string;
  titleHi: string;
  sections: ManagedTermsDocument['sections'];
  publish: boolean;
  requireReacceptance?: boolean;
  actorName: string;
}): ManagedTermsDocument {
  const existing = listManagedTermsDocuments().find((d) => d.scope === params.scope);
  const now = new Date().toISOString();
  const base: ManagedTermsDocument = existing
    ? structuredClone(existing)
    : {
        id: `terms-${params.scope.toLowerCase()}`,
        scope: params.scope,
        titleEn: params.titleEn,
        titleHi: params.titleHi,
        status: 'DRAFT',
        versionNumber: 1,
        requireReacceptance: Boolean(params.requireReacceptance),
        sections: [],
        updatedBy: params.actorName,
        updatedAt: now,
        previousVersions: [],
      };

  const cleanSections = (params.sections || []).map((s, idx) => ({
    id: String(s.id || `ts-${Date.now()}-${idx}`),
    heading: String(s.heading || '').trim().slice(0, 180),
    body: String(s.body || '').trim().slice(0, 4000),
    listStyle: (s.listStyle === 'BULLETS' || s.listStyle === 'NUMBERED' ? s.listStyle : 'PARAGRAPH') as
      | 'PARAGRAPH'
      | 'BULLETS'
      | 'NUMBERED',
    order: idx,
  }));

  if (params.publish) {
    if (base.status === 'PUBLISHED' && base.publishedAt) {
      base.previousVersions = [
        {
          versionNumber: base.versionNumber,
          publishedAt: base.publishedAt,
          publishedBy: base.publishedBy || base.updatedBy,
          titleEn: base.titleEn,
          sections: structuredClone(base.sections),
        },
        ...(base.previousVersions || []),
      ].slice(0, 25);
      base.versionNumber = (base.versionNumber || 1) + 1;
    }
    base.status = 'PUBLISHED';
    base.publishedAt = now;
    base.publishedBy = params.actorName;
  } else {
    base.status = 'DRAFT';
  }

  base.titleEn = String(params.titleEn || base.titleEn).trim().slice(0, 160);
  base.titleHi = String(params.titleHi || base.titleHi).trim().slice(0, 160);
  base.sections = cleanSections;
  if (typeof params.requireReacceptance === 'boolean') {
    base.requireReacceptance = params.requireReacceptance;
  }
  base.updatedBy = params.actorName;
  base.updatedAt = now;

  db.prepare(
    `INSERT INTO managed_terms_documents (id, scope, doc_json, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(scope) DO UPDATE SET doc_json = excluded.doc_json, updated_at = excluded.updated_at`
  ).run(base.id, base.scope, JSON.stringify(base), now);

  return base;
}

export function restoreManagedTermsVersion(
  scope: TermsScopeKey,
  versionNumber: number,
  actorName: string
): { ok: true; document: ManagedTermsDocument } | { ok: false; error: string } {
  const existing = listManagedTermsDocuments().find((d) => d.scope === scope);
  if (!existing) return { ok: false, error: 'Terms document not found.' };
  const prev = (existing.previousVersions || []).find((v) => v.versionNumber === versionNumber);
  if (!prev) return { ok: false, error: `Version v${versionNumber} not found in history.` };
  const restored = saveManagedTermsDocument({
    scope,
    titleEn: prev.titleEn,
    titleHi: existing.titleHi,
    sections: prev.sections,
    publish: true,
    requireReacceptance: existing.requireReacceptance,
    actorName,
  });
  return { ok: true, document: restored };
}

export function deleteDraftManagedTerms(scope: TermsScopeKey): { ok: boolean; error?: string } {
  const existing = listManagedTermsDocuments().find((d) => d.scope === scope);
  if (!existing || existing.status !== 'DRAFT') {
    return { ok: false, error: 'Only unpublished DRAFT terms can be deleted.' };
  }
  db.prepare('DELETE FROM managed_terms_documents WHERE scope = ?').run(scope);
  return { ok: true };
}

export function recordTermsAcceptance(params: {
  userId: string;
  retailerId?: string;
  userName: string;
  scope: TermsScopeKey;
  contextRef?: string;
}): ManagedTermsAcceptanceRecord | null {
  const doc = listManagedTermsDocuments().find((d) => d.scope === params.scope && d.status === 'PUBLISHED');
  if (!doc) return null;
  const id = `tacc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const acceptedAt = new Date().toISOString();
  const snapshotJson = JSON.stringify({
    titleEn: doc.titleEn,
    titleHi: doc.titleHi,
    versionNumber: doc.versionNumber,
    sections: doc.sections,
  });
  db.prepare(
    `INSERT INTO terms_acceptance_records
      (id, user_id, retailer_id, user_name, scope, terms_doc_id, version_number, accepted_title, accepted_snapshot_json, accepted_at, context_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.retailerId || null,
    params.userName,
    params.scope,
    doc.id,
    doc.versionNumber,
    doc.titleEn,
    snapshotJson,
    acceptedAt,
    params.contextRef || null
  );
  return {
    id,
    userId: params.userId,
    retailerId: params.retailerId,
    userName: params.userName,
    scope: params.scope,
    termsDocId: doc.id,
    versionNumber: doc.versionNumber,
    acceptedTitle: doc.titleEn,
    acceptedSnapshotJson: snapshotJson,
    acceptedAt,
    contextRef: params.contextRef,
  };
}

export function listTermsAcceptanceRecords(options?: { userId?: string; scope?: TermsScopeKey; limit?: number }): ManagedTermsAcceptanceRecord[] {
  const limit = Math.min(200, Math.max(10, Number(options?.limit || 100)));
  const rows = db
    .prepare(
      `SELECT id, user_id, retailer_id, user_name, scope, terms_doc_id, version_number, accepted_title, accepted_snapshot_json, accepted_at, context_ref
       FROM terms_acceptance_records
       ORDER BY accepted_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    user_id: string;
    retailer_id: string | null;
    user_name: string;
    scope: TermsScopeKey;
    terms_doc_id: string;
    version_number: number;
    accepted_title: string;
    accepted_snapshot_json: string;
    accepted_at: string;
    context_ref: string | null;
  }>;
  return rows
    .filter((r) => (!options?.userId || r.user_id === options.userId) && (!options?.scope || r.scope === options.scope))
    .map((r) => ({
      id: r.id,
      userId: r.user_id,
      retailerId: r.retailer_id || undefined,
      userName: r.user_name,
      scope: r.scope,
      termsDocId: r.terms_doc_id,
      versionNumber: r.version_number,
      acceptedTitle: r.accepted_title,
      acceptedSnapshotJson: r.accepted_snapshot_json,
      acceptedAt: r.accepted_at,
      contextRef: r.context_ref || undefined,
    }));
}

export function sanitizeProductForPublicWebsite(
  p: Product,
  displayCfg?: DesignerStudioConfig['productCatalogueDisplay']
) {
  const cfg = displayCfg || DEFAULT_DESIGNER_STUDIO_CONFIG.productCatalogueDisplay;
  // NEVER expose selling rates, wholesale/distributor/special rates, purchase cost, or stock quantities on public APIs
  return {
    id: p.id,
    sku: p.productCode || p.id,
    name: cfg.showProductName !== false ? p.name : '',
    hindiName: cfg.showProductName !== false ? p.hindiName : undefined,
    brand: cfg.showCompanyName !== false ? p.brand : '',
    category: cfg.showProductCategory !== false ? p.category : 'GENERAL',
    imageUrl: cfg.showProductImage !== false ? p.imageUrl : undefined,
    mrp: cfg.showMrp !== false ? p.mrp : undefined,
    unit: cfg.showSizeWeight !== false ? p.unit : undefined,
    piecesPerBox: cfg.showPackagingInfo !== false ? p.casePack : undefined,
    packagingInfo: cfg.showPackagingInfo !== false ? (p.packingSize || p.unit) : undefined,
    description: cfg.showProductDescription !== false ? p.description : undefined,
    shortDescription: cfg.showProductDetails !== false ? p.description : undefined,
    highlights: cfg.showProductHighlights !== false ? [p.brand, p.packingSize || p.unit].filter(Boolean) : undefined,
    displayOrder: p.displayOrder ?? 999,
    showOnWebsite: p.showOnWebsite !== false,
    isFeatured: Number(p.displayOrder ?? 999) <= 12,
    isNewArrival: Boolean(p.createdAt),
  };
}

export function getDesignerStudioState(): {
  draft: DesignerStudioConfig;
  published: DesignerStudioConfig;
  versions: DesignerStudioVersionRecord[];
  lastPublishedAt?: string;
  lastPublishedBy?: string;
} {
  const draftRow = db
    .prepare('SELECT config_json, updated_at, updated_by FROM designer_studio_state WHERE slot = ?')
    .get('DRAFT') as { config_json: string; updated_at: string; updated_by: string } | undefined;
  const pubRow = db
    .prepare('SELECT config_json, updated_at, updated_by FROM designer_studio_state WHERE slot = ?')
    .get('PUBLISHED') as { config_json: string; updated_at: string; updated_by: string } | undefined;

  let draft: DesignerStudioConfig;
  let published: DesignerStudioConfig;

  try {
    published = mergeDesignerStudioWithDefaults(pubRow ? JSON.parse(pubRow.config_json) : undefined);
  } catch {
    published = structuredClone(DEFAULT_DESIGNER_STUDIO_CONFIG);
  }
  try {
    draft = mergeDesignerStudioWithDefaults(draftRow ? JSON.parse(draftRow.config_json) : published);
  } catch {
    draft = structuredClone(published);
  }

  const verRows = db
    .prepare(
      `SELECT id, version_label, published_at, published_by, note, diff_summary_json, snapshot_json
       FROM designer_studio_versions
       ORDER BY published_at DESC
       LIMIT 30`
    )
    .all() as Array<{
    id: string;
    version_label: string;
    published_at: string;
    published_by: string;
    note: string;
    diff_summary_json: string;
    snapshot_json: string;
  }>;

  const versions: DesignerStudioVersionRecord[] = [];
  for (const r of verRows) {
    try {
      versions.push({
        id: r.id,
        versionLabel: r.version_label,
        publishedAt: r.published_at,
        publishedBy: r.published_by,
        note: r.note,
        diffSummary: JSON.parse(r.diff_summary_json || '[]'),
        snapshot: mergeDesignerStudioWithDefaults(JSON.parse(r.snapshot_json || '{}')),
      });
    } catch {
      // skip corrupted snapshot
    }
  }

  return {
    draft,
    published,
    versions,
    lastPublishedAt: pubRow?.updated_at,
    lastPublishedBy: pubRow?.updated_by,
  };
}

export function saveDesignerStudioDraft(config: Partial<DesignerStudioConfig>, actorName: string): DesignerStudioConfig {
  const current = getDesignerStudioState().draft;
  const merged = mergeDesignerStudioWithDefaults({
    ...current,
    ...config,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName,
  });
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO designer_studio_state (slot, config_json, updated_at, updated_by)
     VALUES ('DRAFT', ?, ?, ?)
     ON CONFLICT(slot) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).run(JSON.stringify(merged), now, actorName);
  return merged;
}

export function publishDesignerStudioConfig(
  incomingConfig: Partial<DesignerStudioConfig> | undefined,
  actorName: string,
  note = 'Published design update'
): {
  published: DesignerStudioConfig;
  version: DesignerStudioVersionRecord;
} {
  const currentState = getDesignerStudioState();
  const prevPublished = currentState.published;
  const nextConfig = mergeDesignerStudioWithDefaults({
    ...(incomingConfig ? { ...currentState.draft, ...incomingConfig } : currentState.draft),
    updatedAt: new Date().toISOString(),
    updatedBy: actorName,
  });

  const diffSummary: string[] = [];
  if (JSON.stringify(prevPublished.colors) !== JSON.stringify(nextConfig.colors)) diffSummary.push('Theme colors updated');
  if (JSON.stringify(prevPublished.typography) !== JSON.stringify(nextConfig.typography)) diffSummary.push('Typography settings updated');
  if (JSON.stringify(prevPublished.layout) !== JSON.stringify(nextConfig.layout)) diffSummary.push('Layout & spacing updated');
  if (JSON.stringify(prevPublished.homeSections) !== JSON.stringify(nextConfig.homeSections)) diffSummary.push('Home Page sections updated');
  if (JSON.stringify(prevPublished.productCatalogueDisplay) !== JSON.stringify(nextConfig.productCatalogueDisplay)) diffSummary.push('Product catalogue display updated');
  if (JSON.stringify(prevPublished.companyCategoryDisplay) !== JSON.stringify(nextConfig.companyCategoryDisplay)) diffSummary.push('Company & category display updated');
  if (JSON.stringify(prevPublished.shopkeeperPortalDesign) !== JSON.stringify(nextConfig.shopkeeperPortalDesign)) diffSummary.push('Shopkeeper portal design updated');
  if (JSON.stringify(prevPublished.shopkeeperContactDisplay) !== JSON.stringify(nextConfig.shopkeeperContactDisplay)) diffSummary.push('Shopkeeper contact display updated');
  if (JSON.stringify(prevPublished.navigationItems) !== JSON.stringify(nextConfig.navigationItems)) diffSummary.push('Navigation menu updated');
  if (JSON.stringify(prevPublished.appAppearance) !== JSON.stringify(nextConfig.appAppearance)) diffSummary.push('App appearance updated');
  if (JSON.stringify(prevPublished.homePageBuilder) !== JSON.stringify(nextConfig.homePageBuilder)) diffSummary.push('Home Page Builder updated');
  if (diffSummary.length === 0) diffSummary.push('Published design configuration');

  const now = new Date().toISOString();
  const verCount = Number(
    (db.prepare('SELECT COUNT(*) AS cnt FROM designer_studio_versions').get() as { cnt: number })?.cnt || 0
  );
  const verId = `dsv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const versionLabel = `v${verCount + 1}.0`;

  db.exec('BEGIN IMMEDIATE');
  try {
    // Archive previous live snapshot so restore always works cleanly
    db.prepare(
      `INSERT INTO designer_studio_versions
        (id, version_label, published_at, published_by, note, diff_summary_json, snapshot_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      verId,
      versionLabel,
      now,
      actorName,
      String(note || 'Published design update').slice(0, 200),
      JSON.stringify(diffSummary),
      JSON.stringify(prevPublished)
    );

    const payload = JSON.stringify(nextConfig);
    db.prepare(
      `INSERT INTO designer_studio_state (slot, config_json, updated_at, updated_by)
       VALUES ('DRAFT', ?, ?, ?)
       ON CONFLICT(slot) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
    ).run(payload, now, actorName);
    db.prepare(
      `INSERT INTO designer_studio_state (slot, config_json, updated_at, updated_by)
       VALUES ('PUBLISHED', ?, ?, ?)
       ON CONFLICT(slot) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
    ).run(payload, now, actorName);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    published: nextConfig,
    version: {
      id: verId,
      versionLabel,
      publishedAt: now,
      publishedBy: actorName,
      note,
      diffSummary,
      snapshot: prevPublished,
    },
  };
}

export function restoreDesignerStudioVersion(
  versionId: string,
  actorName: string
): { ok: true; published: DesignerStudioConfig } | { ok: false; error: string } {
  const row = db
    .prepare('SELECT id, version_label, snapshot_json FROM designer_studio_versions WHERE id = ?')
    .get(versionId) as { id: string; version_label: string; snapshot_json: string } | undefined;
  if (!row) {
    return { ok: false, error: 'Design version snapshot not found.' };
  }
  const restored = mergeDesignerStudioWithDefaults(JSON.parse(row.snapshot_json));
  publishDesignerStudioConfig(restored, actorName, `Restored snapshot ${row.version_label}`);
  return { ok: true, published: restored };
}

export function clearCanonicalLoginLock(
  user: StoredUser | undefined,
  state?: DbState,
  extraIdentifiers: string[] = []
): void {
  const keys = new Set<string>();
  for (const raw of extraIdentifiers) {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean) {
      keys.add(clean);
      keys.add(`id:${clean}`);
    }
  }
  if (user) {
    keys.add(getCanonicalLockKey(user.id));
    for (const idCandidate of [user.id, user.username, user.email, user.phone, user.employeeId]) {
      const clean = String(idCandidate || '').trim().toLowerCase();
      if (clean) {
        keys.add(clean);
        keys.add(`id:${clean}`);
      }
    }
    if (state) {
      const stateUser = state.users.find((u) => u.id === user.id);
      if (stateUser) {
        stateUser.failedLoginAttempts = 0;
        stateUser.lockedUntil = undefined;
        stateUser.lockedAt = undefined;
        stateUser.lockReason = undefined;
        saveState(state);
      }
    }
  }
  const delStmt = db.prepare('DELETE FROM login_attempts WHERE identifier = ?');
  for (const k of keys) {
    delStmt.run(k);
  }
}

export function recordFailedLoginAttempt(identifier: string): { locked: boolean; attemptsLeft: number; attempts: number } {
  const norm = identifier.trim().toLowerCase();
  const state = loadState();
  const maxAttempts = Math.min(5, Math.max(3, state.securityPolicy?.maxLoginAttempts || 5));
  const lockoutMinutes = Math.max(60, state.securityPolicy?.lockoutMinutes || 1440);
  const row = db
    .prepare('SELECT attempts, locked_until FROM login_attempts WHERE identifier = ?')
    .get(norm) as { attempts: number; locked_until: number } | undefined;
  const prevAttempts = row && (!row.locked_until || row.locked_until <= Date.now()) ? row.attempts : 0;
  const nextAttempts = prevAttempts + 1;
  const lockedUntil = nextAttempts >= maxAttempts ? Date.now() + lockoutMinutes * 60 * 1000 : 0;
  db.prepare(
    `INSERT INTO login_attempts (identifier, attempts, locked_until) VALUES (?, ?, ?)
     ON CONFLICT(identifier) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until`
  ).run(norm, nextAttempts, lockedUntil);
  return { locked: lockedUntil > 0, attemptsLeft: Math.max(0, maxAttempts - nextAttempts), attempts: nextAttempts };
}

export function clearLoginAttempts(identifier: string): void {
  const norm = identifier.trim().toLowerCase();
  db.prepare('DELETE FROM login_attempts WHERE identifier = ? OR identifier = ?').run(norm, `id:${norm}`);
}

function normalizeOtpKey(target: string): string {
  const trimmed = target.trim().toLowerCase();
  if (trimmed.includes('@')) return `email:${trimmed}`;
  return trimmed.replace(/\D/g, '').slice(-10);
}

const otpAttemptTracker = new Map<string, { attempts: number; createdAt: number }>();

export function storeOtp(target: string, purpose: 'LOGIN' | 'RESET'): string {
  const key = normalizeOtpKey(target);
  const otp = String(crypto.randomInt(100000, 1000000));
  const expiresAt = Date.now() + 10 * 60 * 1000;
  db.prepare(
    `INSERT INTO otp_tokens (phone, otp, purpose, expires_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET otp = excluded.otp, purpose = excluded.purpose, expires_at = excluded.expires_at`
  ).run(key, otp, purpose, expiresAt);
  otpAttemptTracker.set(key, { attempts: 0, createdAt: Date.now() });
  return otp;
}

export function getOtpCooldownRemaining(target: string, cooldownSeconds = 60): number {
  const key = normalizeOtpKey(target);
  const meta = otpAttemptTracker.get(key);
  if (!meta) return 0;
  const elapsedSec = Math.floor((Date.now() - meta.createdAt) / 1000);
  return Math.max(0, cooldownSeconds - elapsedSec);
}

export function verifyOtpCode(target: string, otp: string, purpose: 'LOGIN' | 'RESET'): boolean {
  const key = normalizeOtpKey(target);
  const row = db
    .prepare('SELECT otp, purpose, expires_at FROM otp_tokens WHERE phone = ?')
    .get(key) as { otp: string; purpose: string; expires_at: number } | undefined;
  if (!row) return false;
  if (Date.now() > row.expires_at || row.purpose !== purpose) {
    db.prepare('DELETE FROM otp_tokens WHERE phone = ?').run(key);
    otpAttemptTracker.delete(key);
    return false;
  }
  const cleanOtp = otp.trim();
  const expectedBuf = Buffer.from(row.otp, 'utf8');
  const providedBuf = Buffer.from(cleanOtp, 'utf8');
  const matched =
    expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
  if (!matched) {
    const tracker = otpAttemptTracker.get(key) || { attempts: 0, createdAt: Date.now() };
    tracker.attempts += 1;
    if (tracker.attempts >= 5) {
      db.prepare('DELETE FROM otp_tokens WHERE phone = ?').run(key);
      otpAttemptTracker.delete(key);
    } else {
      otpAttemptTracker.set(key, tracker);
    }
    return false;
  }
  db.prepare('DELETE FROM otp_tokens WHERE phone = ?').run(key);
  otpAttemptTracker.delete(key);
  return true;
}

export function createPasswordResetToken(userId: string, email: string | undefined, createdBy: string): {
  token: string;
  expiresAt: number;
} {
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = Date.now() + 1000 * 60 * 60; // 1 hour
  db.prepare(
    `INSERT INTO password_reset_tokens (token, user_id, email, created_by, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(token, userId, email || '', createdBy, expiresAt, new Date().toISOString());
  return { token, expiresAt };
}

export function peekPasswordResetToken(token: string): {
  valid: boolean;
  expired?: boolean;
} {
  const clean = token.trim();
  if (!clean || clean.length < 16) return { valid: false };
  const row = db
    .prepare('SELECT user_id, expires_at FROM password_reset_tokens WHERE token = ?')
    .get(clean) as { user_id: string; expires_at: number } | undefined;
  if (!row) return { valid: false };
  if (Date.now() > row.expires_at) return { valid: false, expired: true };
  return { valid: true };
}

export function consumePasswordResetToken(token: string): { userId: string } | null {
  const row = db
    .prepare('SELECT user_id, expires_at FROM password_reset_tokens WHERE token = ?')
    .get(token.trim()) as { user_id: string; expires_at: number } | undefined;
  if (!row) return null;
  db.prepare('DELETE FROM password_reset_tokens WHERE token = ?').run(token.trim());
  if (Date.now() > row.expires_at) return null;
  return { userId: row.user_id };
}

// ============================================================================
// REAL SQLITE BACKUP, RESTORE & HEALTH DIAGNOSTICS
// ============================================================================
export function createDatabaseBackup(
  actorName: string,
  type: DatabaseBackupRecord['type'] = 'MANUAL',
  note?: string
): DatabaseBackupRecord {
  const id = `bak-${Date.now()}`;
  const safeStamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `monika_erp_${type.toLowerCase()}_${safeStamp}.db`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  const escaped = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);

  const stat = fs.statSync(targetPath);
  const record: DatabaseBackupRecord = {
    id,
    filename,
    createdAt: new Date().toISOString(),
    createdBy: actorName,
    type,
    sizeBytes: stat.size,
    status: 'SUCCESS',
    note,
  };
  return record;
}

export function getBackupFilePath(filename: string): string | null {
  const safeName = path.basename(filename);
  const full = path.join(BACKUPS_DIR, safeName);
  if (!fs.existsSync(full)) return null;
  return full;
}

export function restoreDatabaseBackup(backupId: string, actorName: string): {
  safetyBackup: DatabaseBackupRecord;
  restoredKeysCount: number;
} {
  const state = loadState();
  const target = state.backups.find((b) => b.id === backupId);
  if (!target) throw new Error('Backup record not found');
  const targetPath = getBackupFilePath(target.filename);
  if (!targetPath) throw new Error('Backup .db file missing on disk');

  // Verify integrity of target backup BEFORE mutating live DB
  const probeDb = new DatabaseSync(targetPath, { open: true, readOnly: true });
  let kvRows: Array<{ key: string; value: string; updated_at: string }> = [];
  try {
    const check = probeDb.prepare('PRAGMA integrity_check;').get() as { integrity_check: string } | undefined;
    if (!check || check.integrity_check !== 'ok') {
      throw new Error('Target backup failed SQLite integrity_check');
    }
    kvRows = probeDb.prepare('SELECT key, value, updated_at FROM kv_state').all() as Array<{
      key: string;
      value: string;
      updated_at: string;
    }>;
  } finally {
    probeDb.close();
  }

  // Mandatory pre-restore safety backup
  const safetyBackup = createDatabaseBackup(actorName, 'PRE_RESTORE_SAFETY', `Auto safety snapshot before restoring ${target.filename}`);

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec('DELETE FROM kv_state;');
    const ins = db.prepare('INSERT INTO kv_state (key, value, updated_at) VALUES (?, ?, ?)');
    for (const r of kvRows) {
      ins.run(r.key, r.value, r.updated_at);
    }
    db.exec('COMMIT;');
    lastKvJsonCache.clear();
    migrateSuperAdminToUnifiedAdmin(true);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  // Preserve backup history records (including the newly taken safety snapshot) inside current state
  const restoredState = loadState();
  restoredState.backups = [safetyBackup, ...restoredState.backups.filter((b) => b.id !== safetyBackup.id)];
  saveState(restoredState);

  return { safetyBackup, restoredKeysCount: kvRows.length };
}

export function getDbHealthStats(state: DbState): DbHealthStats {
  const integrityRow = db.prepare('PRAGMA integrity_check;').get() as { integrity_check: string } | undefined;
  const journalRow = db.prepare('PRAGMA journal_mode;').get() as { journal_mode: string } | undefined;
  const dbStat = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  const walPath = `${DB_PATH}-wal`;
  const walStat = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
  const sessionsRow = db.prepare('SELECT COUNT(*) as cnt FROM sessions WHERE expires_at > ?').get(Date.now()) as
    | { cnt: number }
    | undefined;
  const latestBackup = state.backups[0];
  return {
    integrityCheck: integrityRow?.integrity_check || 'unknown',
    dbSizeBytes: dbStat,
    walSizeBytes: walStat,
    journalMode: journalRow?.journal_mode || 'wal',
    activeSessionsCount: Number(sessionsRow?.cnt || 0),
    lastBackupAt: latestBackup?.createdAt,
    lastBackupStatus: latestBackup?.status,
    tableCounts: {
      users: state.users.length,
      retailers: state.retailers.length,
      products: state.products.length,
      orders: state.orders.length,
      payments: state.payments.length,
      complaints: state.complaints.length,
      auditLogs: state.auditLogs.length,
      systemAlerts: state.systemAlerts.length,
      warehouses: state.warehouses.length,
      backups: state.backups.length,
    },
  };
}

// Invoice PDF disk storage
export function saveInvoicePdfFile(params: {
  orderId: string;
  invoiceNumber: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  uploadedBy: string;
}): void {
  const safeName = `${params.orderId.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
  const filePath = path.join(INVOICES_DIR, safeName);
  fs.writeFileSync(filePath, params.buffer);
  db.prepare(
    `INSERT INTO invoice_pdfs (order_id, invoice_number, filename, mime_type, file_path, uploaded_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(order_id) DO UPDATE SET
       invoice_number = excluded.invoice_number,
       filename = excluded.filename,
       mime_type = excluded.mime_type,
       file_path = excluded.file_path,
       uploaded_by = excluded.uploaded_by,
       updated_at = excluded.updated_at`
  ).run(
    params.orderId,
    params.invoiceNumber,
    params.filename,
    params.mimeType,
    filePath,
    params.uploadedBy,
    new Date().toISOString()
  );
}

export function getInvoicePdfRecord(orderId: string): {
  orderId: string;
  invoiceNumber: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
} | null {
  const row = db
    .prepare('SELECT order_id, invoice_number, filename, mime_type, file_path FROM invoice_pdfs WHERE order_id = ?')
    .get(orderId) as
    | { order_id: string; invoice_number: string; filename: string; mime_type: string; file_path: string }
    | undefined;
  if (!row || !fs.existsSync(row.file_path)) return null;
  return {
    orderId: row.order_id,
    invoiceNumber: row.invoice_number,
    filename: row.filename,
    mimeType: row.mime_type,
    buffer: fs.readFileSync(row.file_path),
  };
}

function assertSafeAssetId(rawId: string): string {
  const clean = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) throw new Error('Invalid asset identifier');
  return clean;
}

export function saveMediaAssetFile(params: {
  id?: string;
  category: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  uploadedBy: string;
}): { id: string; url: string; sizeBytes: number } {
  const id = assertSafeAssetId(params.id || `med-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
  const ext = params.mimeType === 'image/png' ? 'png' : params.mimeType === 'image/webp' ? 'webp' : 'jpg';
  const filePath = path.resolve(UPLOADS_DIR, `${id}.${ext}`);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep)) throw new Error('Path traversal blocked');
  fs.writeFileSync(filePath, params.buffer);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO media_assets (id, category, filename, mime_type, size_bytes, file_path, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       filename = excluded.filename,
       mime_type = excluded.mime_type,
       size_bytes = excluded.size_bytes,
       file_path = excluded.file_path,
       uploaded_by = excluded.uploaded_by`
  ).run(id, params.category, params.filename, params.mimeType, params.buffer.length, filePath, params.uploadedBy, now);
  return { id, url: `/api/media/${id}`, sizeBytes: params.buffer.length };
}

export function getMediaAssetRecord(id: string): {
  id: string;
  category: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
} | null {
  const clean = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) return null;
  const row = db
    .prepare('SELECT id, category, filename, mime_type, file_path FROM media_assets WHERE id = ?')
    .get(clean) as { id: string; category: string; filename: string; mime_type: string; file_path: string } | undefined;
  if (!row) return null;
  const resolved = path.resolve(row.file_path);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) return null;
  return { id: row.id, category: row.category, filename: row.filename, mimeType: row.mime_type, buffer: fs.readFileSync(resolved) };
}

export function listPublicUploadedMedia(limit = 80): UploadedMediaSummary[] {
  const safeLimit = Math.min(200, Math.max(10, Number(limit || 80)));
  const rows = db
    .prepare(
      `SELECT id, category, filename, mime_type, size_bytes, uploaded_by, created_at
       FROM media_assets
       WHERE category IN ('CMS_BANNER', 'PRODUCT', 'PRODUCT_GALLERY', 'CATALOGUE_COVER')
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(safeLimit) as Array<{
    id: string;
    category: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
    uploaded_by: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    url: `/api/media/${r.id}`,
    filename: r.filename,
    category: r.category,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    uploadedBy: r.uploaded_by,
    createdAt: r.created_at,
  }));
}

export function buildMinimalPdfBuffer(title: string, subtitle: string, lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[^\x20-\x7E]/g, ' ').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps = [
    'BT',
    '/F1 18 Tf',
    '50 760 Td',
    `(${esc(title)}) Tj`,
    '/F1 11 Tf',
    '0 -22 Td',
    `(${esc(subtitle)}) Tj`,
    '/F1 10 Tf',
    '0 -26 Td',
    ...lines.flatMap((line) => [`(${esc(line)}) Tj`, '0 -16 Td']),
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(textOps, 'ascii')} >> stream\n${textOps}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];

  let out = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, 'ascii'));
    out += obj + '\n';
  }
  const xrefPos = Buffer.byteLength(out, 'ascii');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'ascii');
}

export function saveCataloguePdfFile(params: {
  catalogueId: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  uploadedBy: string;
}): { sizeBytes: number } {
  const safeId = assertSafeAssetId(params.catalogueId);
  const filePath = path.resolve(CATALOGUES_DIR, `${safeId}.pdf`);
  if (!filePath.startsWith(CATALOGUES_DIR + path.sep)) throw new Error('Path traversal blocked');
  fs.writeFileSync(filePath, params.buffer);
  db.prepare(
    `INSERT INTO catalogue_pdf_files (catalogue_id, filename, mime_type, size_bytes, file_path, uploaded_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(catalogue_id) DO UPDATE SET
       filename = excluded.filename,
       mime_type = excluded.mime_type,
       size_bytes = excluded.size_bytes,
       file_path = excluded.file_path,
       uploaded_by = excluded.uploaded_by,
       updated_at = excluded.updated_at`
  ).run(safeId, params.filename, params.mimeType, params.buffer.length, filePath, params.uploadedBy, new Date().toISOString());
  return { sizeBytes: params.buffer.length };
}

export function getCataloguePdfRecord(catalogueId: string): {
  catalogueId: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
} | null {
  const safeId = catalogueId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  const row = db
    .prepare('SELECT catalogue_id, filename, mime_type, file_path FROM catalogue_pdf_files WHERE catalogue_id = ?')
    .get(safeId) as { catalogue_id: string; filename: string; mime_type: string; file_path: string } | undefined;
  if (!row) {
    // Auto-bootstrap seed PDF if requested cleanly
    const seedMatch = SEED_CATALOGUE_PDFS.find((s) => s.id === safeId);
    if (!seedMatch) return null;
    const buf = buildMinimalPdfBuffer(
      seedMatch.title,
      `Monika Industries · Sojat City, Rajasthan · ${seedMatch.brand || 'Wholesale'}`,
      [
        seedMatch.description || 'Official Monika Industries Product Catalogue',
        '1. Monika Hygienic PE-Coated Paper Cups (60ML / 85ML / 110ML) - In-House Mill',
        '2. Fortune Refined Soyabean & Mustard Oil (15L Tin / 1L Pouch Cartons)',
        '3. Ashoka & Amul Pure Desi Ghee (1L / 500ML / 15KG Bulk)',
        '4. Britannia Good Day, Marie Gold & Confectionery Cartons',
        '5. Everest & MDH Spices, Maggi Noodles, Cycle Agarbatti',
        'Note: Contact Billing Desk or your Salesman for authorized trade pricing.',
      ]
    );
    const fallbackName = seedMatch.filename || seedMatch.fileName || `${safeId}.pdf`;
    saveCataloguePdfFile({
      catalogueId: safeId,
      filename: fallbackName,
      mimeType: 'application/pdf',
      buffer: buf,
      uploadedBy: seedMatch.uploadedByName,
    });
    return { catalogueId: safeId, filename: fallbackName, mimeType: 'application/pdf', buffer: buf };
  }
  const resolved = path.resolve(row.file_path);
  if (!resolved.startsWith(CATALOGUES_DIR + path.sep) || !fs.existsSync(resolved)) return null;
  return { catalogueId: row.catalogue_id, filename: row.filename, mimeType: row.mime_type, buffer: fs.readFileSync(resolved) };
}

export function saveCatalogueVersionSnapshot(params: {
  catalogue: CataloguePdfItem;
  action: CatalogueVersionRecord['action'];
  note?: string;
  actorId: string;
  actorName: string;
  pdfBuffer?: Buffer;
  filename?: string;
}): CatalogueVersionRecord {
  const safeCid = assertSafeAssetId(params.catalogue.id);
  const maxRow = db
    .prepare('SELECT COALESCE(MAX(version_number), 0) AS maxVer FROM catalogue_versions WHERE catalogue_id = ?')
    .get(safeCid) as { maxVer: number };
  const nextVer = Number(maxRow?.maxVer || 0) + 1;
  const verId = `catv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const fileName = params.filename || params.catalogue.fileName || params.catalogue.filename || `${safeCid}.pdf`;

  let versionFilePath: string | null = null;
  let sizeBytes = params.catalogue.fileSizeBytes || 0;
  let bufToSave = params.pdfBuffer;
  if (!bufToSave) {
    const existing = getCataloguePdfRecord(safeCid);
    if (existing) bufToSave = existing.buffer;
  }
  if (bufToSave) {
    versionFilePath = path.resolve(CATALOGUES_DIR, `${safeCid}_v${nextVer}.pdf`);
    if (!versionFilePath.startsWith(CATALOGUES_DIR + path.sep)) throw new Error('Path traversal blocked');
    fs.writeFileSync(versionFilePath, bufToSave);
    sizeBytes = bufToSave.length;
  }

  const now = new Date().toISOString();
  const verRec: CatalogueVersionRecord = {
    id: verId,
    catalogueId: params.catalogue.id,
    versionNumber: nextVer,
    title: params.catalogue.title,
    description: params.catalogue.description,
    coverImageUrl: params.catalogue.coverImageUrl,
    fileName,
    fileSizeBytes: sizeBytes,
    isActive: params.catalogue.isActive,
    isPublished: params.catalogue.isPublished,
    approvalStatus: params.catalogue.approvalStatus,
    action: params.action,
    note: params.note,
    savedById: params.actorId,
    savedByName: params.actorName,
    savedAt: now,
  };

  db.prepare(
    `INSERT INTO catalogue_versions (id, catalogue_id, version_number, filename, mime_type, size_bytes, file_path, snapshot_json, action, note, saved_by_id, saved_by_name, saved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    verId,
    params.catalogue.id,
    nextVer,
    fileName,
    'application/pdf',
    sizeBytes,
    versionFilePath,
    JSON.stringify({ ...params.catalogue, versions: undefined }),
    params.action,
    params.note || null,
    params.actorId,
    params.actorName,
    now
  );

  params.catalogue.versionNumber = nextVer;
  params.catalogue.versions = listCatalogueVersions(params.catalogue.id);
  return verRec;
}

export function listCatalogueVersions(catalogueId: string): CatalogueVersionRecord[] {
  const rows = db
    .prepare(
      `SELECT id, catalogue_id, version_number, filename, size_bytes, snapshot_json, action, note, saved_by_id, saved_by_name, saved_at
       FROM catalogue_versions WHERE catalogue_id = ? ORDER BY version_number DESC LIMIT 50`
    )
    .all(catalogueId) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const snap = JSON.parse(String(r.snapshot_json || '{}')) as Partial<CataloguePdfItem>;
    return {
      id: String(r.id),
      catalogueId: String(r.catalogue_id),
      versionNumber: Number(r.version_number || 1),
      title: String(snap.title || ''),
      description: snap.description,
      coverImageUrl: snap.coverImageUrl,
      fileName: String(r.filename || snap.fileName || 'catalogue.pdf'),
      fileSizeBytes: Number(r.size_bytes || snap.fileSizeBytes || 0),
      isActive: snap.isActive !== false,
      isPublished: Boolean(snap.isPublished),
      approvalStatus: (snap.approvalStatus || 'DRAFT') as CatalogueVersionRecord['approvalStatus'],
      action: (r.action || 'EDITED') as CatalogueVersionRecord['action'],
      note: r.note ? String(r.note) : undefined,
      savedById: String(r.saved_by_id || ''),
      savedByName: String(r.saved_by_name || ''),
      savedAt: String(r.saved_at || ''),
    };
  });
}

export function getCatalogueVersionSnapshot(
  catalogueId: string,
  versionId: string
): { version: CatalogueVersionRecord; snapshot: Partial<CataloguePdfItem>; buffer: Buffer | null } | null {
  const row = db
    .prepare('SELECT * FROM catalogue_versions WHERE catalogue_id = ? AND id = ?')
    .get(catalogueId, versionId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const snap = JSON.parse(String(row.snapshot_json || '{}')) as Partial<CataloguePdfItem>;
  let buf: Buffer | null = null;
  if (row.file_path) {
    const resolved = path.resolve(String(row.file_path));
    if (resolved.startsWith(CATALOGUES_DIR + path.sep) && fs.existsSync(resolved)) {
      buf = fs.readFileSync(resolved);
    }
  }
  return {
    version: {
      id: String(row.id),
      catalogueId: String(row.catalogue_id),
      versionNumber: Number(row.version_number || 1),
      title: String(snap.title || ''),
      description: snap.description,
      coverImageUrl: snap.coverImageUrl,
      fileName: String(row.filename || snap.fileName || 'catalogue.pdf'),
      fileSizeBytes: Number(row.size_bytes || snap.fileSizeBytes || 0),
      isActive: snap.isActive !== false,
      isPublished: Boolean(snap.isPublished),
      approvalStatus: (snap.approvalStatus || 'DRAFT') as CatalogueVersionRecord['approvalStatus'],
      action: (row.action || 'EDITED') as CatalogueVersionRecord['action'],
      note: row.note ? String(row.note) : undefined,
      savedById: String(row.saved_by_id || ''),
      savedByName: String(row.saved_by_name || ''),
      savedAt: String(row.saved_at || ''),
    },
    snapshot: snap,
    buffer: buf,
  };
}

export const RETAILER_UPDATES_GROUP_ID = 'ret-updates-main';

export function ensureRetailerUpdatesGroup(state?: DbState): {
  id: string;
  name: string;
  description: string;
} {
  const now = new Date().toISOString();
  const groupName = 'Monika Industries – Retailer Updates';
  const groupDesc =
    'Official announcements, schemes, new launches and product catalogue updates from Monika Industries.';
  db.prepare(
    `INSERT OR IGNORE INTO retailer_announcement_groups (id, name, description, is_active, updated_at)
     VALUES (?, ?, ?, 1, ?)`
  ).run(RETAILER_UPDATES_GROUP_ID, groupName, groupDesc, now);

  if (state) {
    syncRetailerAnnouncementMembership(state);
  }
  const msgCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM retailer_announcement_messages WHERE group_id = ?')
    .get(RETAILER_UPDATES_GROUP_ID) as { cnt: number };
  if (Number(msgCount?.cnt || 0) === 0) {
    db.prepare(
      `INSERT INTO retailer_announcement_messages (id, group_id, title, message_type, body, sender_id, sender_name, sender_role, attachment_json, is_pinned, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)`
    ).run(
      'ram-welcome-1',
      RETAILER_UPDATES_GROUP_ID,
      'Welcome to Monika Industries – Retailer Updates',
      'NOTICE',
      'Official updates, trade schemes, price notices and product catalogues from Monika Industries will appear here automatically. This is a read-only official broadcast channel.',
      'u-admin-1',
      'Monika Industries Admin',
      'ADMIN',
      now
    );
  }
  return { id: RETAILER_UPDATES_GROUP_ID, name: groupName, description: groupDesc };
}

export function syncRetailerAnnouncementMembership(
  state: DbState,
  manualOverride?: { retailerId: string; mode: 'AUTO' | 'MANUAL_INCLUDE' | 'MANUAL_EXCLUDE'; actorName?: string }
): void {
  const now = new Date().toISOString();
  const existingRows = db
    .prepare('SELECT retailer_id, membership_status, inclusion_mode FROM retailer_announcement_members WHERE group_id = ?')
    .all(RETAILER_UPDATES_GROUP_ID) as Array<{
    retailer_id: string;
    membership_status: string;
    inclusion_mode: string;
  }>;
  const existingMap = new Map(existingRows.map((r) => [r.retailer_id, r]));

  for (const r of state.retailers) {
    const prev = existingMap.get(r.id);
    const mode =
      manualOverride && manualOverride.retailerId === r.id
        ? manualOverride.mode
        : ((prev?.inclusion_mode as 'AUTO' | 'MANUAL_INCLUDE' | 'MANUAL_EXCLUDE') || 'AUTO');
    const isRetailerActive = (r.status as string) === 'ACTIVE' || r.status === 'APPROVED';
    const membershipStatus: 'ACTIVE' | 'SUSPENDED' | 'EXCLUDED' =
      mode === 'MANUAL_EXCLUDE'
        ? 'EXCLUDED'
        : mode === 'MANUAL_INCLUDE'
        ? 'ACTIVE'
        : isRetailerActive
        ? 'ACTIVE'
        : 'SUSPENDED';

    db.prepare(
      `INSERT INTO retailer_announcement_members (retailer_id, group_id, shop_name, owner_name, village, retailer_status, membership_status, inclusion_mode, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(retailer_id) DO UPDATE SET
         shop_name = excluded.shop_name,
         owner_name = excluded.owner_name,
         village = excluded.village,
         retailer_status = excluded.retailer_status,
         membership_status = excluded.membership_status,
         inclusion_mode = excluded.inclusion_mode,
         updated_at = excluded.updated_at,
         updated_by = COALESCE(excluded.updated_by, retailer_announcement_members.updated_by)`
    ).run(
      r.id,
      RETAILER_UPDATES_GROUP_ID,
      r.shopName,
      r.ownerName,
      r.village || '',
      r.status,
      membershipStatus,
      mode,
      now,
      manualOverride && manualOverride.retailerId === r.id ? manualOverride.actorName || 'Admin' : null
    );
  }
}

export function insertOfflineSyncLog(entry: OfflineSyncLogEntry): void {
  db.prepare(
    `INSERT INTO offline_sync_logs (id, user_id, user_name, user_role, retailer_id, shop_name, action_type, idempotency_key, local_order_id, server_order_id, server_order_number, pending_count, synced_count, conflict_count, details, device_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.userId,
    entry.userName,
    entry.userRole,
    entry.retailerId || null,
    entry.shopName || null,
    entry.actionType,
    entry.idempotencyKey || null,
    entry.localOrderId || null,
    entry.serverOrderId || null,
    entry.serverOrderNumber || null,
    entry.pendingCount || 0,
    entry.syncedCount || 0,
    entry.conflictCount || 0,
    entry.details || null,
    entry.deviceRef || null,
    entry.createdAt
  );
}

export function listOfflineSyncLogs(filters?: { date?: string; userId?: string; role?: string; limit?: number }): OfflineSyncLogEntry[] {
  let sql = 'SELECT * FROM offline_sync_logs WHERE 1=1';
  const args: unknown[] = [];
  if (filters?.date) {
    sql += ' AND substr(created_at, 1, 10) = ?';
    args.push(filters.date.slice(0, 10));
  }
  if (filters?.userId) {
    sql += ' AND user_id = ?';
    args.push(filters.userId);
  }
  if (filters?.role) {
    sql += ' AND user_role = ?';
    args.push(filters.role);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  args.push(Math.max(1, Math.min(500, filters?.limit || 150)));
  const rows = db.prepare(sql).all(...(args as string[])) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    userRole: String(r.user_role) as User['role'],
    retailerId: r.retailer_id ? String(r.retailer_id) : undefined,
    shopName: r.shop_name ? String(r.shop_name) : undefined,
    actionType: String(r.action_type) as OfflineSyncLogEntry['actionType'],
    idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : undefined,
    localOrderId: r.local_order_id ? String(r.local_order_id) : undefined,
    serverOrderId: r.server_order_id ? String(r.server_order_id) : undefined,
    serverOrderNumber: r.server_order_number ? String(r.server_order_number) : undefined,
    pendingCount: Number(r.pending_count || 0),
    syncedCount: Number(r.synced_count || 0),
    conflictCount: Number(r.conflict_count || 0),
    details: r.details ? String(r.details) : undefined,
    deviceRef: r.device_ref ? String(r.device_ref) : undefined,
    createdAt: String(r.created_at),
  }));
}

export function getOfflineIdempotencyRecord(idempotencyKey: string): {
  idempotencyKey: string;
  serverOrderId: string;
  serverOrderNumber: string;
  status: string;
  createdAt: string;
} | null {
  const row = db
    .prepare('SELECT idempotency_key, server_order_id, server_order_number, status, created_at FROM offline_order_idempotency WHERE idempotency_key = ?')
    .get(idempotencyKey) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    idempotencyKey: String(row.idempotency_key),
    serverOrderId: String(row.server_order_id),
    serverOrderNumber: String(row.server_order_number),
    status: String(row.status),
    createdAt: String(row.created_at),
  };
}

export function saveOfflineIdempotencyRecord(params: {
  idempotencyKey: string;
  userId: string;
  role: string;
  retailerId?: string;
  localOrderId?: string;
  serverOrderId: string;
  serverOrderNumber: string;
  status: string;
}): void {
  db.prepare(
    `INSERT OR IGNORE INTO offline_order_idempotency (idempotency_key, user_id, role, retailer_id, local_order_id, server_order_id, server_order_number, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.idempotencyKey,
    params.userId,
    params.role,
    params.retailerId || null,
    params.localOrderId || null,
    params.serverOrderId,
    params.serverOrderNumber,
    params.status,
    new Date().toISOString()
  );
}

export function getDeliveryDaySession(deliveryBoyId: string, date: string): DeliveryDaySession | null {
  const row = db
    .prepare('SELECT * FROM delivery_day_sessions WHERE delivery_boy_id = ? AND date = ?')
    .get(deliveryBoyId, date.slice(0, 10)) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    deliveryBoyId: String(row.delivery_boy_id),
    deliveryBoyName: String(row.delivery_boy_name),
    date: String(row.date),
    dutyStatus: String(row.duty_status || 'NOT_STARTED') as DeliveryDaySession['dutyStatus'],
    dutyStartTime: row.duty_start_time ? String(row.duty_start_time) : undefined,
    dutyEndTime: row.duty_end_time ? String(row.duty_end_time) : undefined,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : undefined,
    acknowledgedOrderIds: JSON.parse(String(row.acknowledged_order_ids_json || '[]')),
    closingId: row.closing_id ? String(row.closing_id) : undefined,
    updatedAt: String(row.updated_at),
  };
}

export function upsertDeliveryDaySession(session: DeliveryDaySession): DeliveryDaySession {
  db.prepare(
    `INSERT INTO delivery_day_sessions (id, delivery_boy_id, delivery_boy_name, date, duty_status, duty_start_time, duty_end_time, last_synced_at, acknowledged_order_ids_json, closing_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(delivery_boy_id, date) DO UPDATE SET
       duty_status = excluded.duty_status,
       duty_start_time = COALESCE(excluded.duty_start_time, delivery_day_sessions.duty_start_time),
       duty_end_time = excluded.duty_end_time,
       last_synced_at = COALESCE(excluded.last_synced_at, delivery_day_sessions.last_synced_at),
       acknowledged_order_ids_json = excluded.acknowledged_order_ids_json,
       closing_id = COALESCE(excluded.closing_id, delivery_day_sessions.closing_id),
       updated_at = excluded.updated_at`
  ).run(
    session.id,
    session.deliveryBoyId,
    session.deliveryBoyName,
    session.date.slice(0, 10),
    session.dutyStatus,
    session.dutyStartTime || null,
    session.dutyEndTime || null,
    session.lastSyncedAt || null,
    JSON.stringify(session.acknowledgedOrderIds || []),
    session.closingId || null,
    session.updatedAt
  );
  return session;
}

export function listDeliveryDaySessions(date?: string): DeliveryDaySession[] {
  const rows = date
    ? (db.prepare('SELECT * FROM delivery_day_sessions WHERE date = ? ORDER BY updated_at DESC').all(date.slice(0, 10)) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM delivery_day_sessions ORDER BY date DESC, updated_at DESC LIMIT 100').all() as Array<Record<string, unknown>>);
  return rows.map((row) => ({
    id: String(row.id),
    deliveryBoyId: String(row.delivery_boy_id),
    deliveryBoyName: String(row.delivery_boy_name),
    date: String(row.date),
    dutyStatus: String(row.duty_status || 'NOT_STARTED') as DeliveryDaySession['dutyStatus'],
    dutyStartTime: row.duty_start_time ? String(row.duty_start_time) : undefined,
    dutyEndTime: row.duty_end_time ? String(row.duty_end_time) : undefined,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : undefined,
    acknowledgedOrderIds: JSON.parse(String(row.acknowledged_order_ids_json || '[]')),
    closingId: row.closing_id ? String(row.closing_id) : undefined,
    updatedAt: String(row.updated_at),
  }));
}

// ============================================================================
// MASKING & FIELD-LEVEL RBAC REDACTION
// ============================================================================
export function maskAadhaar(val?: string): string | undefined {
  if (!val) return undefined;
  const digits = val.replace(/\s+/g, '');
  if (digits.length < 4) return 'XXXX-XXXX';
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export function maskPan(val?: string): string | undefined {
  if (!val) return undefined;
  const clean = val.trim();
  if (clean.length < 5) return 'XXXXX';
  return `${clean.slice(0, 2)}XXX${clean.slice(5)}`;
}

export function sanitizeUser(
  user: StoredUser,
  viewerRole?: User['role'],
  viewerId?: string,
  effective?: EffectivePermissionSummary
): User {
  // ZERO plaintext password ever exposed anywhere in API responses!
  const { passwordHash: _hash, password: _plain, ...safe } = user;
  const isSelf = Boolean(viewerId && viewerId === user.id);

  if (viewerRole === 'SALESMAN' && user.role === 'SALESMAN' && !isSelf) {
    return {
      id: safe.id,
      employeeId: safe.employeeId,
      name: safe.name,
      phone: '',
      role: safe.role,
      assignedBeat: safe.assignedBeat,
      status: safe.status,
      employmentStatus: safe.employmentStatus,
    };
  }

  const canSalary = isAdminRole(viewerRole)
    ? effective ? canViewField(effective, 'salary') : true
    : viewerRole === 'BILLER';
  const canDocs =
    isSelf ||
    (isAdminRole(viewerRole) && (effective ? canViewField(effective, 'employeeDocuments') : true)) ||
    (viewerRole === 'BILLER' && Boolean(safe.role !== 'ADMIN'));

  const empKycDocs =
    canDocs && safe.role !== 'RETAILER' ? listEmployeeKycDocsForUser(safe.id) : undefined;

  return {
    ...safe,
    salary: canSalary ? safe.salary : undefined,
    bankName: canSalary ? safe.bankName : undefined,
    bankAccountNumber: canSalary ? safe.bankAccountNumber : undefined,
    bankIfsc: canSalary ? safe.bankIfsc : undefined,
    bankBranch: canSalary ? safe.bankBranch : undefined,
    upiId: canSalary ? safe.upiId : undefined,
    aadharCard: maskAadhaar(safe.aadharCard),
    panCard: canDocs && isAdminRole(viewerRole) ? safe.panCard : maskPan(safe.panCard),
    panDocUrl: canDocs ? safe.panDocUrl : undefined,
    aadharDocUrl: canDocs ? safe.aadharDocUrl : undefined,
    employeeKycDocuments: empKycDocs,
  };
}

export function maskBankAccountNumber(val?: string): string | undefined {
  if (!val) return undefined;
  const clean = val.replace(/\s+/g, '');
  if (clean.length <= 4) return 'XXXX';
  return `XXXX-XXXX-${clean.slice(-4)}`;
}

export function getVisibilityRoleKey(role: User['role']): VisibilityRoleKey {
  if (
    role === 'ADMIN' ||
    role === 'BILLER' ||
    role === 'SALESMAN' ||
    role === 'PACKER' ||
    role === 'DELIVERY_BOY' ||
    role === 'RETAILER' ||
    role === 'DESIGN_MANAGER'
  ) {
    return role;
  }
  return 'CUSTOM_EMPLOYEE';
}

export function resolveProductVisibilityForRoleKey(
  settings: ProductVisibilitySettings | undefined,
  roleKey: VisibilityRoleKey,
  product?: Pick<Product, 'id' | 'company'>,
  viewer?: Pick<StoredUser, 'role' | 'billerPermissions' | 'viewStockEnabled'>,
  state?: DbState
): VisibilityRoleFlags {
  const baseSource = settings?.roleDefaults?.[roleKey] || SEED_PRODUCT_VISIBILITY_SETTINGS.roleDefaults[roleKey];
  const compOverride = product?.company ? settings?.companyOverrides?.[product.company]?.[roleKey] : undefined;
  const prodOverride = product?.id ? settings?.productOverrides?.[product.id]?.[roleKey] : undefined;

  const merged: VisibilityRoleFlags = {
    ...SEED_PRODUCT_VISIBILITY_SETTINGS.roleDefaults[roleKey],
    ...baseSource,
    ...(compOverride || {}),
    ...(prodOverride || {}),
  };

  // Biller individual work permission gates
  if (viewer?.role === 'BILLER' && viewer.billerPermissions) {
    if (viewer.billerPermissions.viewProductStock === false) {
      merged.showStock = false;
      merged.showAvailableQuantity = false;
    }
    if (viewer.billerPermissions.viewProductRates === false) {
      merged.showPurchaseRate = false;
      merged.showSellingRate = false;
      merged.showMrp = false;
      merged.showDiscount = false;
      merged.showOrderItemAmount = false;
      merged.showEstimatedOrderTotal = false;
    }
  }

  // Individual Salesman stock visibility gate (Admin per-Salesman toggle)
  if (viewer?.role === 'SALESMAN' && viewer.viewStockEnabled === false) {
    merged.showStock = false;
    merged.showAvailableQuantity = false;
  }

  // Respect company-level Salesman rate flag
  if (roleKey === 'SALESMAN' && state?.companySettings?.rolePermissions?.salesmanCanViewRates === false) {
    merged.showPurchaseRate = false;
    merged.showSellingRate = false;
    merged.showOrderItemAmount = false;
    merged.showEstimatedOrderTotal = false;
  }

  // HARD INVARIANTS (Purchase cost never exposed to Shopkeeper/Salesman; Shopkeeper stock obeys Admin/Biller toggle)
  if (roleKey === 'RETAILER') {
    merged.showPurchaseRate = false;
  }
  if (roleKey === 'SALESMAN') {
    merged.showPurchaseRate = false;
  }
  if (roleKey === 'PACKER' || roleKey === 'DELIVERY_BOY' || roleKey === 'DESIGN_MANAGER') {
    merged.showPurchaseRate = false;
    merged.showSellingRate = false;
    merged.showMrp = false;
    merged.showDiscount = false;
    merged.showOrderItemAmount = false;
    merged.showEstimatedOrderTotal = false;
    merged.showFinalInvoiceAmount = false;
    merged.showBusyInvoiceAmountRef = false;
    merged.showCollectionAmount = false;
    merged.showPaymentAmount = false;
    merged.showExportPriceInfo = false;
    merged.showPrintPriceInfo = false;
  }

  return merged;
}

export function sanitizeProductByVisibility(
  product: Product,
  flags: VisibilityRoleFlags,
  roleKey: VisibilityRoleKey,
  allowPurchaseCostOverride = false
): Product {
  const isDesignManager = roleKey === 'DESIGN_MANAGER';
  const showAnyStock = !isDesignManager && (flags.showStock || flags.showAvailableQuantity);
  const showInternalStock = !isDesignManager && flags.showStock;
  const allowSellingRate = Boolean(flags.showSellingRate);
  const allowPurchaseRate =
    roleKey === 'ADMIN' ||
    (roleKey === 'BILLER' && allowPurchaseCostOverride);
  const resolvedSelling = product.sellingRate ?? product.ratePerUnit;

  return {
    id: product.id,
    productCode: flags.showSkuCode ? product.productCode : undefined,
    barcode: flags.showSkuCode ? product.barcode : undefined,
    name: product.name,
    hindiName: product.hindiName,
    company: product.company,
    brand: product.brand,
    variant: product.variant,
    description: product.description,
    packingDetails: flags.showCartonQuantity ? product.packingDetails : undefined,
    packingSize: flags.showCartonQuantity ? product.packingSize : undefined,
    looseUnit: product.looseUnit,
    category: product.category,
    unit: product.unit,
    casePack: flags.showCartonQuantity ? product.casePack : 1,
    ratePerUnit: allowSellingRate ? resolvedSelling : undefined,
    sellingRate: allowSellingRate ? resolvedSelling : undefined,
    mrp: flags.showMrp ? product.mrp : undefined,
    purchaseRate: allowPurchaseRate ? product.purchaseRate : undefined,
    lastPurchaseRate: allowPurchaseRate ? product.lastPurchaseRate : undefined,
    weightedAvgPurchaseRate: allowPurchaseRate ? product.weightedAvgPurchaseRate : undefined,
    stockValuation: allowPurchaseRate ? product.stockValuation : undefined,
    rateUpdatedAt: allowPurchaseRate ? product.rateUpdatedAt : undefined,
    gstRate: roleKey === 'ADMIN' || roleKey === 'BILLER' ? product.gstRate : undefined,
    gstPercent: roleKey === 'ADMIN' || roleKey === 'BILLER' ? product.gstPercent : undefined,
    hsnCode: flags.showSkuCode ? product.hsnCode : undefined,
    stockCases: showAnyStock ? product.stockCases : undefined,
    reservedCases: showInternalStock ? product.reservedCases : undefined,
    damagedCases: showInternalStock ? product.damagedCases : undefined,
    quarantineCases: showInternalStock ? product.quarantineCases : undefined,
    minStockCases: showInternalStock ? product.minStockCases : undefined,
    openingStockUnits: showInternalStock ? product.openingStockUnits : undefined,
    stockReceivedUnits: showInternalStock ? product.stockReceivedUnits : undefined,
    soldUnits: showInternalStock ? product.soldUnits : undefined,
    returnedUnits: showInternalStock ? product.returnedUnits : undefined,
    damagedWastageUnits: showInternalStock ? product.damagedWastageUnits : undefined,
    adjustedUnits: showInternalStock ? product.adjustedUnits : undefined,
    currentAvailableUnits: showAnyStock ? product.currentAvailableUnits : undefined,
    warehouseId: showInternalStock ? product.warehouseId : undefined,
    godownLocation: showInternalStock ? product.godownLocation : undefined,
    availability: product.availability || 'AVAILABLE',
    isActive: product.isActive ?? product.availability !== 'DISCONTINUED',
    isArchived: product.isArchived,
    unavailableReason: product.unavailableReason,
    imageUrl: product.imageUrl,
    additionalImages: product.additionalImages,
    isNewLaunch: product.isNewLaunch,
    showOnWebsite: product.showOnWebsite,
    showToShopkeeper: product.showToShopkeeper,
    showToSalesman: product.showToSalesman,
    showToPacker: product.showToPacker,
    displayOrder: product.displayOrder,
  };
}

export function sanitizeProductForShopkeeper(product: Product, settings?: ProductVisibilitySettings): Product {
  const flags = resolveProductVisibilityForRoleKey(settings, 'RETAILER', product);
  return sanitizeProductByVisibility(product, flags, 'RETAILER');
}

export function sanitizeRetailerForViewer(
  retailer: Retailer,
  viewerRole: User['role'],
  effective?: EffectivePermissionSummary,
  viewerUser?: User,
  showPaymentDueToShopkeeper = true,
  showOpeningBalanceToShopkeeper = false
): Retailer {
  const { loginPassword: _lp, pendingPasswordHash: _pph, ...safe } = retailer;
  const allowGst = effective ? canViewField(effective, 'gstDetails') : isAdminRole(viewerRole) || viewerRole === 'BILLER' || viewerRole === 'RETAILER';
  const billerCreditPermitted =
    viewerRole !== 'BILLER' || viewerUser?.billerPermissions?.creditOrderHandling !== false;
  const allowCreditLimit =
    viewerRole === 'RETAILER'
      ? false
      : !billerCreditPermitted
      ? false
      : effective
      ? canViewField(effective, 'creditLimit')
      : isAdminRole(viewerRole) || viewerRole === 'BILLER';
  const allowOutstanding = effective ? canViewField(effective, 'outstanding') : isAdminRole(viewerRole) || viewerRole === 'BILLER' || viewerRole === 'RETAILER' || viewerRole === 'DELIVERY_BOY';
  const allowPersonal = effective ? canViewField(effective, 'customerPersonalDetails') : true;

  const isOwnRetailerViewer = Boolean(viewerUser?.retailerId && viewerUser.retailerId === retailer.id);
  const canSeeKycSummaries =
    isAdminRole(viewerRole) ||
    isOwnRetailerViewer ||
    (viewerRole === 'BILLER' && viewerUser?.billerPermissions?.manageRetailerApprovals !== false);
  const sanitizedKycDocs = canSeeKycSummaries
    ? safe.kycDocuments && safe.kycDocuments.length > 0
      ? safe.kycDocuments
      : listKycDocSummariesForRetailer(retailer.id)
    : undefined;

  if (isAdminRole(viewerRole)) {
    return {
      ...safe,
      aadharCard: maskAadhaar(safe.aadharCard),
      aadharNumber: maskAadhaar(safe.aadharNumber),
      panCard: maskPan(safe.panCard),
      panNumber: maskPan(safe.panNumber),
      kycDocuments: sanitizedKycDocs,
      gstNumber: allowGst ? safe.gstNumber : undefined,
      creditLimit: allowCreditLimit ? safe.creditLimit : (undefined as unknown as number),
      currentDue: allowOutstanding ? safe.currentDue : 0,
      phone: allowPersonal ? safe.phone : 'RESTRICTED',
      address: allowPersonal ? safe.address : 'RESTRICTED',
    };
  }
  if (viewerRole === 'RETAILER') {
    const {
      requestedCreditLimit: _reqLim,
      creditLimitMode: _clMode,
      creditLimit: _cl,
      beatId: _beatId,
      areaId: _areaId,
      areaName: _areaName,
      assignedSalesmanId: _smId,
      openingBalance: _ob,
      openingBalanceType: _obt,
      openingBalanceAsOnDate: _obd,
      openingBalanceRemarks: _obr,
      ...shopkeeperSafe
    } = safe as Retailer & { requestedCreditLimit?: number };
    const showOB = Boolean(showOpeningBalanceToShopkeeper) && showPaymentDueToShopkeeper && allowOutstanding;
    return {
      ...shopkeeperSafe,
      beatId: '',
      assignedSalesmanId: undefined,
      areaId: undefined,
      areaName: undefined,
      openingBalance: showOB ? safe.openingBalance : undefined,
      openingBalanceType: showOB ? safe.openingBalanceType : undefined,
      openingBalanceAsOnDate: showOB ? safe.openingBalanceAsOnDate : undefined,
      openingBalanceRemarks: showOB ? safe.openingBalanceRemarks : undefined,
      aadharCard: maskAadhaar(safe.aadharCard),
      aadharNumber: maskAadhaar(safe.aadharNumber),
      panCard: maskPan(safe.panCard),
      panNumber: maskPan(safe.panNumber),
      kycDocuments: sanitizedKycDocs,
      gstNumber: allowGst ? safe.gstNumber : undefined,
      creditLimit: undefined as unknown as number,
      allowedCreditDays: showPaymentDueToShopkeeper ? safe.allowedCreditDays : undefined,
      currentDue: allowOutstanding && showPaymentDueToShopkeeper ? safe.currentDue : 0,
      phone: allowPersonal ? safe.phone : 'RESTRICTED',
    };
  }
  if (viewerRole === 'DELIVERY_BOY') {
    return {
      ...safe,
      kycDocuments: undefined,
      aadharCard: maskAadhaar(safe.aadharCard),
      aadharNumber: maskAadhaar(safe.aadharNumber),
      panCard: maskPan(safe.panCard),
      panNumber: maskPan(safe.panNumber),
      gstNumber: allowGst ? safe.gstNumber : undefined,
      creditLimit: undefined as unknown as number,
      currentDue: 0,
      busyOutstandingAmount: undefined,
      openingBalance: undefined,
      openingBalanceType: undefined,
      openingBalanceAsOnDate: undefined,
      openingBalanceRemarks: undefined,
      phone: allowPersonal ? safe.phone : 'RESTRICTED',
    };
  }
  return {
    ...safe,
    kycDocuments: sanitizedKycDocs,
    aadharCard: maskAadhaar(safe.aadharCard),
    aadharNumber: maskAadhaar(safe.aadharNumber),
    panCard: maskPan(safe.panCard),
    panNumber: maskPan(safe.panNumber),
    gstNumber: allowGst ? safe.gstNumber : undefined,
    creditLimit: allowCreditLimit ? safe.creditLimit : (undefined as unknown as number),
    currentDue: allowOutstanding ? safe.currentDue : 0,
    openingBalance: viewerRole === 'BILLER' && viewerUser?.billerPermissions?.openingBalanceManage === false ? undefined : safe.openingBalance,
    openingBalanceType: viewerRole === 'BILLER' && viewerUser?.billerPermissions?.openingBalanceManage === false ? undefined : safe.openingBalanceType,
    phone: allowPersonal ? safe.phone : 'RESTRICTED',
  };
}

export function sanitizeOrderByVisibility(
  order: Order,
  flags: VisibilityRoleFlags,
  viewerRole: User['role'],
  showPackageCount = true
): Order {
  const isPhotoWithoutItems = order.orderMode === 'PHOTO' && (!order.items || order.items.length === 0);
  const isRestrictedOpsRole = viewerRole === 'DELIVERY_BOY' || viewerRole === 'PACKER' || viewerRole === 'DESIGN_MANAGER';
  const allowItemAmt = !isRestrictedOpsRole && Boolean(flags.showOrderItemAmount) && !isPhotoWithoutItems;
  const allowOrderTotal = !isRestrictedOpsRole && Boolean(flags.showEstimatedOrderTotal) && !isPhotoWithoutItems;
  const allowBusyAmt = !isRestrictedOpsRole && Boolean(flags.showBusyInvoiceAmountRef || flags.showFinalInvoiceAmount);
  const allowDiscount = !isRestrictedOpsRole && Boolean(flags.showDiscount);
  const isRetailer = viewerRole === 'RETAILER';
  const dispatchedStatuses = new Set(['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED', 'DELIVERED']);
  const isDispatched = dispatchedStatuses.has(order.status);

  const sanitizedAccountability = order.packingAccountability
    ? {
        ...order.packingAccountability,
        cartonsCount: showPackageCount ? order.packingAccountability.cartonsCount : undefined,
        theliCount: showPackageCount ? order.packingAccountability.theliCount : undefined,
        kattaCount: showPackageCount ? order.packingAccountability.kattaCount : undefined,
        otherPackageCount: showPackageCount ? order.packingAccountability.otherPackageCount : undefined,
        totalNagCount: showPackageCount ? order.packingAccountability.totalNagCount : undefined,
      }
    : undefined;

  return {
    ...order,
    beatId: isRetailer ? '' : order.beatId,
    deliveryOtp: undefined,
    busyInvoiceLink: isRetailer || viewerRole === 'PACKER' ? undefined : order.busyInvoiceLink,
    invoicePdfUrl: isRetailer ? (order.busyInvoiceNumber ? `/api/invoices/${order.id}/pdf` : undefined) : order.invoicePdfUrl,
    busyInvoiceAmount: allowBusyAmt ? order.busyInvoiceAmount : undefined,
    gstAmount: isRestrictedOpsRole ? undefined : order.gstAmount,
    packedBoxesCount: showPackageCount ? order.packedBoxesCount : undefined,
    packedTheliCount: showPackageCount ? order.packedTheliCount : undefined,
    packedKattaCount: showPackageCount ? order.packedKattaCount : undefined,
    otherPackageCount: showPackageCount ? order.otherPackageCount : undefined,
    totalNagCount: showPackageCount ? order.totalNagCount : undefined,
    packingAccountability: sanitizedAccountability,
    deliveryBoyId: !isRetailer || isDispatched ? order.deliveryBoyId : undefined,
    deliveryBoyName: !isRetailer || isDispatched ? order.deliveryBoyName : undefined,
    deliveryBoyPhone: !isRetailer || isDispatched ? order.deliveryBoyPhone : undefined,
    assignedVehicle: !isRetailer || isDispatched ? order.assignedVehicle : undefined,
    subtotal: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowOrderTotal ? order.subtotal : 0,
    schemeDiscount: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowDiscount ? order.schemeDiscount : 0,
    taxAmount: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowOrderTotal && (viewerRole === 'ADMIN' || viewerRole === 'BILLER') ? order.taxAmount : 0,
    totalAmount: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowOrderTotal ? order.totalAmount : 0,
    originalTotalAmount: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowOrderTotal ? order.originalTotalAmount : 0,
    originalOrderSnapshot: order.originalOrderSnapshot
      ? {
          ...order.originalOrderSnapshot,
          totalAmount: allowOrderTotal ? order.originalOrderSnapshot.totalAmount : 0,
        }
      : undefined,
    items: order.items.map((item) => ({
      ...item,
      rate: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowItemAmt ? item.rate : 0,
      total: viewerRole === 'DELIVERY_BOY' ? (undefined as unknown as number) : allowItemAmt ? item.total : 0,
    })),
  };
}

export function sanitizeOrderForShopkeeper(order: Order, showPackageCount = true, flags?: VisibilityRoleFlags): Order {
  const safeFlags = flags || SEED_PRODUCT_VISIBILITY_SETTINGS.roleDefaults.RETAILER;
  return sanitizeOrderByVisibility(order, safeFlags, 'RETAILER', showPackageCount);
}

function overlayPublishedCmsOntoSettings(state: DbState): CompanySettings {
  const pub = state.cmsState?.published;
  if (!pub) return state.companySettings;
  return {
    ...state.companySettings,
    frontPageHeadline: pub.frontPageHeadline,
    frontPageSubheading: pub.frontPageSubheading,
    frontPageAnnouncement: pub.frontPageAnnouncement,
    showAnnouncementBanner: pub.showAnnouncementBanner,
    announcementBadgeText: pub.announcementBadgeText,
    privacyPolicy: pub.privacyPolicy,
    termsAndConditions: pub.termsAndConditions,
    highlightCategory: pub.highlightCategory,
    minOrderValue: pub.minOrderValue,
  };
}

export function buildPublicCatalog(
  state: DbState,
  villageFilter?: { villageId?: string; village?: string }
) {
  const pubSettings = overlayPublishedCmsOntoSettings(state);
  const today = new Date().toISOString().slice(0, 10);
  const pub = state.cmsState?.published;
  const activeBanners = (pub?.banners || []).filter(
    (b) => b.isActive && (!b.startDate || b.startDate <= today) && (!b.expiryDate || b.expiryDate >= today)
  );
  const activeWebsiteBanners = (state.websiteBanners || []).filter(
    (wb) =>
      wb.approvalStatus === 'PUBLISHED' &&
      wb.isActive &&
      (!wb.startDate || wb.startDate <= today) &&
      (!wb.endDate || wb.endDate >= today)
  );
  const publishedWebsiteSchemes = (state.schemeTemplates || []).filter(
    (st) =>
      st.status === 'PUBLISHED' &&
      st.publishToWebsite &&
      (!st.startDate || st.startDate <= today) &&
      (!st.endDate || st.endDate >= today)
  );
  const retVisFlags = resolveProductVisibilityForRoleKey(state.productVisibilitySettings, 'RETAILER');
  const publicCatalogues = (state.cataloguePdfs || [])
    .filter(
      (c) =>
        !c.isArchived &&
        c.isActive &&
        c.isPublished &&
        c.approvalStatus === 'PUBLISHED' &&
        c.accessLevel === 'PUBLIC' &&
        (!c.startDate || c.startDate <= today) &&
        (!c.endDate || c.endDate >= today)
    )
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const publishedStudio = getDesignerStudioState().published;
  const pubDisplay = publishedStudio.productCatalogueDisplay;
  const hiddenCompanies = new Set(
    (publishedStudio.companyCategoryDisplay?.companyOverrides || [])
      .filter((c) => c.visible === false)
      .map((c) => c.companyName.toLowerCase())
  );
  const activeStudioBanners = (publishedStudio.banners || [])
    .filter((b) => b.isActive && (!b.startDate || b.startDate <= today) && (!b.endDate || b.endDate >= today))
    .sort((a, b) => a.displayOrder - b.displayOrder);
  // Strip any hidden contact fields from public payload
  const publicSafeStudio: DesignerStudioConfig = {
    ...publishedStudio,
    banners: activeStudioBanners,
    contactControl: {
      ...publishedStudio.contactControl,
      fields: (publishedStudio.contactControl?.fields || []).filter((f) => f.visible),
    },
  };
  const villageRules = loadVillageVisibilityRules();
  const unifiedVillages = getUnifiedVillageList(state);
  const publicVillageCtx =
    villageFilter && (villageFilter.villageId || villageFilter.village)
      ? resolveVillageContext(
          { villageId: villageFilter.villageId, village: villageFilter.village },
          unifiedVillages
        )
      : null;

  const isPublicCompanyAllowed = (companyName?: string): boolean => {
    if (!companyName) return true;
    return evaluateCompanyVillageVisibility({
      companyName,
      village: publicVillageCtx,
      companies: state.companies,
      companyRules: villageRules.companyRules,
    }).visible;
  };

  const studioState = getDesignerStudioState();
  const resolvedHomePage = resolvePublicHomePagePayload({
    config: mergeHomePageBuilderWithDefaults(publishedStudio.homePageBuilder),
    state,
    isCompanyAllowedByVillage: (companyName) => isPublicCompanyAllowed(companyName),
    isProductAllowedByVillage: (p) =>
      evaluateProductVillageVisibility({
        product: p,
        village: publicVillageCtx,
        companies: state.companies,
        rules: villageRules,
        forCustomerOrdering: true,
      }).visible,
    allowMrpGlobally: pubDisplay.showMrp !== false,
    lastPublishedAt: studioState.lastPublishedAt,
    lastPublishedBy: studioState.lastPublishedBy,
  });

  return {
    selectedVillage: publicVillageCtx
      ? { id: publicVillageCtx.villageId, name: publicVillageCtx.villageName }
      : null,
    homePageBuilder: resolvedHomePage,
    products: state.products
      .filter(
        (p) =>
          !p.isArchived &&
          p.showOnWebsite !== false &&
          p.availability !== 'HIDDEN_FROM_SHOPKEEPER' &&
          p.isActive !== false &&
          !hiddenCompanies.has((p.brand || p.company || '').toLowerCase()) &&
          evaluateProductVillageVisibility({
            product: p,
            village: publicVillageCtx,
            companies: state.companies,
            rules: villageRules,
            forCustomerOrdering: true,
          }).visible
      )
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
      .map((p) => sanitizeProductForPublicWebsite(p, pubDisplay)),
    schemes: retVisFlags.showSchemeBenefit
      ? state.schemes
          .filter(
            (s) =>
              s.isActive &&
              s.showBenefitToRetailer !== false &&
              (!s.startDate || s.startDate <= today) &&
              (!s.endDate || s.endDate >= today) &&
              (!s.company || isPublicCompanyAllowed(s.company))
          )
          .map((s) => ({
            ...s,
            estimatedMarginImpactPercent: undefined,
          }))
      : [],
    schemeTemplates: publishedWebsiteSchemes,
    websiteBanners: activeWebsiteBanners,
    cataloguePdfs: publicCatalogues,
    productCategories: (state.productCategories || []).filter((c) => c.isActive && c.showOnWebsite !== false).sort((a, b) => a.displayOrder - b.displayOrder),
    brands: (state.brands || [])
      .filter(
        (b) =>
          b.isActive &&
          b.showOnWebsite !== false &&
          isPublicCompanyAllowed(b.companyName || b.name)
      )
      .sort((a, b) => a.displayOrder - b.displayOrder),
    companySettings: pubSettings,
    publishedCms: pub ? { ...pub, banners: activeBanners } : undefined,
    designerStudio: publicSafeStudio,
    managedTerms: listManagedTermsDocuments().filter((t) => t.status === 'PUBLISHED'),
    themeSettings: state.themeSettings,
    contactSettings: state.contactSettings,
    cmsPolicyDocuments: state.cmsPolicyDocuments.filter((p) => p.visibleOnWebsite && p.status === 'PUBLISHED'),
    companyDisplaySettings: [...state.companyDisplaySettings]
      .filter((c) => c.isVisible && isPublicCompanyAllowed(c.companyName))
      .sort((a, b) => a.displayOrder - b.displayOrder),
    // Strictly sanitized active villages for Shopkeeper Registration & Public Village Filter (ZERO Beat / Salesman / Area leak)
    activeVillages: unifiedVillages
      .filter((v) => v.isActive)
      .map((v) => ({
        id: v.id,
        name: v.name,
        hindiName: v.hindiName,
        tehsil: v.tehsil,
        district: v.district,
        pincode: v.pincode,
      })),
  };
}

export function doesSmartNotificationMatchRetailer(
  n: SmartNotification,
  retailer: Retailer,
  state: DbState,
  today: string
): boolean {
  if (n.status !== 'PUBLISHED') return false;
  if (n.startDate && n.startDate > today) return false;
  if (n.expiryDate && n.expiryDate < today) return false;

  switch (n.audienceType) {
    case 'ALL_SHOPKEEPERS':
      return true;
    case 'SELECTED_SHOPKEEPERS':
      return Boolean(n.targetRetailerIds?.includes(retailer.id));
    case 'VILLAGE_WISE':
      return Boolean(
        n.targetVillage &&
          retailer.village.toLowerCase().includes(n.targetVillage.toLowerCase())
      );
    case 'BEAT_WISE':
      return Boolean(n.targetBeatId && retailer.beatId === n.targetBeatId);
    case 'SALESMAN_WISE':
      return Boolean(n.targetSalesmanId && retailer.assignedSalesmanId === n.targetSalesmanId);
    case 'COMPANY_WISE': {
      const comp = (n.targetCompany || n.company || '').toLowerCase();
      if (!comp) return false;
      return state.orders.some(
        (o) =>
          o.retailerId === retailer.id &&
          o.items.some((it) => (it.company || '').toLowerCase() === comp)
      );
    }
    case 'PRODUCT_BUYERS': {
      const pid = n.targetProductId || n.productId;
      if (!pid) return false;
      return state.orders.some(
        (o) => o.retailerId === retailer.id && o.items.some((it) => it.productId === pid)
      );
    }
    case 'INACTIVE_SHOPKEEPERS': {
      const threshold = Math.max(1, n.inactiveDaysThreshold || 30);
      const shopOrders = state.orders
        .filter((o) => o.retailerId === retailer.id && o.status !== 'CANCELLED')
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      if (shopOrders.length === 0) return true;
      const lastMs = Date.parse(shopOrders[0].createdAt);
      const diffDays = Math.floor((Date.now() - lastMs) / 86400000);
      return diffDays >= threshold;
    }
    case 'PREVIOUS_SCHEME_BUYERS': {
      const sid = n.targetSchemeId || n.schemeId;
      return state.orders.some(
        (o) =>
          o.retailerId === retailer.id &&
          o.items.some((it) => (sid ? it.appliedSchemeId === sid : Boolean(it.appliedSchemeId)))
      );
    }
    default:
      return false;
  }
}

export function buildBootstrapForUser(
  state: DbState,
  viewer: StoredUser,
  impersonationSession: ImpersonationSessionInfo | null = null
) {
  const role = viewer.role;
  const effectivePermissions = resolveEffectivePermissions(
    viewer,
    state.temporaryPermissions,
    state.companySettings.rolePermissions,
    Date.now(),
    state.menuPermissionSettings,
    Boolean(state.expensePolicySettings?.packerExpenseEnabled)
  );

  if (role === 'RETAILER') {
    const ownRetailer = state.retailers.find((r) => r.id === viewer.retailerId);
    const ownSalesman = ownRetailer
      ? state.users.find(
          (u) =>
            u.role === 'SALESMAN' &&
            (u.id === ownRetailer.assignedSalesmanId || u.assignedBeat === ownRetailer.beatId)
        )
      : undefined;

    const visibleUsers: User[] = [sanitizeUser(viewer, role, viewer.id)];
    if (ownSalesman) {
      visibleUsers.push({
        id: ownSalesman.id,
        name: ownSalesman.name,
        phone: ownSalesman.phone,
        role: ownSalesman.role,
        status: ownSalesman.status,
      });
    }

    const today = new Date().toISOString().slice(0, 10);
    const matchesSchemeTarget = (st: SchemeTemplateRecord): boolean => {
      if (st.status !== 'PUBLISHED') return false;
      if (st.startDate && st.startDate > today) return false;
      if (st.endDate && st.endDate < today) return false;
      if (st.targetMode === 'ALL_SHOPKEEPERS') return true;
      if (st.targetMode === 'SELECTED_SHOPKEEPERS' && ownRetailer) {
        return Boolean(st.targetRetailerIds?.includes(ownRetailer.id));
      }
      if (st.targetMode === 'COMPANY_WISE' && ownRetailer) {
        const comp = (st.targetCompany || st.brandOrCompany || '').toLowerCase();
        return state.orders.some(
          (o) =>
            o.retailerId === ownRetailer.id &&
            o.items.some((it) => (it.company || '').toLowerCase().includes(comp))
        );
      }
      if (st.targetMode === 'PRODUCT_WISE' && ownRetailer) {
        const pid = st.targetProductId || st.productId;
        return Boolean(
          pid &&
            state.orders.some(
              (o) => o.retailerId === ownRetailer.id && o.items.some((it) => it.productId === pid)
            )
        );
      }
      return true;
    };

    const retDefaultFlags = resolveProductVisibilityForRoleKey(state.productVisibilitySettings, 'RETAILER', undefined, viewer, state);
    const retByProductId: Record<string, VisibilityRoleFlags> = {};
    const companySortOrderMap = new Map<string, number>();
    (state.companies || []).forEach((c, idx) => {
      companySortOrderMap.set(c.name.trim().toLowerCase(), c.displayOrder ?? idx + 1);
    });
    const retailerVillageRules = loadVillageVisibilityRules();
    const retailerUnifiedVillages = getUnifiedVillageList(state);
    const retailerVillageCtx = ownRetailer
      ? resolveVillageContext(
          { villageId: ownRetailer.villageId, village: ownRetailer.village },
          retailerUnifiedVillages
        )
      : null;
    const isRetailerCompanyAllowed = (companyName?: string): boolean => {
      if (!companyName) return true;
      return evaluateCompanyVillageVisibility({
        companyName,
        village: retailerVillageCtx,
        companies: state.companies,
        companyRules: retailerVillageRules.companyRules,
      }).visible;
    };
    const visibleProducts = state.products
      .filter(
        (p) =>
          !p.isArchived &&
          p.showToShopkeeper !== false &&
          p.availability !== 'HIDDEN_FROM_SHOPKEEPER' &&
          p.isActive !== false &&
          evaluateProductVillageVisibility({
            product: p,
            village: retailerVillageCtx,
            companies: state.companies,
            rules: retailerVillageRules,
            forCustomerOrdering: true,
          }).visible
      )
      .sort((a, b) => {
        const ca = companySortOrderMap.get((a.company || a.brand || '').trim().toLowerCase()) ?? 999;
        const cb = companySortOrderMap.get((b.company || b.brand || '').trim().toLowerCase()) ?? 999;
        if (ca !== cb) return ca - cb;
        const pa = a.displayOrder ?? 999;
        const pb = b.displayOrder ?? 999;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      })
      .map((p) => {
        const flags = resolveProductVisibilityForRoleKey(state.productVisibilitySettings, 'RETAILER', p, viewer, state);
        retByProductId[p.id] = flags;
        return sanitizeProductByVisibility(p, flags, 'RETAILER');
      });

    const sanitizeOrderRatesForRet = (o: Order): Order =>
      sanitizeOrderForShopkeeper(
        o,
        state.companySettings.rolePermissions?.retailerShowPackageCount !== false,
        retDefaultFlags
      );

    const pubSettings = overlayPublishedCmsOntoSettings(state);
    const activeAnnouncements = (state.targetedAnnouncements || []).filter((a) => {
      if (a.approvalStatus === 'DRAFT' || a.approvalStatus === 'REJECTED') return false;
      if (a.startDate && a.startDate > today) return false;
      if (a.expiryDate && a.expiryDate < today) return false;
      if (a.audience === 'ALL_SHOPKEEPERS') return true;
      if (a.audience === 'SELECTED_SHOPKEEPERS') {
        return Boolean(ownRetailer && a.targetIds?.includes(ownRetailer.id));
      }
      if (a.audience === 'SPECIFIC_VILLAGE') {
        return Boolean(ownRetailer && a.targetVillage && ownRetailer.village.toLowerCase() === a.targetVillage.toLowerCase());
      }
      if (a.audience === 'SPECIFIC_BEAT') {
        return Boolean(ownRetailer && a.targetBeatId && ownRetailer.beatId === a.targetBeatId);
      }
      return false;
    });

    return {
      currentUser: sanitizeUser(viewer, role, viewer.id),
      impersonationSession: impersonationSession || null,
      effectivePermissions,
      effectiveProductVisibility: {
        roleKey: 'RETAILER' as VisibilityRoleKey,
        defaultFlags: retDefaultFlags,
        byProductId: retByProductId,
      },
      users: visibleUsers,
      beats: [],
      retailers: ownRetailer
        ? [
            sanitizeRetailerForViewer(
              ownRetailer,
              role,
              undefined,
              viewer,
              state.companySettings.shopkeeperCreditPolicy?.showPaymentDueToShopkeeper !== false,
              Boolean(state.companySettings.shopkeeperCreditPolicy?.showOpeningBalanceToShopkeeper)
            ),
          ]
        : [],
      products: visibleProducts,
      schemes: retDefaultFlags.showSchemeBenefit
        ? state.schemes
            .filter(
              (s) =>
                s.isActive &&
                s.showBenefitToRetailer !== false &&
                (!s.startDate || s.startDate <= today) &&
                (!s.endDate || s.endDate >= today) &&
                (!s.company || isRetailerCompanyAllowed(s.company))
            )
            .map((s) => ({ ...s, estimatedMarginImpactPercent: undefined }))
        : [],
      schemeTemplates: (state.schemeTemplates || []).filter(matchesSchemeTarget),
      profileUpdateRequests: [],
      websiteBanners: (state.websiteBanners || []).filter(
        (wb) =>
          wb.approvalStatus === 'PUBLISHED' &&
          wb.isActive &&
          (!wb.startDate || wb.startDate <= today) &&
          (!wb.endDate || wb.endDate >= today)
      ),
      orders: state.orders
        .filter((o) => o.retailerId === viewer.retailerId)
        .map(sanitizeOrderRatesForRet),
      payments: state.payments.filter((p) => p.retailerId === viewer.retailerId),
      returns: state.returns.filter((r) => r.retailerId === viewer.retailerId),
      complaints: state.complaints
        .filter((c) => c.retailerId === viewer.retailerId)
        .map((c) => ({ ...c, internalNotes: [] })),
      suppliers: [],
      purchases: [],
      stockLedger: [],
      mfgMaterials: [],
      mfgBatches: [],
      staffExpenses: [],
      attendance: [],
      nilVisits: [],
      callbacks: [],
      dayClosings: [],
      shopVisits: [],
      followUps: [],
      missedVisits: [],
      shopNotes: [],
      packingRequests: state.packingRequests.filter((pr) => pr.retailerId === viewer.retailerId),
      shortageReports: state.shortageReports.filter((sr) => sr.retailerId === viewer.retailerId),
      warehouseDamageReports: [],
      shopkeeperNotices: state.shopkeeperNotices.filter(
        (n) => n.retailerId === viewer.retailerId && (!n.expiryDate || n.expiryDate >= today)
      ),
      billCorrections: [],
      paymentCorrections: [],
      productChangeRequests: [],
      notifications: state.notifications.filter((n) => {
        if (n.targetRole && n.targetRole !== 'ALL' && n.targetRole !== 'RETAILER') return false;
        if (n.targetUserId) return n.targetUserId === viewer.id;
        if (n.relatedId && n.type === 'DELIVERY') {
          return state.orders.some((o) => o.id === n.relatedId && o.retailerId === viewer.retailerId);
        }
        return true;
      }),
      auditLogs: [],
      companySettings: pubSettings,
      cmsState: {
        draft: state.cmsState.published,
        published: state.cmsState.published,
        lastPublishedAt: state.cmsState.lastPublishedAt,
        lastPublishedBy: state.cmsState.lastPublishedBy,
      },
      targetedAnnouncements: activeAnnouncements,
      temporaryPermissions: [],
      accessHistory: [],
      systemAlerts: [],
      creditDebitNotes: state.creditDebitNotes.filter((n) => n.retailerId === viewer.retailerId),
      leaveRequests: [],
      securityPolicy: undefined,
      backups: [],
      warehouses: [],
      stockTransfers: [],
      branches: [],
      activeSessions: [],
      dbHealth: undefined,
      companyHolidays: state.companyHolidays,
      attendancePolicy: undefined,
      salaryAdvances: [],
      payrollRecords: [],
      customerEnquiries: [],
      themeSettings: state.themeSettings,
      integrationSettings: undefined,
      workAssignments: [],
      deliveryDayClosings: [],
      smartNotifications: ownRetailer
        ? state.smartNotifications.filter((n) => doesSmartNotificationMatchRetailer(n, ownRetailer, state, today))
        : [],
      notificationReads: ownRetailer
        ? state.notificationReads.filter((r) => r.retailerId === ownRetailer.id)
        : [],
      notificationActions: [],
      shopkeeperRestrictions: ownRetailer
        ? state.shopkeeperRestrictions
            .filter(
              (r) =>
                r.retailerId === ownRetailer.id &&
                r.isActive &&
                (!r.expiryDate || r.expiryDate >= today)
            )
            .map((r) => ({ ...r, internalNote: undefined }))
        : [],
      termsVersions: state.termsVersions.filter(
        (tv) =>
          tv.status === 'PUBLISHED' &&
          (tv.scope === 'ALL_SHOPKEEPERS' || (ownRetailer && tv.targetRetailerIds?.includes(ownRetailer.id)))
      ),
      termsAcceptances: ownRetailer
        ? state.termsAcceptances.filter((ta) => ta.retailerId === ownRetailer.id)
        : [],
      contactSettings: state.contactSettings,
      companyDisplaySettings: [...state.companyDisplaySettings]
        .filter((c) => c.isVisible && isRetailerCompanyAllowed(c.companyName))
        .sort((a, b) => a.displayOrder - b.displayOrder),
      productViews: state.productViews.filter(
        (pv) => pv.userId === viewer.id || (ownRetailer && pv.retailerId === ownRetailer.id)
      ),
      followUpTasks: [],
      deliveryProofs: ownRetailer
        ? state.deliveryProofs.filter((dp) => dp.retailerId === ownRetailer.id)
        : [],
      deliveryStatusHistory: state.deliveryStatusHistory.filter((dh) =>
        state.orders.some((o) => o.id === dh.orderId && o.retailerId === viewer.retailerId)
      ),
      orderModificationRequests: ownRetailer
        ? state.orderModificationRequests.filter((om) => om.retailerId === ownRetailer.id)
        : [],
      productSubstitutionRequests: ownRetailer
        ? state.productSubstitutionRequests.filter((ps) => ps.retailerId === ownRetailer.id)
        : [],
      packingActivityLogs: [],
      deliveryAssignments: ownRetailer
        ? state.deliveryAssignments.filter((da) => da.retailerId === ownRetailer.id)
        : [],
      deliveryAssignmentHistory: [],
      deliveryOtpAttempts: [],
      creditApprovalRequests: [],
      deliveryCollectionEntries: ownRetailer
        ? state.deliveryCollectionEntries.filter((dc) => dc.retailerId === ownRetailer.id)
        : [],
      billerPermissionAudits: [],
      productVisibilitySettings: undefined,
      salesmanCollectionEntries: [],
      cashHandoverRecords: [],
      collectionCorrectionRequests: [],
      busyReconciliationRecords: [],
      invoiceUpdateHistory: [],
      expenseCategories: [],
      expensePolicySettings: undefined,
      expenseCorrectionRequests: [],
      menuPermissionSettings: undefined,
      villages: [],
      villageAssignmentHistory: [],
      employeeCollectionClosings: [],
      deliveryDiscrepancies: ownRetailer
        ? state.deliveryDiscrepancies.filter((dd) => dd.retailerId === ownRetailer.id)
        : [],
      creditAgreements: ownRetailer
        ? state.creditAgreements
            .filter((ca) => ca.retailerId === ownRetailer.id)
            .map((ca) => ({ ...ca, creditLimit: undefined as unknown as number }))
        : [],
      paymentReminders: ownRetailer
        ? state.paymentReminders.filter((pr) => pr.retailerId === ownRetailer.id)
        : [],
      contactSettingsHistory: [],
      cmsPolicyDocuments: state.cmsPolicyDocuments.filter(
        (p) => p.visibleInShopkeeperPortal && p.status === 'PUBLISHED'
      ),
      productCategories: (state.productCategories || []).filter((c) => c.isActive).sort((a, b) => a.displayOrder - b.displayOrder),
      brands: (state.brands || [])
        .filter((b) => b.isActive && isRetailerCompanyAllowed(b.companyName || b.name))
        .sort((a, b) => a.displayOrder - b.displayOrder),
      bankAccounts: (state.bankAccounts || [])
        .filter((ba) => ba.isActive && (ba.showToShopkeeper || ba.showOnShopkeeperPayment || ba.showOnShopkeeperDashboard))
        .sort((a, b) => Number(a.displayOrder ?? 999) - Number(b.displayOrder ?? 999))
        .map((ba) => ({
          ...ba,
          accountNumber:
            ba.accountNumberVisibility === 'HIDDEN'
              ? 'Hidden by Admin'
              : ba.accountNumberVisibility === 'FULL'
              ? ba.accountNumber
              : ba.accountNumberMasked || `XXXX-${String(ba.accountNumber || '').slice(-4)}`,
        })),
      upiAccounts: (state.upiAccounts || []).filter((ua) => ua.isActive && !ua.isArchived && (ua.showToShopkeeper || ua.showOnPaymentPage)),
      cataloguePdfs: (state.cataloguePdfs || [])
        .filter(
          (c) =>
            !c.isArchived &&
            c.isActive &&
            c.isPublished &&
            c.approvalStatus === 'PUBLISHED' &&
            (!c.startDate || c.startDate <= today) &&
            (!c.endDate || c.endDate >= today) &&
            (c.accessLevel === 'PUBLIC' ||
              c.accessLevel === 'LOGIN_REQUIRED' ||
              (c.accessLevel === 'SELECTED_ROLES' && c.allowedRoles?.includes('RETAILER')))
        )
        .sort((a, b) => a.displayOrder - b.displayOrder),
      genericApprovalRequests: [],
      areas: [],
      salesmanAreaAssignments: [],
      salesmanAssignmentHistory: [],
      importHistoryLogs: [],
      openingBalanceHistory: [],
      bankingConfigHistory: [],
      paymentVerificationHistory: [],
      companies: (state.companies || []).filter(
        (c) => c.status === 'ACTIVE' && isRetailerCompanyAllowed(c.name)
      ),
      villageVisibilityRules: { companyRules: [], productRules: [] },
      activeRetailerOtps: state.orders
        .filter(
          (o) =>
            o.retailerId === viewer.retailerId &&
            Boolean(o.deliveryOtp) &&
            !o.deliveryOtpVerified &&
            (!o.deliveryOtpExpiresAt || Date.parse(o.deliveryOtpExpiresAt) > Date.now())
        )
        .map((o) => ({
          orderId: o.id,
          orderNumber: o.orderNumber,
          otp: o.deliveryOtp!,
          date: o.deliveryOtpDate || today,
          expiresAt: o.deliveryOtpExpiresAt,
          sentAt: o.deliveryOtpSentAt,
          deliveryBoyName: o.deliveryBoyName,
          deliveryBoyPhone: o.deliveryBoyPhone,
        })),
      emergencyDeliveryOverrides: (state.emergencyDeliveryOverrides || []).filter(
        (ov) => ov.retailerId === viewer.retailerId
      ),
      shopkeeperDeliveryQueries: (state.shopkeeperDeliveryQueries || []).filter(
        (q) => q.retailerId === viewer.retailerId
      ),
      employeeLiveLocations: [],
      employeeActivities: [],
      welcomeEmailLogs: [],
      passwordResetRequests: [],
      passwordResetLogs: [],
      paymentGatewayConfig: (() => {
        const cfg = getSafePaymentGatewayConfig();
        return {
          provider: cfg.provider,
          mode: cfg.mode,
          merchantName: cfg.merchantName,
          isActive: cfg.isActive,
          isLiveReady: cfg.isLiveReady,
          configurationMessage: cfg.configurationMessage,
        };
      })(),
      outstandingSummary: ownRetailer ? calculateShopkeeperOutstanding(state, ownRetailer.id) : undefined,
      pendingMandatoryTerms: getPendingMandatoryTermsForUser(state, viewer),
      dynamicQrIntents: [],
      paymentGatewayLogs: [],
      employeeKycRules: undefined,
      employeeKycAccessLogs: [],
    };
  }

  if (role === 'DESIGN_MANAGER') {
    const today = new Date().toISOString().slice(0, 10);
    return {
      currentUser: sanitizeUser(viewer, role, viewer.id, effectivePermissions),
      effectivePermissions,
      users: [sanitizeUser(viewer, role, viewer.id, effectivePermissions)],
      beats: [],
      retailers: state.retailers.map((r) => ({
        id: r.id,
        retailerCode: r.retailerCode,
        shopName: r.shopName,
        ownerName: r.ownerName,
        phone: 'PROTECTED',
        address: r.address,
        village: r.village,
        city: r.city,
        beatId: r.beatId,
        category: r.category,
        businessType: r.businessType,
        photoUrl: r.photoUrl,
        creditLimit: undefined as unknown as number,
        currentDue: 0,
        lat: r.lat,
        lng: r.lng,
        status: r.status,
        registrationSource: r.registrationSource,
      })),
      products: state.products
        .filter((p) => p.isActive !== false)
        .map((p) =>
          sanitizeProductByVisibility(
            p,
            resolveProductVisibilityForRoleKey(state.productVisibilitySettings, 'DESIGN_MANAGER'),
            'DESIGN_MANAGER'
          )
        ),
      schemes: state.schemes.map((s) => ({ ...s, estimatedMarginImpactPercent: undefined })),
      schemeTemplates: state.schemeTemplates || [],
      profileUpdateRequests: state.profileUpdateRequests || [],
      websiteBanners: state.websiteBanners || [],
      orders: [],
      payments: [],
      returns: [],
      complaints: [],
      suppliers: [],
      purchases: [],
      stockLedger: [],
      mfgMaterials: [],
      mfgBatches: [],
      staffExpenses: [],
      attendance: state.attendance.filter((a) => a.userId === viewer.id),
      nilVisits: [],
      callbacks: [],
      dayClosings: [],
      shopVisits: [],
      followUps: [],
      missedVisits: [],
      shopNotes: [],
      packingRequests: [],
      shortageReports: [],
      warehouseDamageReports: [],
      shopkeeperNotices: [],
      billCorrections: [],
      paymentCorrections: [],
      productChangeRequests: [],
      notifications: state.notifications.filter(
        (n) => n.targetRole === 'ALL' || n.targetRole === 'DESIGN_MANAGER' || n.targetUserId === viewer.id
      ),
      auditLogs: [],
      companySettings: {
        ...state.companySettings,
        bankAccountNumber: undefined,
        bankIfsc: undefined,
        upiId: undefined,
      },
      temporaryPermissions: [],
      accessHistory: [],
      systemAlerts: [],
      creditDebitNotes: [],
      leaveRequests: state.leaveRequests.filter((lr) => lr.userId === viewer.id),
      targetedAnnouncements: (state.targetedAnnouncements || []).filter(
        (a) => a.createdById === viewer.id || a.approvalStatus === 'PUBLISHED'
      ),
      cmsState: state.cmsState,
      securityPolicy: undefined,
      backups: [],
      warehouses: [],
      stockTransfers: [],
      branches: [],
      activeSessions: [],
      dbHealth: undefined,
      companyHolidays: state.companyHolidays,
      attendancePolicy: state.attendancePolicy,
      salaryAdvances: [],
      payrollRecords: [],
      customerEnquiries: state.customerEnquiries,
      themeSettings: state.themeSettings,
      integrationSettings: undefined,
      workAssignments: state.workAssignments.filter((w) => w.userId === viewer.id),
      deliveryDayClosings: [],
      smartNotifications: state.smartNotifications,
      notificationReads: state.notificationReads,
      notificationActions: state.notificationActions,
      shopkeeperRestrictions: [],
      termsVersions: state.termsVersions,
      termsAcceptances: [],
      contactSettings: state.contactSettings,
      companyDisplaySettings: [...state.companyDisplaySettings].sort((a, b) => a.displayOrder - b.displayOrder),
      productViews: [],
      followUpTasks: [],
      deliveryProofs: [],
      deliveryStatusHistory: [],
      orderModificationRequests: [],
      productSubstitutionRequests: [],
      packingActivityLogs: [],
      deliveryAssignments: [],
      deliveryAssignmentHistory: [],
      deliveryOtpAttempts: [],
      creditApprovalRequests: [],
      deliveryCollectionEntries: [],
      billerPermissionAudits: [],
      productVisibilitySettings: undefined,
      salesmanCollectionEntries: [],
      cashHandoverRecords: [],
      collectionCorrectionRequests: [],
      busyReconciliationRecords: [],
      invoiceUpdateHistory: [],
      expenseCategories: [],
      expensePolicySettings: undefined,
      expenseCorrectionRequests: [],
      menuPermissionSettings: undefined,
      villages: [],
      villageAssignmentHistory: [],
      employeeCollectionClosings: [],
      deliveryDiscrepancies: [],
      creditAgreements: [],
      paymentReminders: [],
      contactSettingsHistory: viewer.designPermissions?.editContactFooterInfo ? state.contactSettingsHistory : [],
      cmsPolicyDocuments: state.cmsPolicyDocuments.filter(
        (p) => p.status === 'PUBLISHED' || p.visibleOnWebsite || today <= '2099-12-31'
      ),
      productCategories: state.productCategories || [],
      brands: state.brands || [],
      bankAccounts: [],
      upiAccounts: [],
      cataloguePdfs: (state.cataloguePdfs || [])
        .filter((c) => !c.isArchived)
        .map((c) => ({ ...c, versions: listCatalogueVersions(c.id) })),
      genericApprovalRequests: (state.genericApprovalRequests || []).filter(
        (r) => r.requestedById === viewer.id
      ),
      areas: [],
      salesmanAreaAssignments: [],
      salesmanAssignmentHistory: [],
      importHistoryLogs: [],
      openingBalanceHistory: [],
      bankingConfigHistory: [],
      paymentVerificationHistory: [],
      companies: state.companies || [],
      emergencyDeliveryOverrides: [],
      shopkeeperDeliveryQueries: [],
      employeeLiveLocations: [],
      employeeActivities: [],
      welcomeEmailLogs: [],
      passwordResetRequests: [],
      passwordResetLogs: [],
      impersonationSession: impersonationSession || null,
    };
  }

  // Staff / Employee / Admin roles (Strictly enforced by RBAC module & field permissions + Product Visibility Settings)
  const perms = state.companySettings.rolePermissions;
  const adminFlag = isAdminRole(role);
  const visRoleKey = getVisibilityRoleKey(role);
  const staffDefaultFlags = resolveProductVisibilityForRoleKey(
    state.productVisibilitySettings,
    visRoleKey,
    undefined,
    viewer,
    state
  );
  const canViewPurchase = false;
  const canViewPaymentDetails = canViewField(effectivePermissions, 'paymentDetails');

  const companyOrderMap = new Map<string, number>();
  (state.companies || []).forEach((c, idx) => {
    companyOrderMap.set(c.name.trim().toLowerCase(), c.displayOrder ?? idx + 1);
  });
  const staffByProductId: Record<string, VisibilityRoleFlags> = {};
  const mappedProducts = state.products
    .filter((p) => {
      if (adminFlag) return true;
      if (p.isArchived) return false;
      if (role === 'SALESMAN' && p.showToSalesman === false) return false;
      if (role === 'PACKER' && p.showToPacker === false) return false;
      return true;
    })
    .sort((a, b) => {
      const ca = companyOrderMap.get((a.company || a.brand || '').trim().toLowerCase()) ?? 999;
      const cb = companyOrderMap.get((b.company || b.brand || '').trim().toLowerCase()) ?? 999;
      if (ca !== cb) return ca - cb;
      const pa = a.displayOrder ?? 999;
      const pb = b.displayOrder ?? 999;
      if (pa !== pb) return pa - pb;
      return a.name.localeCompare(b.name);
    })
    .map((p) => {
      const flags = resolveProductVisibilityForRoleKey(
        state.productVisibilitySettings,
        visRoleKey,
        p,
        viewer,
        state
      );
      staffByProductId[p.id] = flags;
      const allowBillerCost = role === 'BILLER' && viewer.billerPermissions?.viewProfitAndLoss === true;
      return sanitizeProductByVisibility(p, flags, visRoleKey, allowBillerCost);
    });

  const scrubOrderOperational = (o: Order): Order =>
    sanitizeOrderByVisibility(o, staffDefaultFlags, role, true);

  const activeSalesmanAreaAssignments =
    role === 'SALESMAN'
      ? (state.salesmanAreaAssignments || []).filter(
          (a) =>
            a.status === 'ACTIVE' &&
            (a.salesmanId === viewer.id || a.backupSalesmanId === viewer.id)
        )
      : [];

  const isShopAssignedToSalesman = (r: Retailer): boolean => {
    if (role !== 'SALESMAN' || perms?.salesmanCanViewAllShops) return true;
    if (r.assignedSalesmanId === viewer.id) return true;
    if (viewer.assignedShopIds?.includes(r.id)) return true;
    if (viewer.assignedBeat && r.beatId === viewer.assignedBeat) return true;
    if (r.areaId && viewer.assignedAreaIds?.includes(r.areaId)) return true;
    if (
      activeSalesmanAreaAssignments.some(
        (a) =>
          a.shopIds.includes(r.id) ||
          (r.beatId && a.beatIds.includes(r.beatId)) ||
          (r.areaId && a.areaIds.includes(r.areaId)) ||
          state.villages.some(
            (v) =>
              a.villageIds.includes(v.id) &&
              (v.assignedShopIds.includes(r.id) || v.name.toLowerCase() === r.village.toLowerCase())
          )
      )
    ) {
      return true;
    }
    if (
      viewer.assignedVillages?.some(
        (v) =>
          r.village.toLowerCase().includes(v.toLowerCase()) ||
          v.toLowerCase().includes(r.village.toLowerCase())
      )
    ) {
      return true;
    }
    return false;
  };

  const salesmanAllowedRetailerIds =
    role === 'SALESMAN'
      ? new Set(state.retailers.filter(isShopAssignedToSalesman).map((r) => r.id))
      : null;

  const mappedOrders =
    role === 'DELIVERY_BOY'
      ? state.orders
          .filter(
            (o) =>
              o.deliveryBoyId === viewer.id &&
              ['BILLED_DISPATCHED', 'DELIVERY_SCHEDULED', 'OUT_FOR_DELIVERY', 'PARTIALLY_DELIVERED', 'DELIVERED', 'FAILED_DELIVERY'].includes(o.status)
          )
          .map(scrubOrderOperational)
      : role === 'PACKER'
      ? state.orders
          .filter((o) => {
            if (o.status === 'PENDING_APPROVAL' || o.status === 'CANCELLED' || o.isMergedChild) {
              return false;
            }
            const lock = getPackingLock(o.id);
            const activeOwnerId = lock?.packerId || o.packerId || o.assignedPackerId;
            const forwardedByMe = (o.packingForwardHistory || []).some((fh) => fh.fromPackerId === viewer.id);
            const forwardedToMe =
              o.packingForwardPendingToId === viewer.id ||
              o.forwardedToPackerId === viewer.id ||
              (o.packingForwardHistory || []).some((fh) => fh.toPackerId === viewer.id);
            // Visible to this Packer if: unassigned Available, OR owned by this Packer, OR forwarded by/to this Packer
            if (activeOwnerId && activeOwnerId !== viewer.id) {
              return forwardedByMe || forwardedToMe;
            }
            return true;
          })
          .map((o) => ({
            ...scrubOrderOperational(o),
            // Keep Billing Complete & Delivered Complete read-only tracking metadata (Bill No, Date, Delivered Date/Time, Delivered By)
            // while scrubbing sensitive invoice financials & customer/driver phone numbers
            busyInvoiceAmount: undefined,
            busyInvoiceLink: undefined,
            deliveryBoyPhone: undefined,
            deliveryProofId: undefined,
            paymentStatus: undefined,
            paidAmount: undefined,
          }))
      : role === 'SALESMAN'
      ? state.orders
          .filter(
            (o) =>
              o.salesmanId === viewer.id ||
              (salesmanAllowedRetailerIds ? salesmanAllowedRetailerIds.has(o.retailerId) : false)
          )
          .map(scrubOrderOperational)
      : state.orders.map(scrubOrderOperational);

  const visibleOrderRetailerIds =
    role === 'PACKER' || role === 'DELIVERY_BOY'
      ? new Set(mappedOrders.map((o) => o.retailerId))
      : null;

  const mappedRetailers = state.retailers
    .filter((r) => {
      if (role === 'SALESMAN') return isShopAssignedToSalesman(r);
      if (role === 'PACKER' || role === 'DELIVERY_BOY') {
        return visibleOrderRetailerIds ? visibleOrderRetailerIds.has(r.id) : false;
      }
      return true;
    })
    .map((r) => sanitizeRetailerForViewer(r, role, effectivePermissions, viewer));

  const safeUsersForStaff =
    role === 'SALESMAN' || role === 'DELIVERY_BOY' || role === 'PACKER'
      ? state.users
          .filter((u) => u.role !== 'RETAILER')
          .map((u) => sanitizeUser(u, role, viewer.id, effectivePermissions))
      : state.users.map((u) => sanitizeUser(u, role, viewer.id, effectivePermissions));

  const today = new Date().toISOString().slice(0, 10);
  const visibleAnnouncements = adminFlag
    ? state.targetedAnnouncements
    : state.targetedAnnouncements.filter((a) => {
        if (a.startDate && a.startDate > today) return false;
        if (a.expiryDate && a.expiryDate < today) return false;
        if (a.audience === 'ALL_EMPLOYEES') return true;
        if (a.audience === 'SELECTED_ROLES') return a.targetRoles?.includes(role);
        if (a.audience === 'SELECTED_SALESMEN' && role === 'SALESMAN') return a.targetIds?.includes(viewer.id);
        return false;
      });

  const billerCanViewCentralCollections =
    role === 'BILLER' && viewer.billerPermissions?.viewCentralCollections !== false;

  return {
    currentUser: sanitizeUser(viewer, role, viewer.id, effectivePermissions),
    impersonationSession: impersonationSession || null,
    effectivePermissions,
    effectiveProductVisibility: {
      roleKey: visRoleKey,
      defaultFlags: staffDefaultFlags,
      byProductId: staffByProductId,
    },
    users: safeUsersForStaff,
    beats: role === 'DELIVERY_BOY' ? [] : state.beats,
    retailers: mappedRetailers,
    products: mappedProducts,
    schemes: staffDefaultFlags.showSchemeBenefit
      ? state.schemes.map((s) =>
          adminFlag || canViewPurchase ? s : { ...s, estimatedMarginImpactPercent: undefined }
        )
      : [],
    orders: mappedOrders,
    payments:
      role === 'PACKER' || !canViewPaymentDetails || (role === 'BILLER' && !billerCanViewCentralCollections)
        ? []
        : role === 'SALESMAN'
        ? state.payments.filter((p) => p.collectorId === viewer.id || mappedRetailers.some((mr) => mr.id === p.retailerId))
        : role === 'DELIVERY_BOY'
        ? state.payments.filter((p) => p.collectorId === viewer.id)
        : state.payments,
    returns: state.returns,
    complaints: state.complaints,
    suppliers: hasModulePermission(effectivePermissions, 'SUPPLIERS', 'VIEW') ? state.suppliers : [],
    purchases: hasModulePermission(effectivePermissions, 'SUPPLIERS', 'VIEW') ? state.purchases : [],
    stockLedger:
      hasModulePermission(effectivePermissions, 'INVENTORY', 'VIEW') || role === 'PACKER'
        ? state.stockLedger
        : [],
    mfgMaterials: hasModulePermission(effectivePermissions, 'MANUFACTURING', 'VIEW') ? state.mfgMaterials : [],
    mfgBatches: hasModulePermission(effectivePermissions, 'MANUFACTURING', 'VIEW') ? state.mfgBatches : [],
    staffExpenses: (() => {
      if (adminFlag) return state.staffExpenses;
      if (role === 'BILLER') {
        const expApprovalEnabled =
          state.expensePolicySettings?.billerCanApproveSalesmanDelivery !== false &&
          effectivePermissions.menuAccess?.menus?.BL_EXPENSE_APPROVALS !== false;
        const canApprovePacker =
          expApprovalEnabled &&
          Boolean(state.expensePolicySettings?.packerExpenseEnabled) &&
          state.expensePolicySettings?.billerCanApprovePacker !== false;
        return state.staffExpenses.filter((e) => {
          if (e.userId === viewer.id) return true;
          if (!expApprovalEnabled) return false;
          if (e.role === 'SALESMAN' || e.role === 'DELIVERY_BOY') return true;
          if (e.role === 'PACKER' && canApprovePacker) return true;
          return false;
        });
      }
      return state.staffExpenses.filter((e) => e.userId === viewer.id);
    })(),
    attendance: adminFlag || hasModulePermission(effectivePermissions, 'MONITORING', 'VIEW')
      ? state.attendance
      : state.attendance.filter((a) => a.userId === viewer.id),
    nilVisits: role === 'SALESMAN' ? state.nilVisits.filter((n) => n.salesmanId === viewer.id) : state.nilVisits,
    callbacks: role === 'SALESMAN' ? state.callbacks.filter((c) => c.salesmanId === viewer.id) : state.callbacks,
    dayClosings: role === 'SALESMAN' ? state.dayClosings.filter((d) => d.salesmanId === viewer.id) : state.dayClosings,
    shopVisits: role === 'SALESMAN' ? state.shopVisits.filter((v) => v.salesmanId === viewer.id) : state.shopVisits,
    followUps: role === 'SALESMAN' ? state.followUps.filter((f) => f.salesmanId === viewer.id) : state.followUps,
    missedVisits: role === 'SALESMAN' ? state.missedVisits.filter((m) => m.salesmanId === viewer.id) : state.missedVisits,
    shopNotes: role === 'SALESMAN' ? state.shopNotes.filter((n) => n.salesmanId === viewer.id) : state.shopNotes,
    packingRequests:
      role === 'DELIVERY_BOY'
        ? []
        : role === 'PACKER'
        ? state.packingRequests.map((pr) => ({ ...pr, priceDifference: undefined }))
        : state.packingRequests,
    shortageReports:
      adminFlag || role === 'PACKER' || role === 'BILLER'
        ? state.shortageReports
        : role === 'SALESMAN'
        ? state.shortageReports.filter((sr) =>
            state.orders.some((o) => o.id === sr.orderId && o.salesmanId === viewer.id)
          )
        : [],
    warehouseDamageReports:
      adminFlag || role === 'PACKER' || role === 'BILLER' ? state.warehouseDamageReports : [],
    shopkeeperNotices:
      adminFlag || role === 'BILLER' || role === 'SALESMAN' ? state.shopkeeperNotices : [],
    billCorrections: adminFlag || role === 'BILLER' ? state.billCorrections : [],
    paymentCorrections: adminFlag || role === 'BILLER' ? state.paymentCorrections : [],
    productChangeRequests: adminFlag || role === 'BILLER' ? state.productChangeRequests : [],
    notifications: state.notifications.filter(
      (n) =>
        (!n.targetRole || n.targetRole === 'ALL' || n.targetRole === role || adminFlag) &&
        (!n.targetUserId || n.targetUserId === viewer.id || adminFlag)
    ),
    auditLogs: adminFlag
      ? state.auditLogs
      : role === 'BILLER'
      ? state.auditLogs.filter(
          (l) => l.actionType !== 'STAFF_UPDATE' && !/salary/i.test(l.description)
        )
      : [],
    companySettings: state.companySettings,
    // Enterprise Admin state
    temporaryPermissions: hasModulePermission(effectivePermissions, 'ROLES', 'VIEW')
      ? state.temporaryPermissions
      : effectivePermissions.activeTemporaryGrants,
    accessHistory: hasModulePermission(effectivePermissions, 'ROLES', 'VIEW') ? state.accessHistory : [],
    systemAlerts: adminFlag || hasModulePermission(effectivePermissions, 'MONITORING', 'VIEW')
      ? state.systemAlerts
      : [],
    creditDebitNotes: hasModulePermission(effectivePermissions, 'FINANCE', 'VIEW') ? state.creditDebitNotes : [],
    leaveRequests:
      adminFlag || hasModulePermission(effectivePermissions, 'MONITORING', 'VIEW')
        ? state.leaveRequests
        : state.leaveRequests.filter((lr) => lr.userId === viewer.id),
    targetedAnnouncements: visibleAnnouncements,
    cmsState: hasModulePermission(effectivePermissions, 'CMS', 'VIEW') ? state.cmsState : undefined,
    securityPolicy: hasModulePermission(effectivePermissions, 'SETTINGS', 'VIEW') ? state.securityPolicy : undefined,
    backups: hasModulePermission(effectivePermissions, 'SETTINGS', 'VIEW') ? state.backups : [],
    warehouses: state.warehouses,
    stockTransfers: hasModulePermission(effectivePermissions, 'WAREHOUSE', 'VIEW') ? state.stockTransfers : [],
    branches: state.branches,
    activeSessions:
      adminFlag || hasModulePermission(effectivePermissions, 'USERS', 'MANAGE_ACCESS')
        ? listActiveSessions(state)
        : [],
    dbHealth:
      adminFlag || hasModulePermission(effectivePermissions, 'SETTINGS', 'VIEW')
        ? getDbHealthStats(state)
        : undefined,
    companyHolidays: state.companyHolidays,
    attendancePolicy: state.attendancePolicy,
    salaryAdvances:
      adminFlag || role === 'BILLER'
        ? state.salaryAdvances
        : [],
    payrollRecords:
      adminFlag || role === 'BILLER'
        ? state.payrollRecords
        : [],
    customerEnquiries:
      adminFlag || hasModulePermission(effectivePermissions, 'CMS', 'VIEW')
        ? state.customerEnquiries
        : [],
    themeSettings: state.themeSettings,
    integrationSettings:
      adminFlag || role === 'BILLER' ? state.integrationSettings : undefined,
    workAssignments:
      adminFlag
        ? state.workAssignments
        : state.workAssignments.filter((w) => w.userId === viewer.id),
    deliveryDayClosings:
      adminFlag || role === 'BILLER'
        ? state.deliveryDayClosings
        : role === 'DELIVERY_BOY'
        ? state.deliveryDayClosings.filter((d) => d.deliveryBoyId === viewer.id)
        : [],
    smartNotifications:
      adminFlag || (role === 'BILLER' && (perms?.billerCanManageNotifications || perms?.billerCanSendNotices))
        ? state.smartNotifications
        : [],
    notificationReads:
      adminFlag || (role === 'BILLER' && (perms?.billerCanManageNotifications || perms?.billerCanSendNotices))
        ? state.notificationReads
        : [],
    notificationActions:
      adminFlag || (role === 'BILLER' && (perms?.billerCanManageNotifications || perms?.billerCanSendNotices))
        ? state.notificationActions
        : [],
    shopkeeperRestrictions:
      adminFlag || role === 'BILLER'
        ? state.shopkeeperRestrictions
        : role === 'SALESMAN'
        ? state.shopkeeperRestrictions
            .filter((r) => mappedRetailers.some((mr) => mr.id === r.retailerId))
            .map((r) => ({ ...r, internalNote: undefined }))
        : [],
    termsVersions:
      adminFlag || (role === 'BILLER' && perms?.billerCanManageTerms)
        ? state.termsVersions
        : state.termsVersions.filter((tv) => tv.status === 'PUBLISHED'),
    termsAcceptances:
      adminFlag || (role === 'BILLER' && perms?.billerCanManageTerms)
        ? state.termsAcceptances
        : [],
    contactSettings: state.contactSettings,
    companyDisplaySettings: [...state.companyDisplaySettings].sort((a, b) => a.displayOrder - b.displayOrder),
    productViews: adminFlag
      ? state.productViews
      : state.productViews.filter((pv) => pv.userId === viewer.id),
    followUpTasks:
      adminFlag || role === 'BILLER'
        ? state.followUpTasks
        : role === 'SALESMAN'
        ? state.followUpTasks.filter((f) => f.assignedSalesmanId === viewer.id)
        : [],
    deliveryProofs:
      adminFlag || role === 'BILLER'
        ? state.deliveryProofs
        : role === 'DELIVERY_BOY'
        ? state.deliveryProofs.filter((dp) => dp.deliveryBoyId === viewer.id)
        : role === 'SALESMAN'
        ? state.deliveryProofs.filter((dp) => mappedRetailers.some((mr) => mr.id === dp.retailerId))
        : [],
    deliveryStatusHistory:
      adminFlag || role === 'BILLER'
        ? state.deliveryStatusHistory
        : role === 'DELIVERY_BOY'
        ? state.deliveryStatusHistory.filter((dh) =>
            mappedOrders.some((o) => o.id === dh.orderId)
          )
        : [],
    orderModificationRequests:
      adminFlag || role === 'BILLER'
        ? state.orderModificationRequests
        : role === 'SALESMAN'
        ? state.orderModificationRequests.filter((om) => mappedRetailers.some((mr) => mr.id === om.retailerId))
        : [],
    productSubstitutionRequests:
      adminFlag || role === 'BILLER' || role === 'PACKER'
        ? state.productSubstitutionRequests
        : role === 'SALESMAN'
        ? state.productSubstitutionRequests.filter((ps) => mappedRetailers.some((mr) => mr.id === ps.retailerId))
        : [],
    packingActivityLogs:
      adminFlag || role === 'BILLER' || role === 'PACKER' ? state.packingActivityLogs : [],
    deliveryAssignments:
      adminFlag || role === 'BILLER'
        ? state.deliveryAssignments
        : role === 'DELIVERY_BOY'
        ? state.deliveryAssignments.filter((da) => da.deliveryBoyId === viewer.id)
        : [],
    deliveryAssignmentHistory:
      adminFlag || role === 'BILLER'
        ? state.deliveryAssignmentHistory
        : role === 'DELIVERY_BOY'
        ? state.deliveryAssignmentHistory.filter((dh) => mappedOrders.some((o) => o.id === dh.orderId))
        : [],
    deliveryOtpAttempts: adminFlag || role === 'BILLER' ? state.deliveryOtpAttempts : [],
    creditApprovalRequests:
      adminFlag || role === 'BILLER'
        ? state.creditApprovalRequests
        : role === 'SALESMAN'
        ? state.creditApprovalRequests.filter((ca) => mappedRetailers.some((mr) => mr.id === ca.retailerId))
        : [],
    deliveryCollectionEntries:
      adminFlag || billerCanViewCentralCollections
        ? state.deliveryCollectionEntries
        : role === 'DELIVERY_BOY'
        ? state.deliveryCollectionEntries.filter((dc) => dc.deliveryBoyId === viewer.id)
        : role === 'SALESMAN'
        ? state.deliveryCollectionEntries.filter((dc) => mappedRetailers.some((mr) => mr.id === dc.retailerId))
        : [],
    billerPermissionAudits:
      adminFlag
        ? state.billerPermissionAudits
        : role === 'BILLER'
        ? state.billerPermissionAudits.filter((ba) => ba.billerId === viewer.id)
        : [],
    productVisibilitySettings: adminFlag ? state.productVisibilitySettings : undefined,
    salesmanCollectionEntries:
      adminFlag || billerCanViewCentralCollections
        ? state.salesmanCollectionEntries
        : role === 'SALESMAN'
        ? state.salesmanCollectionEntries.filter((sc) => sc.salesmanId === viewer.id)
        : [],
    cashHandoverRecords:
      adminFlag || billerCanViewCentralCollections
        ? state.cashHandoverRecords
        : role === 'SALESMAN' || role === 'DELIVERY_BOY'
        ? state.cashHandoverRecords.filter((ch) => ch.employeeId === viewer.id)
        : [],
    collectionCorrectionRequests:
      adminFlag || role === 'BILLER'
        ? state.collectionCorrectionRequests
        : state.collectionCorrectionRequests.filter((cr) => cr.requestedById === viewer.id),
    busyReconciliationRecords:
      adminFlag || role === 'BILLER' ? state.busyReconciliationRecords : [],
    invoiceUpdateHistory:
      adminFlag || role === 'BILLER' ? state.invoiceUpdateHistory : [],
    expenseCategories: state.expenseCategories.filter((c) =>
      adminFlag ? true : c.isActive && c.applicableRoles.includes(role)
    ),
    expensePolicySettings: state.expensePolicySettings,
    expenseCorrectionRequests: adminFlag
      ? state.expenseCorrectionRequests
      : role === 'BILLER'
      ? state.expenseCorrectionRequests.filter(
          (cr) => cr.requestedById === viewer.id || cr.requestedByRole === 'SALESMAN' || cr.requestedByRole === 'DELIVERY_BOY'
        )
      : state.expenseCorrectionRequests.filter((cr) => cr.requestedById === viewer.id),
    menuPermissionSettings: adminFlag ? state.menuPermissionSettings : undefined,
    villages:
      adminFlag || role === 'BILLER'
        ? state.villages
        : role === 'SALESMAN'
        ? state.villages.filter(
            (v) =>
              v.isActive &&
              (v.assignedSalesmanId === viewer.id ||
                activeSalesmanAreaAssignments.some(
                  (a) =>
                    a.villageIds.includes(v.id) ||
                    (v.beatId && a.beatIds.includes(v.beatId)) ||
                    (v.areaId && a.areaIds.includes(v.areaId))
                ))
          )
        : [],
    villageAssignmentHistory: adminFlag || role === 'BILLER' ? state.villageAssignmentHistory : [],
    employeeCollectionClosings:
      adminFlag || role === 'BILLER'
        ? state.employeeCollectionClosings
        : role === 'SALESMAN' || role === 'DELIVERY_BOY'
        ? state.employeeCollectionClosings.filter((ec) => ec.employeeId === viewer.id)
        : [],
    deliveryDiscrepancies:
      adminFlag || role === 'BILLER'
        ? state.deliveryDiscrepancies
        : role === 'DELIVERY_BOY'
        ? state.deliveryDiscrepancies.filter((dd) => dd.deliveryBoyId === viewer.id)
        : [],
    creditAgreements:
      adminFlag || role === 'BILLER'
        ? state.creditAgreements
        : role === 'SALESMAN'
        ? state.creditAgreements.filter((ca) => mappedRetailers.some((mr) => mr.id === ca.retailerId))
        : [],
    paymentReminders:
      adminFlag || role === 'BILLER'
        ? state.paymentReminders
        : role === 'SALESMAN'
        ? state.paymentReminders.filter((pr) => mappedRetailers.some((mr) => mr.id === pr.retailerId))
        : [],
    contactSettingsHistory: adminFlag ? state.contactSettingsHistory : [],
    cmsPolicyDocuments: adminFlag
      ? state.cmsPolicyDocuments
      : state.cmsPolicyDocuments.filter((p) => p.status === 'PUBLISHED'),
    schemeTemplates: state.schemeTemplates || [],
    profileUpdateRequests: adminFlag ? state.profileUpdateRequests || [] : [],
    websiteBanners: state.websiteBanners || [],
    productCategories: state.productCategories || [],
    brands: state.brands || [],
    bankAccounts: adminFlag
      ? (state.bankAccounts || []).slice().sort((a, b) => Number(a.displayOrder ?? 999) - Number(b.displayOrder ?? 999))
      : role === 'BILLER'
      ? (state.bankAccounts || [])
          .filter((ba) => ba.isActive && ba.showOnAuthorizedPortals !== false)
          .sort((a, b) => Number(a.displayOrder ?? 999) - Number(b.displayOrder ?? 999))
          .map((ba) => ({
            ...ba,
            accountNumber:
              ba.accountNumberVisibility === 'HIDDEN'
                ? 'Hidden by Admin'
                : ba.accountNumberVisibility === 'FULL'
                ? ba.accountNumber
                : ba.accountNumberMasked || `XXXX-${String(ba.accountNumber || '').slice(-4)}`,
          }))
      : [],
    upiAccounts: adminFlag
      ? state.upiAccounts || []
      : role === 'BILLER'
      ? (state.upiAccounts || []).filter((ua) => ua.isActive && !ua.isArchived)
      : [],
    cataloguePdfs:
      adminFlag ||
      (role === 'BILLER' && viewer.billerPermissions?.manageCatalogues !== false)
        ? (state.cataloguePdfs || [])
            .filter((c) => !c.isArchived || adminFlag)
            .map((c) => ({ ...c, versions: listCatalogueVersions(c.id) }))
        : (state.cataloguePdfs || [])
            .filter(
              (c) =>
                !c.isArchived &&
                c.isActive &&
                c.isPublished &&
                c.approvalStatus === 'PUBLISHED' &&
                (!c.startDate || c.startDate <= today) &&
                (!c.endDate || c.endDate >= today) &&
                (c.accessLevel === 'PUBLIC' ||
                  c.accessLevel === 'LOGIN_REQUIRED' ||
                  (c.accessLevel === 'SELECTED_ROLES' && c.allowedRoles?.includes(role)))
            )
            .sort((a, b) => a.displayOrder - b.displayOrder),
    approvalRules: adminFlag || role === 'BILLER' ? state.approvalRules : undefined,
    genericApprovalRequests: adminFlag
      ? state.genericApprovalRequests || []
      : (state.genericApprovalRequests || []).filter((r) => r.requestedById === viewer.id || (role === 'BILLER' && r.assignedApproverRole === 'BILLER')),
    areas:
      adminFlag || role === 'BILLER'
        ? state.areas || []
        : role === 'SALESMAN'
        ? (state.areas || []).filter(
            (ar) =>
              ar.isActive &&
              (ar.assignedSalesmanId === viewer.id ||
                ar.backupSalesmanId === viewer.id ||
                activeSalesmanAreaAssignments.some((a) => a.areaIds.includes(ar.id)))
          )
        : role === 'DELIVERY_BOY'
        ? (state.areas || []).filter(
            (ar) =>
              ar.isActive &&
              (ar.assignedDeliveryBoyId === viewer.id || viewer.assignedDeliveryAreaIds?.includes(ar.id))
          )
        : [],
    salesmanAreaAssignments:
      adminFlag || role === 'BILLER'
        ? state.salesmanAreaAssignments || []
        : role === 'SALESMAN'
        ? activeSalesmanAreaAssignments
        : [],
    salesmanAssignmentHistory:
      adminFlag || role === 'BILLER' ? state.salesmanAssignmentHistory || [] : [],
    importHistoryLogs:
      adminFlag || role === 'BILLER' ? state.importHistoryLogs || [] : [],
    openingBalanceHistory:
      adminFlag || (role === 'BILLER' && viewer.billerPermissions?.openingBalanceManage !== false)
        ? state.openingBalanceHistory || []
        : [],
    bankingConfigHistory:
      adminFlag || (role === 'BILLER' && viewer.billerPermissions?.manageBankingUpi)
        ? state.bankingConfigHistory || []
        : [],
    paymentVerificationHistory:
      adminFlag || (role === 'BILLER' && viewer.billerPermissions?.verifyShopkeeperPayments !== false)
        ? state.paymentVerificationHistory || []
        : [],
    companies: (
      adminFlag || role === 'BILLER'
        ? (state.companies || [])
        : (state.companies || []).filter((c) => c.status === 'ACTIVE')
    ).slice().sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999) || a.name.localeCompare(b.name)),
    villageVisibilityRules:
      adminFlag || role === 'BILLER' || role === 'SALESMAN'
        ? loadVillageVisibilityRules()
        : { companyRules: [], productRules: [] },
    billRegister: adminFlag || role === 'BILLER' ? syncBillRegisterForState(state) : [],
    stockAdjustments: adminFlag || role === 'BILLER' ? listStockAdjustments(200) : [],
    accountAdjustments:
      adminFlag || role === 'BILLER' ? listAccountAdjustments() : [],
    emergencyDeliveryOverrides:
      adminFlag || role === 'BILLER'
        ? state.emergencyDeliveryOverrides || []
        : role === 'DELIVERY_BOY'
        ? (state.emergencyDeliveryOverrides || []).filter((ov) => ov.deliveryBoyId === viewer.id)
        : [],
    shopkeeperDeliveryQueries:
      adminFlag || role === 'BILLER'
        ? state.shopkeeperDeliveryQueries || []
        : role === 'SALESMAN'
        ? (state.shopkeeperDeliveryQueries || []).filter((q) =>
            mappedRetailers.some((mr) => mr.id === q.retailerId)
          )
        : role === 'DELIVERY_BOY'
        ? (state.shopkeeperDeliveryQueries || []).filter((q) =>
            mappedOrders.some((o) => o.id === q.orderId)
          )
        : [],
    employeeLiveLocations:
      adminFlag ||
      (role === 'BILLER' &&
        viewer.billerPermissions?.viewLiveTracking !== false &&
        perms?.billerCanViewLiveTracking !== false)
        ? buildEmployeeLiveLocations(state)
        : [],
    employeeActivities:
      adminFlag ||
      (role === 'BILLER' &&
        viewer.billerPermissions?.viewLiveTracking !== false &&
        perms?.billerCanViewLiveTracking !== false)
        ? state.employeeActivities || []
        : role === 'SALESMAN' || role === 'DELIVERY_BOY'
        ? (state.employeeActivities || []).filter((a) => a.employeeId === viewer.id)
        : [],
    welcomeEmailLogs:
      adminFlag ||
      (role === 'BILLER' &&
        (viewer.billerPermissions?.manageRetailerApprovals !== false ||
          viewer.billerPermissions?.resetShopkeeperPasswords !== false))
        ? state.welcomeEmailLogs || []
        : [],
    passwordResetRequests:
      adminFlag ||
      (role === 'BILLER' &&
        viewer.billerPermissions?.resetShopkeeperPasswords !== false &&
        perms?.billerCanResetShopkeeperPasswords !== false &&
        perms?.billerCanManagePasswords !== false)
        ? state.passwordResetRequests || []
        : [],
    passwordResetLogs:
      adminFlag ||
      (role === 'BILLER' &&
        viewer.billerPermissions?.resetShopkeeperPasswords !== false &&
        perms?.billerCanResetShopkeeperPasswords !== false &&
        perms?.billerCanManagePasswords !== false)
        ? state.passwordResetLogs || []
        : [],
    paymentGatewayConfig:
      adminFlag || role === 'BILLER'
        ? getSafePaymentGatewayConfig()
        : (() => {
            const cfg = getSafePaymentGatewayConfig();
            return {
              provider: cfg.provider,
              mode: cfg.mode,
              merchantName: cfg.merchantName,
              isActive: cfg.isActive,
              isLiveReady: cfg.isLiveReady,
              configurationMessage: cfg.configurationMessage,
            };
          })(),
    paymentGatewayLogs:
      adminFlag || (role === 'BILLER' && viewer.billerPermissions?.manageBankingUpi)
        ? listPaymentGatewayLogs(200)
        : [],
    dynamicQrIntents:
      adminFlag || role === 'BILLER'
        ? listDynamicQrIntentsForViewer()
        : role === 'SALESMAN' || role === 'DELIVERY_BOY'
        ? listDynamicQrIntentsForViewer(viewer.id)
        : [],
    dispatchSelectionRequests:
      adminFlag || role === 'BILLER'
        ? listDispatchSelectionRequests()
        : role === 'DELIVERY_BOY'
        ? listDispatchSelectionRequests(viewer.id)
        : [],
    externalUpiSubmissions:
      adminFlag || role === 'BILLER'
        ? listExternalUpiSubmissions()
        : role === 'DELIVERY_BOY'
        ? listExternalUpiSubmissions(viewer.id)
        : [],
    billerCashHandoverRegister:
      adminFlag || role === 'BILLER'
        ? listBillerCashHandoverRegister()
        : role === 'DELIVERY_BOY'
        ? listBillerCashHandoverRegister(viewer.id)
        : [],
    employeeKycRules: state.employeeKycRules,
    employeeKycAccessLogs: adminFlag ? listEmployeeKycAccessLogs(200) : [],
    pendingMandatoryTerms: getPendingMandatoryTermsForUser(state, viewer),
    salesmanDaySessions:
      adminFlag || role === 'BILLER'
        ? state.salesmanDaySessions || []
        : role === 'SALESMAN'
        ? (state.salesmanDaySessions || []).filter((s) => s.salesmanId === viewer.id)
        : [],
    shopKycUpdateRequests:
      adminFlag || role === 'BILLER'
        ? state.shopKycUpdateRequests || []
        : role === 'SALESMAN'
        ? (state.shopKycUpdateRequests || []).filter(
            (req) => req.salesmanId === viewer.id || req.status === 'APPROVED' || req.status === 'CORRECTION_REQUIRED'
          )
        : [],
    shopKycRequests:
      adminFlag || role === 'BILLER'
        ? state.shopKycRequests || []
        : role === 'SALESMAN'
        ? (state.shopKycRequests || []).filter((req) => req.assignedSalesmanId === viewer.id)
        : [],
    shopProfileUpdateRequests:
      adminFlag || role === 'BILLER'
        ? state.shopProfileUpdateRequests || []
        : role === 'SALESMAN'
        ? (state.shopProfileUpdateRequests || []).filter((req) => req.salesmanId === viewer.id)
        : [],
    shopProductIssues:
      adminFlag || role === 'BILLER'
        ? state.shopProductIssues || []
        : role === 'SALESMAN'
        ? (state.shopProductIssues || [])
        : [],
    shopExpiryReports:
      adminFlag || role === 'BILLER'
        ? state.shopExpiryReports || []
        : role === 'SALESMAN'
        ? (state.shopExpiryReports || [])
        : [],
    salesmanFieldDayClosings:
      adminFlag || role === 'BILLER'
        ? state.salesmanFieldDayClosings || []
        : role === 'SALESMAN'
        ? (state.salesmanFieldDayClosings || []).filter((c) => c.salesmanId === viewer.id)
        : [],
  };
}

export interface KycDocMetaItem {
  docType: KycDocType;
  label: string;
  labelHi: string;
  category: 'PHOTO' | 'DOCUMENT';
  defaultMode: KycDocRequirementMode;
}

export const ALL_KYC_DOC_META: KycDocMetaItem[] = [
  { docType: 'SHOP_PHOTO', label: 'Shop Front Photo', labelHi: 'दुकान की फ्रंट फोटो', category: 'PHOTO', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'SHOP_INTERIOR_PHOTO', label: 'Shop Interior Photo', labelHi: 'दुकान के अंदर की फोटो', category: 'PHOTO', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'OWNER_PHOTO', label: 'Owner Photo', labelHi: 'दुकानदार की फोटो', category: 'PHOTO', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'GST_CERTIFICATE', label: 'GST Certificate', labelHi: 'GST प्रमाण पत्र', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'SHOP_REGISTRATION_DOC', label: 'Shop Registration Document', labelHi: 'दुकान पंजीकरण दस्तावेज', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'ADDRESS_PROOF', label: 'Address Proof', labelHi: 'पता प्रमाण पत्र', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'AADHAAR_FRONT', label: 'Aadhaar Front', labelHi: 'आधार कार्ड (सामने)', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'AADHAAR_BACK', label: 'Aadhaar Back', labelHi: 'आधार कार्ड (पीछे)', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'PAN_CARD', label: 'PAN Card', labelHi: 'पैन कार्ड', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'IDENTITY_PROOF', label: 'Other Identity Proof', labelHi: 'अन्य पहचान पत्र', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
  { docType: 'ADDITIONAL_DOC', label: 'Additional Document', labelHi: 'अतिरिक्त दस्तावेज', category: 'DOCUMENT', defaultMode: 'OPTIONAL_REGISTRATION' },
];

export function getEffectiveKycDocRequirements(): Array<
  KycDocMetaItem & {
    mode: KycDocRequirementMode;
    requiredAtRegistration: boolean;
    disabled: boolean;
    updatedBy?: string;
    updatedAt?: string;
  }
> {
  const rows = db
    .prepare('SELECT doc_type, mode, updated_by, updated_at FROM kyc_doc_requirements')
    .all() as Array<{ doc_type: string; mode: string; updated_by?: string; updated_at?: string }>;
  const map = new Map(rows.map((r) => [r.doc_type, r]));
  return ALL_KYC_DOC_META.map((item) => {
    const saved = map.get(item.docType);
    const mode =
      saved?.mode === 'REQUIRED_REGISTRATION' ||
      saved?.mode === 'OPTIONAL_REGISTRATION' ||
      saved?.mode === 'REKYC_ONLY' ||
      saved?.mode === 'DISABLED'
        ? (saved.mode as KycDocRequirementMode)
        : item.defaultMode;
    return {
      ...item,
      mode,
      requiredAtRegistration: mode === 'REQUIRED_REGISTRATION',
      disabled: mode === 'DISABLED',
      updatedBy: saved?.updated_by,
      updatedAt: saved?.updated_at,
    };
  });
}

export function saveKycDocRequirements(
  updates: Partial<Record<KycDocType, KycDocRequirementMode>>,
  actorName: string
): ReturnType<typeof getEffectiveKycDocRequirements> {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO kyc_doc_requirements (doc_type, mode, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(doc_type) DO UPDATE SET
       mode = excluded.mode,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  );
  const validDocTypes = new Set(ALL_KYC_DOC_META.map((m) => m.docType));
  for (const [docType, mode] of Object.entries(updates)) {
    if (!validDocTypes.has(docType as KycDocType)) continue;
    if (
      mode !== 'REQUIRED_REGISTRATION' &&
      mode !== 'OPTIONAL_REGISTRATION' &&
      mode !== 'REKYC_ONLY' &&
      mode !== 'DISABLED'
    ) {
      continue;
    }
    stmt.run(docType, mode, actorName, now);
  }
  return getEffectiveKycDocRequirements();
}

export function computeShopKycVerificationStatus(
  retailer: Retailer,
  docs: KycDocumentSummary[]
): ShopKycVerificationStatus {
  const activeDocs = (docs || []).filter((d) => d.isCurrent !== false);
  const hasLegacy = Boolean(
    retailer.photoUrl ||
      retailer.kycDocs?.aadharUrl ||
      retailer.kycDocs?.panUrl ||
      retailer.kycDocs?.gstUrl ||
      retailer.kycDocs?.otherUrl
  );
  if (activeDocs.length === 0 && !hasLegacy) {
    return retailer.kycVerificationStatus === 'REJECTED' ? 'REJECTED' : 'NOT_SUBMITTED';
  }
  if (activeDocs.some((d) => d.status === 'REJECTED' || d.status === 'RESUBMIT_REQUIRED')) {
    return 'REJECTED';
  }
  if (activeDocs.length > 0 && activeDocs.every((d) => d.status === 'VERIFIED')) {
    return 'VERIFIED';
  }
  if (activeDocs.length === 0 && hasLegacy && retailer.kycVerificationStatus === 'VERIFIED') {
    return 'VERIFIED';
  }
  return 'PENDING_VERIFICATION';
}

export function suggestUniqueUsername(shopName: string, phone: string, state?: DbState): string {
  const st = state || loadState();
  const slug = String(shopName || 'shop')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12);
  const phoneTail = String(phone || '').replace(/\D/g, '').slice(-4) || '1001';
  const base = `${slug || 'shop'}_${phoneTail}`;
  if (checkUserIdAvailability(base, undefined, st).available) {
    return base;
  }
  for (let i = 2; i <= 999; i++) {
    const candidate = `${base}_${i}`;
    if (checkUserIdAvailability(candidate, undefined, st).available) {
      return candidate;
    }
  }
  return `shop_${Date.now().toString(36)}`;
}

export function upsertShopVisitRow(visit: ShopVisitEntry): void {
  const createdAt = visit.createdAt || visit.startTime || new Date().toISOString();
  db.prepare(
    `INSERT INTO shop_visits (
      id, shop_id, shop_name, village, salesman_id, salesman_name,
      beat_id, actual_beat_name, actual_route_name, visit_date, start_time, end_time,
      duration_minutes, visit_purpose, visit_status, result, visit_type,
      order_id, order_number, order_reference, payment_id, payment_recorded_amount,
      gps_lat, gps_lng, gps_address, gps_verified, photo_url,
      reason, notes, remarks, shopkeeper_feedback,
      next_follow_up_date, next_follow_up_time, follow_up_method, is_productive, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      end_time = excluded.end_time,
      duration_minutes = excluded.duration_minutes,
      visit_purpose = excluded.visit_purpose,
      visit_status = excluded.visit_status,
      result = excluded.result,
      beat_id = excluded.beat_id,
      actual_beat_name = excluded.actual_beat_name,
      actual_route_name = excluded.actual_route_name,
      order_id = excluded.order_id,
      order_number = excluded.order_number,
      order_reference = excluded.order_reference,
      payment_id = excluded.payment_id,
      payment_recorded_amount = excluded.payment_recorded_amount,
      gps_lat = excluded.gps_lat,
      gps_lng = excluded.gps_lng,
      gps_address = excluded.gps_address,
      gps_verified = excluded.gps_verified,
      photo_url = excluded.photo_url,
      reason = excluded.reason,
      notes = excluded.notes,
      remarks = excluded.remarks,
      shopkeeper_feedback = excluded.shopkeeper_feedback,
      next_follow_up_date = excluded.next_follow_up_date,
      next_follow_up_time = excluded.next_follow_up_time,
      follow_up_method = excluded.follow_up_method,
      is_productive = excluded.is_productive`
  ).run(
    visit.id,
    visit.retailerId,
    visit.retailerName,
    visit.village || '',
    visit.salesmanId,
    visit.salesmanName,
    visit.beatId || '',
    visit.actualBeatName || '',
    visit.actualRouteName || '',
    visit.visitDate,
    visit.startTime,
    visit.endTime || '',
    Number(visit.durationMinutes || 0),
    visit.visitPurpose || '',
    visit.visitStatus || 'COMPLETED',
    visit.result,
    visit.visitType || 'BEAT',
    visit.orderId || null,
    visit.orderNumber || null,
    visit.orderReference || visit.orderNumber || visit.orderId || null,
    visit.paymentId || null,
    visit.paymentRecordedAmount ?? null,
    visit.gpsLocation?.lat ?? null,
    visit.gpsLocation?.lng ?? null,
    visit.gpsLocation?.address || null,
    visit.gpsVerified ? 1 : 0,
    visit.photoUrl || null,
    visit.reason || null,
    visit.notes || null,
    visit.remarks || visit.notes || null,
    visit.shopkeeperFeedback || null,
    visit.nextFollowUpDate || null,
    visit.nextFollowUpTime || null,
    visit.followUpMethod || null,
    visit.isProductive ? 1 : 0,
    createdAt
  );
}

export function listShopVisitRowsForRetailer(retailerId: string): ShopVisitEntry[] {
  const rows = db
    .prepare(
      `SELECT * FROM shop_visits WHERE shop_id = ? ORDER BY visit_date DESC, created_at DESC LIMIT 200`
    )
    .all(retailerId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    retailerId: String(r.shop_id),
    retailerName: String(r.shop_name || ''),
    village: String(r.village || ''),
    beatId: String(r.beat_id || ''),
    actualBeatName: r.actual_beat_name ? String(r.actual_beat_name) : undefined,
    actualRouteName: r.actual_route_name ? String(r.actual_route_name) : undefined,
    salesmanId: String(r.salesman_id),
    salesmanName: String(r.salesman_name || ''),
    visitDate: String(r.visit_date || ''),
    startTime: String(r.start_time || ''),
    endTime: String(r.end_time || ''),
    durationMinutes: Number(r.duration_minutes || 0),
    visitPurpose: r.visit_purpose ? String(r.visit_purpose) : undefined,
    visitStatus: (r.visit_status as ShopVisitEntry['visitStatus']) || 'COMPLETED',
    result: (r.result as ShopVisitEntry['result']) || 'OTHER',
    visitType: (r.visit_type as ShopVisitEntry['visitType']) || 'BEAT',
    orderId: r.order_id ? String(r.order_id) : undefined,
    orderNumber: r.order_number ? String(r.order_number) : undefined,
    orderReference: r.order_reference ? String(r.order_reference) : undefined,
    paymentId: r.payment_id ? String(r.payment_id) : undefined,
    paymentRecordedAmount: r.payment_recorded_amount !== null && r.payment_recorded_amount !== undefined ? Number(r.payment_recorded_amount) : undefined,
    gpsLocation:
      r.gps_lat !== null && r.gps_lat !== undefined && r.gps_lng !== null && r.gps_lng !== undefined
        ? { lat: Number(r.gps_lat), lng: Number(r.gps_lng), address: r.gps_address ? String(r.gps_address) : undefined }
        : undefined,
    gpsVerified: Boolean(r.gps_verified),
    photoUrl: r.photo_url ? String(r.photo_url) : undefined,
    reason: r.reason ? String(r.reason) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    remarks: r.remarks ? String(r.remarks) : undefined,
    shopkeeperFeedback: r.shopkeeper_feedback ? String(r.shopkeeper_feedback) : undefined,
    nextFollowUpDate: r.next_follow_up_date ? String(r.next_follow_up_date) : undefined,
    nextFollowUpTime: r.next_follow_up_time ? String(r.next_follow_up_time) : undefined,
    followUpMethod: r.follow_up_method ? (String(r.follow_up_method) as ShopVisitEntry['followUpMethod']) : undefined,
    isProductive: Boolean(r.is_productive),
    createdAt: r.created_at ? String(r.created_at) : undefined,
  }));
}

export { db, hashPassword, verifyPassword };

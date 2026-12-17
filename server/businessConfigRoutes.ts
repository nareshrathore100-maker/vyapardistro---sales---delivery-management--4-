import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import QRCode from 'qrcode';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  saveMediaAssetFile,
  listPaymentGatewayConfigs,
  getPaymentGatewayConfigById,
  getSafePaymentGatewayConfig,
  getDecryptedGatewaySecrets,
  upsertPaymentGatewayProfile,
  setDefaultPaymentGatewayById,
  togglePaymentGatewayActiveById,
  insertPaymentGatewayLog,
  listPaymentGatewayLogs,
  listNumberingSeriesConfigs,
  listNumberingAuditHistory,
  createCustomNumberingSeries,
  updateNumberingSeriesConfig,
  formatSeriesNumber,
  getFinancialYearPolicy,
  saveFinancialYearPolicy,
  listFinancialYearArchive,
  type DbState,
} from './db.ts';
import type { StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import type {
  UserRole,
  AuditLogEntry,
  BankAccountConfig,
  BankAccountNumberVisibility,
  PaymentGatewayProvider,
  PaymentQrConfigRecord,
  ReceiptDisplaySettings,
  InvoiceDisplaySettings,
  BusinessConfigAuditEntry,
  PortalPaymentDisplayPayload,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export interface BusinessConfigRouteContext {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: { id?: string; employeeId?: string; name: string; role: UserRole },
    actionType: AuditLogEntry['actionType'],
    targetTitle: string,
    description: string,
    extra?: Record<string, unknown>
  ) => void;
}

const VALID_GATEWAY_PROVIDERS: PaymentGatewayProvider[] = [
  'PHONEPE',
  'RAZORPAY',
  'PAYU',
  'CASHFREE',
  'MANUAL_UPI',
  'CUSTOM',
];

const FORBIDDEN_CRED_KEYS = ['password', 'netbanking', 'atmpin', 'upipin', 'cvv', 'otp', 'debitpin', 'mpin'];

function containsForbiddenBankCreds(obj: Record<string, unknown>): string | null {
  for (const key of Object.keys(obj || {})) {
    const clean = key.toLowerCase().replace(/[^a-z]/g, '');
    if (FORBIDDEN_CRED_KEYS.some((bad) => clean.includes(bad))) {
      return 'Security Policy: Never submit NetBanking passwords, ATM/UPI PINs, CVV, or OTP.';
    }
  }
  return null;
}

function maskAccountNumber(num: string): string {
  const clean = String(num || '').replace(/\s+/g, '');
  if (clean.length <= 4) return clean || 'XXXX';
  return `XXXX-XXXX-${clean.slice(-4)}`;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim().slice(0, 64);
  return String(req.socket?.remoteAddress || req.ip || '127.0.0.1').slice(0, 64);
}

function getClientUa(req: Request): string {
  return String(req.headers['user-agent'] || 'Unknown').slice(0, 200);
}

function validateSafeWebhookUrl(urlStr?: string): string | null {
  if (!urlStr || !urlStr.trim()) return null;
  const trimmed = urlStr.trim();
  if (trimmed.startsWith('/api/')) return null; // relative internal callback path allowed
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'Webhook / Redirect URL must use http:// or https://.';
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return 'Private/metadata network URLs are not permitted for external webhook endpoints.';
    }
    return null;
  } catch {
    return 'Invalid URL format.';
  }
}

function sanitizeForAudit(val: unknown): unknown {
  if (!val || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(sanitizeForAudit);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    const kl = k.toLowerCase();
    if (kl.includes('secret') || kl.includes('password') || kl.includes('saltkey') || kl.includes('apikey')) {
      if (kl.includes('masked') || kl.startsWith('has')) {
        out[k] = v;
      } else {
        out[k] = v ? '[REDACTED]' : '';
      }
    } else if (kl === 'qrimageurl' && typeof v === 'string' && v.startsWith('data:')) {
      out[k] = `[DATA_URL_${v.length}_CHARS]`;
    } else {
      out[k] = sanitizeForAudit(v);
    }
  }
  return out;
}

export function recordBusinessConfigAudit(params: {
  req: AuthedRequest;
  actor: StoredUser;
  category: BusinessConfigAuditEntry['category'];
  settingName: string;
  entityId?: string;
  action: string;
  previousValue?: unknown;
  newValue?: unknown;
  changeReason: string;
}): BusinessConfigAuditEntry {
  const id = `bcfg-aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const prevSafe = params.previousValue !== undefined ? sanitizeForAudit(params.previousValue) : null;
  const newSafe = params.newValue !== undefined ? sanitizeForAudit(params.newValue) : null;
  const ipAddress = getClientIp(params.req);
  const userAgent = getClientUa(params.req);
  db.prepare(
    `INSERT INTO business_config_audit_logs (
      id, category, setting_name, entity_id, action, previous_value_json, new_value_json,
      change_reason, admin_user_id, admin_name, admin_role, ip_address, user_agent, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.category,
    params.settingName,
    params.entityId || null,
    params.action,
    prevSafe !== null ? JSON.stringify(prevSafe) : null,
    newSafe !== null ? JSON.stringify(newSafe) : null,
    params.changeReason.trim() || 'Admin configuration update',
    params.actor.id,
    params.actor.name,
    params.actor.role,
    ipAddress,
    userAgent,
    createdAt
  );
  return {
    id,
    category: params.category,
    settingName: params.settingName,
    entityId: params.entityId,
    action: params.action,
    previousValue: prevSafe,
    newValue: newSafe,
    changeReason: params.changeReason,
    adminUserId: params.actor.id,
    adminName: params.actor.name,
    adminRole: params.actor.role,
    ipAddress,
    userAgent,
    createdAt,
  };
}

function listBusinessConfigAuditLogs(opts?: { category?: string; search?: string; limit?: number }): BusinessConfigAuditEntry[] {
  const limit = Math.max(1, Math.min(500, Number(opts?.limit || 200)));
  const category = (opts?.category || '').trim().toUpperCase();
  const rows = category
    ? (db
        .prepare('SELECT * FROM business_config_audit_logs WHERE category = ? ORDER BY created_at DESC LIMIT ?')
        .all(category, limit) as Array<Record<string, unknown>>)
    : (db
        .prepare('SELECT * FROM business_config_audit_logs ORDER BY created_at DESC LIMIT ?')
        .all(limit) as Array<Record<string, unknown>>);

  const mapped: BusinessConfigAuditEntry[] = rows.map((r) => ({
    id: String(r.id),
    category: String(r.category) as BusinessConfigAuditEntry['category'],
    settingName: String(r.setting_name),
    entityId: r.entity_id ? String(r.entity_id) : undefined,
    action: String(r.action),
    previousValue: r.previous_value_json ? JSON.parse(String(r.previous_value_json)) : null,
    newValue: r.new_value_json ? JSON.parse(String(r.new_value_json)) : null,
    changeReason: String(r.change_reason || ''),
    adminUserId: String(r.admin_user_id),
    adminName: String(r.admin_name),
    adminRole: String(r.admin_role),
    ipAddress: r.ip_address ? String(r.ip_address) : undefined,
    userAgent: r.user_agent ? String(r.user_agent) : undefined,
    createdAt: String(r.created_at),
  }));

  const q = (opts?.search || '').trim().toLowerCase();
  if (!q) return mapped;
  return mapped.filter(
    (item) =>
      item.settingName.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.action.toLowerCase().includes(q) ||
      item.changeReason.toLowerCase().includes(q) ||
      item.adminName.toLowerCase().includes(q)
  );
}

// ============================================================================
// DISPLAY SETTINGS HELPERS (RECEIPT & INVOICE)
// ============================================================================

const DEFAULT_RECEIPT_SETTINGS: ReceiptDisplaySettings = {
  showQrOnReceipt: true,
  showBankDetailsOnReceipt: true,
  showUpiIdOnReceipt: true,
  showVerificationDisclaimer: true,
  receiptHeaderSubtitle: 'Official Collection & Payment Receipt',
  receiptFooterNote: 'Static UPI/Bank transfer receipts are provisional until verified by Accounts Desk.',
};

const DEFAULT_INVOICE_SETTINGS: InvoiceDisplaySettings = {
  busyControlsStatutoryNumbering: true,
  showErpOrderRefOnInvoice: true,
  showQrOnInvoice: false,
  showBankDetailsOnInvoice: true,
  invoicePaymentTermsNote: 'Please verify BUSY Enterprises 21 GST invoice before final settlement.',
  invoiceFooterDisclaimer: 'BUSY Enterprises 21 is the statutory GST and accounting source of truth.',
};

export function getReceiptDisplaySettings(): ReceiptDisplaySettings {
  const row = db
    .prepare('SELECT payload_json, updated_by, updated_at FROM business_config_settings WHERE config_key = ?')
    .get('receipt_display_settings') as { payload_json: string; updated_by?: string; updated_at?: string } | undefined;
  if (!row) return { ...DEFAULT_RECEIPT_SETTINGS };
  try {
    return {
      ...DEFAULT_RECEIPT_SETTINGS,
      ...(JSON.parse(row.payload_json) as Partial<ReceiptDisplaySettings>),
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    };
  } catch {
    return { ...DEFAULT_RECEIPT_SETTINGS };
  }
}

export function getInvoiceDisplaySettings(): InvoiceDisplaySettings {
  const row = db
    .prepare('SELECT payload_json, updated_by, updated_at FROM business_config_settings WHERE config_key = ?')
    .get('invoice_display_settings') as { payload_json: string; updated_by?: string; updated_at?: string } | undefined;
  if (!row) return { ...DEFAULT_INVOICE_SETTINGS };
  try {
    return {
      ...DEFAULT_INVOICE_SETTINGS,
      ...(JSON.parse(row.payload_json) as Partial<InvoiceDisplaySettings>),
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    };
  } catch {
    return { ...DEFAULT_INVOICE_SETTINGS };
  }
}

// ============================================================================
// QR CODE MANAGEMENT HELPERS (PERSISTENT + VERSIONED HISTORY)
// ============================================================================

function mapQrRow(r: Record<string, unknown>): PaymentQrConfigRecord {
  return {
    id: String(r.id),
    displayTitle: String(r.display_title),
    upiId: String(r.upi_id),
    merchantName: String(r.merchant_name || 'Monika Industries'),
    qrImageUrl: String(r.qr_image_url),
    linkedBankAccountId: r.linked_bank_account_id ? String(r.linked_bank_account_id) : undefined,
    linkedBankName: r.linked_bank_name ? String(r.linked_bank_name) : undefined,
    instructions: r.instructions ? String(r.instructions) : undefined,
    isActive: Number(r.is_active) === 1,
    isDefault: Number(r.is_default) === 1,
    showToShopkeeper: Number(r.show_to_shopkeeper) === 1,
    showOnPaymentPage: Number(r.show_on_payment_page) === 1,
    showOnReceipt: Number(r.show_on_receipt) === 1,
    showOnInvoice: Number(r.show_on_invoice) === 1,
    version: Number(r.version || 1),
    replacedById: r.replaced_by_id ? String(r.replaced_by_id) : undefined,
    replacedFromId: r.replaced_from_id ? String(r.replaced_from_id) : undefined,
    replacedAt: r.replaced_at ? String(r.replaced_at) : undefined,
    isArchived: Number(r.is_archived) === 1,
    createdAt: String(r.created_at),
    createdBy: String(r.created_by || 'SYSTEM'),
    updatedAt: String(r.updated_at),
    updatedBy: String(r.updated_by || 'SYSTEM'),
  };
}

function ensureQrCodesSeededFromState(state: DbState): void {
  const count = (db.prepare('SELECT COUNT(*) as cnt FROM payment_qr_codes').get() as { cnt: number }).cnt;
  if (count > 0) return;
  const now = new Date().toISOString();
  for (const ua of state.upiAccounts || []) {
    if (!ua.qrImageUrl) continue;
    db.prepare(
      `INSERT OR IGNORE INTO payment_qr_codes (
        id, display_title, upi_id, merchant_name, qr_image_url, linked_bank_account_id, linked_bank_name,
        instructions, is_active, is_default, show_to_shopkeeper, show_on_payment_page, show_on_receipt, show_on_invoice,
        version, is_archived, created_at, created_by, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`
    ).run(
      ua.id,
      ua.displayName || 'Monika Industries Official UPI QR',
      ua.upiId,
      ua.merchantName || 'Monika Industries',
      ua.qrImageUrl,
      ua.linkedBankAccountId || null,
      ua.linkedBankName || null,
      ua.paymentDescription || ua.description || 'Scan & Pay and submit UTR for verification',
      ua.isActive ? 1 : 0,
      ua.isPrimary ? 1 : 0,
      ua.showToShopkeeper ? 1 : 0,
      ua.showOnPaymentPage !== false ? 1 : 0,
      ua.showOnReceipt ? 1 : 0,
      ua.showOnInvoice ? 1 : 0,
      ua.createdAt || now,
      ua.updatedBy || 'SYSTEM',
      ua.updatedAt || now,
      ua.updatedBy || 'SYSTEM'
    );
  }
}

function listAllQrCodes(state?: DbState): PaymentQrConfigRecord[] {
  if (state) ensureQrCodesSeededFromState(state);
  const rows = db
    .prepare('SELECT * FROM payment_qr_codes ORDER BY is_archived ASC, is_default DESC, is_active DESC, updated_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapQrRow);
}

function syncActiveQrsIntoStateUpiAccounts(state: DbState): void {
  const qrs = listAllQrCodes();
  state.upiAccounts = qrs
    .filter((q) => !q.isArchived)
    .map((q) => ({
      id: q.id,
      displayName: q.displayTitle,
      upiId: q.upiId,
      merchantName: q.merchantName,
      linkedBankAccountId: q.linkedBankAccountId,
      linkedBankName: q.linkedBankName,
      qrImageUrl: q.qrImageUrl,
      description: q.instructions,
      paymentDescription: q.instructions,
      isPrimary: q.isDefault,
      isActive: q.isActive,
      showToShopkeeper: q.showToShopkeeper,
      showOnPaymentPage: q.showOnPaymentPage,
      showOnReceipt: q.showOnReceipt,
      showOnInvoice: q.showOnInvoice,
      version: q.version,
      replacedById: q.replacedById,
      replacedAt: q.replacedAt,
      isArchived: q.isArchived,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
      updatedBy: q.updatedBy,
    }));
}

async function resolveQrImageAsset(opts: {
  qrImageDataUrl?: string;
  qrImageUrl?: string;
  upiId: string;
  merchantName: string;
  instructions?: string;
  generateFromUpi?: boolean;
  uploadedBy: string;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  // 1. Uploaded image as data URL (validate MIME + magic bytes + size <= 5MB to preserve quality cleanly)
  if (opts.qrImageDataUrl && opts.qrImageDataUrl.trim()) {
    const raw = opts.qrImageDataUrl.trim();
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
    if (!match) {
      return { ok: false, error: 'Invalid QR image format. Only PNG, JPG, or WEBP images are allowed.' };
    }
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buffer.length < 100 || buffer.length > 5 * 1024 * 1024) {
      return { ok: false, error: 'QR image must be between 100 bytes and 5 MB.' };
    }
    // Verify file header magic bytes
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp = buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
    if (!isPng && !isJpg && !isWebp) {
      return { ok: false, error: 'Uploaded file is not a valid PNG, JPEG, or WEBP image.' };
    }
    const ext = isPng ? 'png' : isWebp ? 'webp' : 'jpg';
    const saved = saveMediaAssetFile({
      category: 'UPI_QR',
      filename: `official-qr-${Date.now()}.${ext}`,
      mimeType,
      buffer,
      uploadedBy: opts.uploadedBy,
    });
    return { ok: true, url: saved.url };
  }

  // 2. Already saved server media path
  if (opts.qrImageUrl && opts.qrImageUrl.trim() && !opts.generateFromUpi) {
    const candidate = opts.qrImageUrl.trim();
    if (candidate.startsWith('/api/media/') || candidate.startsWith('https://')) {
      return { ok: true, url: candidate };
    }
    return { ok: false, error: 'QR image URL must be an uploaded media asset or valid https:// image.' };
  }

  // 3. High-resolution QR generated directly from UPI VPA
  const upiUri = `upi://pay?pa=${encodeURIComponent(opts.upiId)}&pn=${encodeURIComponent(
    opts.merchantName
  )}&tn=${encodeURIComponent(opts.instructions || 'Monika Industries Payment')}&cu=INR`;
  const pngBuffer = await QRCode.toBuffer(upiUri, {
    width: 520,
    margin: 2,
    errorCorrectionLevel: 'H',
  });
  const saved = saveMediaAssetFile({
    category: 'UPI_QR',
    filename: `upi-qr-${opts.upiId.replace(/[^a-z0-9]/gi, '_')}-${Date.now()}.png`,
    mimeType: 'image/png',
    buffer: pngBuffer,
    uploadedBy: opts.uploadedBy,
  });
  return { ok: true, url: saved.url };
}

function normalizeBankAccountDisplay(ba: BankAccountConfig): BankAccountConfig {
  return {
    ...ba,
    accountNumberMasked: ba.accountNumberMasked || maskAccountNumber(ba.accountNumber),
    accountNumberVisibility: ba.accountNumberVisibility || 'MASKED',
    displayOrder: Number.isFinite(Number(ba.displayOrder)) ? Number(ba.displayOrder) : 0,
    showOnShopkeeperPayment: ba.showOnShopkeeperPayment ?? ba.showToShopkeeper ?? true,
    showOnShopkeeperDashboard: ba.showOnShopkeeperDashboard ?? ba.showToShopkeeper ?? false,
    showOnPaymentInstructions: ba.showOnPaymentInstructions ?? ba.showToShopkeeper ?? true,
    showOnReceipt: ba.showOnReceipt ?? false,
    showOnInvoice: ba.showOnInvoice ?? false,
    showOnAuthorizedPortals: ba.showOnAuthorizedPortals ?? true,
  };
}

function formatBankAccountNumberForRole(ba: BankAccountConfig, viewerRole: UserRole): string {
  if (isAdminRole(viewerRole)) {
    return ba.accountNumber;
  }
  const vis: BankAccountNumberVisibility = ba.accountNumberVisibility || 'MASKED';
  if (vis === 'HIDDEN') return 'Hidden (Contact Accounts)';
  if (vis === 'FULL') return ba.accountNumber;
  return ba.accountNumberMasked || maskAccountNumber(ba.accountNumber);
}

// ============================================================================
// ROUTE REGISTRATION
// ============================================================================

export function registerBusinessConfigRoutes(app: Express, ctx: BusinessConfigRouteContext): void {
  const { requireAuth, requireRoles, pushAudit } = ctx;

  // --------------------------------------------------------------------------
  // A. CENTRAL OVERVIEW & AUDIT LOGS (ADMIN ONLY)
  // --------------------------------------------------------------------------
  app.get('/api/admin/business-config/overview', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const gateways = listPaymentGatewayConfigs();
    const defaultGateway = gateways.find((g) => g.isDefault && g.isActive) || gateways.find((g) => g.isActive) || null;
    const allQrs = listAllQrCodes(state);
    const activeQrs = allQrs.filter((q) => !q.isArchived && q.isActive);
    const banks = (state.bankAccounts || []).map(normalizeBankAccountDisplay);
    const activeBanks = banks.filter((b) => b.isActive);
    const series = listNumberingSeriesConfigs();
    const fyPolicy = getFinancialYearPolicy();
    const receiptSettings = getReceiptDisplaySettings();
    const invoiceSettings = getInvoiceDisplaySettings();
    const auditLogs = listBusinessConfigAuditLogs({ limit: 25 });

    res.json({
      summary: {
        gatewaysTotal: gateways.length,
        activeGatewaysCount: gateways.filter((g) => g.isActive).length,
        defaultGatewayName: defaultGateway ? `${defaultGateway.provider} (${defaultGateway.mode})` : 'Not Configured',
        defaultGatewayReady: Boolean(defaultGateway?.isLiveReady),
        activeQrsCount: activeQrs.length,
        archivedQrsCount: allQrs.filter((q) => q.isArchived).length,
        activeBanksCount: activeBanks.length,
        totalBanksCount: banks.length,
        seriesCount: series.length,
        activeFinancialYear: fyPolicy.fullLabel,
        salesOrderPreview: series.find((s) => s.seriesKey === 'SALES_ORDER')?.nextPreview || '',
        receiptPreview: series.find((s) => s.seriesKey === 'PAYMENT_RECEIPT')?.nextPreview || '',
        auditCount: (db.prepare('SELECT COUNT(*) as cnt FROM business_config_audit_logs').get() as { cnt: number }).cnt,
      },
      financialYear: fyPolicy,
      receiptSettings,
      invoiceSettings,
      recentAudit: auditLogs,
    });
  });

  app.get('/api/admin/business-config/audit-logs', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const category = req.query.category ? String(req.query.category) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 250;
    res.json({
      logs: listBusinessConfigAuditLogs({ category, search, limit }),
    });
  });

  // --------------------------------------------------------------------------
  // B. MULTI-PROVIDER PAYMENT GATEWAY SETTINGS (ADMIN ONLY)
  // --------------------------------------------------------------------------
  app.get('/api/admin/business-config/gateways', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    res.json({
      gateways: listPaymentGatewayConfigs(),
      activeDefault: getSafePaymentGatewayConfig(),
      logs: listPaymentGatewayLogs(150),
      auditHistory: listBusinessConfigAuditLogs({ category: 'PAYMENT_GATEWAY', limit: 100 }),
    });
  });

  app.post('/api/admin/business-config/gateways', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const provider = String(b.provider || '').trim().toUpperCase() as PaymentGatewayProvider;
    if (!VALID_GATEWAY_PROVIDERS.includes(provider)) {
      res.status(400).json({ error: `Unsupported provider. Allowed: ${VALID_GATEWAY_PROVIDERS.join(', ')}` });
      return;
    }
    const mode = String(b.mode || 'TEST').toUpperCase() === 'LIVE' ? 'LIVE' : 'TEST';
    const merchantId = String(b.merchantId || '').trim();
    const clientId = String(b.clientId || '').trim();
    const keyId = String(b.keyId || clientId || '').trim();
    const merchantName = String(b.merchantName || 'Monika Industries').trim();
    const displayName = String(b.displayName || `${provider} (${mode})`).trim();
    const isActive = Boolean(b.isActive);
    const isDefault = Boolean(b.isDefault);
    const webhookUrl = b.webhookUrl ? String(b.webhookUrl).trim() : '';
    const urlErr = validateSafeWebhookUrl(webhookUrl);
    if (urlErr) {
      res.status(400).json({ error: urlErr });
      return;
    }
    if (isActive && !merchantId) {
      res.status(400).json({ error: 'Merchant ID is required to activate a payment gateway.' });
      return;
    }
    if (isActive && provider !== 'MANUAL_UPI' && !keyId && !clientId) {
      res.status(400).json({ error: 'API Key / Client ID is required to activate this gateway.' });
      return;
    }
    if (isDefault && !isActive) {
      res.status(400).json({ error: 'An inactive gateway cannot be set as the default gateway.' });
      return;
    }

    const created = upsertPaymentGatewayProfile({
      displayName,
      provider,
      mode,
      merchantId,
      clientId,
      merchantName,
      merchantAccountDetails: b.merchantAccountDetails ? String(b.merchantAccountDetails).trim() : '',
      keyId,
      apiSecret: b.apiSecret ? String(b.apiSecret) : undefined,
      webhookSecret: b.webhookSecret ? String(b.webhookSecret) : undefined,
      webhookUrl: webhookUrl || undefined,
      successUrl: b.successUrl ? String(b.successUrl).trim() : undefined,
      failureUrl: b.failureUrl ? String(b.failureUrl).trim() : undefined,
      isActive,
      isDefault,
      updatedBy: actor.name,
    });

    const reason = String(b.changeReason || `Added ${provider} (${mode}) payment gateway`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'PAYMENT_GATEWAY',
      settingName: `Payment Gateway · ${created.displayName}`,
      entityId: created.id,
      action: 'CREATED',
      previousValue: null,
      newValue: created,
      changeReason: reason,
    });
    insertPaymentGatewayLog({
      provider,
      eventType: 'GATEWAY_ADDED',
      status: created.isLiveReady ? 'READY' : 'INCOMPLETE',
      amount: 0,
      signatureVerified: true,
      payloadSummary: `${actor.name} added ${created.displayName} (Default=${created.isDefault}, Active=${created.isActive})`,
    });
    const state = loadState();
    pushAudit(state, actor, 'ADMIN_APPROVAL', `Added Payment Gateway: ${created.displayName}`, reason, {
      module: 'SETTINGS',
      relatedId: created.id,
    });
    saveState(state);

    res.status(201).json({
      gateway: created,
      gateways: listPaymentGatewayConfigs(),
      activeDefault: getSafePaymentGatewayConfig(),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.put('/api/admin/business-config/gateways/:id', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const existing = getPaymentGatewayConfigById(id);
    if (!existing) {
      res.status(404).json({ error: 'Payment gateway configuration not found.' });
      return;
    }
    const b = req.body || {};
    const provider = String(b.provider || existing.provider).trim().toUpperCase() as PaymentGatewayProvider;
    if (!VALID_GATEWAY_PROVIDERS.includes(provider)) {
      res.status(400).json({ error: 'Unsupported payment gateway provider.' });
      return;
    }
    const mode = String(b.mode || existing.mode).toUpperCase() === 'LIVE' ? 'LIVE' : 'TEST';
    const isActive = b.isActive !== undefined ? Boolean(b.isActive) : existing.isActive;
    const isDefault = b.isDefault !== undefined ? Boolean(b.isDefault) : Boolean(existing.isDefault);
    if ((isActive !== existing.isActive || isDefault !== existing.isDefault || provider !== existing.provider) && b.confirmed !== true) {
      res.status(400).json({ error: 'Confirmation is required before modifying an active or default payment gateway.' });
      return;
    }
    const webhookUrl = b.webhookUrl !== undefined ? String(b.webhookUrl).trim() : existing.webhookUrl;
    const urlErr = validateSafeWebhookUrl(webhookUrl);
    if (urlErr) {
      res.status(400).json({ error: urlErr });
      return;
    }
    if (isDefault && !isActive) {
      res.status(400).json({ error: 'Cannot keep an inactive gateway as default.' });
      return;
    }

    const updated = upsertPaymentGatewayProfile({
      id,
      displayName: b.displayName !== undefined ? String(b.displayName).trim() : existing.displayName,
      provider,
      mode,
      merchantId: b.merchantId !== undefined ? String(b.merchantId).trim() : existing.merchantId,
      clientId: b.clientId !== undefined ? String(b.clientId).trim() : existing.clientId,
      merchantName: b.merchantName !== undefined ? String(b.merchantName).trim() : existing.merchantName,
      merchantAccountDetails:
        b.merchantAccountDetails !== undefined ? String(b.merchantAccountDetails).trim() : existing.merchantAccountDetails,
      keyId: b.keyId !== undefined ? String(b.keyId).trim() : existing.keyId,
      apiSecret: b.apiSecret ? String(b.apiSecret) : undefined,
      webhookSecret: b.webhookSecret ? String(b.webhookSecret) : undefined,
      webhookUrl,
      successUrl: b.successUrl !== undefined ? String(b.successUrl).trim() : existing.successUrl,
      failureUrl: b.failureUrl !== undefined ? String(b.failureUrl).trim() : existing.failureUrl,
      isActive,
      isDefault,
      updatedBy: actor.name,
    });

    const reason = String(b.changeReason || `Updated ${updated.displayName} configuration`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'PAYMENT_GATEWAY',
      settingName: `Payment Gateway · ${updated.displayName}`,
      entityId: updated.id,
      action: 'UPDATED',
      previousValue: existing,
      newValue: updated,
      changeReason: reason,
    });
    insertPaymentGatewayLog({
      provider: updated.provider,
      eventType: 'GATEWAY_UPDATED',
      status: updated.isLiveReady ? 'READY' : 'INCOMPLETE',
      amount: 0,
      signatureVerified: true,
      payloadSummary: `${actor.name} updated ${updated.displayName} · Reason: ${reason}`,
    });
    const state = loadState();
    pushAudit(state, actor, 'ADMIN_APPROVAL', `Updated Payment Gateway: ${updated.displayName}`, reason, {
      module: 'SETTINGS',
      relatedId: updated.id,
    });
    saveState(state);

    res.json({
      gateway: updated,
      gateways: listPaymentGatewayConfigs(),
      activeDefault: getSafePaymentGatewayConfig(),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/gateways/:id/set-default', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const b = req.body || {};
    if (b.confirmed !== true) {
      res.status(400).json({ error: 'Additional confirmation is required to change the default payment gateway.' });
      return;
    }
    const reason = String(b.changeReason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Change reason is mandatory when switching the default payment gateway.' });
      return;
    }
    const prevDefault = getSafePaymentGatewayConfig();
    try {
      const updated = setDefaultPaymentGatewayById(id, actor.name);
      recordBusinessConfigAudit({
        req,
        actor,
        category: 'PAYMENT_GATEWAY',
        settingName: 'Default Payment Gateway',
        entityId: updated.id,
        action: 'SET_DEFAULT',
        previousValue: { id: prevDefault.id, provider: prevDefault.provider, mode: prevDefault.mode, displayName: prevDefault.displayName },
        newValue: { id: updated.id, provider: updated.provider, mode: updated.mode, displayName: updated.displayName },
        changeReason: reason,
      });
      insertPaymentGatewayLog({
        provider: updated.provider,
        eventType: 'DEFAULT_GATEWAY_CHANGED',
        status: updated.isLiveReady ? 'READY' : 'INCOMPLETE',
        amount: 0,
        signatureVerified: true,
        payloadSummary: `Switched default gateway from ${prevDefault.provider} to ${updated.provider} (${updated.mode})`,
      });
      const state = loadState();
      pushAudit(state, actor, 'ADMIN_APPROVAL', `Default Gateway Changed to ${updated.provider} (${updated.mode})`, reason, {
        module: 'SETTINGS',
        relatedId: updated.id,
      });
      saveState(state);

      res.json({
        gateway: updated,
        gateways: listPaymentGatewayConfigs(),
        activeDefault: getSafePaymentGatewayConfig(),
        bootstrap: buildBootstrapForUser(state, actor),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to set default gateway.' });
    }
  });

  app.post('/api/admin/business-config/gateways/:id/toggle-status', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const b = req.body || {};
    if (b.confirmed !== true) {
      res.status(400).json({ error: 'Confirmation is required to activate or deactivate a payment gateway.' });
      return;
    }
    const existing = getPaymentGatewayConfigById(id);
    if (!existing) {
      res.status(404).json({ error: 'Payment gateway not found.' });
      return;
    }
    const nextActive = b.isActive !== undefined ? Boolean(b.isActive) : !existing.isActive;
    const reason = String(b.changeReason || `${nextActive ? 'Activated' : 'Deactivated'} ${existing.displayName}`).trim();
    const updated = togglePaymentGatewayActiveById(id, nextActive, actor.name);
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'PAYMENT_GATEWAY',
      settingName: `Payment Gateway Status · ${updated.displayName}`,
      entityId: updated.id,
      action: nextActive ? 'ACTIVATED' : 'DEACTIVATED',
      previousValue: { isActive: existing.isActive, isDefault: existing.isDefault },
      newValue: { isActive: updated.isActive, isDefault: updated.isDefault },
      changeReason: reason,
    });
    const state = loadState();
    pushAudit(state, actor, 'ADMIN_APPROVAL', `${nextActive ? 'Activated' : 'Deactivated'} Gateway ${updated.displayName}`, reason, {
      module: 'SETTINGS',
      relatedId: updated.id,
    });
    saveState(state);
    res.json({
      gateway: updated,
      gateways: listPaymentGatewayConfigs(),
      activeDefault: getSafePaymentGatewayConfig(),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/gateways/:id/test', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const cfg = getPaymentGatewayConfigById(id);
    if (!cfg) {
      res.status(404).json({ error: 'Payment gateway not found.' });
      return;
    }
    const secrets = getDecryptedGatewaySecrets(id);
    const isManualUpi = cfg.provider === 'MANUAL_UPI';
    const checks = [
      { key: 'isActive', label: 'Gateway Status Active', ok: cfg.isActive },
      { key: 'merchantId', label: 'Merchant ID Configured', ok: Boolean(cfg.merchantId) },
      ...(isManualUpi
        ? [{ key: 'vpa', label: 'Manual UPI / Reference Configured', ok: Boolean(cfg.keyId || cfg.merchantId) }]
        : [
            { key: 'keyId', label: 'API Key / Client ID Configured', ok: Boolean(cfg.keyId || cfg.clientId) },
            { key: 'apiSecret', label: 'AES-256-GCM Encrypted API Secret Stored', ok: Boolean(cfg.hasApiSecret && secrets.apiSecret) },
            { key: 'webhookSecret', label: 'Encrypted Webhook Secret Stored', ok: Boolean(cfg.hasWebhookSecret && secrets.webhookSecret) },
          ]),
      { key: 'webhookUrl', label: 'Valid Webhook Callback URL', ok: !validateSafeWebhookUrl(cfg.webhookUrl) },
    ];
    const allOk = checks.every((c) => c.ok);
    insertPaymentGatewayLog({
      provider: cfg.provider,
      eventType: 'CONNECTION_TEST',
      status: allOk ? 'CONFIG_READY' : 'CONFIG_INCOMPLETE',
      amount: 0,
      signatureVerified: allOk,
      payloadSummary: `${actor.name} tested ${cfg.displayName} (${cfg.mode})`,
      errorMessage: allOk ? undefined : 'One or more required gateway checks failed.',
    });
    res.json({
      ok: allOk,
      gatewayId: cfg.id,
      provider: cfg.provider,
      mode: cfg.mode,
      checks,
      message: allOk
        ? `${cfg.displayName} (${cfg.mode}) passed all server-side credential and encryption checks.`
        : `${cfg.displayName} failed readiness checks. Complete missing fields or activate gateway before using for payments.`,
    });
  });

  // --------------------------------------------------------------------------
  // C. QR CODE MANAGEMENT (ADMIN ONLY — IMMEDIATE SYNC + VERSIONED HISTORY)
  // --------------------------------------------------------------------------
  app.get('/api/admin/business-config/qr-codes', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const allQrs = listAllQrCodes(state);
    res.json({
      qrCodes: allQrs.filter((q) => !q.isArchived),
      history: allQrs.filter((q) => q.isArchived),
      auditHistory: listBusinessConfigAuditLogs({ category: 'QR_CODE', limit: 100 }),
    });
  });

  app.post('/api/admin/business-config/qr-codes', requireAuth, requireRoles('ADMIN'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const displayTitle = String(b.displayTitle || '').trim();
    const upiId = String(b.upiId || '').trim().toLowerCase();
    const merchantName = String(b.merchantName || 'Monika Industries').trim();
    if (!displayTitle) {
      res.status(400).json({ error: 'QR Display Title is required.' });
      return;
    }
    if (!/^[\w.-]+@[\w.-]+$/.test(upiId)) {
      res.status(400).json({ error: 'Valid UPI ID (VPA) is required (e.g. monikaindustries@sbi).' });
      return;
    }
    const imgRes = await resolveQrImageAsset({
      qrImageDataUrl: b.qrImageDataUrl ? String(b.qrImageDataUrl) : undefined,
      qrImageUrl: b.qrImageUrl ? String(b.qrImageUrl) : undefined,
      upiId,
      merchantName,
      instructions: b.instructions ? String(b.instructions).trim() : undefined,
      generateFromUpi: b.generateFromUpi === true,
      uploadedBy: actor.name,
    });
    if (!imgRes.ok) {
      res.status(400).json({ error: imgRes.error });
      return;
    }

    const state = loadState();
    ensureQrCodesSeededFromState(state);
    const now = new Date().toISOString();
    const id = `qr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const isActive = b.isActive !== false;
    const activeCount = (db.prepare('SELECT COUNT(*) as cnt FROM payment_qr_codes WHERE is_archived = 0').get() as { cnt: number }).cnt;
    const isDefault = b.isDefault !== undefined ? Boolean(b.isDefault) : activeCount === 0;
    if (isDefault) {
      db.prepare('UPDATE payment_qr_codes SET is_default = 0 WHERE is_archived = 0').run();
    }
    const linkedBank = b.linkedBankAccountId
      ? (state.bankAccounts || []).find((ba) => ba.id === String(b.linkedBankAccountId))
      : undefined;

    db.prepare(
      `INSERT INTO payment_qr_codes (
        id, display_title, upi_id, merchant_name, qr_image_url, linked_bank_account_id, linked_bank_name,
        instructions, is_active, is_default, show_to_shopkeeper, show_on_payment_page, show_on_receipt, show_on_invoice,
        version, is_archived, created_at, created_by, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`
    ).run(
      id,
      displayTitle,
      upiId,
      merchantName,
      imgRes.url,
      linkedBank?.id || null,
      linkedBank ? `${linkedBank.bankName} (${maskAccountNumber(linkedBank.accountNumber)})` : null,
      b.instructions ? String(b.instructions).trim() : 'Scan & Pay via UPI and submit UTR reference for verification.',
      isActive ? 1 : 0,
      isDefault && isActive ? 1 : 0,
      b.showToShopkeeper !== false ? 1 : 0,
      b.showOnPaymentPage !== false ? 1 : 0,
      b.showOnReceipt === true ? 1 : 0,
      b.showOnInvoice === true ? 1 : 0,
      now,
      actor.name,
      now,
      actor.name
    );

    const created = mapQrRow(db.prepare('SELECT * FROM payment_qr_codes WHERE id = ?').get(id) as Record<string, unknown>);
    syncActiveQrsIntoStateUpiAccounts(state);
    const reason = String(b.changeReason || `Added QR Code: ${displayTitle}`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'QR_CODE',
      settingName: `QR Code · ${displayTitle}`,
      entityId: id,
      action: 'CREATED',
      previousValue: null,
      newValue: created,
      changeReason: reason,
    });
    pushAudit(state, actor, 'BANKING_SETTINGS', `Added Payment QR: ${displayTitle}`, `${upiId} · ${reason}`, {
      module: 'SETTINGS',
      relatedId: id,
    });
    saveState(state);

    const allQrs = listAllQrCodes();
    res.status(201).json({
      qrCode: created,
      qrCodes: allQrs.filter((q) => !q.isArchived),
      history: allQrs.filter((q) => q.isArchived),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.put('/api/admin/business-config/qr-codes/:id', requireAuth, requireRoles('ADMIN'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const raw = db.prepare('SELECT * FROM payment_qr_codes WHERE id = ? AND is_archived = 0').get(id) as Record<string, unknown> | undefined;
    if (!raw) {
      res.status(404).json({ error: 'Active QR record not found.' });
      return;
    }
    const prev = mapQrRow(raw);
    const b = req.body || {};
    const upiId = b.upiId !== undefined ? String(b.upiId).trim().toLowerCase() : prev.upiId;
    if (!/^[\w.-]+@[\w.-]+$/.test(upiId)) {
      res.status(400).json({ error: 'Invalid UPI ID format.' });
      return;
    }
    const displayTitle = b.displayTitle !== undefined ? String(b.displayTitle).trim() : prev.displayTitle;
    const merchantName = b.merchantName !== undefined ? String(b.merchantName).trim() : prev.merchantName;
    const instructions = b.instructions !== undefined ? String(b.instructions).trim() : prev.instructions;

    let qrImageUrl = prev.qrImageUrl;
    if (b.qrImageDataUrl || b.generateFromUpi === true) {
      const imgRes = await resolveQrImageAsset({
        qrImageDataUrl: b.qrImageDataUrl ? String(b.qrImageDataUrl) : undefined,
        upiId,
        merchantName,
        instructions,
        generateFromUpi: b.generateFromUpi === true,
        uploadedBy: actor.name,
      });
      if (!imgRes.ok) {
        res.status(400).json({ error: imgRes.error });
        return;
      }
      qrImageUrl = imgRes.url;
    }

    const state = loadState();
    const linkedBankId = b.linkedBankAccountId !== undefined ? String(b.linkedBankAccountId || '') : prev.linkedBankAccountId || '';
    const linkedBank = linkedBankId ? (state.bankAccounts || []).find((ba) => ba.id === linkedBankId) : undefined;
    const isActive = b.isActive !== undefined ? Boolean(b.isActive) : prev.isActive;
    const isDefault = b.isDefault !== undefined ? Boolean(b.isDefault) && isActive : prev.isDefault && isActive;
    if (isDefault) {
      db.prepare('UPDATE payment_qr_codes SET is_default = 0 WHERE id != ? AND is_archived = 0').run(id);
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE payment_qr_codes
       SET display_title = ?, upi_id = ?, merchant_name = ?, qr_image_url = ?, linked_bank_account_id = ?, linked_bank_name = ?,
           instructions = ?, is_active = ?, is_default = ?, show_to_shopkeeper = ?, show_on_payment_page = ?,
           show_on_receipt = ?, show_on_invoice = ?, updated_at = ?, updated_by = ?
       WHERE id = ?`
    ).run(
      displayTitle,
      upiId,
      merchantName,
      qrImageUrl,
      linkedBank?.id || null,
      linkedBank ? `${linkedBank.bankName} (${maskAccountNumber(linkedBank.accountNumber)})` : null,
      instructions || null,
      isActive ? 1 : 0,
      isDefault ? 1 : 0,
      (b.showToShopkeeper ?? prev.showToShopkeeper) ? 1 : 0,
      (b.showOnPaymentPage ?? prev.showOnPaymentPage) ? 1 : 0,
      (b.showOnReceipt ?? prev.showOnReceipt) ? 1 : 0,
      (b.showOnInvoice ?? prev.showOnInvoice) ? 1 : 0,
      now,
      actor.name,
      id
    );

    const updated = mapQrRow(db.prepare('SELECT * FROM payment_qr_codes WHERE id = ?').get(id) as Record<string, unknown>);
    syncActiveQrsIntoStateUpiAccounts(state);
    const reason = String(b.changeReason || `Updated QR Code: ${updated.displayTitle}`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'QR_CODE',
      settingName: `QR Code · ${updated.displayTitle}`,
      entityId: id,
      action: 'UPDATED',
      previousValue: prev,
      newValue: updated,
      changeReason: reason,
    });
    pushAudit(state, actor, 'BANKING_SETTINGS', `Updated Payment QR: ${updated.displayTitle}`, reason, {
      module: 'SETTINGS',
      relatedId: id,
    });
    saveState(state);

    const allQrs = listAllQrCodes();
    res.json({
      qrCode: updated,
      qrCodes: allQrs.filter((q) => !q.isArchived),
      history: allQrs.filter((q) => q.isArchived),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/qr-codes/:id/replace', requireAuth, requireRoles('ADMIN'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const oldId = String(req.params.id || '').trim();
    const b = req.body || {};
    if (b.confirmed !== true) {
      res.status(400).json({ error: 'Additional confirmation is required before replacing an existing QR code.' });
      return;
    }
    const reason = String(b.changeReason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Change reason is mandatory when replacing a QR code.' });
      return;
    }
    const rawOld = db.prepare('SELECT * FROM payment_qr_codes WHERE id = ? AND is_archived = 0').get(oldId) as Record<string, unknown> | undefined;
    if (!rawOld) {
      res.status(404).json({ error: 'QR code to replace was not found.' });
      return;
    }
    const oldQr = mapQrRow(rawOld);
    const upiId = String(b.upiId || oldQr.upiId).trim().toLowerCase();
    if (!/^[\w.-]+@[\w.-]+$/.test(upiId)) {
      res.status(400).json({ error: 'Valid UPI ID is required.' });
      return;
    }
    const displayTitle = String(b.displayTitle || oldQr.displayTitle).trim();
    const merchantName = String(b.merchantName || oldQr.merchantName).trim();
    const instructions = b.instructions !== undefined ? String(b.instructions).trim() : oldQr.instructions;

    const imgRes = await resolveQrImageAsset({
      qrImageDataUrl: b.qrImageDataUrl ? String(b.qrImageDataUrl) : undefined,
      qrImageUrl: b.qrImageUrl ? String(b.qrImageUrl) : undefined,
      upiId,
      merchantName,
      instructions,
      generateFromUpi: b.generateFromUpi === true || (!b.qrImageDataUrl && !b.qrImageUrl),
      uploadedBy: actor.name,
    });
    if (!imgRes.ok) {
      res.status(400).json({ error: imgRes.error });
      return;
    }

    const now = new Date().toISOString();
    const newId = `qr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const state = loadState();
    const linkedBankId = b.linkedBankAccountId !== undefined ? String(b.linkedBankAccountId || '') : oldQr.linkedBankAccountId || '';
    const linkedBank = linkedBankId ? (state.bankAccounts || []).find((ba) => ba.id === linkedBankId) : undefined;
    const isDefault = b.isDefault !== undefined ? Boolean(b.isDefault) : oldQr.isDefault;

    // Archive old QR in history and insert replacement atomically
    db.prepare(
      `UPDATE payment_qr_codes
       SET is_active = 0, is_default = 0, is_archived = 1, replaced_by_id = ?, replaced_at = ?, updated_at = ?, updated_by = ?
       WHERE id = ?`
    ).run(newId, now, now, actor.name, oldId);

    if (isDefault) {
      db.prepare('UPDATE payment_qr_codes SET is_default = 0 WHERE is_archived = 0').run();
    }

    db.prepare(
      `INSERT INTO payment_qr_codes (
        id, display_title, upi_id, merchant_name, qr_image_url, linked_bank_account_id, linked_bank_name,
        instructions, is_active, is_default, show_to_shopkeeper, show_on_payment_page, show_on_receipt, show_on_invoice,
        version, replaced_from_id, is_archived, created_at, created_by, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
    ).run(
      newId,
      displayTitle,
      upiId,
      merchantName,
      imgRes.url,
      linkedBank?.id || null,
      linkedBank ? `${linkedBank.bankName} (${maskAccountNumber(linkedBank.accountNumber)})` : null,
      instructions || null,
      isDefault ? 1 : 0,
      (b.showToShopkeeper ?? oldQr.showToShopkeeper) ? 1 : 0,
      (b.showOnPaymentPage ?? oldQr.showOnPaymentPage) ? 1 : 0,
      (b.showOnReceipt ?? oldQr.showOnReceipt) ? 1 : 0,
      (b.showOnInvoice ?? oldQr.showOnInvoice) ? 1 : 0,
      oldQr.version + 1,
      oldId,
      now,
      actor.name,
      now,
      actor.name
    );

    const newQr = mapQrRow(db.prepare('SELECT * FROM payment_qr_codes WHERE id = ?').get(newId) as Record<string, unknown>);
    syncActiveQrsIntoStateUpiAccounts(state);
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'QR_CODE',
      settingName: `QR Replaced · ${displayTitle} (v${newQr.version})`,
      entityId: newId,
      action: 'REPLACED',
      previousValue: oldQr,
      newValue: newQr,
      changeReason: reason,
    });
    pushAudit(state, actor, 'BANKING_SETTINGS', `Replaced Payment QR: ${displayTitle} (v${newQr.version})`, `${oldQr.upiId} → ${newQr.upiId} · ${reason}`, {
      module: 'SETTINGS',
      relatedId: newId,
    });
    saveState(state);

    const allQrs = listAllQrCodes();
    res.status(201).json({
      qrCode: newQr,
      replacedQrId: oldId,
      qrCodes: allQrs.filter((q) => !q.isArchived),
      history: allQrs.filter((q) => q.isArchived),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/qr-codes/:id/toggle-status', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const b = req.body || {};
    const raw = db.prepare('SELECT * FROM payment_qr_codes WHERE id = ? AND is_archived = 0').get(id) as Record<string, unknown> | undefined;
    if (!raw) {
      res.status(404).json({ error: 'QR record not found.' });
      return;
    }
    const prev = mapQrRow(raw);
    const nextActive = b.isActive !== undefined ? Boolean(b.isActive) : !prev.isActive;
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE payment_qr_codes SET is_active = ?, is_default = CASE WHEN ? = 0 THEN 0 ELSE is_default END, updated_at = ?, updated_by = ? WHERE id = ?'
    ).run(nextActive ? 1 : 0, nextActive ? 1 : 0, now, actor.name, id);

    const updated = mapQrRow(db.prepare('SELECT * FROM payment_qr_codes WHERE id = ?').get(id) as Record<string, unknown>);
    const state = loadState();
    syncActiveQrsIntoStateUpiAccounts(state);
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'QR_CODE',
      settingName: `QR Status · ${updated.displayTitle}`,
      entityId: id,
      action: nextActive ? 'ACTIVATED' : 'DEACTIVATED',
      previousValue: { isActive: prev.isActive },
      newValue: { isActive: updated.isActive },
      changeReason: String(b.changeReason || `${nextActive ? 'Activated' : 'Deactivated'} QR code`),
    });
    saveState(state);

    const allQrs = listAllQrCodes();
    res.json({
      qrCode: updated,
      qrCodes: allQrs.filter((q) => !q.isArchived),
      history: allQrs.filter((q) => q.isArchived),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/qr-codes/:id/set-default', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const raw = db.prepare('SELECT * FROM payment_qr_codes WHERE id = ? AND is_archived = 0').get(id) as Record<string, unknown> | undefined;
    if (!raw) {
      res.status(404).json({ error: 'QR record not found.' });
      return;
    }
    const target = mapQrRow(raw);
    if (!target.isActive) {
      res.status(400).json({ error: 'Activate this QR code before setting it as default.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare('UPDATE payment_qr_codes SET is_default = 0 WHERE is_archived = 0').run();
    db.prepare('UPDATE payment_qr_codes SET is_default = 1, updated_at = ?, updated_by = ? WHERE id = ?').run(now, actor.name, id);
    const updated = mapQrRow(db.prepare('SELECT * FROM payment_qr_codes WHERE id = ?').get(id) as Record<string, unknown>);
    const state = loadState();
    syncActiveQrsIntoStateUpiAccounts(state);
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'QR_CODE',
      settingName: `Default QR · ${updated.displayTitle}`,
      entityId: id,
      action: 'SET_DEFAULT',
      previousValue: { isDefault: target.isDefault },
      newValue: { isDefault: true, upiId: updated.upiId },
      changeReason: String(req.body?.changeReason || 'Set default payment QR'),
    });
    saveState(state);

    const allQrs = listAllQrCodes();
    res.json({
      qrCode: updated,
      qrCodes: allQrs.filter((q) => !q.isArchived),
      history: allQrs.filter((q) => q.isArchived),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // --------------------------------------------------------------------------
  // D. BANK ACCOUNT DISPLAY SETTINGS (ADMIN ONLY)
  // --------------------------------------------------------------------------
  app.get('/api/admin/business-config/bank-accounts', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const accounts = (state.bankAccounts || [])
      .map(normalizeBankAccountDisplay)
      .sort((a, b) => Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0));
    res.json({
      bankAccounts: accounts,
      auditHistory: listBusinessConfigAuditLogs({ category: 'BANK_ACCOUNT', limit: 100 }),
    });
  });

  app.post('/api/admin/business-config/bank-accounts', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const credErr = containsForbiddenBankCreds(b);
    if (credErr) {
      res.status(400).json({ error: credErr });
      return;
    }
    const bankName = String(b.bankName || '').trim();
    const accountHolderName = String(b.accountHolderName || '').trim();
    const accountNumber = String(b.accountNumber || '').replace(/\s+/g, '');
    const confirmAccountNumber = String(b.confirmAccountNumber ?? accountNumber).replace(/\s+/g, '');
    const ifscCode = String(b.ifscCode || '').trim().toUpperCase();
    const branchName = String(b.branchName || '').trim();
    if (!bankName || !accountHolderName || !accountNumber || !ifscCode || !branchName) {
      res.status(400).json({ error: 'Bank Name, Holder Name, Account Number, IFSC Code, and Branch are required.' });
      return;
    }
    if (accountNumber !== confirmAccountNumber) {
      res.status(400).json({ error: 'Account Number and Confirm Account Number do not match.' });
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) {
      res.status(400).json({ error: 'Invalid IFSC code format (expected e.g. SBIN0001234).' });
      return;
    }
    const visibility: BankAccountNumberVisibility =
      b.accountNumberVisibility === 'FULL' || b.accountNumberVisibility === 'HIDDEN' ? b.accountNumberVisibility : 'MASKED';

    const state = loadState();
    const now = new Date().toISOString();
    const isPrimary = Boolean(b.isPrimary) || (state.bankAccounts || []).length === 0;
    if (isPrimary) {
      (state.bankAccounts || []).forEach((acc) => {
        acc.isPrimary = false;
      });
    }
    const nextOrder =
      b.displayOrder !== undefined ? Number(b.displayOrder) : (state.bankAccounts || []).length + 1;

    const showOnShopkeeperPayment = b.showOnShopkeeperPayment !== false;
    const showOnShopkeeperDashboard = Boolean(b.showOnShopkeeperDashboard);
    const newBank: BankAccountConfig = {
      id: `bank-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      displayName: String(b.displayName || `${bankName} (${maskAccountNumber(accountNumber)})`).trim(),
      bankName,
      accountHolderName,
      accountNumber,
      accountNumberMasked: maskAccountNumber(accountNumber),
      accountNumberVisibility: visibility,
      ifscCode,
      branchName,
      accountType: b.accountType === 'SAVINGS' || b.accountType === 'OD_CC' ? b.accountType : 'CURRENT',
      upiId: b.upiId ? String(b.upiId).trim().toLowerCase() : undefined,
      qrImageUrl: b.qrImageUrl ? String(b.qrImageUrl).trim() : undefined,
      displayInstructions: b.displayInstructions ? String(b.displayInstructions).trim() : 'Transfer via NEFT/IMPS/RTGS and submit UTR for verification.',
      displayOrder: nextOrder,
      isPrimary,
      isActive: b.isActive !== false,
      showToShopkeeper: showOnShopkeeperPayment || showOnShopkeeperDashboard,
      showOnShopkeeperPayment,
      showOnShopkeeperDashboard,
      showOnPaymentInstructions: b.showOnPaymentInstructions !== false,
      showOnReceipt: Boolean(b.showOnReceipt),
      showOnInvoice: Boolean(b.showOnInvoice),
      showOnAuthorizedPortals: b.showOnAuthorizedPortals !== false,
      paymentPurpose: b.paymentPurpose ? String(b.paymentPurpose).trim() : 'Trade Collection & NEFT/RTGS',
      effectiveDate: b.effectiveDate ? String(b.effectiveDate) : now.slice(0, 10),
      createdAt: now,
      updatedAt: now,
      updatedBy: actor.name,
    };

    state.bankAccounts.push(newBank);
    const reason = String(b.changeReason || `Added bank account ${newBank.displayName}`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'BANK_ACCOUNT',
      settingName: `Bank Account · ${newBank.displayName}`,
      entityId: newBank.id,
      action: 'CREATED',
      previousValue: null,
      newValue: { ...newBank, accountNumber: newBank.accountNumberMasked },
      changeReason: reason,
    });
    pushAudit(state, actor, 'BANKING_SETTINGS', `Added Bank Display Config: ${newBank.displayName}`, reason, {
      module: 'SETTINGS',
      relatedId: newBank.id,
    });
    saveState(state);

    res.status(201).json({
      bankAccount: newBank,
      bankAccounts: state.bankAccounts.map(normalizeBankAccountDisplay).sort((a, b2) => Number(a.displayOrder ?? 0) - Number(b2.displayOrder ?? 0)),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.put('/api/admin/business-config/bank-accounts/:id', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    if (b.confirmed !== true) {
      res.status(400).json({ error: 'Confirmation is required before modifying bank account display settings.' });
      return;
    }
    const credErr = containsForbiddenBankCreds(b);
    if (credErr) {
      res.status(400).json({ error: credErr });
      return;
    }
    const state = loadState();
    const acct = state.bankAccounts.find((ba) => ba.id === req.params.id);
    if (!acct) {
      res.status(404).json({ error: 'Bank account not found.' });
      return;
    }
    const prevSnapshot = { ...normalizeBankAccountDisplay(acct), accountNumber: acct.accountNumberMasked };

    if (b.accountNumber !== undefined && String(b.accountNumber).trim()) {
      const nextAcc = String(b.accountNumber).replace(/\s+/g, '');
      const confAcc = b.confirmAccountNumber !== undefined ? String(b.confirmAccountNumber).replace(/\s+/g, '') : nextAcc;
      if (nextAcc !== confAcc) {
        res.status(400).json({ error: 'Account Number and Confirm Account Number do not match.' });
        return;
      }
      acct.accountNumber = nextAcc;
      acct.accountNumberMasked = maskAccountNumber(nextAcc);
    }
    if (b.ifscCode !== undefined) {
      const ifsc = String(b.ifscCode).trim().toUpperCase();
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
        res.status(400).json({ error: 'Invalid IFSC code format.' });
        return;
      }
      acct.ifscCode = ifsc;
    }
    if (b.displayName !== undefined) acct.displayName = String(b.displayName).trim();
    if (b.bankName !== undefined) acct.bankName = String(b.bankName).trim();
    if (b.accountHolderName !== undefined) acct.accountHolderName = String(b.accountHolderName).trim();
    if (b.branchName !== undefined) acct.branchName = String(b.branchName).trim();
    if (b.accountType !== undefined) acct.accountType = b.accountType;
    if (b.upiId !== undefined) acct.upiId = String(b.upiId).trim().toLowerCase() || undefined;
    if (b.qrImageUrl !== undefined) acct.qrImageUrl = String(b.qrImageUrl).trim() || undefined;
    if (b.displayInstructions !== undefined) acct.displayInstructions = String(b.displayInstructions).trim();
    if (b.displayOrder !== undefined) acct.displayOrder = Number(b.displayOrder) || 0;
    if (b.accountNumberVisibility === 'FULL' || b.accountNumberVisibility === 'MASKED' || b.accountNumberVisibility === 'HIDDEN') {
      acct.accountNumberVisibility = b.accountNumberVisibility;
    }
    if (b.showOnShopkeeperPayment !== undefined) acct.showOnShopkeeperPayment = Boolean(b.showOnShopkeeperPayment);
    if (b.showOnShopkeeperDashboard !== undefined) acct.showOnShopkeeperDashboard = Boolean(b.showOnShopkeeperDashboard);
    if (b.showOnPaymentInstructions !== undefined) acct.showOnPaymentInstructions = Boolean(b.showOnPaymentInstructions);
    if (b.showOnReceipt !== undefined) acct.showOnReceipt = Boolean(b.showOnReceipt);
    if (b.showOnInvoice !== undefined) acct.showOnInvoice = Boolean(b.showOnInvoice);
    if (b.showOnAuthorizedPortals !== undefined) acct.showOnAuthorizedPortals = Boolean(b.showOnAuthorizedPortals);
    acct.showToShopkeeper = Boolean(acct.showOnShopkeeperPayment || acct.showOnShopkeeperDashboard);
    if (b.isActive !== undefined) acct.isActive = Boolean(b.isActive);
    if (b.isPrimary === true) {
      state.bankAccounts.forEach((ba) => {
        ba.isPrimary = false;
      });
      acct.isPrimary = true;
    }
    acct.updatedAt = new Date().toISOString();
    acct.updatedBy = actor.name;

    const reason = String(b.changeReason || `Updated bank account display settings: ${acct.displayName}`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'BANK_ACCOUNT',
      settingName: `Bank Account · ${acct.displayName}`,
      entityId: acct.id,
      action: 'UPDATED',
      previousValue: prevSnapshot,
      newValue: { ...normalizeBankAccountDisplay(acct), accountNumber: acct.accountNumberMasked },
      changeReason: reason,
    });
    pushAudit(state, actor, 'BANKING_SETTINGS', `Updated Bank Display: ${acct.displayName}`, reason, {
      module: 'SETTINGS',
      relatedId: acct.id,
    });
    saveState(state);

    res.json({
      bankAccount: normalizeBankAccountDisplay(acct),
      bankAccounts: state.bankAccounts.map(normalizeBankAccountDisplay).sort((a, b2) => Number(a.displayOrder ?? 0) - Number(b2.displayOrder ?? 0)),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/bank-accounts/:id/set-default', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const target = state.bankAccounts.find((ba) => ba.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Bank account not found.' });
      return;
    }
    if (!target.isActive) {
      res.status(400).json({ error: 'Activate this bank account before setting it as default.' });
      return;
    }
    const prevPrimary = state.bankAccounts.find((ba) => ba.isPrimary);
    state.bankAccounts.forEach((ba) => {
      ba.isPrimary = ba.id === target.id;
    });
    target.updatedAt = new Date().toISOString();
    target.updatedBy = actor.name;
    const reason = String(req.body?.changeReason || `Set ${target.displayName} as default bank account`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'BANK_ACCOUNT',
      settingName: 'Default Bank Account',
      entityId: target.id,
      action: 'SET_DEFAULT',
      previousValue: prevPrimary ? { id: prevPrimary.id, displayName: prevPrimary.displayName } : null,
      newValue: { id: target.id, displayName: target.displayName },
      changeReason: reason,
    });
    saveState(state);
    res.json({
      bankAccounts: state.bankAccounts.map(normalizeBankAccountDisplay).sort((a, b2) => Number(a.displayOrder ?? 0) - Number(b2.displayOrder ?? 0)),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/bank-accounts/:id/toggle-status', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const target = state.bankAccounts.find((ba) => ba.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Bank account not found.' });
      return;
    }
    const prevActive = target.isActive;
    target.isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !prevActive;
    target.updatedAt = new Date().toISOString();
    target.updatedBy = actor.name;
    const reason = String(req.body?.changeReason || `${target.isActive ? 'Activated' : 'Deactivated'} ${target.displayName}`).trim();
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'BANK_ACCOUNT',
      settingName: `Bank Account Status · ${target.displayName}`,
      entityId: target.id,
      action: target.isActive ? 'ACTIVATED' : 'DEACTIVATED',
      previousValue: { isActive: prevActive },
      newValue: { isActive: target.isActive },
      changeReason: reason,
    });
    saveState(state);
    res.json({
      bankAccounts: state.bankAccounts.map(normalizeBankAccountDisplay).sort((a, b2) => Number(a.displayOrder ?? 0) - Number(b2.displayOrder ?? 0)),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  app.post('/api/admin/business-config/bank-accounts/reorder', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const orderedIds: string[] = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
    const state = loadState();
    orderedIds.forEach((id: string, idx: number) => {
      const found = state.bankAccounts.find((ba) => ba.id === id);
      if (found) found.displayOrder = idx + 1;
    });
    recordBusinessConfigAudit({
      req,
      actor,
      category: 'BANK_ACCOUNT',
      settingName: 'Bank Account Display Order',
      action: 'REORDERED',
      newValue: orderedIds,
      changeReason: String(req.body?.changeReason || 'Reordered bank account display priority'),
    });
    saveState(state);
    res.json({
      bankAccounts: state.bankAccounts.map(normalizeBankAccountDisplay).sort((a, b2) => Number(a.displayOrder ?? 0) - Number(b2.displayOrder ?? 0)),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // --------------------------------------------------------------------------
  // E. DOCUMENT NUMBER SERIES & FINANCIAL YEAR (ADMIN ONLY)
  // --------------------------------------------------------------------------
  app.get('/api/admin/business-config/series', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    res.json({
      series: listNumberingSeriesConfigs(),
      financialYear: getFinancialYearPolicy(),
      fyArchive: listFinancialYearArchive(120),
      auditHistory: listNumberingAuditHistory(150),
    });
  });

  app.post('/api/admin/business-config/series/preview', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const b = req.body || {};
    const nextNum = Math.max(1, Number(b.nextNumber || Math.max(Number(b.startNumber || 1), Number(b.currentNumber || 0) + 1)));
    const preview = formatSeriesNumber(
      {
        prefix: String(b.prefix || 'MI-SO'),
        financialYear: b.financialYear ? String(b.financialYear) : undefined,
        separator: b.separator !== undefined ? String(b.separator) : '/',
        suffix: String(b.suffix || ''),
        paddingDigits: Number(b.paddingDigits ?? 0),
        yearFormat: b.yearFormat === 'CY' || b.yearFormat === 'NONE' ? b.yearFormat : 'FY',
      },
      nextNum
    );
    res.json({ preview });
  });

  app.post('/api/admin/business-config/series', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    try {
      const created = createCustomNumberingSeries(
        {
          seriesKey: String(b.seriesKey || ''),
          label: String(b.label || ''),
          prefix: String(b.prefix || ''),
          financialYear: b.financialYear ? String(b.financialYear) : undefined,
          separator: b.separator ? String(b.separator) : '/',
          suffix: b.suffix ? String(b.suffix) : '',
          startNumber: Number(b.startNumber || 1),
          paddingDigits: Number(b.paddingDigits ?? 0),
          yearFormat: b.yearFormat,
          resetFrequency: b.resetFrequency,
          busyControlled: Boolean(b.busyControlled),
          isActive: b.isActive !== false,
          changeReason: String(b.changeReason || 'Added new document number series'),
        },
        { id: actor.id, name: actor.name, role: actor.role }
      );
      recordBusinessConfigAudit({
        req,
        actor,
        category: 'NUMBER_SERIES',
        settingName: `Document Series · ${created.label}`,
        entityId: created.seriesKey,
        action: 'CREATED',
        previousValue: null,
        newValue: created,
        changeReason: String(b.changeReason || `Created ${created.seriesKey} series`),
      });
      const state = loadState();
      pushAudit(state, actor, 'POLICY_UPDATE', `Created Series ${created.seriesKey}`, `Next Preview: ${created.nextPreview}`, {
        module: 'SETTINGS',
      });
      saveState(state);
      res.status(201).json({
        series: created,
        allSeries: listNumberingSeriesConfigs(),
        auditHistory: listNumberingAuditHistory(150),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create series.' });
    }
  });

  app.put('/api/admin/business-config/series/:seriesKey', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const seriesKey = String(req.params.seriesKey || '').trim().toUpperCase();
    const b = req.body || {};
    if (b.confirmed !== true) {
      res.status(400).json({ error: 'Confirmation is required before modifying a running document number series.' });
      return;
    }
    const reason = String(b.changeReason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Change reason is mandatory when modifying a document number series.' });
      return;
    }
    const prevSeries = listNumberingSeriesConfigs().find((s) => s.seriesKey === seriesKey) || null;
    try {
      const updated = updateNumberingSeriesConfig(
        seriesKey,
        { ...b, changeReason: reason },
        { id: actor.id, name: actor.name, role: actor.role }
      );
      recordBusinessConfigAudit({
        req,
        actor,
        category: 'NUMBER_SERIES',
        settingName: `Document Series · ${updated.label}`,
        entityId: updated.seriesKey,
        action: 'UPDATED',
        previousValue: prevSeries,
        newValue: updated,
        changeReason: reason,
      });
      const state = loadState();
      pushAudit(
        state,
        actor,
        'POLICY_UPDATE',
        `Updated Series ${seriesKey}`,
        `Pattern: ${prevSeries?.nextPreview || '-'} → ${updated.nextPreview} | Reason: ${reason}`,
        { module: 'SETTINGS', badge: 'SERIES' }
      );
      saveState(state);
      res.json({
        series: updated,
        allSeries: listNumberingSeriesConfigs(),
        auditHistory: listNumberingAuditHistory(150),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update series.' });
    }
  });

  app.get('/api/admin/business-config/financial-year', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    res.json({
      financialYear: getFinancialYearPolicy(),
      archive: listFinancialYearArchive(150),
      series: listNumberingSeriesConfigs(),
    });
  });

  app.put('/api/admin/business-config/financial-year', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    if (b.confirmed !== true) {
      res.status(400).json({ error: 'Confirmation is required before changing Financial Year settings.' });
      return;
    }
    const reason = String(b.changeReason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Change reason is mandatory when updating Financial Year policy.' });
      return;
    }
    const prevPolicy = getFinancialYearPolicy();
    try {
      const result = saveFinancialYearPolicy(
        {
          activeFinancialYear: b.activeFinancialYear,
          startMonth: b.startMonth,
          autoRolloverOnApril1: b.autoRolloverOnApril1,
          preservePreviousFyHistory: b.preservePreviousFyHistory,
        },
        { id: actor.id, name: actor.name, role: actor.role }
      );
      recordBusinessConfigAudit({
        req,
        actor,
        category: 'FINANCIAL_YEAR',
        settingName: 'Financial Year Policy',
        entityId: result.policy.activeFinancialYear,
        action: prevPolicy.activeFinancialYear !== result.policy.activeFinancialYear ? 'FY_SWITCHED' : 'POLICY_UPDATED',
        previousValue: prevPolicy,
        newValue: result.policy,
        changeReason: reason,
      });
      const state = loadState();
      pushAudit(
        state,
        actor,
        'POLICY_UPDATE',
        `Financial Year Updated: ${prevPolicy.fullLabel} → ${result.policy.fullLabel}`,
        `${result.archivedSeriesCount} series archived safely · Reason: ${reason}`,
        { module: 'SETTINGS' }
      );
      saveState(state);
      res.json({
        financialYear: result.policy,
        archivedSeriesCount: result.archivedSeriesCount,
        archive: listFinancialYearArchive(150),
        series: listNumberingSeriesConfigs(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update Financial Year.' });
    }
  });

  // --------------------------------------------------------------------------
  // F. RECEIPT & INVOICE DISPLAY SETTINGS (ADMIN ONLY)
  // --------------------------------------------------------------------------
  app.get('/api/admin/business-config/display-settings', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    res.json({
      receiptSettings: getReceiptDisplaySettings(),
      invoiceSettings: getInvoiceDisplaySettings(),
    });
  });

  app.put('/api/admin/business-config/display-settings', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const b = req.body || {};
    const now = new Date().toISOString();
    const reason = String(b.changeReason || 'Updated receipt/invoice display settings').trim();

    if (b.receiptSettings && typeof b.receiptSettings === 'object') {
      const prev = getReceiptDisplaySettings();
      const next: ReceiptDisplaySettings = {
        ...prev,
        showQrOnReceipt: Boolean(b.receiptSettings.showQrOnReceipt ?? prev.showQrOnReceipt),
        showBankDetailsOnReceipt: Boolean(b.receiptSettings.showBankDetailsOnReceipt ?? prev.showBankDetailsOnReceipt),
        showUpiIdOnReceipt: Boolean(b.receiptSettings.showUpiIdOnReceipt ?? prev.showUpiIdOnReceipt),
        showVerificationDisclaimer: Boolean(b.receiptSettings.showVerificationDisclaimer ?? prev.showVerificationDisclaimer),
        receiptHeaderSubtitle: String(b.receiptSettings.receiptHeaderSubtitle ?? prev.receiptHeaderSubtitle).slice(0, 140),
        receiptFooterNote: String(b.receiptSettings.receiptFooterNote ?? prev.receiptFooterNote).slice(0, 300),
        updatedAt: now,
        updatedBy: actor.name,
      };
      db.prepare(
        `INSERT INTO business_config_settings (config_key, payload_json, updated_by, updated_at)
         VALUES ('receipt_display_settings', ?, ?, ?)
         ON CONFLICT(config_key) DO UPDATE SET payload_json = excluded.payload_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      ).run(JSON.stringify(next), actor.name, now);
      recordBusinessConfigAudit({
        req,
        actor,
        category: 'RECEIPT_SETTINGS',
        settingName: 'Receipt Display Settings',
        action: 'UPDATED',
        previousValue: prev,
        newValue: next,
        changeReason: reason,
      });
    }

    if (b.invoiceSettings && typeof b.invoiceSettings === 'object') {
      const prev = getInvoiceDisplaySettings();
      const next: InvoiceDisplaySettings = {
        ...prev,
        busyControlsStatutoryNumbering: Boolean(
          b.invoiceSettings.busyControlsStatutoryNumbering ?? prev.busyControlsStatutoryNumbering
        ),
        showErpOrderRefOnInvoice: Boolean(b.invoiceSettings.showErpOrderRefOnInvoice ?? prev.showErpOrderRefOnInvoice),
        showQrOnInvoice: Boolean(b.invoiceSettings.showQrOnInvoice ?? prev.showQrOnInvoice),
        showBankDetailsOnInvoice: Boolean(b.invoiceSettings.showBankDetailsOnInvoice ?? prev.showBankDetailsOnInvoice),
        invoicePaymentTermsNote: String(b.invoiceSettings.invoicePaymentTermsNote ?? prev.invoicePaymentTermsNote).slice(0, 300),
        invoiceFooterDisclaimer: String(b.invoiceSettings.invoiceFooterDisclaimer ?? prev.invoiceFooterDisclaimer).slice(0, 300),
        updatedAt: now,
        updatedBy: actor.name,
      };
      db.prepare(
        `INSERT INTO business_config_settings (config_key, payload_json, updated_by, updated_at)
         VALUES ('invoice_display_settings', ?, ?, ?)
         ON CONFLICT(config_key) DO UPDATE SET payload_json = excluded.payload_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      ).run(JSON.stringify(next), actor.name, now);
      recordBusinessConfigAudit({
        req,
        actor,
        category: 'INVOICE_SETTINGS',
        settingName: 'Invoice Display Settings',
        action: 'UPDATED',
        previousValue: prev,
        newValue: next,
        changeReason: reason,
      });
    }

    res.json({
      receiptSettings: getReceiptDisplaySettings(),
      invoiceSettings: getInvoiceDisplaySettings(),
    });
  });

  // --------------------------------------------------------------------------
  // G. AUTHORIZED PORTAL READ ENDPOINT (SERVER-SIDE PERMISSIONS & MASKING)
  // --------------------------------------------------------------------------
  app.get('/api/business-config/payment-display', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const role = actor.role;
    const placement = String(req.query.placement || 'ALL').toUpperCase();
    const state = loadState();
    const activeGw = getSafePaymentGatewayConfig();
    const allQrs = listAllQrCodes(state).filter((q) => !q.isArchived && q.isActive);
    const allBanks = (state.bankAccounts || [])
      .map(normalizeBankAccountDisplay)
      .filter((ba) => ba.isActive)
      .sort((a, b) => Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0));

    // Role-based filtering: unauthorized roles (e.g. PACKER, DESIGN_MANAGER) do not receive sensitive bank accounts
    const allowedBankRoles: UserRole[] = ['ADMIN', 'BILLER', 'RETAILER', 'SALESMAN', 'DELIVERY_BOY'];
    const filteredBanks = allowedBankRoles.includes(role)
      ? allBanks.filter((ba) => {
          if (isAdminRole(role)) return true;
          if (role === 'RETAILER') {
            if (placement === 'DASHBOARD') return Boolean(ba.showOnShopkeeperDashboard);
            if (placement === 'PAYMENT_PAGE') return Boolean(ba.showOnShopkeeperPayment);
            if (placement === 'RECEIPT') return Boolean(ba.showOnReceipt);
            if (placement === 'INVOICE') return Boolean(ba.showOnInvoice);
            return Boolean(ba.showOnShopkeeperPayment || ba.showOnShopkeeperDashboard || ba.showToShopkeeper);
          }
          if (placement === 'RECEIPT') return Boolean(ba.showOnReceipt);
          if (placement === 'INVOICE') return Boolean(ba.showOnInvoice);
          return Boolean(ba.showOnAuthorizedPortals !== false);
        })
      : [];

    const filteredQrs = allQrs.filter((q) => {
      if (isAdminRole(role)) return true;
      if (role === 'RETAILER') {
        if (placement === 'RECEIPT') return q.showOnReceipt;
        if (placement === 'INVOICE') return q.showOnInvoice;
        return q.showToShopkeeper || q.showOnPaymentPage;
      }
      if (placement === 'RECEIPT') return q.showOnReceipt;
      if (placement === 'INVOICE') return q.showOnInvoice;
      return q.isActive;
    });

    const payload: PortalPaymentDisplayPayload = {
      activeGateway: activeGw.isActive
        ? {
            id: activeGw.id,
            displayName: activeGw.displayName || `${activeGw.provider} (${activeGw.mode})`,
            provider: activeGw.provider,
            mode: activeGw.mode,
            isActive: activeGw.isActive,
            isLiveReady: activeGw.isLiveReady,
            merchantName: activeGw.merchantName,
          }
        : null,
      qrCodes: filteredQrs,
      bankAccounts: filteredBanks.map((ba) => ({
        id: ba.id,
        displayName: ba.displayName,
        bankName: ba.bankName,
        accountHolderName: ba.accountHolderName,
        accountNumberDisplay: formatBankAccountNumberForRole(ba, role),
        accountNumberVisibility: ba.accountNumberVisibility || 'MASKED',
        ifscCode: ba.ifscCode,
        branchName: ba.branchName,
        accountType: ba.accountType,
        upiId: ba.upiId,
        qrImageUrl: ba.qrImageUrl,
        displayInstructions: ba.displayInstructions,
        isPrimary: ba.isPrimary,
        displayOrder: Number(ba.displayOrder ?? 0),
        showOnShopkeeperPayment: Boolean(ba.showOnShopkeeperPayment),
        showOnShopkeeperDashboard: Boolean(ba.showOnShopkeeperDashboard),
        showOnPaymentInstructions: Boolean(ba.showOnPaymentInstructions),
        showOnReceipt: Boolean(ba.showOnReceipt),
        showOnInvoice: Boolean(ba.showOnInvoice),
        showOnAuthorizedPortals: Boolean(ba.showOnAuthorizedPortals !== false),
      })),
      receiptSettings: getReceiptDisplaySettings(),
      invoiceSettings: getInvoiceDisplaySettings(),
      financialYear: getFinancialYearPolicy(),
    };

    res.json(payload);
  });
}

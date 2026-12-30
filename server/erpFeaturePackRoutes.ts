import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  getKycEncryptionKey,
  insertEmployeeLocationRow,
  recordEmployeeActivity,
  buildBootstrapForUser,
  buildEmployeeLiveLocations,
  type DbState,
} from './db.ts';
import type { StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import type {
  ChequeEntry,
  ChequeStatus,
  GstVerificationResult,
  GstVerificationStatus,
  LocationPermissionDisplayStatus,
  PaymentCollection,
  Retailer,
} from '../src/types/index.ts';

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

interface RegisterFeaturePackDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: string[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  emitRealtimeEvent?: (eventName: string, payload: Record<string, unknown>) => void;
  pushAudit: (
    state: DbState,
    actor: StoredUser | { id: string; name: string; role: string },
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, n: Record<string, unknown>) => void;
  checkAuthRateLimit: (bucket: string, key: string, max: number, windowMs: number) => { allowed: boolean; retryAfterSeconds: number };
}

// ============================================================================
// INDIAN GSTIN VALIDATION (FORMAT + OFFICIAL MOD-36 CHECKSUM + STATE CODES)
// ============================================================================
const INDIAN_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validateIndianGstin(raw: string): {
  normalized: string;
  formatValid: boolean;
  checksumValid: boolean;
  stateCode?: string;
  stateName?: string;
  error?: string;
} {
  const normalized = String(raw || '').trim().toUpperCase();
  if (!normalized) {
    return { normalized: '', formatValid: false, checksumValid: false, error: 'GSTIN is required.' };
  }
  if (!GSTIN_REGEX.test(normalized)) {
    return {
      normalized,
      formatValid: false,
      checksumValid: false,
      error: 'Invalid GSTIN format. Must be 15 characters (e.g., 08ABCDE1234F1Z5).',
    };
  }
  const stateCode = normalized.slice(0, 2);
  const stateName = INDIAN_STATE_CODES[stateCode];
  if (!stateName) {
    return {
      normalized,
      formatValid: false,
      checksumValid: false,
      stateCode,
      error: `Invalid GST state code "${stateCode}".`,
    };
  }

  // Official GSTIN Mod-36 checksum calculation
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARS.indexOf(normalized[i]);
    if (codePoint < 0) {
      return { normalized, formatValid: false, checksumValid: false, stateCode, stateName, error: 'Invalid GSTIN character.' };
    }
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  const expectedChar = GSTIN_CHARS[checkCodePoint];
  const checksumValid = normalized[14] === expectedChar;
  if (!checksumValid) {
    return {
      normalized,
      formatValid: true,
      checksumValid: false,
      stateCode,
      stateName,
      error: 'Invalid GSTIN checksum digit. Please double-check all 15 characters.',
    };
  }

  return { normalized, formatValid: true, checksumValid: true, stateCode, stateName };
}

// Strict SSRF-safe host check for server-configured GST API provider URL
function validateSafeGstProviderUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function queryAuthorizedGstProvider(gstin: string): Promise<{
  available: boolean;
  providerName: string;
  endpointHost?: string;
  httpStatus?: number;
  apiResponseRef?: string;
  verificationStatus: GstVerificationStatus;
  legalName?: string;
  tradeName?: string;
  principalAddress?: string;
  stateName?: string;
  stateCode?: string;
  pincode?: string;
  registrationStatus?: string;
  taxpayerType?: string;
  sanitizedPayload?: Record<string, unknown>;
  errorMessage?: string;
}> {
  const provider = String(process.env.GST_API_PROVIDER || '').trim().toUpperCase();
  const apiKey = String(process.env.GST_API_KEY || '').trim();
  const apiSecret = String(process.env.GST_API_SECRET || '').trim();
  const customBaseUrl = String(process.env.GST_API_BASE_URL || '').trim();

  if (!apiKey || (!provider && !customBaseUrl)) {
    return {
      available: false,
      providerName: provider || 'NOT_CONFIGURED',
      verificationStatus: 'API_UNAVAILABLE',
      errorMessage:
        'Authorized GST Verification API credentials are not configured on the server (GST_API_PROVIDER / GST_API_KEY). Enter details manually — marked Pending Verification.',
    };
  }

  // Build authorized provider endpoint strictly from server-side config
  let endpointUrl = '';
  const headers: Record<string, string> = { Accept: 'application/json' };
  let method: 'GET' | 'POST' = 'GET';
  let requestBody: string | undefined;

  if (provider === 'SANDBOX_IN') {
    endpointUrl = `${(customBaseUrl || 'https://api.sandbox.co.in').replace(/\/$/, '')}/gsp/public/gstin/${encodeURIComponent(gstin)}`;
    headers['x-api-key'] = apiKey;
    if (apiSecret) headers['Authorization'] = apiSecret;
    headers['x-api-version'] = '1.0';
  } else if (provider === 'MASTERGST') {
    endpointUrl = `${(customBaseUrl || 'https://api.mastergst.com').replace(/\/$/, '')}/public/search?gstin=${encodeURIComponent(gstin)}`;
    headers['client_id'] = apiKey;
    if (apiSecret) headers['client_secret'] = apiSecret;
  } else if (provider === 'CLEAR_GST') {
    endpointUrl = `${(customBaseUrl || 'https://api.clear.in').replace(/\/$/, '')}/gst/v1/gstin/${encodeURIComponent(gstin)}`;
    headers['Authorization'] = `Bearer ${apiKey}`;
  } else if (customBaseUrl) {
    const cleanBase = customBaseUrl.replace(/\/$/, '');
    endpointUrl = cleanBase.includes('{gstin}')
      ? cleanBase.replace('{gstin}', encodeURIComponent(gstin))
      : `${cleanBase}/${encodeURIComponent(gstin)}`;
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-api-key'] = apiKey;
    if (apiSecret) headers['x-api-secret'] = apiSecret;
  }

  const safeUrl = validateSafeGstProviderUrl(endpointUrl);
  if (!safeUrl) {
    return {
      available: false,
      providerName: provider || 'CUSTOM_HTTPS',
      verificationStatus: 'API_UNAVAILABLE',
      errorMessage: 'Configured GST_API_BASE_URL must be a valid public HTTPS endpoint.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(safeUrl.toString(), {
      method,
      headers,
      body: requestBody,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const rawText = await resp.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      json = {};
    }

    const refId = String(
      json.transaction_id ||
        json.reference_id ||
        json.requestId ||
        resp.headers.get('x-request-id') ||
        `GSTREF-${Date.now()}`
    );

    if (!resp.ok) {
      if (resp.status === 404 || resp.status === 422) {
        return {
          available: true,
          providerName: provider || 'CUSTOM_HTTPS',
          endpointHost: safeUrl.hostname,
          httpStatus: resp.status,
          apiResponseRef: refId,
          verificationStatus: 'INVALID',
          errorMessage: 'GSTIN not found in authorized GST registry.',
        };
      }
      return {
        available: false,
        providerName: provider || 'CUSTOM_HTTPS',
        endpointHost: safeUrl.hostname,
        httpStatus: resp.status,
        apiResponseRef: refId,
        verificationStatus: 'API_UNAVAILABLE',
        errorMessage: `GST verification provider returned HTTP ${resp.status}. Use manual entry (Pending Verification).`,
      };
    }

    // Normalize common Indian GSP JSON shapes (Sandbox / MasterGST / Clear / GSTN schema)
    const root = (json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : json) as Record<string, unknown>;
    const taxpayer = (root.taxpayerInfo && typeof root.taxpayerInfo === 'object'
      ? (root.taxpayerInfo as Record<string, unknown>)
      : root) as Record<string, unknown>;

    const legalName = String(taxpayer.lgnm || taxpayer.legalName || taxpayer.legal_name || '').trim();
    const tradeName = String(taxpayer.tradeNam || taxpayer.tradeName || taxpayer.trade_name || '').trim();
    const regStatusRaw = String(taxpayer.sts || taxpayer.status || taxpayer.registration_status || '').trim();
    const taxpayerType = String(taxpayer.dty || taxpayer.taxpayerType || taxpayer.taxpayer_type || '').trim();

    // Principal place of business address extraction
    const pradr = (taxpayer.pradr && typeof taxpayer.pradr === 'object' ? (taxpayer.pradr as Record<string, unknown>) : null);
    const addrObj = (pradr?.addr && typeof pradr.addr === 'object' ? (pradr.addr as Record<string, unknown>) : null);
    const addrParts = addrObj
      ? [addrObj.bno, addrObj.bnm, addrObj.flno, addrObj.st, addrObj.loc, addrObj.dst, addrObj.stcd, addrObj.pncd]
          .map((x) => String(x || '').trim())
          .filter(Boolean)
      : [];
    const principalAddress =
      String(pradr?.adr || taxpayer.principalAddress || taxpayer.address || '').trim() || addrParts.join(', ');
    const pincode = String(addrObj?.pncd || taxpayer.pincode || '').replace(/\D/g, '').slice(0, 6);
    const stateCode = gstin.slice(0, 2);
    const stateName = String(addrObj?.stcd || taxpayer.stateName || INDIAN_STATE_CODES[stateCode] || '').trim();

    if (!legalName && !tradeName && !regStatusRaw) {
      return {
        available: true,
        providerName: provider || 'CUSTOM_HTTPS',
        endpointHost: safeUrl.hostname,
        httpStatus: resp.status,
        apiResponseRef: refId,
        verificationStatus: 'INVALID',
        errorMessage: 'Provider returned no taxpayer details for this GSTIN.',
      };
    }

    const regUpper = regStatusRaw.toUpperCase();
    let verificationStatus: GstVerificationStatus = 'VERIFIED';
    if (regUpper.includes('CANCEL')) verificationStatus = 'CANCELLED';
    else if (regUpper.includes('SUSPEND')) verificationStatus = 'SUSPENDED';
    else if (regUpper && !regUpper.includes('ACTIVE')) verificationStatus = 'INVALID';

    return {
      available: true,
      providerName: provider || 'CUSTOM_HTTPS',
      endpointHost: safeUrl.hostname,
      httpStatus: resp.status,
      apiResponseRef: refId,
      verificationStatus,
      legalName: legalName || undefined,
      tradeName: tradeName || undefined,
      principalAddress: principalAddress || undefined,
      stateName: stateName || INDIAN_STATE_CODES[stateCode],
      stateCode,
      pincode: pincode || undefined,
      registrationStatus: regStatusRaw || 'Active',
      taxpayerType: taxpayerType || undefined,
      sanitizedPayload: {
        gstin,
        legalName,
        tradeName,
        principalAddress,
        stateName,
        stateCode,
        pincode,
        registrationStatus: regStatusRaw,
        taxpayerType,
      },
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      available: false,
      providerName: provider || 'CUSTOM_HTTPS',
      endpointHost: safeUrl.hostname,
      verificationStatus: 'API_UNAVAILABLE',
      errorMessage:
        err instanceof Error && err.name === 'AbortError'
          ? 'GST verification provider timed out. Proceed with manual entry (Pending Verification).'
          : 'Unable to reach GST verification provider. Proceed with manual entry (Pending Verification).',
    };
  }
}

// ============================================================================
// AES-256-GCM ENCRYPTION FOR LOCATION COORDINATES AT REST
// ============================================================================
function encryptCoord(val: number): string {
  const key = getKycEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(String(val), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptCoord(payload?: string | null): number | undefined {
  if (!payload) return undefined;
  const parts = String(payload).split(':');
  if (parts.length !== 3) return undefined;
  try {
    const key = getKycEncryptionKey();
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const out = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const num = Number(out);
    return Number.isFinite(num) ? num : undefined;
  } catch {
    return undefined;
  }
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function validateAttachmentDataUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  if (/^(\/api\/media\/|https?:\/\/)/i.test(trimmed)) return trimmed;
  if (!/^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,/i.test(trimmed)) {
    return undefined;
  }
  if (trimmed.length > 7_000_000) return undefined;
  return trimmed;
}

// ============================================================================
// ADDITIVE SQLITE SCHEMA INITIALIZATION (NON-DESTRUCTIVE)
// ============================================================================
function initFeaturePackTables(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS gst_verifications (
      id TEXT PRIMARY KEY,
      retailer_id TEXT,
      gstin TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      legal_name TEXT,
      trade_name TEXT,
      principal_address TEXT,
      state_name TEXT,
      state_code TEXT,
      pincode TEXT,
      registration_status TEXT,
      taxpayer_type TEXT,
      provider_name TEXT,
      api_response_ref TEXT,
      raw_response_sanitized TEXT,
      verified_by_id TEXT,
      verified_by_name TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gst_verif_gstin ON gst_verifications(gstin, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_gst_verif_ret ON gst_verifications(retailer_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS gst_api_logs (
      id TEXT PRIMARY KEY,
      gstin TEXT NOT NULL,
      retailer_id TEXT,
      provider_name TEXT,
      endpoint_host TEXT,
      http_status INTEGER,
      outcome TEXT NOT NULL,
      api_response_ref TEXT,
      error_message TEXT,
      requested_by_id TEXT,
      requested_by_role TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gst_logs_created ON gst_api_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS cheque_entries (
      id TEXT PRIMARY KEY,
      cheque_entry_code TEXT NOT NULL UNIQUE,
      receipt_ref TEXT NOT NULL,
      retailer_id TEXT NOT NULL,
      party_name TEXT NOT NULL,
      shop_code TEXT,
      invoice_number TEXT,
      order_id TEXT,
      cheque_number TEXT NOT NULL,
      cheque_date TEXT NOT NULL,
      cheque_amount REAL NOT NULL,
      bank_name TEXT NOT NULL,
      branch_ifsc TEXT,
      received_date TEXT NOT NULL,
      received_by_id TEXT NOT NULL,
      received_by_name TEXT NOT NULL,
      expected_deposit_date TEXT NOT NULL,
      cheque_image_url TEXT,
      remarks TEXT,
      status TEXT NOT NULL,
      deposit_date TEXT,
      deposit_bank_ref TEXT,
      deposit_slip_url TEXT,
      deposit_submitted_by_id TEXT,
      deposit_submitted_by_name TEXT,
      deposit_submitted_at TEXT,
      clearing_approved_by_id TEXT,
      clearing_approved_by_name TEXT,
      clearing_approved_at TEXT,
      actual_clearing_date TEXT,
      cleared_amount REAL,
      clearing_utr TEXT,
      clearing_proof_url TEXT,
      cleared_verified_by_id TEXT,
      cleared_verified_by_name TEXT,
      cleared_verified_at TEXT,
      posted_payment_id TEXT,
      busy_sync_status TEXT DEFAULT 'NOT_SYNCED',
      busy_voucher_ref TEXT,
      bounce_date TEXT,
      bounce_reason TEXT,
      bounce_memo_url TEXT,
      bounce_bank_charges REAL DEFAULT 0,
      bounce_reported_by_name TEXT,
      bounce_verified_by_name TEXT,
      bounce_remarks TEXT,
      bounce_followup_date TEXT,
      replacement_cheque_id TEXT,
      party_alert_active INTEGER DEFAULT 0,
      cancelled_reason TEXT,
      cancelled_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cheque_status_date ON cheque_entries(status, cheque_date);
    CREATE INDEX IF NOT EXISTS idx_cheque_retailer ON cheque_entries(retailer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cheque_num_bank ON cheque_entries(cheque_number, bank_name);

    CREATE TABLE IF NOT EXISTS cheque_status_history (
      id TEXT PRIMARY KEY,
      cheque_id TEXT NOT NULL,
      previous_status TEXT NOT NULL,
      new_status TEXT NOT NULL,
      action TEXT NOT NULL,
      remarks TEXT,
      metadata_json TEXT,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cheque_hist_cid ON cheque_status_history(cheque_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS employee_location_permissions (
      employee_id TEXT PRIMARY KEY,
      platform TEXT NOT NULL DEFAULT 'web',
      permission_status TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
      background_status TEXT NOT NULL DEFAULT 'UNSUPPORTED_ON_WEB',
      gps_enabled INTEGER NOT NULL DEFAULT 1,
      consent_given INTEGER NOT NULL DEFAULT 0,
      consent_at TEXT,
      policy_disclosed_at TEXT,
      last_error TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS duty_tracking_sessions (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      employee_name TEXT NOT NULL,
      employee_role TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      start_lat_enc TEXT,
      start_lng_enc TEXT,
      start_accuracy REAL,
      start_address TEXT,
      end_lat_enc TEXT,
      end_lng_enc TEXT,
      end_accuracy REAL,
      end_address TEXT,
      points_count INTEGER NOT NULL DEFAULT 0,
      distance_km REAL,
      platform TEXT NOT NULL DEFAULT 'web',
      background_capable INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_duty_sess_emp ON duty_tracking_sessions(employee_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS employee_location_updates_enc (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      employee_id TEXT NOT NULL,
      employee_role TEXT NOT NULL,
      date_key TEXT NOT NULL,
      lat_enc TEXT NOT NULL,
      lng_enc TEXT NOT NULL,
      accuracy REAL,
      speed REAL,
      heading REAL,
      address TEXT,
      source TEXT DEFAULT 'FOREGROUND',
      queued_offline INTEGER DEFAULT 0,
      recorded_at TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_loc_upd_emp_date ON employee_location_updates_enc(employee_id, date_key, recorded_at ASC);

    CREATE TABLE IF NOT EXISTS location_access_audit_logs (
      id TEXT PRIMARY KEY,
      viewer_id TEXT NOT NULL,
      viewer_name TEXT NOT NULL,
      viewer_role TEXT NOT NULL,
      target_employee_id TEXT NOT NULL,
      target_employee_name TEXT NOT NULL,
      action_type TEXT NOT NULL,
      date_filter TEXT,
      ip_address TEXT,
      viewed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_loc_audit_viewed ON location_access_audit_logs(viewed_at DESC);
  `);
}

function mapChequeRow(r: Record<string, unknown>): ChequeEntry {
  return {
    id: String(r.id),
    chequeEntryCode: String(r.cheque_entry_code),
    receiptRef: String(r.receipt_ref),
    retailerId: String(r.retailer_id),
    partyName: String(r.party_name),
    shopCode: r.shop_code ? String(r.shop_code) : undefined,
    invoiceNumber: r.invoice_number ? String(r.invoice_number) : undefined,
    orderId: r.order_id ? String(r.order_id) : undefined,
    chequeNumber: String(r.cheque_number),
    chequeDate: String(r.cheque_date),
    chequeAmount: Number(r.cheque_amount || 0),
    bankName: String(r.bank_name),
    branchIfsc: r.branch_ifsc ? String(r.branch_ifsc) : undefined,
    receivedDate: String(r.received_date),
    receivedById: String(r.received_by_id),
    receivedByName: String(r.received_by_name),
    expectedDepositDate: String(r.expected_deposit_date),
    chequeImageUrl: r.cheque_image_url ? String(r.cheque_image_url) : undefined,
    remarks: r.remarks ? String(r.remarks) : undefined,
    status: String(r.status) as ChequeStatus,
    depositDate: r.deposit_date ? String(r.deposit_date) : undefined,
    depositBankRef: r.deposit_bank_ref ? String(r.deposit_bank_ref) : undefined,
    depositSlipUrl: r.deposit_slip_url ? String(r.deposit_slip_url) : undefined,
    depositSubmittedById: r.deposit_submitted_by_id ? String(r.deposit_submitted_by_id) : undefined,
    depositSubmittedByName: r.deposit_submitted_by_name ? String(r.deposit_submitted_by_name) : undefined,
    depositSubmittedAt: r.deposit_submitted_at ? String(r.deposit_submitted_at) : undefined,
    clearingApprovedById: r.clearing_approved_by_id ? String(r.clearing_approved_by_id) : undefined,
    clearingApprovedByName: r.clearing_approved_by_name ? String(r.clearing_approved_by_name) : undefined,
    clearingApprovedAt: r.clearing_approved_at ? String(r.clearing_approved_at) : undefined,
    actualClearingDate: r.actual_clearing_date ? String(r.actual_clearing_date) : undefined,
    clearedAmount: r.cleared_amount !== null && r.cleared_amount !== undefined ? Number(r.cleared_amount) : undefined,
    clearingUtr: r.clearing_utr ? String(r.clearing_utr) : undefined,
    clearingProofUrl: r.clearing_proof_url ? String(r.clearing_proof_url) : undefined,
    clearedVerifiedById: r.cleared_verified_by_id ? String(r.cleared_verified_by_id) : undefined,
    clearedVerifiedByName: r.cleared_verified_by_name ? String(r.cleared_verified_by_name) : undefined,
    clearedVerifiedAt: r.cleared_verified_at ? String(r.cleared_verified_at) : undefined,
    postedPaymentId: r.posted_payment_id ? String(r.posted_payment_id) : undefined,
    busySyncStatus: (r.busy_sync_status ? String(r.busy_sync_status) : 'NOT_SYNCED') as ChequeEntry['busySyncStatus'],
    busyVoucherRef: r.busy_voucher_ref ? String(r.busy_voucher_ref) : undefined,
    bounceDate: r.bounce_date ? String(r.bounce_date) : undefined,
    bounceReason: r.bounce_reason ? String(r.bounce_reason) : undefined,
    bounceMemoUrl: r.bounce_memo_url ? String(r.bounce_memo_url) : undefined,
    bounceBankCharges: Number(r.bounce_bank_charges || 0),
    bounceReportedByName: r.bounce_reported_by_name ? String(r.bounce_reported_by_name) : undefined,
    bounceVerifiedByName: r.bounce_verified_by_name ? String(r.bounce_verified_by_name) : undefined,
    bounceRemarks: r.bounce_remarks ? String(r.bounce_remarks) : undefined,
    bounceFollowupDate: r.bounce_followup_date ? String(r.bounce_followup_date) : undefined,
    replacementChequeId: r.replacement_cheque_id ? String(r.replacement_cheque_id) : undefined,
    partyAlertActive: Boolean(r.party_alert_active),
    cancelledReason: r.cancelled_reason ? String(r.cancelled_reason) : undefined,
    cancelledAt: r.cancelled_at ? String(r.cancelled_at) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

// Promote FUTURE_DATED cheques whose cheque_date <= today to READY_TO_DEPOSIT (NEVER auto-clear!)
function syncEligibleFutureDatedCheques(): void {
  const today = new Date().toISOString().slice(0, 10);
  const eligible = db
    .prepare(`SELECT id, cheque_number, cheque_date FROM cheque_entries WHERE status = 'FUTURE_DATED' AND cheque_date <= ?`)
    .all(today) as Array<{ id: string; cheque_number: string; cheque_date: string }>;
  const nowIso = new Date().toISOString();
  for (const row of eligible) {
    db.prepare(`UPDATE cheque_entries SET status = 'READY_TO_DEPOSIT', updated_at = ? WHERE id = ?`).run(nowIso, row.id);
    db.prepare(
      `INSERT INTO cheque_status_history (id, cheque_id, previous_status, new_status, action, remarks, metadata_json, actor_id, actor_name, actor_role, created_at)
       VALUES (?, ?, 'FUTURE_DATED', 'READY_TO_DEPOSIT', 'DATE_ELIGIBLE', ?, '{}', 'system', 'System Scheduler', 'SYSTEM', ?)`
    ).run(
      `chh-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      row.id,
      `Cheque date (${row.cheque_date}) reached; moved to Ready to Deposit queue (manual deposit & bank clearing still required).`,
      nowIso
    );
  }
}

function recordChequeHistory(params: {
  chequeId: string;
  previousStatus: string;
  newStatus: string;
  action: string;
  remarks?: string;
  metadata?: Record<string, unknown>;
  actor: { id: string; name: string; role: string };
}): void {
  db.prepare(
    `INSERT INTO cheque_status_history (
      id, cheque_id, previous_status, new_status, action, remarks, metadata_json,
      actor_id, actor_name, actor_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `chh-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    params.chequeId,
    params.previousStatus,
    params.newStatus,
    params.action,
    params.remarks || '',
    JSON.stringify(params.metadata || {}),
    params.actor.id,
    params.actor.name,
    params.actor.role,
    new Date().toISOString()
  );
}

function canBillerViewTracking(state: DbState, user: StoredUser): boolean {
  if (isAdminRole(user.role)) return true;
  if (user.role !== 'BILLER') return false;
  if (state.companySettings.rolePermissions?.billerCanViewLiveTracking === false) return false;
  if (user.billerPermissions?.viewLiveTracking === false) return false;
  return true;
}

export function getLatestGstVerificationForRetailer(retailerId: string, gstin?: string) {
  const row = db
    .prepare(
      `SELECT * FROM gst_verifications
       WHERE retailer_id = ? OR (? != '' AND UPPER(gstin) = UPPER(?))
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(retailerId, gstin || '', gstin || '') as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    gstin: String(row.gstin),
    verificationStatus: String(row.verification_status) as GstVerificationStatus,
    legalName: row.legal_name ? String(row.legal_name) : undefined,
    tradeName: row.trade_name ? String(row.trade_name) : undefined,
    principalAddress: row.principal_address ? String(row.principal_address) : undefined,
    stateName: row.state_name ? String(row.state_name) : undefined,
    stateCode: row.state_code ? String(row.state_code) : undefined,
    pincode: row.pincode ? String(row.pincode) : undefined,
    registrationStatus: row.registration_status ? String(row.registration_status) : undefined,
    taxpayerType: row.taxpayer_type ? String(row.taxpayer_type) : undefined,
    providerName: row.provider_name ? String(row.provider_name) : undefined,
    apiResponseRef: row.api_response_ref ? String(row.api_response_ref) : undefined,
    verifiedByName: row.verified_by_name ? String(row.verified_by_name) : undefined,
    verifiedAt: row.verified_at ? String(row.verified_at) : undefined,
    createdAt: String(row.created_at),
  };
}

export function registerErpFeaturePackRoutes(app: Express, deps: RegisterFeaturePackDeps): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif, checkAuthRateLimit, emitRealtimeEvent } = deps;
  initFeaturePackTables();

  // =========================================================================
  // MODULE 1: GST NUMBER AUTO-FILL & VERIFICATION (SERVER-SIDE ONLY)
  // =========================================================================
  async function handleGstVerify(
    req: AuthedRequest,
    res: Response,
    options: { retailerId?: string; isPublic: boolean }
  ): Promise<void> {
    const ipKey = String(req.ip || 'unknown');
    const rateLim = checkAuthRateLimit(
      options.isPublic ? 'gst_verify_public' : 'gst_verify_auth',
      ipKey,
      options.isPublic ? 20 : 60,
      15 * 60 * 1000
    );
    if (!rateLim.allowed) {
      res.status(429).json({
        error: `Too many GST verification attempts. Please retry in ${Math.ceil(rateLim.retryAfterSeconds / 60)} minute(s).`,
      });
      return;
    }

    const rawGstin = String(req.body?.gstin || req.query?.gstin || '').trim().toUpperCase();
    const excludeRetailerId = String(options.retailerId || req.body?.retailerId || '').trim();
    const val = validateIndianGstin(rawGstin);
    const nowIso = new Date().toISOString();
    const actor = req.authUser || { id: 'public-registration', name: 'Shopkeeper Self-Registration', role: 'PUBLIC' };

    if (!val.formatValid || !val.checksumValid) {
      db.prepare(
        `INSERT INTO gst_api_logs (id, gstin, retailer_id, provider_name, outcome, error_message, requested_by_id, requested_by_role, ip_address, created_at)
         VALUES (?, ?, ?, 'LOCAL_VALIDATOR', 'INVALID_FORMAT', ?, ?, ?, ?, ?)`
      ).run(
        `gstlog-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        rawGstin || 'EMPTY',
        excludeRetailerId || null,
        val.error || 'Invalid GSTIN',
        actor.id,
        actor.role,
        ipKey,
        nowIso
      );

      const invalidResult: GstVerificationResult = {
        gstin: val.normalized,
        formatValid: val.formatValid,
        checksumValid: val.checksumValid,
        stateCode: val.stateCode,
        stateName: val.stateName,
        verificationStatus: 'INVALID',
        message: val.error || 'Invalid GSTIN.',
        manualEntryRequired: false,
      };
      res.status(400).json(invalidResult);
      return;
    }

    const state = loadState();
    const dupRetailer = state.retailers.find(
      (r) =>
        r.id !== excludeRetailerId &&
        (r.gstNumber || '').trim().toUpperCase() === val.normalized
    );
    if (dupRetailer) {
      db.prepare(
        `INSERT INTO gst_api_logs (id, gstin, retailer_id, provider_name, outcome, error_message, requested_by_id, requested_by_role, ip_address, created_at)
         VALUES (?, ?, ?, 'DUPLICATE_CHECK', 'DUPLICATE_GSTIN', ?, ?, ?, ?, ?)`
      ).run(
        `gstlog-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        val.normalized,
        excludeRetailerId || null,
        `Already registered with ${dupRetailer.shopName}`,
        actor.id,
        actor.role,
        ipKey,
        nowIso
      );

      res.status(409).json({
        gstin: val.normalized,
        formatValid: true,
        checksumValid: true,
        duplicateFound: true,
        duplicateShopName: options.isPublic ? undefined : dupRetailer.shopName,
        duplicateRetailerCode: options.isPublic ? undefined : dupRetailer.retailerCode,
        stateCode: val.stateCode,
        stateName: val.stateName,
        verificationStatus: 'INVALID',
        message: options.isPublic
          ? 'This GSTIN is already registered with Monika Industries. Duplicate GSTIN registrations are not allowed.'
          : `Duplicate GSTIN: already registered under ${dupRetailer.shopName} (${dupRetailer.retailerCode || dupRetailer.id}).`,
      } satisfies GstVerificationResult);
      return;
    }

    // Call authorized server-side GST provider (NEVER fabricates GST details when API is unavailable)
    const providerRes = await queryAuthorizedGstProvider(val.normalized);
    const logId = `gstlog-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    db.prepare(
      `INSERT INTO gst_api_logs (
        id, gstin, retailer_id, provider_name, endpoint_host, http_status, outcome,
        api_response_ref, error_message, requested_by_id, requested_by_role, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      logId,
      val.normalized,
      excludeRetailerId || null,
      providerRes.providerName,
      providerRes.endpointHost || null,
      providerRes.httpStatus || null,
      providerRes.verificationStatus,
      providerRes.apiResponseRef || null,
      providerRes.errorMessage || null,
      actor.id,
      actor.role,
      ipKey,
      nowIso
    );

    const verifId = `gstv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const verifiedAt = providerRes.verificationStatus === 'VERIFIED' ? nowIso : null;
    db.prepare(
      `INSERT INTO gst_verifications (
        id, retailer_id, gstin, verification_status, legal_name, trade_name, principal_address,
        state_name, state_code, pincode, registration_status, taxpayer_type, provider_name,
        api_response_ref, raw_response_sanitized, verified_by_id, verified_by_name, verified_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      verifId,
      excludeRetailerId || null,
      val.normalized,
      providerRes.verificationStatus,
      providerRes.legalName || null,
      providerRes.tradeName || null,
      providerRes.principalAddress || null,
      providerRes.stateName || val.stateName || null,
      val.stateCode || null,
      providerRes.pincode || null,
      providerRes.registrationStatus || null,
      providerRes.taxpayerType || null,
      providerRes.providerName,
      providerRes.apiResponseRef || null,
      providerRes.sanitizedPayload ? JSON.stringify(providerRes.sanitizedPayload) : null,
      actor.id,
      actor.name,
      verifiedAt,
      nowIso
    );

    // If re-verifying an existing retailer, persist immediately on the Retailer record
    if (excludeRetailerId) {
      const targetRet = state.retailers.find((r) => r.id === excludeRetailerId);
      if (targetRet) {
        targetRet.gstNumber = val.normalized;
        targetRet.gstStateCode = val.stateCode;
        targetRet.gstStateName = providerRes.stateName || val.stateName;
        targetRet.gstVerificationStatus = providerRes.verificationStatus;
        targetRet.gstProviderName = providerRes.providerName;
        targetRet.gstApiResponseRef = providerRes.apiResponseRef;
        targetRet.gstVerifiedBy = actor.name;
        if (verifiedAt) targetRet.gstVerifiedAt = verifiedAt;
        if (providerRes.legalName) targetRet.gstLegalName = providerRes.legalName;
        if (providerRes.tradeName) targetRet.gstTradeName = providerRes.tradeName;
        if (providerRes.principalAddress) targetRet.gstPrincipalAddress = providerRes.principalAddress;
        if (providerRes.pincode) targetRet.gstPincode = providerRes.pincode;
        if (providerRes.registrationStatus) targetRet.gstRegistrationStatus = providerRes.registrationStatus;
        if (req.authUser) {
          pushAudit(
            state,
            req.authUser,
            'SHOP_KYC_UPDATE',
            `GSTIN Re-verified: ${targetRet.shopName}`,
            `GSTIN ${val.normalized} -> ${providerRes.verificationStatus} (Ref: ${providerRes.apiResponseRef || 'N/A'})`,
            { module: 'SHOPKEEPERS', relatedId: targetRet.id }
          );
        }
        saveState(state);
      }
    }

    const result: GstVerificationResult = {
      gstin: val.normalized,
      formatValid: true,
      checksumValid: true,
      duplicateFound: false,
      verificationStatus: providerRes.verificationStatus,
      legalName: providerRes.legalName,
      tradeName: providerRes.tradeName,
      principalAddress: providerRes.principalAddress,
      stateName: providerRes.stateName || val.stateName,
      stateCode: val.stateCode,
      pincode: providerRes.pincode,
      registrationStatus: providerRes.registrationStatus,
      taxpayerType: providerRes.taxpayerType,
      providerName: providerRes.providerName,
      apiResponseRef: providerRes.apiResponseRef,
      verifiedAt: verifiedAt || undefined,
      manualEntryRequired: providerRes.verificationStatus === 'API_UNAVAILABLE',
      message:
        providerRes.verificationStatus === 'VERIFIED'
          ? `GSTIN Verified via ${providerRes.providerName}. Registered business details auto-populated.`
          : providerRes.verificationStatus === 'CANCELLED'
          ? 'Warning: GSTIN registration status is CANCELLED.'
          : providerRes.verificationStatus === 'SUSPENDED'
          ? 'Warning: GSTIN registration status is SUSPENDED.'
          : providerRes.verificationStatus === 'API_UNAVAILABLE'
          ? providerRes.errorMessage ||
            'GST Verification API is currently unavailable. Please enter shop details manually (saved as Pending Verification).'
          : providerRes.errorMessage || 'GSTIN could not be verified.',
    };

    res.json(result);
  }

  app.post('/api/public/gstin-verify', (req: AuthedRequest, res: Response) => {
    void handleGstVerify(req, res, { isPublic: true });
  });

  app.post(
    '/api/gst/verify',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      void handleGstVerify(req, res, { isPublic: false });
    }
  );

  app.post(
    '/api/retailers/:id/gst-reverify',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const state = loadState();
      const ret = state.retailers.find((r) => r.id === req.params.id);
      if (!ret) {
        res.status(404).json({ error: 'Shop not found.' });
        return;
      }
      if (!req.body?.gstin && ret.gstNumber) {
        req.body = { ...(req.body || {}), gstin: ret.gstNumber };
      }
      void handleGstVerify(req, res, { retailerId: ret.id, isPublic: false });
    }
  );

  app.get(
    '/api/gst/logs',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit || 50)));
      const logs = db
        .prepare(`SELECT * FROM gst_api_logs ORDER BY created_at DESC LIMIT ?`)
        .all(limit);
      const verifications = db
        .prepare(`SELECT * FROM gst_verifications ORDER BY created_at DESC LIMIT ?`)
        .all(limit);
      res.json({
        providerConfigured: Boolean(process.env.GST_API_KEY && (process.env.GST_API_PROVIDER || process.env.GST_API_BASE_URL)),
        providerName: process.env.GST_API_PROVIDER || (process.env.GST_API_BASE_URL ? 'CUSTOM_HTTPS' : 'NOT_CONFIGURED'),
        logs,
        verifications,
      });
    }
  );

  // =========================================================================
  // MODULE 3: COMPLETE CHEQUE MANAGEMENT & CLEARING SYSTEM (BILLER & ADMIN)
  // =========================================================================
  app.get(
    '/api/cheques',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      syncEligibleFutureDatedCheques();

      const statusFilter = String(req.query.status || '').trim().toUpperCase();
      const retailerId = String(req.query.retailerId || '').trim();
      const chequeNumber = String(req.query.chequeNumber || '').trim().toLowerCase();
      const bankName = String(req.query.bankName || '').trim().toLowerCase();
      const receivedBy = String(req.query.receivedBy || '').trim().toLowerCase();
      const fromDate = String(req.query.fromDate || '').trim();
      const toDate = String(req.query.toDate || '').trim();
      const minAmount = req.query.minAmount !== undefined && req.query.minAmount !== '' ? Number(req.query.minAmount) : null;
      const maxAmount = req.query.maxAmount !== undefined && req.query.maxAmount !== '' ? Number(req.query.maxAmount) : null;
      const q = String(req.query.q || '').trim().toLowerCase();

      const rows = db
        .prepare(`SELECT * FROM cheque_entries ORDER BY created_at DESC`)
        .all() as Record<string, unknown>[];
      const all = rows.map(mapChequeRow);

      const summary = {
        totalCount: all.length,
        totalAmount: all.reduce((s, c) => s + c.chequeAmount, 0),
        futureDatedCount: all.filter((c) => c.status === 'FUTURE_DATED').length,
        futureDatedAmount: all.filter((c) => c.status === 'FUTURE_DATED').reduce((s, c) => s + c.chequeAmount, 0),
        readyToDepositCount: all.filter((c) => c.status === 'READY_TO_DEPOSIT' || c.status === 'RECEIVED').length,
        readyToDepositAmount: all
          .filter((c) => c.status === 'READY_TO_DEPOSIT' || c.status === 'RECEIVED')
          .reduce((s, c) => s + c.chequeAmount, 0),
        depositedCount: all.filter((c) => c.status === 'DEPOSITED').length,
        clearingPendingCount: all.filter((c) => c.status === 'CLEARING_PENDING').length,
        clearingPendingAmount: all
          .filter((c) => c.status === 'CLEARING_PENDING' || c.status === 'DEPOSITED')
          .reduce((s, c) => s + c.chequeAmount, 0),
        clearedCount: all.filter((c) => c.status === 'CLEARED').length,
        clearedAmount: all.filter((c) => c.status === 'CLEARED').reduce((s, c) => s + (c.clearedAmount ?? c.chequeAmount), 0),
        bouncedCount: all.filter((c) => c.status === 'BOUNCED').length,
        bouncedAmount: all.filter((c) => c.status === 'BOUNCED').reduce((s, c) => s + c.chequeAmount, 0),
        returnedCount: all.filter((c) => c.status === 'RETURNED').length,
        cancelledCount: all.filter((c) => c.status === 'CANCELLED').length,
      };

      const filtered = all.filter((c) => {
        if (statusFilter && statusFilter !== 'ALL' && c.status !== statusFilter) return false;
        if (retailerId && c.retailerId !== retailerId) return false;
        if (chequeNumber && !c.chequeNumber.toLowerCase().includes(chequeNumber)) return false;
        if (bankName && !c.bankName.toLowerCase().includes(bankName)) return false;
        if (receivedBy && !c.receivedByName.toLowerCase().includes(receivedBy) && c.receivedById !== receivedBy) return false;
        if (fromDate && c.chequeDate < fromDate) return false;
        if (toDate && c.chequeDate > toDate) return false;
        if (minAmount !== null && Number.isFinite(minAmount) && c.chequeAmount < minAmount) return false;
        if (maxAmount !== null && Number.isFinite(maxAmount) && c.chequeAmount > maxAmount) return false;
        if (q) {
          const hay = `${c.chequeEntryCode} ${c.receiptRef} ${c.partyName} ${c.shopCode || ''} ${c.chequeNumber} ${c.bankName} ${c.invoiceNumber || ''} ${c.clearingUtr || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const state = loadState();
      const busyReady = state.integrationSettings?.busyIntegrationMode === 'API_READY' && Boolean(state.integrationSettings?.busyApiEndpoint);

      res.json({
        cheques: filtered,
        summary,
        busyIntegrationStatus: busyReady ? 'API_CONFIGURED' : 'OPERATIONAL_RECORD_ONLY',
      });
    }
  );

  // Create Cheque Received Entry (Does NOT reduce outstanding or post cleared payment!)
  app.post(
    '/api/cheques',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const b = req.body || {};

      const retailerId = String(b.retailerId || '').trim();
      const retailer = state.retailers.find((r) => r.id === retailerId);
      if (!retailer) {
        res.status(400).json({ error: 'Please select a valid Party / Shop.' });
        return;
      }

      const chequeNumber = String(b.chequeNumber || '').trim();
      const chequeDate = String(b.chequeDate || '').trim();
      const chequeAmount = Number(b.chequeAmount || 0);
      const bankName = String(b.bankName || '').trim();
      const branchIfsc = b.branchIfsc ? String(b.branchIfsc).trim().toUpperCase() : undefined;
      const receivedDate = String(b.receivedDate || new Date().toISOString().slice(0, 10)).trim();
      const expectedDepositDate = String(b.expectedDepositDate || chequeDate).trim();
      const invoiceNumber = b.invoiceNumber ? String(b.invoiceNumber).trim() : undefined;
      const orderId = b.orderId ? String(b.orderId).trim() : undefined;
      const remarks = b.remarks ? String(b.remarks).trim().slice(0, 600) : undefined;
      const replacementForChequeId = b.replacementForChequeId ? String(b.replacementForChequeId).trim() : undefined;

      if (!chequeNumber || chequeNumber.length < 4) {
        res.status(400).json({ error: 'Valid Cheque Number (minimum 4 characters) is required.' });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(chequeDate)) {
        res.status(400).json({ error: 'Valid Cheque Date (YYYY-MM-DD) is required.' });
        return;
      }
      if (!Number.isFinite(chequeAmount) || chequeAmount <= 0) {
        res.status(400).json({ error: 'Cheque Amount must be greater than zero.' });
        return;
      }
      if (!bankName) {
        res.status(400).json({ error: 'Bank Name is required.' });
        return;
      }

      // Duplicate Cheque Number protection within same bank context (excluding cancelled)
      const duplicate = db
        .prepare(
          `SELECT id, cheque_entry_code, party_name, status FROM cheque_entries
           WHERE LOWER(cheque_number) = LOWER(?) AND LOWER(bank_name) = LOWER(?) AND status != 'CANCELLED'`
        )
        .get(chequeNumber, bankName) as { id: string; cheque_entry_code: string; party_name: string; status: string } | undefined;
      if (duplicate) {
        res.status(409).json({
          error: `Duplicate cheque number "${chequeNumber}" for ${bankName} already exists (${duplicate.cheque_entry_code} — ${duplicate.party_name}, status: ${duplicate.status}).`,
        });
        return;
      }

      const chequeImageUrl = validateAttachmentDataUrl(b.chequeImageUrl);
      if (b.chequeImageUrl && !chequeImageUrl) {
        res.status(400).json({ error: 'Cheque image must be PNG, JPG, WEBP or PDF under 5 MB.' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const initialStatus: ChequeStatus = chequeDate > today ? 'FUTURE_DATED' : 'READY_TO_DEPOSIT';
      const nowIso = new Date().toISOString();
      const seqCount = Number((db.prepare(`SELECT COUNT(*) AS c FROM cheque_entries`).get() as { c: number })?.c || 0) + 1;
      const yearPart = today.slice(0, 4);
      const id = `chq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const chequeEntryCode = `MI-CHQ-${yearPart}-${String(seqCount).padStart(4, '0')}`;
      const receiptRef = `CHQ-RCPT-${yearPart}-${String(seqCount).padStart(4, '0')}`;

      db.prepare(
        `INSERT INTO cheque_entries (
          id, cheque_entry_code, receipt_ref, retailer_id, party_name, shop_code,
          invoice_number, order_id, cheque_number, cheque_date, cheque_amount, bank_name, branch_ifsc,
          received_date, received_by_id, received_by_name, expected_deposit_date,
          cheque_image_url, remarks, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        chequeEntryCode,
        receiptRef,
        retailer.id,
        retailer.shopName,
        retailer.retailerCode || retailer.id,
        invoiceNumber || null,
        orderId || null,
        chequeNumber,
        chequeDate,
        chequeAmount,
        bankName,
        branchIfsc || null,
        receivedDate,
        actor.id,
        actor.name,
        expectedDepositDate,
        chequeImageUrl || null,
        remarks || null,
        initialStatus,
        nowIso,
        nowIso
      );

      recordChequeHistory({
        chequeId: id,
        previousStatus: 'NEW',
        newStatus: initialStatus,
        action: 'CHEQUE_RECEIVED',
        remarks: `Cheque #${chequeNumber} for ₹${chequeAmount.toLocaleString('en-IN')} (${bankName}) received. Cheque date: ${chequeDate}. Outstanding NOT reduced until bank clearing confirmed.`,
        metadata: { chequeEntryCode, receiptRef, invoiceNumber, replacementForChequeId },
        actor,
      });

      if (replacementForChequeId) {
        db.prepare(`UPDATE cheque_entries SET replacement_cheque_id = ?, updated_at = ? WHERE id = ?`).run(
          id,
          nowIso,
          replacementForChequeId
        );
        recordChequeHistory({
          chequeId: replacementForChequeId,
          previousStatus: 'BOUNCED',
          newStatus: 'BOUNCED',
          action: 'REPLACEMENT_RECORDED',
          remarks: `Replacement cheque ${chequeEntryCode} (#${chequeNumber}) recorded.`,
          metadata: { replacementChequeId: id, replacementCode: chequeEntryCode },
          actor,
        });
      }

      pushAudit(
        state,
        actor,
        'PAYMENT',
        `Cheque Received (${initialStatus}): ${chequeEntryCode}`,
        `${retailer.shopName} · Chq #${chequeNumber} · ₹${chequeAmount.toLocaleString('en-IN')} · Date ${chequeDate}`,
        { module: 'FINANCE', relatedId: id }
      );
      pushNotif(state, {
        title: `Cheque Entry Recorded: ${chequeEntryCode}`,
        message: `${retailer.shopName} submitted Cheque #${chequeNumber} (₹${chequeAmount.toLocaleString('en-IN')}, Date: ${chequeDate}) — Status: ${initialStatus}.`,
        hindiMessage: `${retailer.shopName} का चेक #${chequeNumber} (₹${chequeAmount.toLocaleString('en-IN')}, दिनांक ${chequeDate}) दर्ज हुआ — स्थिति: ${initialStatus}।`,
        type: 'PAYMENT',
        targetRole: 'ADMIN',
        relatedId: id,
      });
      saveState(state);

      const created = mapChequeRow(db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(id) as Record<string, unknown>);
      res.status(201).json({ cheque: created });
    }
  );

  // Get Cheque Detail + Complete Audit History + Party Cheque History
  app.get(
    '/api/cheques/:id/history',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      syncEligibleFutureDatedCheques();
      const row = db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Cheque entry not found.' });
        return;
      }
      const cheque = mapChequeRow(row);
      const historyRows = db
        .prepare(`SELECT * FROM cheque_status_history WHERE cheque_id = ? ORDER BY created_at DESC`)
        .all(cheque.id) as Record<string, unknown>[];
      const partyRows = db
        .prepare(`SELECT * FROM cheque_entries WHERE retailer_id = ? ORDER BY created_at DESC LIMIT 50`)
        .all(cheque.retailerId) as Record<string, unknown>[];
      res.json({
        cheque,
        history: historyRows.map((h) => ({
          id: String(h.id),
          chequeId: String(h.cheque_id),
          previousStatus: String(h.previous_status),
          newStatus: String(h.new_status),
          action: String(h.action),
          remarks: h.remarks ? String(h.remarks) : '',
          metadata: h.metadata_json ? JSON.parse(String(h.metadata_json)) : {},
          actorId: String(h.actor_id),
          actorName: String(h.actor_name),
          actorRole: String(h.actor_role),
          createdAt: String(h.created_at),
        })),
        partyHistory: partyRows.map(mapChequeRow),
      });
    }
  );

  // C. Submit Deposit / Claim Clearing Details -> CLEARING_PENDING (or DEPOSITED)
  app.post(
    '/api/cheques/:id/submit-clearing',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const row = db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Cheque entry not found.' });
        return;
      }
      const chq = mapChequeRow(row);
      if (['CLEARED', 'BOUNCED', 'CANCELLED', 'RETURNED'].includes(chq.status)) {
        res.status(400).json({ error: `Cannot submit clearing details for cheque in "${chq.status}" status.` });
        return;
      }
      const b = req.body || {};
      const depositDate = String(b.depositDate || new Date().toISOString().slice(0, 10)).trim();
      const depositBankRef = String(b.depositBankRef || '').trim();
      const remarks = String(b.remarks || '').trim().slice(0, 500);
      const nextStatus: ChequeStatus = b.markAsDepositedOnly ? 'DEPOSITED' : 'CLEARING_PENDING';

      if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate)) {
        res.status(400).json({ error: 'Valid Deposit Date (YYYY-MM-DD) is required.' });
        return;
      }
      if (!depositBankRef) {
        res.status(400).json({ error: 'Bank Deposit Reference / Acknowledgement Number is required.' });
        return;
      }
      const depositSlipUrl = validateAttachmentDataUrl(b.depositSlipUrl);
      if (b.depositSlipUrl && !depositSlipUrl) {
        res.status(400).json({ error: 'Deposit slip must be PNG, JPG, WEBP or PDF under 5 MB.' });
        return;
      }

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE cheque_entries
         SET status = ?, deposit_date = ?, deposit_bank_ref = ?, deposit_slip_url = COALESCE(?, deposit_slip_url),
             deposit_submitted_by_id = ?, deposit_submitted_by_name = ?, deposit_submitted_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextStatus,
        depositDate,
        depositBankRef,
        depositSlipUrl || null,
        actor.id,
        actor.name,
        nowIso,
        nowIso,
        chq.id
      );

      recordChequeHistory({
        chequeId: chq.id,
        previousStatus: chq.status,
        newStatus: nextStatus,
        action: 'DEPOSIT_CLEARING_SUBMITTED',
        remarks: remarks || `Deposited on ${depositDate}, Bank Ref: ${depositBankRef}. Awaiting bank clearing confirmation.`,
        metadata: { depositDate, depositBankRef, hasSlip: Boolean(depositSlipUrl) },
        actor,
      });

      const state = loadState();
      pushAudit(
        state,
        actor,
        'PAYMENT',
        `Cheque Deposit Submitted (${nextStatus}): ${chq.chequeEntryCode}`,
        `${chq.partyName} · Ref ${depositBankRef} · Deposit Date ${depositDate}`,
        { module: 'FINANCE', relatedId: chq.id }
      );
      pushNotif(state, {
        title: `Cheque Clearing Claim Submitted: ${chq.chequeEntryCode}`,
        message: `${actor.name} deposited Cheque #${chq.chequeNumber} (${chq.partyName}, ₹${chq.chequeAmount.toLocaleString('en-IN')}). Ref: ${depositBankRef}. Review & confirm bank clearing.`,
        hindiMessage: `${actor.name} ने चेक #${chq.chequeNumber} जमा विवरण सबमिट किया (Ref: ${depositBankRef}) — क्लीयरिंग पुष्टि लंबित।`,
        type: 'PAYMENT',
        targetRole: 'ADMIN',
        relatedId: chq.id,
      });
      saveState(state);

      const updated = mapChequeRow(db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(chq.id) as Record<string, unknown>);
      res.json({ cheque: updated });
    }
  );

  // Admin Review / Approve Deposit Submission (moves DEPOSITED -> CLEARING_PENDING or marks reviewed)
  app.post(
    '/api/cheques/:id/approve-submission',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const row = db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Cheque entry not found.' });
        return;
      }
      const chq = mapChequeRow(row);
      if (!['DEPOSITED', 'CLEARING_PENDING'].includes(chq.status)) {
        res.status(400).json({ error: 'Only Deposited or Clearing Pending submissions can be reviewed.' });
        return;
      }
      const remarks = String(req.body?.remarks || '').trim().slice(0, 400);
      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE cheque_entries
         SET status = 'CLEARING_PENDING', clearing_approved_by_id = ?, clearing_approved_by_name = ?,
             clearing_approved_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(actor.id, actor.name, nowIso, nowIso, chq.id);

      recordChequeHistory({
        chequeId: chq.id,
        previousStatus: chq.status,
        newStatus: 'CLEARING_PENDING',
        action: 'ADMIN_REVIEWED_DEPOSIT',
        remarks: remarks || 'Admin reviewed deposit submission; awaiting bank clearing confirmation.',
        actor,
      });
      const state = loadState();
      pushAudit(state, actor, 'PAYMENT', `Admin Approved Cheque Deposit: ${chq.chequeEntryCode}`, remarks || chq.depositBankRef || '', {
        module: 'FINANCE',
        relatedId: chq.id,
      });
      saveState(state);
      const updated = mapChequeRow(db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(chq.id) as Record<string, unknown>);
      res.json({ cheque: updated });
    }
  );

  // D. Mark Cheque CLEARED (ONLY after authorized confirmation -> posts payment & reduces party outstanding)
  app.post(
    '/api/cheques/:id/mark-cleared',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      if (actor.role === 'BILLER' && actor.billerPermissions?.verifyCollections === false) {
        res.status(403).json({ error: 'You do not have permission to confirm final bank cheque clearing.' });
        return;
      }
      const row = db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Cheque entry not found.' });
        return;
      }
      const chq = mapChequeRow(row);
      if (chq.status === 'CLEARED') {
        res.status(400).json({ error: 'This cheque is already confirmed Cleared.' });
        return;
      }
      if (!['DEPOSITED', 'CLEARING_PENDING'].includes(chq.status)) {
        res.status(400).json({
          error: `Cheque must be Deposited / Clearing Pending before confirming Cleared (current status: ${chq.status}).`,
        });
        return;
      }

      const b = req.body || {};
      const actualClearingDate = String(b.actualClearingDate || new Date().toISOString().slice(0, 10)).trim();
      const clearedAmount = Number(b.clearedAmount !== undefined ? b.clearedAmount : chq.chequeAmount);
      const clearingUtr = b.clearingUtr ? String(b.clearingUtr).trim() : undefined;
      const remarks = String(b.remarks || '').trim().slice(0, 500);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(actualClearingDate)) {
        res.status(400).json({ error: 'Valid Actual Clearing Date (YYYY-MM-DD) is required.' });
        return;
      }
      if (!Number.isFinite(clearedAmount) || clearedAmount <= 0) {
        res.status(400).json({ error: 'Cleared amount must be greater than zero.' });
        return;
      }
      const clearingProofUrl = validateAttachmentDataUrl(b.clearingProofUrl);
      if (b.clearingProofUrl && !clearingProofUrl) {
        res.status(400).json({ error: 'Confirmation proof must be PNG, JPG, WEBP or PDF under 5 MB.' });
        return;
      }

      const state = loadState();
      const retailer = state.retailers.find((r) => r.id === chq.retailerId);
      const nowIso = new Date().toISOString();

      // Post to party's verified payment/collection records ONLY NOW upon confirmed clearing
      const paymentId = `pay-chq-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const prevDue = Number(retailer?.currentDue || 0);
      const nextDue = Math.max(0, Number((prevDue - clearedAmount).toFixed(2)));
      if (retailer) {
        retailer.currentDue = nextDue;
      }

      const busyConfigured =
        state.integrationSettings?.busyIntegrationMode === 'API_READY' &&
        Boolean(state.integrationSettings?.busyApiEndpoint);
      const busySyncStatus: ChequeEntry['busySyncStatus'] = busyConfigured ? 'READY_FOR_BUSY_SYNC' : 'CONFIG_REQUIRED';

      const postedPayment: PaymentCollection = {
        id: paymentId,
        receiptNumber: chq.receiptRef,
        retailerId: chq.retailerId,
        retailerName: chq.partyName,
        village: retailer?.village || '',
        orderId: chq.orderId,
        amount: clearedAmount,
        mode: 'CHEQUE',
        collectedByRole: 'ADMIN',
        chequeNumber: chq.chequeNumber,
        chequeDate: chq.chequeDate,
        chequeBank: chq.bankName,
        upiTxnId: clearingUtr,
        chequeStatus: 'CLEARED',
        collectorId: chq.receivedById,
        collectorName: chq.receivedByName,
        notes: `Cleared Cheque ${chq.chequeEntryCode} (#${chq.chequeNumber}, Bank: ${chq.bankName}, Cleared: ${actualClearingDate}${clearingUtr ? `, Ref/UTR: ${clearingUtr}` : ''})${remarks ? ` · ${remarks}` : ''}`,
        status: 'VERIFIED',
        verifiedById: actor.id,
        verifiedByName: actor.name,
        verifiedAt: nowIso,
        timestamp: nowIso,
      };
      state.payments.unshift(postedPayment);

      db.prepare(
        `UPDATE cheque_entries
         SET status = 'CLEARED', actual_clearing_date = ?, cleared_amount = ?, clearing_utr = ?,
             clearing_proof_url = COALESCE(?, clearing_proof_url),
             cleared_verified_by_id = ?, cleared_verified_by_name = ?, cleared_verified_at = ?,
             posted_payment_id = ?, busy_sync_status = ?, party_alert_active = 0, updated_at = ?
         WHERE id = ?`
      ).run(
        actualClearingDate,
        clearedAmount,
        clearingUtr || null,
        clearingProofUrl || null,
        actor.id,
        actor.name,
        nowIso,
        paymentId,
        busySyncStatus,
        nowIso,
        chq.id
      );

      recordChequeHistory({
        chequeId: chq.id,
        previousStatus: chq.status,
        newStatus: 'CLEARED',
        action: 'CHEQUE_CLEARED_CONFIRMED',
        remarks: `Confirmed cleared ₹${clearedAmount.toLocaleString('en-IN')} on ${actualClearingDate}. Payment ${paymentId} posted; party due updated ₹${prevDue.toLocaleString('en-IN')} → ₹${nextDue.toLocaleString('en-IN')}.`,
        metadata: { actualClearingDate, clearedAmount, clearingUtr, paymentId, prevDue, nextDue, busySyncStatus },
        actor,
      });

      pushAudit(
        state,
        actor,
        'PAYMENT',
        `Cheque Cleared & Posted: ${chq.chequeEntryCode}`,
        `${chq.partyName} · Chq #${chq.chequeNumber} · ₹${clearedAmount.toLocaleString('en-IN')} · Due ₹${prevDue} → ₹${nextDue}`,
        { module: 'FINANCE', relatedId: chq.id }
      );
      pushNotif(state, {
        title: `Cheque Cleared: ${chq.chequeEntryCode}`,
        message: `Cheque #${chq.chequeNumber} (₹${clearedAmount.toLocaleString('en-IN')}) confirmed cleared and credited to your account.`,
        hindiMessage: `चेक #${chq.chequeNumber} (₹${clearedAmount.toLocaleString('en-IN')}) बैंक से क्लियर होकर आपके खाते में जमा हो गया है।`,
        type: 'PAYMENT',
        targetRole: 'RETAILER',
        targetRetailerId: chq.retailerId,
        relatedId: chq.id,
      });
      saveState(state);

      const updated = mapChequeRow(db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(chq.id) as Record<string, unknown>);
      res.json({ cheque: updated, postedPayment, retailerNewDue: nextDue, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // E. Mark Cheque BOUNCED (Preserves original record, restores/retains outstanding, alerts party)
  app.post(
    '/api/cheques/:id/mark-bounced',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const row = db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Cheque entry not found.' });
        return;
      }
      const chq = mapChequeRow(row);
      if (chq.status === 'CANCELLED') {
        res.status(400).json({ error: 'Cannot mark a cancelled cheque as bounced.' });
        return;
      }

      const b = req.body || {};
      const bounceDate = String(b.bounceDate || new Date().toISOString().slice(0, 10)).trim();
      const bounceReason = String(b.bounceReason || '').trim();
      const bounceBankCharges = Math.max(0, Number(b.bounceBankCharges || 0));
      const bounceRemarks = String(b.bounceRemarks || '').trim().slice(0, 500);
      const bounceFollowupDate = b.bounceFollowupDate ? String(b.bounceFollowupDate).trim() : undefined;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(bounceDate)) {
        res.status(400).json({ error: 'Valid Bounce Date (YYYY-MM-DD) is required.' });
        return;
      }
      if (!bounceReason) {
        res.status(400).json({ error: 'Bounce Reason is mandatory (e.g., Insufficient Funds, Signature Mismatch).' });
        return;
      }
      const bounceMemoUrl = validateAttachmentDataUrl(b.bounceMemoUrl);
      if (b.bounceMemoUrl && !bounceMemoUrl) {
        res.status(400).json({ error: 'Bank return memo must be PNG, JPG, WEBP or PDF under 5 MB.' });
        return;
      }

      const state = loadState();
      const retailer = state.retailers.find((r) => r.id === chq.retailerId);
      const nowIso = new Date().toISOString();
      const prevDue = Number(retailer?.currentDue || 0);
      let restoredAmount = 0;

      // If this cheque had somehow been posted as a verified payment earlier, reverse it and restore outstanding!
      if (chq.postedPaymentId) {
        const linkedPay = state.payments.find((p) => p.id === chq.postedPaymentId);
        if (linkedPay && linkedPay.status === 'VERIFIED') {
          linkedPay.status = 'REJECTED';
          linkedPay.chequeStatus = 'BOUNCED';
          linkedPay.notes = `${linkedPay.notes || ''} [REVERSED ON CHEQUE BOUNCE: ${bounceReason}]`.trim();
          restoredAmount = Number(linkedPay.amount || chq.clearedAmount || chq.chequeAmount);
        }
      }
      if (retailer) {
        retailer.currentDue = Number((prevDue + restoredAmount + bounceBankCharges).toFixed(2));
      }
      const nextDue = Number(retailer?.currentDue || 0);

      // Show persistent alert in party account (Shopkeeper notice + follow-up task)
      state.shopkeeperNotices.unshift({
        id: `not-chqb-${Date.now()}`,
        title: `Cheque Bounced Alert: #${chq.chequeNumber}`,
        message: `Cheque #${chq.chequeNumber} (${chq.bankName}, ₹${chq.chequeAmount.toLocaleString('en-IN')}) bounced on ${bounceDate}. Reason: ${bounceReason}.${bounceBankCharges > 0 ? ` Bank charges: ₹${bounceBankCharges}.` : ''} Please arrange replacement payment immediately.`,
        category: 'PAYMENT_REMINDER',
        retailerId: chq.retailerId,
        retailerName: chq.partyName,
        sentById: actor.id,
        sentByName: actor.name,
        sentByRole: actor.role,
        createdAt: nowIso,
      });

      if (bounceFollowupDate) {
        state.followUps.unshift({
          id: `fu-chq-${Date.now()}`,
          retailerId: chq.retailerId,
          retailerName: chq.partyName,
          contactPerson: retailer?.ownerName || chq.partyName,
          phone: retailer?.phone || '',
          village: retailer?.village || '',
          salesmanId: retailer?.assignedSalesmanId || actor.id,
          salesmanName: actor.name,
          followUpDate: bounceFollowupDate,
          followUpTime: '10:00',
          method: 'PHONE_CALL',
          reason: `Cheque Bounce Recovery: ${chq.chequeEntryCode} (#${chq.chequeNumber})`,
          notes: `Cheque Bounce Recovery: ${chq.chequeEntryCode} (#${chq.chequeNumber}, ₹${chq.chequeAmount.toLocaleString('en-IN')}) — ${bounceReason}`,
          priority: 'HIGH',
          status: 'PENDING',
          createdAt: nowIso,
        });
      }

      db.prepare(
        `UPDATE cheque_entries
         SET status = 'BOUNCED', bounce_date = ?, bounce_reason = ?, bounce_memo_url = COALESCE(?, bounce_memo_url),
             bounce_bank_charges = ?, bounce_reported_by_name = ?, bounce_verified_by_name = ?,
             bounce_remarks = ?, bounce_followup_date = ?, party_alert_active = 1, updated_at = ?
         WHERE id = ?`
      ).run(
        bounceDate,
        bounceReason,
        bounceMemoUrl || null,
        bounceBankCharges,
        actor.name,
        isAdminRole(actor.role) ? actor.name : null,
        bounceRemarks || null,
        bounceFollowupDate || null,
        nowIso,
        chq.id
      );

      recordChequeHistory({
        chequeId: chq.id,
        previousStatus: chq.status,
        newStatus: 'BOUNCED',
        action: 'CHEQUE_BOUNCED',
        remarks: `Bounced on ${bounceDate}: ${bounceReason}. Outstanding retained/restored: ₹${prevDue.toLocaleString('en-IN')} → ₹${nextDue.toLocaleString('en-IN')}.`,
        metadata: { bounceDate, bounceReason, bounceBankCharges, restoredAmount, prevDue, nextDue, bounceFollowupDate },
        actor,
      });

      pushAudit(
        state,
        actor,
        'PAYMENT',
        `Cheque Bounced: ${chq.chequeEntryCode}`,
        `${chq.partyName} · Chq #${chq.chequeNumber} · ₹${chq.chequeAmount.toLocaleString('en-IN')} · Reason: ${bounceReason} · Due: ₹${nextDue}`,
        { module: 'FINANCE', relatedId: chq.id }
      );
      pushNotif(state, {
        title: `CHEQUE BOUNCED: ${chq.partyName} (#${chq.chequeNumber})`,
        message: `₹${chq.chequeAmount.toLocaleString('en-IN')} cheque bounced (${bounceReason}). Party outstanding: ₹${nextDue.toLocaleString('en-IN')}.`,
        hindiMessage: `${chq.partyName} का चेक #${chq.chequeNumber} (₹${chq.chequeAmount.toLocaleString('en-IN')}) बाउंस हो गया (${bounceReason})।`,
        type: 'ALERT',
        targetRole: 'ADMIN',
        relatedId: chq.id,
      });
      saveState(state);

      const updated = mapChequeRow(db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(chq.id) as Record<string, unknown>);
      res.json({ cheque: updated, retailerNewDue: nextDue, restoredAmount, bootstrap: buildBootstrapForUser(state, actor) });
    }
  );

  // Mark Returned or Cancelled (Preserves record & audit log)
  app.post(
    '/api/cheques/:id/status',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const row = db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Cheque entry not found.' });
        return;
      }
      const chq = mapChequeRow(row);
      const nextStatus = String(req.body?.status || '').trim().toUpperCase() as ChequeStatus;
      const reason = String(req.body?.reason || '').trim().slice(0, 500);
      if (!['RETURNED', 'CANCELLED', 'READY_TO_DEPOSIT'].includes(nextStatus)) {
        res.status(400).json({ error: 'Allowed transitions on this endpoint: RETURNED, CANCELLED, READY_TO_DEPOSIT.' });
        return;
      }
      if (chq.status === 'CLEARED') {
        res.status(400).json({ error: 'Cannot cancel or return a confirmed Cleared cheque. Use bounce/reversal workflow if needed.' });
        return;
      }
      if ((nextStatus === 'CANCELLED' || nextStatus === 'RETURNED') && !reason) {
        res.status(400).json({ error: 'Reason is mandatory when marking a cheque Returned or Cancelled.' });
        return;
      }
      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE cheque_entries
         SET status = ?, cancelled_reason = ?, cancelled_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextStatus, reason || chq.cancelledReason || null, nextStatus === 'CANCELLED' ? nowIso : chq.cancelledAt || null, nowIso, chq.id);

      recordChequeHistory({
        chequeId: chq.id,
        previousStatus: chq.status,
        newStatus: nextStatus,
        action: `MARK_${nextStatus}`,
        remarks: reason || `Status updated to ${nextStatus}`,
        actor,
      });

      const state = loadState();
      pushAudit(state, actor, 'PAYMENT', `Cheque ${nextStatus}: ${chq.chequeEntryCode}`, reason || chq.partyName, {
        module: 'FINANCE',
        relatedId: chq.id,
      });
      saveState(state);

      const updated = mapChequeRow(db.prepare(`SELECT * FROM cheque_entries WHERE id = ?`).get(chq.id) as Record<string, unknown>);
      res.json({ cheque: updated });
    }
  );

  // =========================================================================
  // MODULE 4: EMPLOYEE LOCATION PERMISSIONS, DUTY SESSIONS, ENCRYPTED STORAGE & AUDIT
  // =========================================================================

  // Save/update employee's OS permission & consent disclosure state
  app.post(
    '/api/tracking/permission-state',
    requireAuth,
    requireRoles('SALESMAN', 'DELIVERY_BOY', 'ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const b = req.body || {};
      const platform = ['android', 'ios', 'web'].includes(String(b.platform || '').toLowerCase())
        ? String(b.platform).toLowerCase()
        : 'web';
      const allowedPermStatuses: LocationPermissionDisplayStatus[] = [
        'ALLOWED',
        'WHILE_USING',
        'BACKGROUND_ALLOWED',
        'DENIED',
        'GPS_OFF',
        'NOT_REQUESTED',
      ];
      const permissionStatus = allowedPermStatuses.includes(String(b.permissionStatus || '').toUpperCase() as LocationPermissionDisplayStatus)
        ? (String(b.permissionStatus).toUpperCase() as LocationPermissionDisplayStatus)
        : 'NOT_REQUESTED';
      const backgroundStatus = ['GRANTED', 'NOT_GRANTED', 'UNSUPPORTED_ON_WEB'].includes(String(b.backgroundStatus || '').toUpperCase())
        ? String(b.backgroundStatus).toUpperCase()
        : platform === 'web'
        ? 'UNSUPPORTED_ON_WEB'
        : 'NOT_GRANTED';
      const gpsEnabled = b.gpsEnabled !== undefined ? Boolean(b.gpsEnabled) : permissionStatus !== 'GPS_OFF';
      const consentGiven = Boolean(b.consentGiven);
      const lastError = b.lastError ? String(b.lastError).slice(0, 300) : null;
      const nowIso = new Date().toISOString();

      const existing = db
        .prepare(`SELECT consent_at, policy_disclosed_at FROM employee_location_permissions WHERE employee_id = ?`)
        .get(actor.id) as { consent_at?: string; policy_disclosed_at?: string } | undefined;

      db.prepare(
        `INSERT INTO employee_location_permissions (
          employee_id, platform, permission_status, background_status, gps_enabled,
          consent_given, consent_at, policy_disclosed_at, last_error, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(employee_id) DO UPDATE SET
          platform = excluded.platform,
          permission_status = excluded.permission_status,
          background_status = excluded.background_status,
          gps_enabled = excluded.gps_enabled,
          consent_given = excluded.consent_given,
          consent_at = COALESCE(employee_location_permissions.consent_at, excluded.consent_at),
          policy_disclosed_at = COALESCE(employee_location_permissions.policy_disclosed_at, excluded.policy_disclosed_at),
          last_error = excluded.last_error,
          updated_at = excluded.updated_at`
      ).run(
        actor.id,
        platform,
        permissionStatus,
        backgroundStatus,
        gpsEnabled ? 1 : 0,
        consentGiven ? 1 : 0,
        consentGiven ? existing?.consent_at || nowIso : null,
        existing?.policy_disclosed_at || nowIso,
        lastError,
        nowIso
      );

      // Sync consent flag to main user object if granted
      if (consentGiven) {
        const state = loadState();
        const u = state.users.find((x) => x.id === actor.id);
        if (u && !u.gpsConsentGiven) {
          u.gpsConsentGiven = true;
          u.gpsConsentAt = nowIso;
          saveState(state);
        }
      }

      emitRealtimeEvent?.('location', {
        targetRoles: ['ADMIN', 'BILLER'],
        userId: actor.id,
        permissionStatus,
        gpsEnabled,
        timestamp: nowIso,
      });

      res.json({
        success: true,
        permission: {
          employeeId: actor.id,
          platform,
          permissionStatus,
          backgroundStatus,
          gpsEnabled,
          consentGiven,
          lastError,
          updatedAt: nowIso,
        },
      });
    }
  );

  // Get own location permission state (for first-login onboarding check)
  app.get(
    '/api/tracking/permission-state',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const row = db
        .prepare(`SELECT * FROM employee_location_permissions WHERE employee_id = ?`)
        .get(actor.id) as Record<string, unknown> | undefined;
      res.json({
        permission: row
          ? {
              employeeId: String(row.employee_id),
              platform: String(row.platform),
              permissionStatus: String(row.permission_status),
              backgroundStatus: String(row.background_status),
              gpsEnabled: Boolean(row.gps_enabled),
              consentGiven: Boolean(row.consent_given),
              consentAt: row.consent_at ? String(row.consent_at) : undefined,
              policyDisclosedAt: row.policy_disclosed_at ? String(row.policy_disclosed_at) : undefined,
              lastError: row.last_error ? String(row.last_error) : undefined,
              updatedAt: String(row.updated_at),
            }
          : null,
      });
    }
  );

  // Start / End Duty Tracking Session (stores encrypted start/end coordinates + computes session distance)
  app.post(
    '/api/tracking/duty-session',
    requireAuth,
    requireRoles('SALESMAN', 'DELIVERY_BOY'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const user = state.users.find((u) => u.id === actor.id);
      if (!user) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      if (state.companySettings.deliverySettings?.liveTrackingEnabled === false) {
        res.status(403).json({ error: 'Live location tracking is disabled by Admin.' });
        return;
      }

      const action = String(req.body?.action || '').trim().toUpperCase();
      if (action !== 'START' && action !== 'END') {
        res.status(400).json({ error: 'action must be START or END.' });
        return;
      }

      const lat = req.body?.lat !== undefined ? Number(req.body.lat) : undefined;
      const lng = req.body?.lng !== undefined ? Number(req.body.lng) : undefined;
      const validCoords =
        lat !== undefined &&
        lng !== undefined &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180 &&
        !(lat === 0 && lng === 0);
      const accuracy = req.body?.accuracy !== undefined ? Number(req.body.accuracy) : undefined;
      const address = req.body?.address
        ? String(req.body.address).trim().slice(0, 240)
        : validCoords
        ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}`
        : undefined;
      const platform = String(req.body?.platform || 'web').slice(0, 30);
      const backgroundCapable = Boolean(req.body?.backgroundCapable);
      const consentGiven = req.body?.consentGiven !== undefined ? Boolean(req.body.consentGiven) : Boolean(user.gpsConsentGiven);
      const nowIso = new Date().toISOString();

      if (action === 'START') {
        if (!consentGiven) {
          res.status(400).json({ error: 'Explicit GPS tracking consent is required before starting duty.' });
          return;
        }
        // Close any stale open sessions for this employee
        db.prepare(`UPDATE duty_tracking_sessions SET status = 'ENDED', ended_at = ? WHERE employee_id = ? AND status = 'ACTIVE'`).run(
          nowIso,
          user.id
        );

        const sessionId = `dsess-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        db.prepare(
          `INSERT INTO duty_tracking_sessions (
            id, employee_id, employee_name, employee_role, started_at, status,
            start_lat_enc, start_lng_enc, start_accuracy, start_address, points_count, platform, background_capable
          ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          sessionId,
          user.id,
          user.name,
          user.role,
          nowIso,
          validCoords ? encryptCoord(lat!) : null,
          validCoords ? encryptCoord(lng!) : null,
          accuracy ?? null,
          address || null,
          validCoords ? 1 : 0,
          platform,
          backgroundCapable ? 1 : 0
        );

        user.gpsConsentGiven = true;
        if (!user.gpsConsentAt) user.gpsConsentAt = nowIso;
        user.dutyStatus = 'ON';
        user.dutyUpdatedAt = nowIso;

        if (validCoords) {
          const dateKey = nowIso.slice(0, 10);
          db.prepare(
            `INSERT INTO employee_location_updates_enc (
              id, session_id, employee_id, employee_role, date_key, lat_enc, lng_enc,
              accuracy, address, source, queued_offline, recorded_at, synced_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DUTY_START', 0, ?, ?)`
          ).run(
            `locenc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            sessionId,
            user.id,
            user.role,
            dateKey,
            encryptCoord(lat!),
            encryptCoord(lng!),
            accuracy ?? null,
            address || null,
            nowIso,
            nowIso
          );
          user.currentLocation = { lat: lat!, lng: lng!, accuracy, address: address || '', updatedAt: nowIso };
          insertEmployeeLocationRow({
            id: `loc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            userId: user.id,
            userName: user.name,
            employeeId: user.employeeId,
            role: user.role as 'SALESMAN' | 'DELIVERY_BOY',
            dutyStatus: 'ON',
            lat: lat!,
            lng: lng!,
            accuracy,
            address,
            timestamp: nowIso,
          });
        }

        recordEmployeeActivity(state, {
          employeeId: user.id,
          employeeCode: user.employeeId,
          employeeName: user.name,
          employeeRole: user.role as 'SALESMAN' | 'DELIVERY_BOY',
          activityType: 'DUTY_STARTED',
          lat: validCoords ? lat : user.currentLocation?.lat,
          lng: validCoords ? lng : user.currentLocation?.lng,
          address: address || user.currentLocation?.address,
          status: 'ON',
          remarks: `Duty tracking session started (${platform})`,
          timestamp: nowIso,
        });
        pushAudit(state, user, 'STAFF_UPDATE', `Duty Session Started: ${user.name}`, `Session ${sessionId} (${platform})`, {
          module: 'LIVE_TRACKING',
          relatedId: sessionId,
        });
        saveState(state);

        emitRealtimeEvent?.('location', { targetRoles: ['ADMIN', 'BILLER'], userId: user.id, dutyStatus: 'ON', timestamp: nowIso });
        res.status(201).json({
          success: true,
          sessionId,
          dutyStatus: 'ON',
          bootstrap: buildBootstrapForUser(state, user),
        });
        return;
      }

      // END duty session
      const activeSess = db
        .prepare(`SELECT * FROM duty_tracking_sessions WHERE employee_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1`)
        .get(user.id) as Record<string, unknown> | undefined;

      if (activeSess) {
        const sessId = String(activeSess.id);
        if (validCoords) {
          db.prepare(
            `INSERT INTO employee_location_updates_enc (
              id, session_id, employee_id, employee_role, date_key, lat_enc, lng_enc,
              accuracy, address, source, queued_offline, recorded_at, synced_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DUTY_END', 0, ?, ?)`
          ).run(
            `locenc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            sessId,
            user.id,
            user.role,
            nowIso.slice(0, 10),
            encryptCoord(lat!),
            encryptCoord(lng!),
            accuracy ?? null,
            address || null,
            nowIso,
            nowIso
          );
        }

        const pts = db
          .prepare(`SELECT lat_enc, lng_enc FROM employee_location_updates_enc WHERE session_id = ? ORDER BY recorded_at ASC`)
          .all(sessId) as Array<{ lat_enc: string; lng_enc: string }>;
        let distanceKm: number | null = null;
        if (pts.length >= 2) {
          let total = 0;
          for (let i = 1; i < pts.length; i++) {
            const aLat = decryptCoord(pts[i - 1].lat_enc);
            const aLng = decryptCoord(pts[i - 1].lng_enc);
            const bLat = decryptCoord(pts[i].lat_enc);
            const bLng = decryptCoord(pts[i].lng_enc);
            if (aLat !== undefined && aLng !== undefined && bLat !== undefined && bLng !== undefined) {
              const seg = haversineKm(aLat, aLng, bLat, bLng);
              if (seg < 150) total += seg; // filter GPS teleport spikes
            }
          }
          distanceKm = Number(total.toFixed(2));
        }

        db.prepare(
          `UPDATE duty_tracking_sessions
           SET status = 'ENDED', ended_at = ?, end_lat_enc = ?, end_lng_enc = ?, end_accuracy = ?,
               end_address = ?, points_count = ?, distance_km = ?
           WHERE id = ?`
        ).run(
          nowIso,
          validCoords ? encryptCoord(lat!) : null,
          validCoords ? encryptCoord(lng!) : null,
          accuracy ?? null,
          address || null,
          pts.length,
          distanceKm,
          sessId
        );
      }

      user.dutyStatus = 'OFF';
      user.dutyUpdatedAt = nowIso;
      recordEmployeeActivity(state, {
        employeeId: user.id,
        employeeCode: user.employeeId,
        employeeName: user.name,
        employeeRole: user.role as 'SALESMAN' | 'DELIVERY_BOY',
        activityType: 'DUTY_COMPLETED',
        lat: validCoords ? lat : user.currentLocation?.lat,
        lng: validCoords ? lng : user.currentLocation?.lng,
        address: address || user.currentLocation?.address,
        status: 'OFF',
        remarks: 'Duty ended — live location tracking stopped.',
        timestamp: nowIso,
      });
      pushAudit(state, user, 'STAFF_UPDATE', `Duty Session Ended: ${user.name}`, 'Live GPS tracking stopped', {
        module: 'LIVE_TRACKING',
        relatedId: user.id,
      });
      saveState(state);

      emitRealtimeEvent?.('location', { targetRoles: ['ADMIN', 'BILLER'], userId: user.id, dutyStatus: 'OFF', timestamp: nowIso });
      res.json({
        success: true,
        dutyStatus: 'OFF',
        bootstrap: buildBootstrapForUser(state, user),
      });
    }
  );

  // Batch upload encrypted location points (supports offline-queued sync when internet returns)
  app.post(
    '/api/tracking/ping-batch',
    requireAuth,
    requireRoles('SALESMAN', 'DELIVERY_BOY'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const state = loadState();
      const user = state.users.find((u) => u.id === actor.id);
      if (!user) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      if (state.companySettings.deliverySettings?.liveTrackingEnabled === false) {
        res.status(403).json({ error: 'Live tracking is disabled by Admin.' });
        return;
      }
      if (!user.gpsConsentGiven) {
        res.status(403).json({ error: 'GPS consent is required.' });
        return;
      }
      if (user.dutyStatus !== 'ON' && !req.body?.queuedOffline) {
        res.status(403).json({ error: 'Tracking is blocked while Duty is OFF.' });
        return;
      }

      const rawPoints = Array.isArray(req.body?.points) ? req.body.points.slice(0, 100) : [];
      if (rawPoints.length === 0) {
        res.status(400).json({ error: 'At least one location point is required.' });
        return;
      }

      const activeSess = db
        .prepare(`SELECT id FROM duty_tracking_sessions WHERE employee_id = ? ORDER BY started_at DESC LIMIT 1`)
        .get(user.id) as { id: string } | undefined;
      const nowIso = new Date().toISOString();
      let accepted = 0;
      let latestValid: { lat: number; lng: number; accuracy?: number; address?: string; recordedAt: string } | null = null;

      for (const p of rawPoints) {
        const lat = Number(p?.lat);
        const lng = Number(p?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
          continue;
        }
        const recordedAt = p?.timestamp && !Number.isNaN(Date.parse(String(p.timestamp)))
          ? new Date(String(p.timestamp)).toISOString()
          : nowIso;
        const accuracy = p?.accuracy !== undefined ? Number(p.accuracy) : undefined;
        const address = p?.address ? String(p.address).trim().slice(0, 240) : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        const queuedOffline = Boolean(p?.queuedOffline || req.body?.queuedOffline);

        db.prepare(
          `INSERT INTO employee_location_updates_enc (
            id, session_id, employee_id, employee_role, date_key, lat_enc, lng_enc,
            accuracy, address, source, queued_offline, recorded_at, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `locenc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          activeSess?.id || null,
          user.id,
          user.role,
          recordedAt.slice(0, 10),
          encryptCoord(lat),
          encryptCoord(lng),
          accuracy ?? null,
          address,
          queuedOffline ? 'OFFLINE_SYNC' : 'FOREGROUND',
          queuedOffline ? 1 : 0,
          recordedAt,
          nowIso
        );

        const pingObj = {
          id: `loc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          userId: user.id,
          userName: user.name,
          employeeId: user.employeeId,
          role: user.role as 'SALESMAN' | 'DELIVERY_BOY',
          dutyStatus: 'ON' as const,
          lat,
          lng,
          accuracy,
          address,
          timestamp: recordedAt,
        };
        state.employeeLocationPings = [pingObj, ...(state.employeeLocationPings || [])].slice(0, 2000);
        insertEmployeeLocationRow(pingObj);
        accepted += 1;

        if (!latestValid || Date.parse(recordedAt) >= Date.parse(latestValid.recordedAt)) {
          latestValid = { lat, lng, accuracy, address, recordedAt };
        }
      }

      if (latestValid && user.dutyStatus === 'ON') {
        user.currentLocation = {
          lat: latestValid.lat,
          lng: latestValid.lng,
          accuracy: latestValid.accuracy,
          address: latestValid.address || '',
          updatedAt: latestValid.recordedAt,
        };
      }
      if (activeSess && accepted > 0) {
        db.prepare(`UPDATE duty_tracking_sessions SET points_count = points_count + ? WHERE id = ?`).run(
          accepted,
          activeSess.id
        );
      }
      saveState(state);

      emitRealtimeEvent?.('location', {
        targetRoles: ['ADMIN', 'BILLER'],
        userId: user.id,
        accepted,
        timestamp: nowIso,
      });

      res.json({ success: true, accepted, syncedAt: nowIso });
    }
  );

  // Enhanced Live Tracking Feed with Permission Status, Freshness (LIVE vs STALE vs UNAVAILABLE) & Alerts
  app.get(
    '/api/tracking/live-v2',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const viewer = req.authUser!;
      const state = loadState();
      if (!canBillerViewTracking(state, viewer)) {
        res.status(403).json({ error: 'Live tracking view is not permitted for your account.' });
        return;
      }

      const baseLive = buildEmployeeLiveLocations(state);
      const permRows = db.prepare(`SELECT * FROM employee_location_permissions`).all() as Record<string, unknown>[];
      const permMap = new Map<string, Record<string, unknown>>();
      for (const pr of permRows) permMap.set(String(pr.employee_id), pr);

      const nowMs = Date.now();
      const STALE_THRESHOLD_MS = 10 * 60 * 1000; // 10 minutes — never claim stale coords as LIVE

      const enriched = baseLive.map((emp) => {
        const perm = permMap.get(emp.userId);
        const permStatus = (perm?.permission_status ? String(perm.permission_status) : emp.consentGiven ? 'WHILE_USING' : 'NOT_REQUESTED') as LocationPermissionDisplayStatus;
        const gpsEnabled = perm ? Boolean(perm.gps_enabled) : true;
        const lastUpdatedMs = emp.lastUpdatedAt ? Date.parse(emp.lastUpdatedAt) : NaN;
        const ageMinutes = Number.isFinite(lastUpdatedMs) ? Math.max(0, Math.round((nowMs - lastUpdatedMs) / 60000)) : null;

        let trackingHealth: 'LIVE' | 'STALE' | 'DUTY_OFF' | 'PERMISSION_DENIED' | 'GPS_OFF' | 'UNAVAILABLE' = 'UNAVAILABLE';
        if (permStatus === 'DENIED') trackingHealth = 'PERMISSION_DENIED';
        else if (permStatus === 'GPS_OFF' || !gpsEnabled) trackingHealth = 'GPS_OFF';
        else if (emp.dutyStatus !== 'ON') trackingHealth = 'DUTY_OFF';
        else if (typeof emp.lat === 'number' && typeof emp.lng === 'number' && Number.isFinite(lastUpdatedMs)) {
          trackingHealth = nowMs - lastUpdatedMs <= STALE_THRESHOLD_MS ? 'LIVE' : 'STALE';
        } else {
          trackingHealth = 'UNAVAILABLE';
        }

        const activeSession = db
          .prepare(`SELECT id, started_at, points_count, platform, background_capable FROM duty_tracking_sessions WHERE employee_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1`)
          .get(emp.userId) as Record<string, unknown> | undefined;

        return {
          ...emp,
          permissionStatus: permStatus,
          backgroundStatus: perm?.background_status ? String(perm.background_status) : 'UNSUPPORTED_ON_WEB',
          platform: perm?.platform ? String(perm.platform) : 'web',
          gpsEnabled,
          lastPermissionError: perm?.last_error ? String(perm.last_error) : undefined,
          trackingHealth,
          isStale: trackingHealth === 'STALE',
          ageMinutes,
          activeSessionId: activeSession?.id ? String(activeSession.id) : undefined,
          dutyStartedAt: activeSession?.started_at ? String(activeSession.started_at) : undefined,
          // Biller sees operational fields only; Admin sees full metadata
          canManageSettings: isAdminRole(viewer.role),
        };
      });

      const alerts = enriched
        .filter((e) => e.trackingHealth === 'PERMISSION_DENIED' || e.trackingHealth === 'GPS_OFF' || (e.dutyStatus === 'ON' && (e.trackingHealth === 'STALE' || e.trackingHealth === 'UNAVAILABLE')))
        .map((e) => ({
          employeeId: e.userId,
          employeeName: e.userName,
          role: e.role,
          alertType: e.trackingHealth,
          message:
            e.trackingHealth === 'PERMISSION_DENIED'
              ? 'Location permission denied on device'
              : e.trackingHealth === 'GPS_OFF'
              ? 'Device GPS is turned OFF'
              : e.trackingHealth === 'STALE'
              ? `Last GPS update is stale (${e.ageMinutes} min ago)`
              : 'On Duty but no live GPS fix received yet',
        }));

      res.json({
        employees: enriched,
        alerts,
        retentionDays: Number(state.companySettings.deliverySettings?.locationRetentionDays || 30),
        viewerCanManageSettings: isAdminRole(viewer.role),
        updatedAt: new Date().toISOString(),
      });
    }
  );

  // Encrypted Date-wise Route History + Duty Sessions + Visits/Deliveries + Distance + MANDATORY Access Audit Log
  app.get(
    '/api/tracking/history-v2/:userId',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedRequest, res: Response) => {
      const viewer = req.authUser!;
      const state = loadState();
      if (!canBillerViewTracking(state, viewer)) {
        res.status(403).json({ error: 'Location history access is not permitted for your account.' });
        return;
      }

      const targetId = String(req.params.userId || '').trim();
      const date = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
      const emp = state.users.find((u) => u.id === targetId);
      if (!emp) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }

      // Record mandatory access audit log (WHO viewed WHOSE location history and WHEN)
      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO location_access_audit_logs (
          id, viewer_id, viewer_name, viewer_role, target_employee_id, target_employee_name,
          action_type, date_filter, ip_address, viewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'VIEW_ROUTE_HISTORY', ?, ?, ?)`
      ).run(
        `locaud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        viewer.id,
        viewer.name,
        viewer.role,
        emp.id,
        emp.name,
        date,
        String(req.ip || 'unknown'),
        nowIso
      );

      // Decrypt AES-256-GCM encrypted location updates for that date + merge with legacy employeeLocationPings
      const encRows = db
        .prepare(
          `SELECT * FROM employee_location_updates_enc
           WHERE employee_id = ? AND date_key = ?
           ORDER BY recorded_at ASC`
        )
        .all(emp.id, date) as Record<string, unknown>[];

      const decryptedPoints = encRows
        .map((r) => {
          const lat = decryptCoord(String(r.lat_enc));
          const lng = decryptCoord(String(r.lng_enc));
          if (lat === undefined || lng === undefined) return null;
          return {
            id: String(r.id),
            lat,
            lng,
            accuracy: r.accuracy !== null && r.accuracy !== undefined ? Number(r.accuracy) : undefined,
            address: r.address ? String(r.address) : undefined,
            source: r.source ? String(r.source) : 'FOREGROUND',
            queuedOffline: Boolean(r.queued_offline),
            timestamp: String(r.recorded_at),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const legacyPings = (state.employeeLocationPings || [])
        .filter((p) => p.userId === emp.id && p.timestamp.slice(0, 10) === date)
        .map((p) => ({
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          accuracy: p.accuracy,
          address: p.address,
          source: 'LEGACY_PING',
          queuedOffline: false,
          timestamp: p.timestamp,
        }));

      // Deduplicate by timestamp+rounded coords
      const mergedMap = new Map<string, (typeof decryptedPoints)[number]>();
      for (const pt of [...legacyPings, ...decryptedPoints]) {
        const key = `${pt.timestamp.slice(0, 19)}:${pt.lat.toFixed(4)}:${pt.lng.toFixed(4)}`;
        if (!mergedMap.has(key)) mergedMap.set(key, pt);
      }
      const routePoints = Array.from(mergedMap.values()).sort(
        (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
      );

      // Compute distance travelled ONLY when >= 2 valid points exist
      let distanceKm: number | null = null;
      if (routePoints.length >= 2) {
        let sumKm = 0;
        for (let i = 1; i < routePoints.length; i++) {
          const seg = haversineKm(routePoints[i - 1].lat, routePoints[i - 1].lng, routePoints[i].lat, routePoints[i].lng);
          if (seg < 150) sumKm += seg;
        }
        distanceKm = Number(sumKm.toFixed(2));
      }

      const sessRows = db
        .prepare(
          `SELECT * FROM duty_tracking_sessions
           WHERE employee_id = ? AND substr(started_at, 1, 10) = ?
           ORDER BY started_at ASC`
        )
        .all(emp.id, date) as Record<string, unknown>[];
      const dutySessions = sessRows.map((s) => ({
        id: String(s.id),
        employeeId: String(s.employee_id),
        employeeName: String(s.employee_name),
        employeeRole: String(s.employee_role),
        startedAt: String(s.started_at),
        endedAt: s.ended_at ? String(s.ended_at) : undefined,
        status: String(s.status),
        startLat: decryptCoord(s.start_lat_enc as string | null),
        startLng: decryptCoord(s.start_lng_enc as string | null),
        startAccuracy: s.start_accuracy !== null ? Number(s.start_accuracy) : undefined,
        startAddress: s.start_address ? String(s.start_address) : undefined,
        endLat: decryptCoord(s.end_lat_enc as string | null),
        endLng: decryptCoord(s.end_lng_enc as string | null),
        endAccuracy: s.end_accuracy !== null ? Number(s.end_accuracy) : undefined,
        endAddress: s.end_address ? String(s.end_address) : undefined,
        pointsCount: Number(s.points_count || 0),
        distanceKm: s.distance_km !== null && s.distance_km !== undefined ? Number(s.distance_km) : null,
        platform: String(s.platform || 'web'),
        backgroundCapable: Boolean(s.background_capable),
      }));

      const shopVisits = state.shopVisits
        .filter((v) => v.salesmanId === emp.id && v.visitDate === date)
        .map((v) => ({
          id: v.id,
          retailerId: v.retailerId,
          shopName: v.retailerName,
          village: v.village,
          time: v.endTime || v.startTime,
          result: v.result,
          lat: v.gpsLocation?.lat,
          lng: v.gpsLocation?.lng,
        }));

      const deliveries = state.orders
        .filter(
          (o) =>
            o.deliveryBoyId === emp.id &&
            (o.deliveredAt || o.deliveryStartedAt || o.createdAt).slice(0, 10) === date
        )
        .map((o) => {
          const ret = state.retailers.find((r) => r.id === o.retailerId);
          return {
            orderId: o.id,
            orderNumber: o.orderNumber,
            shopName: o.retailerName,
            village: o.village,
            status: o.status,
            time: o.deliveredAt || o.deliveryStartedAt || o.createdAt,
            lat: ret?.lat,
            lng: ret?.lng,
          };
        });

      res.json({
        employee: {
          userId: emp.id,
          userName: emp.name,
          employeeId: emp.employeeId,
          role: emp.role,
          dutyStatus: emp.dutyStatus || 'OFF',
          consentGiven: Boolean(emp.gpsConsentGiven),
        },
        date,
        routePoints,
        distanceKm,
        distanceNote:
          routePoints.length < 2
            ? 'Insufficient location points to calculate distance travelled (minimum 2 GPS points required).'
            : `Calculated from ${routePoints.length} verified GPS points.`,
        dutySessions,
        shopVisits,
        deliveries,
        encryptedAtRest: true,
        canExportRouteReport: isAdminRole(viewer.role),
      });
    }
  );

  // Admin-only Location Access Audit Logs & Retention Policy
  app.get(
    '/api/tracking/access-logs',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit || 60)));
      const rows = db
        .prepare(`SELECT * FROM location_access_audit_logs ORDER BY viewed_at DESC LIMIT ?`)
        .all(limit) as Record<string, unknown>[];
      const state = loadState();
      res.json({
        logs: rows.map((r) => ({
          id: String(r.id),
          viewerId: String(r.viewer_id),
          viewerName: String(r.viewer_name),
          viewerRole: String(r.viewer_role),
          targetEmployeeId: String(r.target_employee_id),
          targetEmployeeName: String(r.target_employee_name),
          actionType: String(r.action_type),
          dateFilter: r.date_filter ? String(r.date_filter) : undefined,
          ipAddress: r.ip_address ? String(r.ip_address) : undefined,
          viewedAt: String(r.viewed_at),
        })),
        retentionDays: Number(state.companySettings.deliverySettings?.locationRetentionDays || 30),
      });
    }
  );

  app.post(
    '/api/tracking/retention-policy',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const retentionDays = Math.min(365, Math.max(7, Math.round(Number(req.body?.retentionDays || 30))));
      const pruneNow = Boolean(req.body?.pruneNow);
      const state = loadState();
      if (!state.companySettings.deliverySettings) {
        state.companySettings.deliverySettings = {
          otpEnabled: true,
          otpExpiryMinutes: 15,
          otpRetryLimit: 5,
          otpResendCooldownSeconds: 30,
          photoProofRule: 'OPTIONAL',
          signatureRule: 'OPTIONAL',
          receiverNameRule: 'OPTIONAL',
          gpsRule: 'OPTIONAL',
          partialDeliveryAllowed: true,
          rescheduleRequiresApproval: false,
          cashCollectionOnDeliveryAllowed: true,
          liveTrackingEnabled: true,
        };
      }
      state.companySettings.deliverySettings.locationRetentionDays = retentionDays;

      let prunedRows = 0;
      if (pruneNow) {
        const cutoffIso = new Date(Date.now() - retentionDays * 86400 * 1000).toISOString();
        const del = db.prepare(`DELETE FROM employee_location_updates_enc WHERE recorded_at < ?`).run(cutoffIso);
        prunedRows = Number(del.changes || 0);
      }

      pushAudit(
        state,
        actor,
        'SETTINGS_UPDATE',
        `Location Retention Policy Updated (${retentionDays} days)`,
        pruneNow ? `Pruned ${prunedRows} expired encrypted GPS rows` : 'Retention policy saved',
        { module: 'LIVE_TRACKING' }
      );
      saveState(state);
      res.json({ success: true, retentionDays, prunedRows });
    }
  );
}

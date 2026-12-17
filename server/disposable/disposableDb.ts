import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CUPS_PER_PACKET,
  type CartonDraftInput,
  type CartonNumberingConfig,
  type CartonRecord,
  type CartonSaleRecord,
  type CartonStatus,
  type CorrectionRequestRecord,
  type DataScope,
  type DisposableAuditLog,
  type DisposableRole,
  type DisposableUser,
  type EntryVerificationStatus,
  type LoosePacketRecord,
  type LoosePacketSaleRecord,
  type ProductionCartonEntryRecord,
  type ProductionReportRecord,
  type VerificationStatus,
  type WastageDraftInput,
  type WastageEntryRecord,
} from '../../src/disposable/types.ts';

export const SCHEMA_VERSION = 'v2_3cups_accountant_verification';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DISPOSABLE_DB_PATH = path.join(DATA_DIR, 'disposable_manufacturing.db');
export const DISPOSABLE_UPLOAD_DIR = path.join(DATA_DIR, 'disposable_uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(DISPOSABLE_UPLOAD_DIR, { recursive: true });

let _db: DatabaseSync | null = null;

export function getDisposableDb(): DatabaseSync {
  if (_db) return _db;
  const db = new DatabaseSync(DISPOSABLE_DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  _db = db;
  initOrMigrateSchema(db);
  seedDemoDataIfEmpty(db);
  return db;
}

export function hashDisposablePassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyDisposablePassword(password: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function todayIsoDate(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function currentIstTime(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(11, 19);
}

export function formatCartonNumber(
  cfg: {
    prefix: string;
    financialYear: string;
    separator: string;
    numberPadding: number;
  },
  seq: number
): string {
  const padded = String(seq).padStart(Math.max(1, cfg.numberPadding), '0');
  return `${cfg.prefix}-${cfg.financialYear}${cfg.separator}${padded}`;
}

function initOrMigrateSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS disposable_schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const verRow = db
    .prepare(`SELECT value FROM disposable_schema_meta WHERE key = 'schema_version'`)
    .get() as { value: string } | undefined;

  if (verRow?.value !== SCHEMA_VERSION) {
    // Cleanly upgrade from v1 (initial demo-only prototype) to v2 (3 cups/pkt + Accountant Verification Workflow)
    db.exec(`PRAGMA foreign_keys = OFF;`);
    const dropTables = [
      'production_correction_requests',
      'paper_wastage_entries',
      'loose_packet_sales',
      'loose_packet_inventory',
      'carton_sales',
      'carton_inventory',
      'production_carton_entries',
      'production_reports',
      'carton_sale_sequence',
      'production_report_sequence',
      'carton_numbering_config',
      'disposable_audit_logs',
      'disposable_sessions',
      'disposable_users',
    ];
    for (const t of dropTables) {
      db.exec(`DROP TABLE IF EXISTS ${t};`);
    }
    db.exec(`PRAGMA foreign_keys = ON;`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS disposable_users (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('MACHINE_OPERATOR', 'DISPOSABLE_ACCOUNTANT')),
      password_hash TEXT NOT NULL,
      mobile TEXT NOT NULL DEFAULT '',
      joining_date TEXT NOT NULL DEFAULT '',
      machine_shift TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT 'SYSTEM'
    );

    CREATE TABLE IF NOT EXISTS disposable_sessions (
      token TEXT PRIMARY KEY,
      user_pk TEXT NOT NULL REFERENCES disposable_users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('MACHINE_OPERATOR', 'DISPOSABLE_ACCOUNTANT')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_disp_sessions_user ON disposable_sessions(user_pk);

    CREATE TABLE IF NOT EXISTS carton_numbering_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      prefix TEXT NOT NULL DEFAULT 'MI-PC',
      financial_year TEXT NOT NULL DEFAULT '26-27',
      separator TEXT NOT NULL DEFAULT '/',
      starting_number INTEGER NOT NULL DEFAULT 1,
      next_running_number INTEGER NOT NULL DEFAULT 1,
      number_padding INTEGER NOT NULL DEFAULT 4,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL DEFAULT 'SYSTEM'
    );

    CREATE TABLE IF NOT EXISTS production_report_sequence (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      next_number INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS carton_sale_sequence (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      next_number INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS production_reports (
      id TEXT PRIMARY KEY,
      report_number TEXT NOT NULL UNIQUE,
      operator_user_id TEXT NOT NULL REFERENCES disposable_users(id),
      operator_code TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      production_date TEXT NOT NULL,
      submission_date TEXT,
      submission_time TEXT,
      machine_shift TEXT NOT NULL DEFAULT '',
      total_cups INTEGER NOT NULL DEFAULT 0,
      total_cartons INTEGER NOT NULL DEFAULT 0,
      packets_per_carton INTEGER NOT NULL DEFAULT 0,
      total_packed_packets INTEGER NOT NULL DEFAULT 0,
      total_packed_cups INTEGER NOT NULL DEFAULT 0,
      total_loose_packets INTEGER NOT NULL DEFAULT 0,
      total_loose_cups INTEGER NOT NULL DEFAULT 0,
      loose_packing_details TEXT NOT NULL DEFAULT '',
      loose_remarks TEXT NOT NULL DEFAULT '',
      production_remarks TEXT NOT NULL DEFAULT '',
      carton_packing_details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED')),
      verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
        CHECK (verification_status IN ('PENDING_VERIFICATION', 'PARTIALLY_VERIFIED', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUESTED')),
      verification_note TEXT NOT NULL DEFAULT '',
      verified_by_id TEXT,
      verified_by_name TEXT,
      verified_at TEXT,
      draft_payload_json TEXT,
      idempotency_key TEXT UNIQUE,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      submitted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_disp_reports_op ON production_reports(operator_user_id);
    CREATE INDEX IF NOT EXISTS idx_disp_reports_date ON production_reports(production_date);
    CREATE INDEX IF NOT EXISTS idx_disp_reports_ver ON production_reports(verification_status);

    -- Individual carton entries submitted by Operator with Temporary Entry Numbers.
    -- Cartons stay here in PENDING_VERIFICATION until Accountant approves and assigns permanent Carton Numbers.
    CREATE TABLE IF NOT EXISTS production_carton_entries (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES production_reports(id) ON DELETE CASCADE,
      report_number TEXT NOT NULL,
      operator_user_id TEXT NOT NULL REFERENCES disposable_users(id),
      operator_code TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      production_date TEXT NOT NULL,
      temp_entry_number TEXT NOT NULL,
      packets INTEGER NOT NULL CHECK (packets > 0),
      calculated_cups INTEGER NOT NULL CHECK (calculated_cups > 0),
      packing_date TEXT NOT NULL,
      packing_remarks TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
        CHECK (verification_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED', 'CORRECTION_REQUESTED')),
      assigned_carton_id TEXT,
      assigned_carton_number TEXT,
      verified_by_id TEXT,
      verified_by_name TEXT,
      verified_at TEXT,
      rejection_reason TEXT NOT NULL DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_disp_entries_report ON production_carton_entries(report_id);
    CREATE INDEX IF NOT EXISTS idx_disp_entries_status ON production_carton_entries(verification_status);

    -- Active Carton Stock Register: ONLY Accountant-verified cartons with permanent unique Carton Numbers exist here.
    CREATE TABLE IF NOT EXISTS carton_inventory (
      id TEXT PRIMARY KEY,
      carton_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
      entry_id TEXT UNIQUE REFERENCES production_carton_entries(id),
      temp_entry_number TEXT NOT NULL DEFAULT '',
      report_id TEXT NOT NULL REFERENCES production_reports(id) ON DELETE CASCADE,
      report_number TEXT NOT NULL,
      operator_user_id TEXT NOT NULL REFERENCES disposable_users(id),
      operator_code TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      production_date TEXT NOT NULL,
      packing_date TEXT NOT NULL,
      original_packets INTEGER NOT NULL CHECK (original_packets > 0),
      original_cups INTEGER NOT NULL CHECK (original_cups > 0),
      sold_packets INTEGER NOT NULL DEFAULT 0 CHECK (sold_packets >= 0),
      sold_cups INTEGER NOT NULL DEFAULT 0 CHECK (sold_cups >= 0),
      available_packets INTEGER NOT NULL CHECK (available_packets >= 0),
      available_cups INTEGER NOT NULL CHECK (available_cups >= 0),
      status TEXT NOT NULL CHECK (status IN ('IN_STOCK', 'PARTIALLY_SOLD', 'SOLD', 'DAMAGED', 'HOLD')),
      packing_remarks TEXT NOT NULL DEFAULT '',
      status_remarks TEXT NOT NULL DEFAULT '',
      last_sale_date TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_disp_cartons_status ON carton_inventory(status);
    CREATE INDEX IF NOT EXISTS idx_disp_cartons_date ON carton_inventory(production_date);
    CREATE INDEX IF NOT EXISTS idx_disp_cartons_op ON carton_inventory(operator_user_id);

    CREATE TABLE IF NOT EXISTS carton_sales (
      id TEXT PRIMARY KEY,
      sale_ref TEXT NOT NULL UNIQUE,
      idempotency_key TEXT UNIQUE,
      carton_id TEXT NOT NULL REFERENCES carton_inventory(id),
      carton_number TEXT NOT NULL,
      sale_date TEXT NOT NULL,
      sale_time TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT NOT NULL DEFAULT '',
      packets_sold INTEGER NOT NULL CHECK (packets_sold > 0),
      cups_sold INTEGER NOT NULL CHECK (cups_sold > 0),
      sale_quantity TEXT NOT NULL DEFAULT '',
      rate_per_packet REAL,
      sale_amount REAL,
      payment_status TEXT NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PENDING', 'PAID', 'PARTIAL', 'CREDIT')),
      remarks TEXT NOT NULL DEFAULT '',
      recorded_by_id TEXT NOT NULL REFERENCES disposable_users(id),
      recorded_by_name TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_disp_sales_carton ON carton_sales(carton_id);
    CREATE INDEX IF NOT EXISTS idx_disp_sales_date ON carton_sales(sale_date);

    CREATE TABLE IF NOT EXISTS loose_packet_inventory (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL UNIQUE REFERENCES production_reports(id) ON DELETE CASCADE,
      report_number TEXT NOT NULL,
      production_date TEXT NOT NULL,
      operator_user_id TEXT NOT NULL REFERENCES disposable_users(id),
      operator_code TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      total_loose_packets INTEGER NOT NULL CHECK (total_loose_packets > 0),
      total_loose_cups INTEGER NOT NULL CHECK (total_loose_cups > 0),
      sold_loose_packets INTEGER NOT NULL DEFAULT 0 CHECK (sold_loose_packets >= 0),
      sold_loose_cups INTEGER NOT NULL DEFAULT 0 CHECK (sold_loose_cups >= 0),
      remaining_loose_packets INTEGER NOT NULL CHECK (remaining_loose_packets >= 0),
      remaining_loose_cups INTEGER NOT NULL CHECK (remaining_loose_cups >= 0),
      packing_details TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      last_sale_date TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loose_packet_sales (
      id TEXT PRIMARY KEY,
      loose_id TEXT NOT NULL REFERENCES loose_packet_inventory(id),
      report_number TEXT NOT NULL,
      sale_date TEXT NOT NULL,
      sale_time TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT NOT NULL DEFAULT '',
      packets_sold INTEGER NOT NULL CHECK (packets_sold > 0),
      cups_sold INTEGER NOT NULL CHECK (cups_sold > 0),
      rate_per_packet REAL,
      sale_amount REAL,
      payment_status TEXT NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PENDING', 'PAID', 'PARTIAL', 'CREDIT')),
      remarks TEXT NOT NULL DEFAULT '',
      recorded_by_id TEXT NOT NULL REFERENCES disposable_users(id),
      recorded_by_name TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paper_wastage_entries (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES production_reports(id) ON DELETE CASCADE,
      report_number TEXT NOT NULL,
      production_date TEXT NOT NULL,
      operator_user_id TEXT NOT NULL REFERENCES disposable_users(id),
      operator_code TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      weight_value REAL NOT NULL DEFAULT 0,
      weight_unit TEXT NOT NULL DEFAULT 'KG' CHECK (weight_unit IN ('KG', 'GRAM')),
      weight_kg REAL NOT NULL DEFAULT 0,
      piece_count INTEGER NOT NULL DEFAULT 0,
      photo_filename TEXT,
      photo_original_name TEXT,
      remarks TEXT NOT NULL DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_disp_wastage_date ON paper_wastage_entries(production_date);
    CREATE INDEX IF NOT EXISTS idx_disp_wastage_op ON paper_wastage_entries(operator_user_id);

    CREATE TABLE IF NOT EXISTS production_correction_requests (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES production_reports(id) ON DELETE CASCADE,
      report_number TEXT NOT NULL,
      operator_user_id TEXT NOT NULL REFERENCES disposable_users(id),
      operator_code TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      reason TEXT NOT NULL,
      proposed_changes_json TEXT NOT NULL,
      original_snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      reviewed_by_id TEXT,
      reviewed_by_name TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS disposable_audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_ref TEXT NOT NULL,
      previous_value_json TEXT,
      new_value_json TEXT,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_disp_audit_created ON disposable_audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_disp_audit_entity ON disposable_audit_logs(entity_ref);
  `);

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO carton_numbering_config (id, prefix, financial_year, separator, starting_number, next_running_number, number_padding, updated_at, updated_by)
     VALUES (1, 'MI-PC', '26-27', '/', 1, 1, 4, ?, 'SYSTEM')`
  ).run(now);
  db.prepare(`INSERT OR IGNORE INTO production_report_sequence (id, next_number) VALUES (1, 1)`).run();
  db.prepare(`INSERT OR IGNORE INTO carton_sale_sequence (id, next_number) VALUES (1, 1)`).run();
  db.prepare(
    `INSERT OR REPLACE INTO disposable_schema_meta (key, value) VALUES ('schema_version', ?)`
  ).run(SCHEMA_VERSION);
}

export function writeAuditLog(
  db: DatabaseSync,
  entry: {
    action: string;
    actorUserId: string;
    actorName: string;
    actorRole: DisposableRole | 'SYSTEM';
    entityType: string;
    entityId: string;
    entityRef: string;
    previousValue?: Record<string, unknown> | null;
    newValue?: Record<string, unknown> | null;
    reason?: string;
    createdAt?: string;
  }
): void {
  db.prepare(
    `INSERT INTO disposable_audit_logs
      (id, action, actor_user_id, actor_name, actor_role, entity_type, entity_id, entity_ref, previous_value_json, new_value_json, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    entry.action,
    entry.actorUserId,
    entry.actorName,
    entry.actorRole,
    entry.entityType,
    entry.entityId,
    entry.entityRef,
    entry.previousValue ? JSON.stringify(entry.previousValue) : null,
    entry.newValue ? JSON.stringify(entry.newValue) : null,
    entry.reason || '',
    entry.createdAt || new Date().toISOString()
  );
}

export function getCartonNumberingConfig(db: DatabaseSync): CartonNumberingConfig {
  const row = db
    .prepare(`SELECT * FROM carton_numbering_config WHERE id = 1`)
    .get() as Record<string, unknown>;
  const cfg = {
    prefix: String(row.prefix),
    financialYear: String(row.financial_year),
    separator: String(row.separator),
    startingNumber: Number(row.starting_number),
    nextRunningNumber: Number(row.next_running_number),
    numberPadding: Number(row.number_padding),
    updatedAt: String(row.updated_at),
    updatedBy: String(row.updated_by),
  };
  return {
    ...cfg,
    previewNext: formatCartonNumber(cfg, cfg.nextRunningNumber),
  };
}

function allocateNextCartonNumberInTxn(db: DatabaseSync): string {
  const cfg = getCartonNumberingConfig(db);
  let seq = Math.max(cfg.nextRunningNumber, cfg.startingNumber);
  const checkStmt = db.prepare(`SELECT 1 FROM carton_inventory WHERE carton_number = ? COLLATE NOCASE`);
  let candidate = formatCartonNumber(cfg, seq);
  while (checkStmt.get(candidate)) {
    seq += 1;
    candidate = formatCartonNumber(cfg, seq);
  }
  db.prepare(
    `UPDATE carton_numbering_config SET next_running_number = ?, updated_at = ? WHERE id = 1`
  ).run(seq + 1, new Date().toISOString());
  return candidate;
}

function allocateNextReportNumberInTxn(db: DatabaseSync, financialYear: string): string {
  const row = db
    .prepare(`SELECT next_number FROM production_report_sequence WHERE id = 1`)
    .get() as { next_number: number };
  let next = Number(row.next_number || 1);
  const checkStmt = db.prepare(`SELECT 1 FROM production_reports WHERE report_number = ?`);
  let candidate = `DM-PR-${financialYear}/${String(next).padStart(4, '0')}`;
  while (checkStmt.get(candidate)) {
    next += 1;
    candidate = `DM-PR-${financialYear}/${String(next).padStart(4, '0')}`;
  }
  db.prepare(`UPDATE production_report_sequence SET next_number = ? WHERE id = 1`).run(next + 1);
  return candidate;
}

function allocateNextSaleRefInTxn(db: DatabaseSync, financialYear: string): string {
  const row = db
    .prepare(`SELECT next_number FROM carton_sale_sequence WHERE id = 1`)
    .get() as { next_number: number };
  let next = Number(row.next_number || 1);
  const checkStmt = db.prepare(`SELECT 1 FROM carton_sales WHERE sale_ref = ?`);
  let candidate = `DM-SL-${financialYear}/${String(next).padStart(4, '0')}`;
  while (checkStmt.get(candidate)) {
    next += 1;
    candidate = `DM-SL-${financialYear}/${String(next).padStart(4, '0')}`;
  }
  db.prepare(`UPDATE carton_sale_sequence SET next_number = ? WHERE id = 1`).run(next + 1);
  return candidate;
}

export function mapUserRow(row: Record<string, unknown>): DisposableUser {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    role: row.role as DisposableRole,
    mobile: String(row.mobile || ''),
    joiningDate: String(row.joining_date || ''),
    machineShift: String(row.machine_shift || ''),
    isActive: Number(row.is_active) === 1,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCartonEntryRow(row: Record<string, unknown>): ProductionCartonEntryRecord {
  const packets = Number(row.packets);
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    reportNumber: String(row.report_number),
    operatorUserId: String(row.operator_user_id),
    operatorCode: String(row.operator_code),
    operatorName: String(row.operator_name),
    productionDate: String(row.production_date),
    tempEntryNumber: String(row.temp_entry_number),
    packets,
    calculatedCups: Number(row.calculated_cups ?? packets * CUPS_PER_PACKET),
    packingDate: String(row.packing_date),
    packingRemarks: String(row.packing_remarks || ''),
    verificationStatus: row.verification_status as EntryVerificationStatus,
    assignedCartonId: row.assigned_carton_id ? String(row.assigned_carton_id) : null,
    assignedCartonNumber: row.assigned_carton_number ? String(row.assigned_carton_number) : null,
    verifiedById: row.verified_by_id ? String(row.verified_by_id) : null,
    verifiedByName: row.verified_by_name ? String(row.verified_by_name) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    rejectionReason: String(row.rejection_reason || ''),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCartonRow(row: Record<string, unknown>): CartonRecord {
  const origPkts = Number(row.original_packets);
  const soldPkts = Number(row.sold_packets);
  const availPkts = Number(row.available_packets);
  return {
    id: String(row.id),
    cartonNumber: String(row.carton_number),
    entryId: row.entry_id ? String(row.entry_id) : null,
    tempEntryNumber: String(row.temp_entry_number || ''),
    reportId: String(row.report_id),
    reportNumber: String(row.report_number),
    operatorUserId: String(row.operator_user_id),
    operatorCode: String(row.operator_code),
    operatorName: String(row.operator_name),
    productionDate: String(row.production_date),
    packingDate: String(row.packing_date),
    originalPackets: origPkts,
    originalCups: Number(row.original_cups ?? origPkts * CUPS_PER_PACKET),
    soldPackets: soldPkts,
    soldCups: Number(row.sold_cups ?? soldPkts * CUPS_PER_PACKET),
    availablePackets: availPkts,
    availableCups: Number(row.available_cups ?? availPkts * CUPS_PER_PACKET),
    status: row.status as CartonStatus,
    packingRemarks: String(row.packing_remarks || ''),
    statusRemarks: String(row.status_remarks || ''),
    lastSaleDate: row.last_sale_date ? String(row.last_sale_date) : null,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSaleRow(row: Record<string, unknown>): CartonSaleRecord {
  const pkts = Number(row.packets_sold);
  return {
    id: String(row.id),
    saleRef: String(row.sale_ref),
    cartonId: String(row.carton_id),
    cartonNumber: String(row.carton_number),
    saleDate: String(row.sale_date),
    saleTime: String(row.sale_time),
    customerName: String(row.customer_name),
    customerMobile: String(row.customer_mobile || ''),
    packetsSold: pkts,
    cupsSold: Number(row.cups_sold ?? pkts * CUPS_PER_PACKET),
    saleQuantity: String(row.sale_quantity || ''),
    ratePerPacket: row.rate_per_packet !== null && row.rate_per_packet !== undefined ? Number(row.rate_per_packet) : null,
    saleAmount: row.sale_amount !== null && row.sale_amount !== undefined ? Number(row.sale_amount) : null,
    paymentStatus: (row.payment_status as CartonSaleRecord['paymentStatus']) || 'PAID',
    remarks: String(row.remarks || ''),
    recordedById: String(row.recorded_by_id),
    recordedByName: String(row.recorded_by_name),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

export function mapLooseRow(row: Record<string, unknown>): LoosePacketRecord {
  const tot = Number(row.total_loose_packets);
  const sold = Number(row.sold_loose_packets);
  const rem = Number(row.remaining_loose_packets);
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    reportNumber: String(row.report_number),
    productionDate: String(row.production_date),
    operatorUserId: String(row.operator_user_id),
    operatorCode: String(row.operator_code),
    operatorName: String(row.operator_name),
    totalLoosePackets: tot,
    totalLooseCups: Number(row.total_loose_cups ?? tot * CUPS_PER_PACKET),
    soldLoosePackets: sold,
    soldLooseCups: Number(row.sold_loose_cups ?? sold * CUPS_PER_PACKET),
    remainingLoosePackets: rem,
    remainingLooseCups: Number(row.remaining_loose_cups ?? rem * CUPS_PER_PACKET),
    packingDetails: String(row.packing_details || ''),
    remarks: String(row.remarks || ''),
    lastSaleDate: row.last_sale_date ? String(row.last_sale_date) : null,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLooseSaleRow(row: Record<string, unknown>): LoosePacketSaleRecord {
  const pkts = Number(row.packets_sold);
  return {
    id: String(row.id),
    looseId: String(row.loose_id),
    reportNumber: String(row.report_number),
    saleDate: String(row.sale_date),
    saleTime: String(row.sale_time),
    customerName: String(row.customer_name),
    customerMobile: String(row.customer_mobile || ''),
    packetsSold: pkts,
    cupsSold: Number(row.cups_sold ?? pkts * CUPS_PER_PACKET),
    ratePerPacket: row.rate_per_packet !== null && row.rate_per_packet !== undefined ? Number(row.rate_per_packet) : null,
    saleAmount: row.sale_amount !== null && row.sale_amount !== undefined ? Number(row.sale_amount) : null,
    paymentStatus: (row.payment_status as LoosePacketSaleRecord['paymentStatus']) || 'PAID',
    remarks: String(row.remarks || ''),
    recordedById: String(row.recorded_by_id),
    recordedByName: String(row.recorded_by_name),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

export function mapWastageRow(row: Record<string, unknown>): WastageEntryRecord {
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    reportNumber: String(row.report_number),
    productionDate: String(row.production_date),
    operatorUserId: String(row.operator_user_id),
    operatorCode: String(row.operator_code),
    operatorName: String(row.operator_name),
    weightValue: Number(row.weight_value),
    weightUnit: (row.weight_unit as 'KG' | 'GRAM') || 'KG',
    weightKg: Number(row.weight_kg),
    pieceCount: Number(row.piece_count),
    photoFilename: row.photo_filename ? String(row.photo_filename) : null,
    photoOriginalName: row.photo_original_name ? String(row.photo_original_name) : null,
    remarks: String(row.remarks || ''),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

export function mapCorrectionRow(row: Record<string, unknown>): CorrectionRequestRecord {
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    reportNumber: String(row.report_number),
    operatorUserId: String(row.operator_user_id),
    operatorCode: String(row.operator_code),
    operatorName: String(row.operator_name),
    reason: String(row.reason),
    proposedChanges: JSON.parse(String(row.proposed_changes_json || '{}')),
    originalSnapshot: JSON.parse(String(row.original_snapshot_json || '{}')),
    status: row.status as CorrectionRequestRecord['status'],
    reviewedById: row.reviewed_by_id ? String(row.reviewed_by_id) : null,
    reviewedByName: row.reviewed_by_name ? String(row.reviewed_by_name) : null,
    reviewNote: String(row.review_note || ''),
    createdAt: String(row.created_at),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
  };
}

export function mapReportRow(row: Record<string, unknown>): ProductionReportRecord {
  const packedPkts = Number(row.total_packed_packets || 0);
  const loosePkts = Number(row.total_loose_packets || 0);
  return {
    id: String(row.id),
    reportNumber: String(row.report_number),
    operatorUserId: String(row.operator_user_id),
    operatorCode: String(row.operator_code),
    operatorName: String(row.operator_name),
    productionDate: String(row.production_date),
    submissionDate: row.submission_date ? String(row.submission_date) : null,
    submissionTime: row.submission_time ? String(row.submission_time) : null,
    machineShift: String(row.machine_shift || ''),
    totalCups: Number(row.total_cups || 0),
    totalCartons: Number(row.total_cartons || 0),
    packetsPerCarton: Number(row.packets_per_carton || 0),
    totalPackedPackets: packedPkts,
    totalPackedCups: Number(row.total_packed_cups ?? packedPkts * CUPS_PER_PACKET),
    totalLoosePackets: loosePkts,
    totalLooseCups: Number(row.total_loose_cups ?? loosePkts * CUPS_PER_PACKET),
    loosePackingDetails: String(row.loose_packing_details || ''),
    looseRemarks: String(row.loose_remarks || ''),
    productionRemarks: String(row.production_remarks || ''),
    cartonPackingDetails: String(row.carton_packing_details || ''),
    status: row.status as 'DRAFT' | 'SUBMITTED',
    verificationStatus: (row.verification_status as VerificationStatus) || 'PENDING_VERIFICATION',
    verificationNote: String(row.verification_note || ''),
    verifiedByName: row.verified_by_name ? String(row.verified_by_name) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    draftPayload: row.draft_payload_json ? JSON.parse(String(row.draft_payload_json)) : null,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
  };
}

export function mapAuditRow(row: Record<string, unknown>): DisposableAuditLog {
  return {
    id: String(row.id),
    action: String(row.action),
    actorUserId: String(row.actor_user_id),
    actorName: String(row.actor_name),
    actorRole: row.actor_role as DisposableRole | 'SYSTEM',
    entityType: String(row.entity_type),
    entityId: String(row.entity_id),
    entityRef: String(row.entity_ref),
    previousValue: row.previous_value_json ? JSON.parse(String(row.previous_value_json)) : null,
    newValue: row.new_value_json ? JSON.parse(String(row.new_value_json)) : null,
    reason: String(row.reason || ''),
    createdAt: String(row.created_at),
  };
}

export function scopeFilterSql(scope: DataScope, alias = ''): string {
  const col = alias ? `${alias}.is_demo` : 'is_demo';
  if (scope === 'REAL') return ` AND ${col} = 0`;
  if (scope === 'DEMO') return ` AND ${col} = 1`;
  return '';
}

export interface SubmitProductionPayload {
  draftId?: string;
  idempotencyKey?: string;
  productionDate: string;
  machineShift?: string;
  totalCups?: number;
  cartonPackingDetails?: string;
  productionRemarks?: string;
  totalLoosePackets: number;
  loosePackingDetails?: string;
  looseRemarks?: string;
  cartons: CartonDraftInput[];
  wastages: WastageDraftInput[];
  isDemo?: boolean;
}

/**
 * Operator submits daily production report.
 * RULE: Operator NEVER generates or assigns permanent Carton Numbers.
 * Every carton is stored as a temporary entry in `production_carton_entries` with status PENDING_VERIFICATION
 * and does NOT enter `carton_inventory` (Available Stock) until verified by Disposable Accountant.
 */
export function submitProductionReportAtomic(
  db: DatabaseSync,
  actor: DisposableUser,
  payload: SubmitProductionPayload
): ProductionReportRecord {
  const nowIso = new Date().toISOString();
  const subDate = todayIsoDate();
  const subTime = currentIstTime();

  const cartons = (payload.cartons || []).filter((c) => Number(c.packets) > 0);
  const wastages = (payload.wastages || []).filter(
    (w) => Number(w.weightValue) > 0 || Number(w.pieceCount) > 0 || Boolean(w.photoFilename)
  );
  const totalLoosePackets = Math.max(0, Math.floor(Number(payload.totalLoosePackets || 0)));
  const totalLooseCups = totalLoosePackets * CUPS_PER_PACKET;
  const totalPackedPackets = cartons.reduce((acc, c) => acc + Math.floor(Number(c.packets)), 0);
  const totalPackedCups = totalPackedPackets * CUPS_PER_PACKET;
  const computedTotalCups = totalPackedCups + totalLooseCups;
  const totalCups =
    payload.totalCups !== undefined && Number(payload.totalCups) > 0
      ? Math.floor(Number(payload.totalCups))
      : computedTotalCups;

  if (cartons.length === 0 && totalLoosePackets === 0 && wastages.length === 0 && totalCups === 0) {
    throw new Error('Please enter production details, cartons, loose packets, or wastage before submitting.');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    if (payload.idempotencyKey) {
      const dup = db
        .prepare(`SELECT report_number FROM production_reports WHERE idempotency_key = ?`)
        .get(payload.idempotencyKey) as { report_number: string } | undefined;
      if (dup) {
        const err = new Error(
          `Duplicate submission blocked. Report ${dup.report_number} was already submitted.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }
    }

    const cfg = getCartonNumberingConfig(db);
    let reportId: string = crypto.randomUUID();
    const reportNumber = allocateNextReportNumberInTxn(db, cfg.financialYear);

    const totalCartons = cartons.length;
    const isDemoFlag = payload.isDemo ? 1 : 0;
    const initialVerStatus: VerificationStatus = totalCartons > 0 ? 'PENDING_VERIFICATION' : 'VERIFIED';

    if (payload.draftId) {
      const existingDraft = db
        .prepare(`SELECT id, status, operator_user_id FROM production_reports WHERE id = ?`)
        .get(payload.draftId) as { id: string; status: string; operator_user_id: string } | undefined;
      if (!existingDraft) {
        throw new Error('Draft report not found.');
      }
      if (existingDraft.operator_user_id !== actor.id) {
        const err = new Error('Forbidden: You cannot submit another operator draft.') as Error & {
          statusCode?: number;
        };
        err.statusCode = 403;
        throw err;
      }
      if (existingDraft.status === 'SUBMITTED') {
        const err = new Error('This production report has already been submitted.') as Error & {
          statusCode?: number;
        };
        err.statusCode = 409;
        throw err;
      }
      reportId = existingDraft.id;
      db.prepare(
        `UPDATE production_reports
         SET report_number = ?, production_date = ?, submission_date = ?, submission_time = ?,
             machine_shift = ?, total_cups = ?, total_cartons = ?, packets_per_carton = 0,
             total_packed_packets = ?, total_packed_cups = ?, total_loose_packets = ?, total_loose_cups = ?,
             loose_packing_details = ?, loose_remarks = ?, production_remarks = ?, carton_packing_details = ?,
             status = 'SUBMITTED', verification_status = ?, draft_payload_json = NULL, idempotency_key = ?,
             is_demo = ?, updated_at = ?, submitted_at = ?
         WHERE id = ?`
      ).run(
        reportNumber,
        payload.productionDate || subDate,
        subDate,
        subTime,
        payload.machineShift || actor.machineShift || '',
        totalCups,
        totalCartons,
        totalPackedPackets,
        totalPackedCups,
        totalLoosePackets,
        totalLooseCups,
        payload.loosePackingDetails || '',
        payload.looseRemarks || '',
        payload.productionRemarks || '',
        payload.cartonPackingDetails || '',
        initialVerStatus,
        payload.idempotencyKey || null,
        isDemoFlag,
        nowIso,
        nowIso,
        reportId
      );
    } else {
      db.prepare(
        `INSERT INTO production_reports (
          id, report_number, operator_user_id, operator_code, operator_name,
          production_date, submission_date, submission_time, machine_shift,
          total_cups, total_cartons, packets_per_carton, total_packed_packets, total_packed_cups,
          total_loose_packets, total_loose_cups, loose_packing_details, loose_remarks,
          production_remarks, carton_packing_details, status, verification_status,
          verification_note, draft_payload_json, idempotency_key, is_demo, created_at, updated_at, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, '', NULL, ?, ?, ?, ?, ?)`
      ).run(
        reportId,
        reportNumber,
        actor.id,
        actor.userId,
        actor.name,
        payload.productionDate || subDate,
        subDate,
        subTime,
        payload.machineShift || actor.machineShift || '',
        totalCups,
        totalCartons,
        totalPackedPackets,
        totalPackedCups,
        totalLoosePackets,
        totalLooseCups,
        payload.loosePackingDetails || '',
        payload.looseRemarks || '',
        payload.productionRemarks || '',
        payload.cartonPackingDetails || '',
        initialVerStatus,
        payload.idempotencyKey || null,
        isDemoFlag,
        nowIso,
        nowIso,
        nowIso
      );
    }

    // Create temporary carton entries awaiting Accountant verification (NOT in carton_inventory yet!)
    const createdEntries: ProductionCartonEntryRecord[] = [];
    const insertEntryStmt = db.prepare(
      `INSERT INTO production_carton_entries (
        id, report_id, report_number, operator_user_id, operator_code, operator_name,
        production_date, temp_entry_number, packets, calculated_cups, packing_date,
        packing_remarks, verification_status, assigned_carton_id, assigned_carton_number,
        verified_by_id, verified_by_name, verified_at, rejection_reason, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', NULL, NULL, NULL, NULL, NULL, '', ?, ?, ?)`
    );

    for (let i = 0; i < cartons.length; i += 1) {
      const c = cartons[i];
      const entryId = crypto.randomUUID();
      const pkts = Math.floor(Number(c.packets));
      const calcCups = pkts * CUPS_PER_PACKET;
      const tempNum = (c.tempEntryNumber || '').trim() || `TMP-${String(i + 1).padStart(2, '0')}`;
      const packDate = c.packingDate || payload.productionDate || subDate;
      insertEntryStmt.run(
        entryId,
        reportId,
        reportNumber,
        actor.id,
        actor.userId,
        actor.name,
        payload.productionDate || subDate,
        tempNum,
        pkts,
        calcCups,
        packDate,
        c.packingRemarks || '',
        isDemoFlag,
        nowIso,
        nowIso
      );
      const eRow = db
        .prepare(`SELECT * FROM production_carton_entries WHERE id = ?`)
        .get(entryId) as Record<string, unknown>;
      createdEntries.push(mapCartonEntryRow(eRow));
    }

    // Loose packets stored separately with calculated cups (loosePackets * 3)
    let looseRecord: LoosePacketRecord | null = null;
    if (totalLoosePackets > 0) {
      const looseId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO loose_packet_inventory (
          id, report_id, report_number, production_date, operator_user_id, operator_code, operator_name,
          total_loose_packets, total_loose_cups, sold_loose_packets, sold_loose_cups,
          remaining_loose_packets, remaining_loose_cups, packing_details, remarks,
          last_sale_date, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, NULL, ?, ?, ?)`
      ).run(
        looseId,
        reportId,
        reportNumber,
        payload.productionDate || subDate,
        actor.id,
        actor.userId,
        actor.name,
        totalLoosePackets,
        totalLooseCups,
        totalLoosePackets,
        totalLooseCups,
        payload.loosePackingDetails || '',
        payload.looseRemarks || '',
        isDemoFlag,
        nowIso,
        nowIso
      );
      const lRow = db
        .prepare(`SELECT * FROM loose_packet_inventory WHERE id = ?`)
        .get(looseId) as Record<string, unknown>;
      looseRecord = mapLooseRow(lRow);
    }

    const createdWastages: WastageEntryRecord[] = [];
    const insertWastageStmt = db.prepare(
      `INSERT INTO paper_wastage_entries (
        id, report_id, report_number, production_date, operator_user_id, operator_code, operator_name,
        weight_value, weight_unit, weight_kg, piece_count, photo_filename, photo_original_name,
        remarks, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const w of wastages) {
      const wId = crypto.randomUUID();
      const unit: 'KG' | 'GRAM' = w.weightUnit === 'GRAM' ? 'GRAM' : 'KG';
      const val = Math.max(0, Number(w.weightValue || 0));
      const weightKg = unit === 'GRAM' ? Number((val / 1000).toFixed(4)) : Number(val.toFixed(4));
      const pieces = Math.max(0, Math.floor(Number(w.pieceCount || 0)));
      const safePhoto = w.photoFilename ? path.basename(String(w.photoFilename)) : null;

      insertWastageStmt.run(
        wId,
        reportId,
        reportNumber,
        payload.productionDate || subDate,
        actor.id,
        actor.userId,
        actor.name,
        val,
        unit,
        weightKg,
        pieces,
        safePhoto,
        w.photoOriginalName || null,
        w.remarks || '',
        isDemoFlag,
        nowIso
      );
      const wRow = db
        .prepare(`SELECT * FROM paper_wastage_entries WHERE id = ?`)
        .get(wId) as Record<string, unknown>;
      createdWastages.push(mapWastageRow(wRow));
    }

    writeAuditLog(db, {
      action: 'PRODUCTION_REPORT_SUBMITTED',
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      entityType: 'PRODUCTION_REPORT',
      entityId: reportId,
      entityRef: reportNumber,
      newValue: {
        reportNumber,
        productionDate: payload.productionDate || subDate,
        totalCups,
        totalCartons,
        totalPackedPackets,
        totalPackedCups,
        totalLoosePackets,
        totalLooseCups,
        verificationStatus: initialVerStatus,
        temporaryEntries: createdEntries.map((e) => `${e.tempEntryNumber} (${e.packets} pkts = ${e.calculatedCups} cups)`),
      },
      reason: 'Submitted by Machine Operator — awaiting Disposable Accountant verification & carton number assignment',
      createdAt: nowIso,
    });

    db.exec('COMMIT');

    const repRow = db
      .prepare(`SELECT * FROM production_reports WHERE id = ?`)
      .get(reportId) as Record<string, unknown>;
    return {
      ...mapReportRow(repRow),
      cartonEntries: createdEntries,
      cartons: [],
      wastages: createdWastages,
      looseInventory: looseRecord,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function recalculateReportVerificationStatusInTxn(
  db: DatabaseSync,
  reportId: string,
  actor: DisposableUser,
  nowIso: string,
  note?: string
): VerificationStatus {
  const entries = db
    .prepare(`SELECT verification_status FROM production_carton_entries WHERE report_id = ?`)
    .all(reportId) as { verification_status: EntryVerificationStatus }[];

  let nextStatus: VerificationStatus = 'VERIFIED';
  if (entries.length > 0) {
    const counts = {
      PENDING_VERIFICATION: 0,
      APPROVED: 0,
      REJECTED: 0,
      CORRECTION_REQUESTED: 0,
    };
    for (const e of entries) {
      counts[e.verification_status] = (counts[e.verification_status] || 0) + 1;
    }
    if (counts.APPROVED === entries.length) {
      nextStatus = 'VERIFIED';
    } else if (counts.REJECTED === entries.length) {
      nextStatus = 'REJECTED';
    } else if (counts.CORRECTION_REQUESTED > 0 && counts.APPROVED === 0) {
      nextStatus = 'CORRECTION_REQUESTED';
    } else if (counts.APPROVED > 0 && (counts.PENDING_VERIFICATION > 0 || counts.REJECTED > 0 || counts.CORRECTION_REQUESTED > 0)) {
      nextStatus = 'PARTIALLY_VERIFIED';
    } else {
      nextStatus = 'PENDING_VERIFICATION';
    }
  }

  db.prepare(
    `UPDATE production_reports
     SET verification_status = ?,
         verification_note = COALESCE(NULLIF(?, ''), verification_note),
         verified_by_id = ?,
         verified_by_name = ?,
         verified_at = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(nextStatus, note || '', actor.id, actor.name, nowIso, nowIso, reportId);

  return nextStatus;
}

/**
 * Accountant approves one or more pending temporary carton entries in a report,
 * assigns permanent unique Carton Numbers atomically, and activates them in `carton_inventory` (IN_STOCK).
 */
export function approveCartonEntriesAtomic(
  db: DatabaseSync,
  actor: DisposableUser,
  reportId: string,
  entryIds: string[] | 'ALL',
  note?: string
): { assignedCartons: CartonRecord[]; reportVerificationStatus: VerificationStatus } {
  if (actor.role !== 'DISPOSABLE_ACCOUNTANT') {
    const err = new Error('Forbidden: Only Disposable Accountant can verify and assign permanent Carton Numbers.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 403;
    throw err;
  }

  const nowIso = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const repRow = db
      .prepare(`SELECT * FROM production_reports WHERE id = ? AND status = 'SUBMITTED'`)
      .get(reportId) as Record<string, unknown> | undefined;
    if (!repRow) {
      const err = new Error('Submitted production report not found.') as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    const allEntries = (
      db
        .prepare(`SELECT * FROM production_carton_entries WHERE report_id = ? ORDER BY rowid ASC`)
        .all(reportId) as Record<string, unknown>[]
    ).map(mapCartonEntryRow);

    const targets =
      entryIds === 'ALL'
        ? allEntries.filter(
            (e) => e.verificationStatus === 'PENDING_VERIFICATION' || e.verificationStatus === 'CORRECTION_REQUESTED'
          )
        : allEntries.filter((e) => entryIds.includes(e.id));

    if (targets.length === 0) {
      const err = new Error('No pending carton entries available to approve.') as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const assignedCartons: CartonRecord[] = [];
    const insertCartonStmt = db.prepare(
      `INSERT INTO carton_inventory (
        id, carton_number, entry_id, temp_entry_number, report_id, report_number,
        operator_user_id, operator_code, operator_name, production_date, packing_date,
        original_packets, original_cups, sold_packets, sold_cups, available_packets, available_cups,
        status, packing_remarks, status_remarks, last_sale_date, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'IN_STOCK', ?, '', NULL, ?, ?, ?)`
    );

    for (const entry of targets) {
      if (entry.verificationStatus === 'APPROVED' && entry.assignedCartonNumber) {
        const err = new Error(
          `Temporary entry ${entry.tempEntryNumber} was already approved as ${entry.assignedCartonNumber}.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }
      if (entry.verificationStatus === 'REJECTED') {
        const err = new Error(
          `Temporary entry ${entry.tempEntryNumber} is rejected and cannot be activated into stock.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      const cartonNumber = allocateNextCartonNumberInTxn(db);
      const cartonId = crypto.randomUUID();
      const origCups = entry.packets * CUPS_PER_PACKET;

      insertCartonStmt.run(
        cartonId,
        cartonNumber,
        entry.id,
        entry.tempEntryNumber,
        entry.reportId,
        entry.reportNumber,
        entry.operatorUserId,
        entry.operatorCode,
        entry.operatorName,
        entry.productionDate,
        entry.packingDate,
        entry.packets,
        origCups,
        entry.packets,
        origCups,
        entry.packingRemarks,
        entry.isDemo ? 1 : 0,
        nowIso,
        nowIso
      );

      db.prepare(
        `UPDATE production_carton_entries
         SET verification_status = 'APPROVED',
             assigned_carton_id = ?,
             assigned_carton_number = ?,
             verified_by_id = ?,
             verified_by_name = ?,
             verified_at = ?,
             rejection_reason = '',
             updated_at = ?
         WHERE id = ?`
      ).run(cartonId, cartonNumber, actor.id, actor.name, nowIso, nowIso, entry.id);

      const cRow = db
        .prepare(`SELECT * FROM carton_inventory WHERE id = ?`)
        .get(cartonId) as Record<string, unknown>;
      assignedCartons.push(mapCartonRow(cRow));

      writeAuditLog(db, {
        action: 'CARTON_CREATED',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'CARTON',
        entityId: cartonId,
        entityRef: cartonNumber,
        previousValue: {
          tempEntryNumber: entry.tempEntryNumber,
          verificationStatus: entry.verificationStatus,
        },
        newValue: {
          cartonNumber,
          reportNumber: entry.reportNumber,
          originalPackets: entry.packets,
          originalCups: origCups,
          status: 'IN_STOCK',
        },
        reason: note || `Verified by Accountant & assigned permanent Carton Number ${cartonNumber}`,
        createdAt: nowIso,
      });
    }

    const reportVerificationStatus = recalculateReportVerificationStatusInTxn(db, reportId, actor, nowIso, note);
    db.exec('COMMIT');
    return { assignedCartons, reportVerificationStatus };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function rejectOrRequestCorrectionAtomic(
  db: DatabaseSync,
  actor: DisposableUser,
  reportId: string,
  actionType: 'REJECT_ENTRY' | 'REJECT_REPORT' | 'REQUEST_CORRECTION',
  reason: string,
  entryId?: string
): { reportVerificationStatus: VerificationStatus } {
  if (actor.role !== 'DISPOSABLE_ACCOUNTANT') {
    const err = new Error('Forbidden: Only Disposable Accountant can reject or request corrections.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 403;
    throw err;
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    const err = new Error('A reason / verification note is required.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const repRow = db
      .prepare(`SELECT * FROM production_reports WHERE id = ? AND status = 'SUBMITTED'`)
      .get(reportId) as Record<string, unknown> | undefined;
    if (!repRow) {
      const err = new Error('Production report not found.') as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    if (actionType === 'REJECT_ENTRY' && entryId) {
      const eRow = db
        .prepare(`SELECT * FROM production_carton_entries WHERE id = ? AND report_id = ?`)
        .get(entryId, reportId) as Record<string, unknown> | undefined;
      if (!eRow) {
        const err = new Error('Carton entry not found.') as Error & { statusCode?: number };
        err.statusCode = 404;
        throw err;
      }
      if (String(eRow.verification_status) === 'APPROVED') {
        const err = new Error('Approved cartons already in stock cannot be rejected here.') as Error & {
          statusCode?: number;
        };
        err.statusCode = 409;
        throw err;
      }
      db.prepare(
        `UPDATE production_carton_entries
         SET verification_status = 'REJECTED', rejection_reason = ?, verified_by_id = ?, verified_by_name = ?, verified_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(cleanReason, actor.id, actor.name, nowIso, nowIso, entryId);

      writeAuditLog(db, {
        action: 'CARTON_ENTRY_REJECTED',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'PRODUCTION_CARTON_ENTRY',
        entityId: entryId,
        entityRef: `${String(repRow.report_number)} / ${String(eRow.temp_entry_number)}`,
        newValue: { verificationStatus: 'REJECTED', reason: cleanReason },
        reason: cleanReason,
        createdAt: nowIso,
      });
    } else if (actionType === 'REJECT_REPORT') {
      db.prepare(
        `UPDATE production_carton_entries
         SET verification_status = 'REJECTED', rejection_reason = ?, verified_by_id = ?, verified_by_name = ?, verified_at = ?, updated_at = ?
         WHERE report_id = ? AND verification_status != 'APPROVED'`
      ).run(cleanReason, actor.id, actor.name, nowIso, nowIso, reportId);

      writeAuditLog(db, {
        action: 'PRODUCTION_REPORT_REJECTED',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'PRODUCTION_REPORT',
        entityId: reportId,
        entityRef: String(repRow.report_number),
        newValue: { verificationStatus: 'REJECTED', reason: cleanReason },
        reason: cleanReason,
        createdAt: nowIso,
      });
    } else {
      // REQUEST_CORRECTION
      db.prepare(
        `UPDATE production_carton_entries
         SET verification_status = 'CORRECTION_REQUESTED', rejection_reason = ?, verified_by_id = ?, verified_by_name = ?, verified_at = ?, updated_at = ?
         WHERE report_id = ? AND verification_status = 'PENDING_VERIFICATION'`
      ).run(cleanReason, actor.id, actor.name, nowIso, nowIso, reportId);

      writeAuditLog(db, {
        action: 'ACCOUNTANT_CORRECTION_REQUESTED',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'PRODUCTION_REPORT',
        entityId: reportId,
        entityRef: String(repRow.report_number),
        newValue: { verificationStatus: 'CORRECTION_REQUESTED', reason: cleanReason },
        reason: cleanReason,
        createdAt: nowIso,
      });
    }

    const reportVerificationStatus = recalculateReportVerificationStatusInTxn(
      db,
      reportId,
      actor,
      nowIso,
      cleanReason
    );
    db.exec('COMMIT');
    return { reportVerificationStatus };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export interface RecordCartonSalePayload {
  cartonId?: string;
  cartonNumber?: string;
  saleDate?: string;
  saleTime?: string;
  customerName: string;
  customerMobile?: string;
  packetsSold: number;
  saleQuantity?: string;
  ratePerPacket?: number | null;
  saleAmount?: number | null;
  paymentStatus?: 'PENDING' | 'PAID' | 'PARTIAL' | 'CREDIT';
  remarks?: string;
  idempotencyKey?: string;
  isDemo?: boolean;
}

export function recordCartonSaleAtomic(
  db: DatabaseSync,
  actor: DisposableUser,
  payload: RecordCartonSalePayload
): { sale: CartonSaleRecord; carton: CartonRecord } {
  const packetsSold = Math.floor(Number(payload.packetsSold || 0));
  if (packetsSold <= 0) {
    const err = new Error('Packets sold must be greater than 0.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  const customerName = String(payload.customerName || '').trim();
  if (!customerName) {
    const err = new Error('Customer / Party name is required.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const saleDate = payload.saleDate || todayIsoDate();
  const saleTime = payload.saleTime || currentIstTime();

  db.exec('BEGIN IMMEDIATE');
  try {
    if (payload.idempotencyKey) {
      const dup = db
        .prepare(`SELECT sale_ref FROM carton_sales WHERE idempotency_key = ?`)
        .get(payload.idempotencyKey) as { sale_ref: string } | undefined;
      if (dup) {
        const err = new Error(
          `Duplicate sale entry blocked. Sale ${dup.sale_ref} was already recorded.`
        ) as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }
    }

    const cartonRow = (
      payload.cartonId
        ? db.prepare(`SELECT * FROM carton_inventory WHERE id = ?`).get(payload.cartonId)
        : db
            .prepare(`SELECT * FROM carton_inventory WHERE carton_number = ? COLLATE NOCASE`)
            .get(String(payload.cartonNumber || '').trim())
    ) as Record<string, unknown> | undefined;

    if (!cartonRow) {
      const err = new Error(
        'Carton not found in verified available stock. Only Accountant-verified cartons with permanent Carton Numbers can be sold.'
      ) as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    const carton = mapCartonRow(cartonRow);
    if (carton.status === 'DAMAGED' || carton.status === 'HOLD') {
      const err = new Error(
        `Carton ${carton.cartonNumber} is marked ${carton.status} and cannot be sold.`
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }
    if (carton.availablePackets <= 0 || carton.status === 'SOLD') {
      const err = new Error(
        `Carton ${carton.cartonNumber} is already SOLD (0 packets / 0 cups available).`
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }
    if (packetsSold > carton.availablePackets) {
      const err = new Error(
        `Cannot sell ${packetsSold} packets from ${carton.cartonNumber}. Only ${carton.availablePackets} packets (${carton.availableCups} cups) available.`
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const cupsSold = packetsSold * CUPS_PER_PACKET;
    const newSoldPackets = carton.soldPackets + packetsSold;
    const newSoldCups = newSoldPackets * CUPS_PER_PACKET;
    const newAvailablePackets = carton.availablePackets - packetsSold;
    const newAvailableCups = newAvailablePackets * CUPS_PER_PACKET;
    const newStatus: CartonStatus = newAvailablePackets === 0 ? 'SOLD' : 'PARTIALLY_SOLD';

    const cfg = getCartonNumberingConfig(db);
    const saleRef = allocateNextSaleRefInTxn(db, cfg.financialYear);
    const saleId = crypto.randomUUID();
    const rate =
      payload.ratePerPacket !== undefined && payload.ratePerPacket !== null && String(payload.ratePerPacket) !== ''
        ? Number(payload.ratePerPacket)
        : null;
    const computedAmount =
      payload.saleAmount !== undefined && payload.saleAmount !== null && String(payload.saleAmount) !== ''
        ? Number(payload.saleAmount)
        : rate !== null
          ? Number((rate * packetsSold).toFixed(2))
          : null;
    const saleQtyLabel =
      payload.saleQuantity?.trim() ||
      (newAvailablePackets === 0 && carton.soldPackets === 0
        ? `Full Carton (${packetsSold} Pkts / ${cupsSold} Cups)`
        : `${packetsSold} Pkts (${cupsSold} Cups)`);
    const isDemoFlag = payload.isDemo !== undefined ? (payload.isDemo ? 1 : 0) : carton.isDemo ? 1 : 0;

    db.prepare(
      `INSERT INTO carton_sales (
        id, sale_ref, idempotency_key, carton_id, carton_number, sale_date, sale_time,
        customer_name, customer_mobile, packets_sold, cups_sold, sale_quantity, rate_per_packet,
        sale_amount, payment_status, remarks, recorded_by_id, recorded_by_name, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      saleId,
      saleRef,
      payload.idempotencyKey || null,
      carton.id,
      carton.cartonNumber,
      saleDate,
      saleTime,
      customerName,
      String(payload.customerMobile || '').trim(),
      packetsSold,
      cupsSold,
      saleQtyLabel,
      rate,
      computedAmount,
      payload.paymentStatus || 'PAID',
      String(payload.remarks || '').trim(),
      actor.id,
      actor.name,
      isDemoFlag,
      nowIso
    );

    db.prepare(
      `UPDATE carton_inventory
       SET sold_packets = ?, sold_cups = ?, available_packets = ?, available_cups = ?,
           status = ?, last_sale_date = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      newSoldPackets,
      newSoldCups,
      newAvailablePackets,
      newAvailableCups,
      newStatus,
      saleDate,
      nowIso,
      carton.id
    );

    writeAuditLog(db, {
      action: newStatus === 'SOLD' ? 'CARTON_SOLD' : 'PARTIAL_SALE',
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      entityType: 'CARTON',
      entityId: carton.id,
      entityRef: carton.cartonNumber,
      previousValue: {
        soldPackets: carton.soldPackets,
        availablePackets: carton.availablePackets,
        availableCups: carton.availableCups,
        status: carton.status,
      },
      newValue: {
        saleRef,
        customerName,
        packetsSold,
        cupsSold,
        soldPackets: newSoldPackets,
        availablePackets: newAvailablePackets,
        availableCups: newAvailableCups,
        status: newStatus,
      },
      reason:
        payload.remarks ||
        (newStatus === 'SOLD'
          ? `Sold ${packetsSold} packets (${cupsSold} cups) — Carton SOLD`
          : `Partial sale of ${packetsSold} packets (${cupsSold} cups) — ${newAvailablePackets} pkts (${newAvailableCups} cups) remaining`),
      createdAt: nowIso,
    });

    db.exec('COMMIT');

    const updatedCarton = mapCartonRow(
      db.prepare(`SELECT * FROM carton_inventory WHERE id = ?`).get(carton.id) as Record<string, unknown>
    );
    const createdSale = mapSaleRow(
      db.prepare(`SELECT * FROM carton_sales WHERE id = ?`).get(saleId) as Record<string, unknown>
    );
    return { sale: createdSale, carton: updatedCarton };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function recordLoosePacketSaleAtomic(
  db: DatabaseSync,
  actor: DisposableUser,
  looseId: string,
  payload: {
    saleDate?: string;
    saleTime?: string;
    customerName: string;
    customerMobile?: string;
    packetsSold: number;
    ratePerPacket?: number | null;
    saleAmount?: number | null;
    paymentStatus?: 'PENDING' | 'PAID' | 'PARTIAL' | 'CREDIT';
    remarks?: string;
  }
): { sale: LoosePacketSaleRecord; looseRecord: LoosePacketRecord } {
  const packetsSold = Math.floor(Number(payload.packetsSold || 0));
  if (packetsSold <= 0) {
    const err = new Error('Loose packets sold must be greater than 0.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  const customerName = String(payload.customerName || '').trim();
  if (!customerName) {
    const err = new Error('Customer / Party name is required.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const saleDate = payload.saleDate || todayIsoDate();
  const saleTime = payload.saleTime || currentIstTime();

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM loose_packet_inventory WHERE id = ?`)
      .get(looseId) as Record<string, unknown> | undefined;
    if (!row) {
      const err = new Error('Loose packet stock record not found.') as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }
    const rec = mapLooseRow(row);
    if (packetsSold > rec.remainingLoosePackets) {
      const err = new Error(
        `Cannot sell ${packetsSold} loose packets. Only ${rec.remainingLoosePackets} packets (${rec.remainingLooseCups} cups) remaining.`
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const cupsSold = packetsSold * CUPS_PER_PACKET;
    const newSoldPackets = rec.soldLoosePackets + packetsSold;
    const newSoldCups = newSoldPackets * CUPS_PER_PACKET;
    const newRemainingPackets = rec.remainingLoosePackets - packetsSold;
    const newRemainingCups = newRemainingPackets * CUPS_PER_PACKET;

    const rate =
      payload.ratePerPacket !== undefined && payload.ratePerPacket !== null && String(payload.ratePerPacket) !== ''
        ? Number(payload.ratePerPacket)
        : null;
    const amount =
      payload.saleAmount !== undefined && payload.saleAmount !== null && String(payload.saleAmount) !== ''
        ? Number(payload.saleAmount)
        : rate !== null
          ? Number((rate * packetsSold).toFixed(2))
          : null;

    const saleId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO loose_packet_sales (
        id, loose_id, report_number, sale_date, sale_time, customer_name, customer_mobile,
        packets_sold, cups_sold, rate_per_packet, sale_amount, payment_status, remarks,
        recorded_by_id, recorded_by_name, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      saleId,
      rec.id,
      rec.reportNumber,
      saleDate,
      saleTime,
      customerName,
      String(payload.customerMobile || '').trim(),
      packetsSold,
      cupsSold,
      rate,
      amount,
      payload.paymentStatus || 'PAID',
      String(payload.remarks || '').trim(),
      actor.id,
      actor.name,
      rec.isDemo ? 1 : 0,
      nowIso
    );

    db.prepare(
      `UPDATE loose_packet_inventory
       SET sold_loose_packets = ?, sold_loose_cups = ?, remaining_loose_packets = ?, remaining_loose_cups = ?,
           last_sale_date = ?, updated_at = ?
       WHERE id = ?`
    ).run(newSoldPackets, newSoldCups, newRemainingPackets, newRemainingCups, saleDate, nowIso, rec.id);

    writeAuditLog(db, {
      action: 'LOOSE_PACKETS_SOLD',
      actorUserId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      entityType: 'LOOSE_PACKETS',
      entityId: rec.id,
      entityRef: rec.reportNumber,
      previousValue: {
        soldLoosePackets: rec.soldLoosePackets,
        remainingLoosePackets: rec.remainingLoosePackets,
        remainingLooseCups: rec.remainingLooseCups,
      },
      newValue: {
        customerName,
        packetsSold,
        cupsSold,
        soldLoosePackets: newSoldPackets,
        remainingLoosePackets: newRemainingPackets,
        remainingLooseCups: newRemainingCups,
      },
      reason: payload.remarks || `Sold ${packetsSold} loose packets (${cupsSold} cups)`,
      createdAt: nowIso,
    });

    db.exec('COMMIT');

    const updatedLoose = mapLooseRow(
      db.prepare(`SELECT * FROM loose_packet_inventory WHERE id = ?`).get(rec.id) as Record<string, unknown>
    );
    const createdSale = mapLooseSaleRow(
      db.prepare(`SELECT * FROM loose_packet_sales WHERE id = ?`).get(saleId) as Record<string, unknown>
    );
    return { sale: createdSale, looseRecord: updatedLoose };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function ensureDemoWastagePhoto(): string {
  const filename = 'demo_wastage_sample.png';
  const target = path.join(DISPOSABLE_UPLOAD_DIR, filename);
  if (!fs.existsSync(target)) {
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAADklEQVR42mP8z8AARAAwAAL+AZ5r9QAAAABJRU5ErkJggg==';
    fs.writeFileSync(target, Buffer.from(pngBase64, 'base64'));
  }
  return filename;
}

function seedDemoDataIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM disposable_users`).get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const today = todayIsoDate();
  const demoPhoto = ensureDemoWastagePhoto();

  const acctPass = process.env.DISPOSABLE_ACCOUNTANT_PASSWORD || 'Accountant@2026';
  const opAPass = process.env.DISPOSABLE_DEMO_OPA_PASSWORD || 'OperatorA@2026';
  const opBPass = process.env.DISPOSABLE_DEMO_OPB_PASSWORD || 'OperatorB@2026';

  const acctId = crypto.randomUUID();
  const opAId = crypto.randomUUID();
  const opBId = crypto.randomUUID();

  const insertUser = db.prepare(
    `INSERT INTO disposable_users
      (id, user_id, name, role, password_hash, mobile, joining_date, machine_shift, is_active, is_demo, created_at, updated_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'SYSTEM')`
  );

  insertUser.run(
    acctId,
    'DM-ACC-01',
    'Rajesh Sharma (Accountant)',
    'DISPOSABLE_ACCOUNTANT',
    hashDisposablePassword(acctPass),
    '9829011223',
    '2025-04-01',
    'Plant Office',
    0,
    now,
    now
  );
  insertUser.run(
    opAId,
    'DM-OP-A',
    'Ramesh Kumar (Operator A)',
    'MACHINE_OPERATOR',
    hashDisposablePassword(opAPass),
    '9829044551',
    '2025-05-10',
    'Machine 1 - Day Shift',
    1,
    now,
    now
  );
  insertUser.run(
    opBId,
    'DM-OP-B',
    'Suresh Patel (Operator B)',
    'MACHINE_OPERATOR',
    hashDisposablePassword(opBPass),
    '9829044552',
    '2025-06-15',
    'Machine 2 - Day Shift',
    1,
    now,
    now
  );

  const acctUser = mapUserRow(
    db.prepare(`SELECT * FROM disposable_users WHERE id = ?`).get(acctId) as Record<string, unknown>
  );
  const opAUser = mapUserRow(
    db.prepare(`SELECT * FROM disposable_users WHERE id = ?`).get(opAId) as Record<string, unknown>
  );
  const opBUser = mapUserRow(
    db.prepare(`SELECT * FROM disposable_users WHERE id = ?`).get(opBId) as Record<string, unknown>
  );

  // Demo Report 1 (Verified by Accountant): Custom carton packet quantities 100, 80, 120 (3 cups/packet)
  // Assigned MI-PC-26-27/0001 (100 pkts / 300 cups), 0002 (80 pkts / 240 cups), 0003 (120 pkts / 360 cups)
  const r1 = submitProductionReportAtomic(db, opAUser, {
    idempotencyKey: 'DEMO-V2-SEED-R1',
    productionDate: today,
    machineShift: 'Machine 1 - Morning Shift',
    cartonPackingDetails: 'Custom variable carton packing (3 paper cups per packet)',
    productionRemarks: '[DEMO] Verified morning batch with 3 custom-sized cartons',
    totalLoosePackets: 35,
    loosePackingDetails: '35 loose packets (105 cups) in poly bag on Rack B',
    looseRemarks: '[DEMO] Tracked separately from carton inventory',
    cartons: [
      { tempEntryNumber: 'TMP-01', packets: 100, packingDate: today, packingRemarks: '[DEMO] Carton A — 100 pkts (300 cups)' },
      { tempEntryNumber: 'TMP-02', packets: 80, packingDate: today, packingRemarks: '[DEMO] Carton B — 80 pkts (240 cups)' },
      { tempEntryNumber: 'TMP-03', packets: 120, packingDate: today, packingRemarks: '[DEMO] Carton C — 120 pkts (360 cups)' },
    ],
    wastages: [
      {
        weightValue: 2.5,
        weightUnit: 'KG',
        pieceCount: 185,
        photoFilename: demoPhoto,
        photoOriginalName: 'demo_wastage_rim_trim.png',
        remarks: '[DEMO] Paper reel splice trim waste',
      },
    ],
    isDemo: true,
  });

  // Accountant verifies Report 1 -> assigns MI-PC-26-27/0001, 0002, 0003
  approveCartonEntriesAtomic(db, acctUser, r1.id, 'ALL', '[DEMO] Verified morning production & assigned permanent carton numbers');

  // Demo Partial Sale on MI-PC-26-27/0001: 40 of 100 packets sold -> 60 pkts (180 cups) remaining, PARTIALLY_SOLD
  recordCartonSaleAtomic(db, acctUser, {
    idempotencyKey: 'DEMO-V2-SALE-1',
    cartonNumber: 'MI-PC-26-27/0001',
    saleDate: today,
    customerName: 'Marwar Catering Suppliers, Sojat [DEMO]',
    customerMobile: '9414100334',
    packetsSold: 40,
    ratePerPacket: 25,
    paymentStatus: 'PARTIAL',
    remarks: '[DEMO] Partial sale of 40 packets (120 cups); 60 pkts (180 cups) remain',
    isDemo: true,
  });

  // Demo Full Sale on MI-PC-26-27/0002: all 80 packets sold -> 0 remaining, SOLD
  recordCartonSaleAtomic(db, acctUser, {
    idempotencyKey: 'DEMO-V2-SALE-2',
    cartonNumber: 'MI-PC-26-27/0002',
    saleDate: today,
    customerName: 'Shree Ganesh Disposables, Pali [DEMO]',
    customerMobile: '9414100221',
    packetsSold: 80,
    ratePerPacket: 24,
    paymentStatus: 'PAID',
    remarks: '[DEMO] Full carton sale of 80 packets (240 cups)',
    isDemo: true,
  });

  // Demo Report 2 (PENDING VERIFICATION): Operator B submitted 2 custom cartons (65 pkts & 95 pkts)
  // NOT YET verified by Accountant — stays out of available saleable stock until Accountant approves!
  submitProductionReportAtomic(db, opBUser, {
    idempotencyKey: 'DEMO-V2-SEED-R2-PENDING',
    productionDate: today,
    machineShift: 'Machine 2 - Afternoon Shift',
    cartonPackingDetails: 'Pending verification batch — 65 pkts & 95 pkts (3 cups/packet)',
    productionRemarks: '[DEMO] Awaiting Disposable Accountant verification & permanent carton numbers',
    totalLoosePackets: 0,
    cartons: [
      { tempEntryNumber: 'TMP-01', packets: 65, packingDate: today, packingRemarks: '[DEMO] Carton D — 65 pkts (195 cups)' },
      { tempEntryNumber: 'TMP-02', packets: 95, packingDate: today, packingRemarks: '[DEMO] Carton E — 95 pkts (285 cups)' },
    ],
    wastages: [],
    isDemo: true,
  });
}

import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  db,
  loadState,
  saveState,
  buildBootstrapForUser,
  type DbState,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import type { StoredUser } from './seedData.ts';
import type {
  UserRole,
  AuditLogEntry,
  AppNotification,
  BillerPermissionKey,
  Beat,
  VillageRecord,
  SalesmanAreaAssignment,
} from '../src/types/index.ts';

type AuthedRequest = Request & { authUser?: StoredUser };

export type BeatFrequencyType =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'ALTERNATE_WEEK'
  | 'CUSTOM'
  | 'MANUAL';

export interface BeatScheduleConfig {
  daysOfWeek?: string[]; // ['MONDAY', 'WEDNESDAY', ...]
  monthlyMode?: 'DATES' | 'WEEK_DAY';
  monthlyDates?: number[]; // [1, 15, ...]
  monthlyWeek?: number; // 1..4 or 5 (last)
  monthlyWeekday?: string; // 'MONDAY'..'SUNDAY'
  alternateStartWeek?: string; // ISO date of start week
  alternateIntervalWeeks?: number; // default 2
  customIntervalDays?: number; // default 3
  customDaysOfWeek?: string[];
  manualRunDate?: string; // ISO date when manually activated
  isManualActive?: boolean;
}

export interface NormalizedVillageDto {
  id: string;
  villageCode: string;
  name: string;
  hindiName?: string;
  pincode: string;
  tehsil?: string;
  district: string;
  state: string;
  areaId?: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
  updatedAt: string;
  beatCount: number;
  shopCount: number;
  assignedBeats: Array<{ beatId: string; beatName: string; beatCode: string }>;
}

export interface NormalizedBeatDto {
  id: string;
  beatCode: string;
  name: string;
  areaId?: string;
  areaName?: string;
  frequency: BeatFrequencyType;
  schedule: BeatScheduleConfig;
  scheduleSummary: string;
  startDate: string;
  endDate?: string;
  nextScheduledDate: string | null;
  isActiveToday: boolean;
  assignedSalesmanId?: string;
  assignedSalesmanName?: string;
  backupSalesmanId?: string;
  backupSalesmanName?: string;
  routeSequence: number;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
  updatedAt: string;
  villageIds: string[];
  villages: Array<{
    id: string;
    villageCode: string;
    name: string;
    pincode: string;
    district: string;
    state: string;
    status: 'ACTIVE' | 'INACTIVE';
    sequenceOrder: number;
    shopCount: number;
  }>;
  totalShops: number;
  completedVisitsToday: number;
  pendingVisitsToday: number;
  activeSalesmen: Array<{
    assignmentId: string;
    salesmanId: string;
    salesmanName: string;
    startDate: string;
    endDate?: string;
    status: string;
  }>;
}

export interface BeatAssignmentConflict {
  villageId: string;
  villageName: string;
  pincode: string;
  existingSalesmanId: string;
  existingSalesmanName: string;
  existingBeatId: string;
  existingBeatName: string;
  existingBeatCode: string;
  assignmentId: string;
  assignmentStatus: string;
}

export interface BeatVillageRouteContext {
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
  pushNotif: (state: DbState, notif: Omit<AppNotification, 'id' | 'timestamp' | 'isRead'>) => void;
  hasBillerWorkPerm: (user: StoredUser, key: BillerPermissionKey) => { allowed: boolean; reason?: string };
}

const WEEKDAY_NAMES = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

const DAY_INDEX: Record<string, number> = {
  SUNDAY: 0,
  SUN: 0,
  MONDAY: 1,
  MON: 1,
  TUESDAY: 2,
  TUE: 2,
  WEDNESDAY: 3,
  WED: 3,
  THURSDAY: 4,
  THU: 4,
  FRIDAY: 5,
  FRI: 5,
  SATURDAY: 6,
  SAT: 6,
};

function todayIstIso(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function parseIsoDateUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function formatDateUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDaysUtc(d: Date, days: number): Date {
  const copy = new Date(d.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function normalizeWeekdayList(days?: string[]): string[] {
  if (!Array.isArray(days)) return [];
  const out: string[] = [];
  for (const raw of days) {
    const up = String(raw || '').trim().toUpperCase();
    const idx = DAY_INDEX[up];
    if (idx !== undefined) {
      const canonical = WEEKDAY_NAMES[idx];
      if (!out.includes(canonical)) out.push(canonical);
    }
  }
  return out;
}

export function computeNextScheduledBeatDate(
  frequency: BeatFrequencyType,
  schedule: BeatScheduleConfig,
  startDateIso: string,
  endDateIso?: string | null,
  fromDateIso?: string
): { nextDate: string | null; isActiveToday: boolean; summary: string } {
  const today = fromDateIso || todayIstIso();
  const baseStart = startDateIso && /^\d{4}-\d{2}-\d{2}$/.test(startDateIso) ? startDateIso : today;
  const searchFrom = today > baseStart ? today : baseStart;
  const endLimit = endDateIso && /^\d{4}-\d{2}-\d{2}$/.test(endDateIso) ? endDateIso : null;

  if (endLimit && searchFrom > endLimit) {
    return { nextDate: null, isActiveToday: false, summary: `${frequency} (Ended ${endLimit})` };
  }

  if (frequency === 'MANUAL') {
    const runDate = schedule.manualRunDate && /^\d{4}-\d{2}-\d{2}$/.test(schedule.manualRunDate)
      ? schedule.manualRunDate
      : null;
    const active = Boolean(schedule.isManualActive) && (!runDate || runDate === today);
    const nextDate = schedule.isManualActive ? (runDate && runDate >= today ? runDate : today) : runDate && runDate >= today ? runDate : null;
    return {
      nextDate,
      isActiveToday: active,
      summary: schedule.isManualActive
        ? `Manual (Active${runDate ? ` · ${runDate}` : ''})`
        : 'Manual Activation Only',
    };
  }

  if (frequency === 'DAILY') {
    return {
      nextDate: searchFrom,
      isActiveToday: searchFrom === today,
      summary: 'Daily (Every Day)',
    };
  }

  if (frequency === 'WEEKLY') {
    const days = normalizeWeekdayList(schedule.daysOfWeek);
    const targetDays = days.length > 0 ? days : ['MONDAY'];
    const targetNums = new Set(targetDays.map((d) => DAY_INDEX[d]));
    const startD = parseIsoDateUtc(searchFrom);
    let nextDate: string | null = null;
    for (let i = 0; i < 14; i++) {
      const candidate = addDaysUtc(startD, i);
      const iso = formatDateUtc(candidate);
      if (endLimit && iso > endLimit) break;
      if (targetNums.has(candidate.getUTCDay())) {
        nextDate = iso;
        break;
      }
    }
    const shortLabels = targetDays.map((d) => d.slice(0, 3));
    return {
      nextDate,
      isActiveToday: nextDate === today,
      summary: `Weekly (${shortLabels.join(', ')})`,
    };
  }

  if (frequency === 'ALTERNATE_WEEK') {
    const intervalWeeks = Math.max(2, Number(schedule.alternateIntervalWeeks || 2));
    const anchorIso =
      schedule.alternateStartWeek && /^\d{4}-\d{2}-\d{2}$/.test(schedule.alternateStartWeek)
        ? schedule.alternateStartWeek
        : baseStart;
    const anchorDate = parseIsoDateUtc(anchorIso);
    // Align anchor to Monday of its week
    const anchorDay = (anchorDate.getUTCDay() + 6) % 7;
    const anchorWeekStart = addDaysUtc(anchorDate, -anchorDay);

    const days = normalizeWeekdayList(schedule.daysOfWeek);
    const targetDays = days.length > 0 ? days : [WEEKDAY_NAMES[anchorDate.getUTCDay()]];
    const targetNums = new Set(targetDays.map((d) => DAY_INDEX[d]));

    const startD = parseIsoDateUtc(searchFrom);
    let nextDate: string | null = null;
    for (let i = 0; i < intervalWeeks * 14 + 7; i++) {
      const candidate = addDaysUtc(startD, i);
      const iso = formatDateUtc(candidate);
      if (endLimit && iso > endLimit) break;
      const candDay = (candidate.getUTCDay() + 6) % 7;
      const candWeekStart = addDaysUtc(candidate, -candDay);
      const weeksDiff = Math.round((candWeekStart.getTime() - anchorWeekStart.getTime()) / (7 * 86400000));
      if (weeksDiff >= 0 && weeksDiff % intervalWeeks === 0 && targetNums.has(candidate.getUTCDay())) {
        nextDate = iso;
        break;
      }
    }
    return {
      nextDate,
      isActiveToday: nextDate === today,
      summary: `Every ${intervalWeeks} Weeks (${targetDays.map((d) => d.slice(0, 3)).join(', ')})`,
    };
  }

  if (frequency === 'MONTHLY') {
    const mode = schedule.monthlyMode || 'DATES';
    const startD = parseIsoDateUtc(searchFrom);
    let nextDate: string | null = null;

    if (mode === 'WEEK_DAY') {
      const weekNum = Math.min(5, Math.max(1, Number(schedule.monthlyWeek || 1)));
      const wdName = normalizeWeekdayList([schedule.monthlyWeekday || 'MONDAY'])[0] || 'MONDAY';
      const wdIdx = DAY_INDEX[wdName];
      for (let i = 0; i < 65; i++) {
        const candidate = addDaysUtc(startD, i);
        const iso = formatDateUtc(candidate);
        if (endLimit && iso > endLimit) break;
        if (candidate.getUTCDay() !== wdIdx) continue;
        const dom = candidate.getUTCDate();
        const nth = Math.ceil(dom / 7);
        const isLast = addDaysUtc(candidate, 7).getUTCMonth() !== candidate.getUTCMonth();
        if ((weekNum < 5 && nth === weekNum) || (weekNum === 5 && isLast)) {
          nextDate = iso;
          break;
        }
      }
      const ord = weekNum === 5 ? 'Last' : `${weekNum}${weekNum === 1 ? 'st' : weekNum === 2 ? 'nd' : weekNum === 3 ? 'rd' : 'th'}`;
      return {
        nextDate,
        isActiveToday: nextDate === today,
        summary: `Monthly (${ord} ${wdName.slice(0, 3)})`,
      };
    } else {
      const dates = Array.isArray(schedule.monthlyDates)
        ? Array.from(new Set(schedule.monthlyDates.map(Number).filter((n) => n >= 1 && n <= 31))).sort((a, b) => a - b)
        : [1];
      const targetDates = new Set(dates.length > 0 ? dates : [1]);
      for (let i = 0; i < 65; i++) {
        const candidate = addDaysUtc(startD, i);
        const iso = formatDateUtc(candidate);
        if (endLimit && iso > endLimit) break;
        if (targetDates.has(candidate.getUTCDate())) {
          nextDate = iso;
          break;
        }
      }
      return {
        nextDate,
        isActiveToday: nextDate === today,
        summary: `Monthly (Day ${Array.from(targetDates).join(', ')})`,
      };
    }
  }

  // CUSTOM
  const intervalDays = Math.max(1, Number(schedule.customIntervalDays || 0));
  const customDays = normalizeWeekdayList(schedule.customDaysOfWeek || schedule.daysOfWeek);
  const startD = parseIsoDateUtc(searchFrom);
  const baseD = parseIsoDateUtc(baseStart);
  let nextDate: string | null = null;
  for (let i = 0; i < Math.max(45, intervalDays * 3); i++) {
    const candidate = addDaysUtc(startD, i);
    const iso = formatDateUtc(candidate);
    if (endLimit && iso > endLimit) break;
    const diffDays = Math.round((candidate.getTime() - baseD.getTime()) / 86400000);
    const intervalOk = customDays.length > 0 ? true : diffDays >= 0 && diffDays % intervalDays === 0;
    const dayOk = customDays.length === 0 ? true : customDays.includes(WEEKDAY_NAMES[candidate.getUTCDay()]);
    if (customDays.length > 0 && schedule.customIntervalDays && Number(schedule.customIntervalDays) > 1) {
      const weeksDiff = Math.floor(Math.max(0, diffDays) / 7);
      const everyN = Math.max(1, Math.round(Number(schedule.customIntervalDays) / 7));
      if (dayOk && weeksDiff % everyN === 0) {
        nextDate = iso;
        break;
      }
    } else if (intervalOk && dayOk) {
      nextDate = iso;
      break;
    }
  }
  const summaryParts: string[] = [];
  if (customDays.length > 0) summaryParts.push(customDays.map((d) => d.slice(0, 3)).join(', '));
  if (intervalDays > 0) summaryParts.push(`Every ${intervalDays}d`);
  return {
    nextDate,
    isActiveToday: nextDate === today,
    summary: `Custom (${summaryParts.join(' · ') || 'Flexible'})`,
  };
}

function initNormalizedBeatTables() {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS village_master (
      id TEXT PRIMARY KEY,
      village_code TEXT UNIQUE,
      name TEXT NOT NULL,
      hindi_name TEXT,
      pincode TEXT NOT NULL DEFAULT '',
      tehsil TEXT,
      district TEXT NOT NULL DEFAULT 'Pali',
      state TEXT NOT NULL DEFAULT 'Rajasthan',
      area_id TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      notes TEXT,
      created_at TEXT NOT NULL,
      created_by_id TEXT,
      created_by_name TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_village_master_unique_district
      ON village_master(LOWER(TRIM(name)), LOWER(TRIM(district)));

    CREATE TABLE IF NOT EXISTS beats_master (
      id TEXT PRIMARY KEY,
      beat_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      area_id TEXT,
      area_name TEXT,
      frequency TEXT NOT NULL DEFAULT 'WEEKLY',
      schedule_json TEXT NOT NULL DEFAULT '{}',
      start_date TEXT NOT NULL,
      end_date TEXT,
      next_scheduled_date TEXT,
      assigned_salesman_id TEXT,
      assigned_salesman_name TEXT,
      backup_salesman_id TEXT,
      backup_salesman_name TEXT,
      route_sequence INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      notes TEXT,
      created_at TEXT NOT NULL,
      created_by_id TEXT,
      created_by_name TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS beat_villages (
      id TEXT PRIMARY KEY,
      beat_id TEXT NOT NULL,
      village_id TEXT NOT NULL,
      sequence_order INTEGER NOT NULL DEFAULT 1,
      added_at TEXT NOT NULL,
      added_by TEXT,
      UNIQUE(beat_id, village_id),
      FOREIGN KEY (beat_id) REFERENCES beats_master(id) ON DELETE CASCADE,
      FOREIGN KEY (village_id) REFERENCES village_master(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS idx_beat_villages_beat ON beat_villages(beat_id, sequence_order);
    CREATE INDEX IF NOT EXISTS idx_beat_villages_village ON beat_villages(village_id);

    CREATE TABLE IF NOT EXISTS beat_schedules (
      beat_id TEXT PRIMARY KEY,
      frequency TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      start_date TEXT NOT NULL,
      end_date TEXT,
      next_scheduled_date TEXT,
      last_run_date TEXT,
      is_manual_active INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (beat_id) REFERENCES beats_master(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS salesman_beat_assignments (
      id TEXT PRIMARY KEY,
      salesman_id TEXT NOT NULL,
      salesman_name TEXT NOT NULL,
      salesman_employee_id TEXT,
      beat_id TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      allow_overlap_exception INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      assigned_by_id TEXT NOT NULL,
      assigned_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (beat_id) REFERENCES beats_master(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sba_salesman ON salesman_beat_assignments(salesman_id, status);
    CREATE INDEX IF NOT EXISTS idx_sba_beat ON salesman_beat_assignments(beat_id, status);

    CREATE TABLE IF NOT EXISTS beat_change_requests (
      id TEXT PRIMARY KEY,
      request_number TEXT NOT NULL UNIQUE,
      salesman_id TEXT NOT NULL,
      salesman_name TEXT NOT NULL,
      salesman_employee_id TEXT,
      request_type TEXT NOT NULL,
      old_beat_ids_json TEXT NOT NULL DEFAULT '[]',
      old_beat_names_json TEXT NOT NULL DEFAULT '[]',
      requested_beat_ids_json TEXT NOT NULL DEFAULT '[]',
      requested_beat_names_json TEXT NOT NULL DEFAULT '[]',
      old_village_ids_json TEXT NOT NULL DEFAULT '[]',
      old_village_names_json TEXT NOT NULL DEFAULT '[]',
      new_village_ids_json TEXT NOT NULL DEFAULT '[]',
      new_village_names_json TEXT NOT NULL DEFAULT '[]',
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      review_note TEXT,
      reviewed_by_id TEXT,
      reviewed_by_name TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bcr_status ON beat_change_requests(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS beat_assignment_history (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      salesman_id TEXT,
      salesman_name TEXT,
      beat_id TEXT,
      beat_name TEXT,
      old_snapshot_json TEXT,
      new_snapshot_json TEXT,
      reason TEXT,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bah_created ON beat_assignment_history(created_at DESC);
  `);
}

function runInTx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

function recordBeatHistory(entry: {
  entityType: 'VILLAGE' | 'BEAT' | 'ASSIGNMENT' | 'CHANGE_REQUEST';
  entityId: string;
  action: string;
  salesmanId?: string;
  salesmanName?: string;
  beatId?: string;
  beatName?: string;
  oldSnapshot?: unknown;
  newSnapshot?: unknown;
  reason?: string;
  actor: { id?: string; name: string; role: string };
}) {
  db.prepare(`
    INSERT INTO beat_assignment_history (
      id, entity_type, entity_id, action, salesman_id, salesman_name,
      beat_id, beat_name, old_snapshot_json, new_snapshot_json, reason,
      actor_id, actor_name, actor_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `bah-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    entry.entityType,
    entry.entityId,
    entry.action,
    entry.salesmanId || null,
    entry.salesmanName || null,
    entry.beatId || null,
    entry.beatName || null,
    entry.oldSnapshot !== undefined ? JSON.stringify(entry.oldSnapshot) : null,
    entry.newSnapshot !== undefined ? JSON.stringify(entry.newSnapshot) : null,
    entry.reason || null,
    entry.actor.id || 'system',
    entry.actor.name || 'System',
    entry.actor.role || 'ADMIN',
    new Date().toISOString()
  );
}

/**
 * Idempotently migrates existing kv_state villages, beats, and assignments into the
 * normalized SQLite tables on first access (and keeps any newly added legacy records in sync).
 */
export function ensureBeatSystemBootstrapped(state: DbState) {
  const now = new Date().toISOString();
  const today = todayIstIso();

  // 1. Seed / sync villages from state.villages into village_master if missing
  const existingVilIds = new Set<string>(
    (db.prepare('SELECT id FROM village_master').all() as Array<{ id: string }>).map((r) => r.id)
  );
  const existingVilKeys = new Set<string>(
    (db.prepare('SELECT LOWER(TRIM(name)) AS n, LOWER(TRIM(district)) AS d FROM village_master').all() as Array<{ n: string; d: string }>)
      .map((r) => `${r.n}::${r.d}`)
  );

  for (let i = 0; i < (state.villages || []).length; i++) {
    const v = state.villages[i];
    if (!v || !v.id || !v.name) continue;
    const dist = (v.district || 'Sitapur').trim();
    const key = `${v.name.trim().toLowerCase()}::${dist.toLowerCase()}`;
    if (existingVilIds.has(v.id) || existingVilKeys.has(key)) continue;
    const code = (v.villageCode || `VIL-${String(existingVilIds.size + 1).padStart(3, '0')}`).toUpperCase();
    try {
      db.prepare(`
        INSERT OR IGNORE INTO village_master (
          id, village_code, name, hindi_name, pincode, tehsil, district, state,
          area_id, status, notes, created_at, created_by_id, created_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        v.id,
        code,
        v.name.trim(),
        v.hindiName || null,
        v.pincode || '',
        v.tehsil || null,
        dist,
        (v as VillageRecord & { state?: string }).state || 'Uttar Pradesh',
        v.areaId || null,
        v.isActive === false ? 'INACTIVE' : 'ACTIVE',
        v.remarks || v.notes || null,
        v.createdAt || now,
        'system',
        'System Seed',
        v.updatedAt || now
      );
      existingVilIds.add(v.id);
      existingVilKeys.add(key);
    } catch {
      // ignore duplicate code/name conflict during initial migration
    }
  }

  // Ensure any retailer village name also exists if village_master is empty
  const vilByName = new Map<string, string>();
  for (const row of db.prepare('SELECT id, name FROM village_master').all() as Array<{ id: string; name: string }>) {
    vilByName.set(row.name.trim().toLowerCase(), row.id);
  }

  // 2. Seed / sync beats from state.beats into beats_master + beat_villages + beat_schedules
  const existingBeatIds = new Set<string>(
    (db.prepare('SELECT id FROM beats_master').all() as Array<{ id: string }>).map((r) => r.id)
  );

  for (let i = 0; i < (state.beats || []).length; i++) {
    const b = state.beats[i];
    if (!b || !b.id || !b.name) continue;
    if (existingBeatIds.has(b.id)) continue;

    const rawFreq = String(b.visitFrequency || 'WEEKLY').toUpperCase();
    const freq: BeatFrequencyType =
      rawFreq === 'DAILY'
        ? 'DAILY'
        : rawFreq === 'FORTNIGHTLY' || rawFreq === 'ALTERNATE_WEEK'
        ? 'ALTERNATE_WEEK'
        : rawFreq === 'MONTHLY'
        ? 'MONTHLY'
        : rawFreq === 'CUSTOM'
        ? 'CUSTOM'
        : rawFreq === 'MANUAL'
        ? 'MANUAL'
        : 'WEEKLY';

    const dayUp = String(b.dayOfWeek || 'MONDAY').toUpperCase();
    const sched: BeatScheduleConfig =
      freq === 'WEEKLY' || freq === 'ALTERNATE_WEEK'
        ? {
            daysOfWeek: DAY_INDEX[dayUp] !== undefined ? [WEEKDAY_NAMES[DAY_INDEX[dayUp]]] : ['MONDAY'],
            alternateIntervalWeeks: freq === 'ALTERNATE_WEEK' ? 2 : undefined,
            alternateStartWeek: freq === 'ALTERNATE_WEEK' ? today : undefined,
          }
        : {};
    const calc = computeNextScheduledBeatDate(freq, sched, today);
    const beatCode = (b.beatCode || `BT-${String(existingBeatIds.size + 1).padStart(2, '0')}`).toUpperCase();

    try {
      db.prepare(`
        INSERT OR IGNORE INTO beats_master (
          id, beat_code, name, area_id, area_name, frequency, schedule_json,
          start_date, end_date, next_scheduled_date, assigned_salesman_id, assigned_salesman_name,
          backup_salesman_id, backup_salesman_name, route_sequence, status, notes,
          created_at, created_by_id, created_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        b.id,
        beatCode,
        b.name.trim(),
        b.areaId || null,
        b.areaName || null,
        freq,
        JSON.stringify(sched),
        today,
        null,
        calc.nextDate,
        b.assignedSalesmanId || null,
        b.assignedSalesmanName || state.users.find((u) => u.id === b.assignedSalesmanId)?.name || null,
        b.backupSalesmanId || null,
        b.backupSalesmanName || null,
        Number(b.routeSequence || i + 1),
        b.isActive === false ? 'INACTIVE' : 'ACTIVE',
        null,
        now,
        'system',
        'System Seed',
        now
      );

      db.prepare(`
        INSERT OR IGNORE INTO beat_schedules (
          beat_id, frequency, config_json, start_date, end_date, next_scheduled_date, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(b.id, freq, JSON.stringify(sched), today, null, calc.nextDate, now);

      // Attach matching villages from village_master (either by v.beatId or b.villageList)
      const matchedIds: string[] = [];
      for (const v of state.villages || []) {
        if (v.beatId === b.id && existingVilIds.has(v.id) && !matchedIds.includes(v.id)) {
          matchedIds.push(v.id);
        }
      }
      for (const vName of b.villageList || []) {
        const vid = vilByName.get(String(vName || '').trim().toLowerCase());
        if (vid && !matchedIds.includes(vid)) matchedIds.push(vid);
      }
      matchedIds.forEach((vid, idx) => {
        db.prepare(`
          INSERT OR IGNORE INTO beat_villages (id, beat_id, village_id, sequence_order, added_at, added_by)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(`bv-${b.id}-${vid}`, b.id, vid, idx + 1, now, 'System Seed');
      });

      // Seed active salesman_beat_assignments if beat already has an assigned salesman
      if (b.assignedSalesmanId) {
        const sm = state.users.find((u) => u.id === b.assignedSalesmanId);
        if (sm) {
          db.prepare(`
            INSERT OR IGNORE INTO salesman_beat_assignments (
              id, salesman_id, salesman_name, salesman_employee_id, beat_id,
              start_date, end_date, status, allow_overlap_exception, notes,
              assigned_by_id, assigned_by_name, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            `sba-seed-${b.id}-${sm.id}`,
            sm.id,
            sm.name,
            sm.employeeId || null,
            b.id,
            today,
            null,
            b.isActive === false ? 'INACTIVE' : 'ACTIVE',
            0,
            'Migrated from existing beat assignment',
            'system',
            'System Seed',
            now,
            now
          );
        }
      }
      existingBeatIds.add(b.id);
    } catch {
      // ignore conflict on initial migration
    }
  }
}

/**
 * Mirrors normalized village_master, beats_master, beat_villages, and salesman_beat_assignments
 * back into kv_state so legacy modules (Public Catalog, Shopkeeper Registration, Delivery, Reports)
 * stay 100% consistent without duplicating data sources.
 */
function syncNormalizedToKvState(state: DbState) {
  const now = new Date().toISOString();
  const allVillages = db.prepare('SELECT * FROM village_master ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  const allBeats = db.prepare('SELECT * FROM beats_master ORDER BY route_sequence ASC, name ASC').all() as Array<Record<string, unknown>>;
  const allMappings = db.prepare('SELECT * FROM beat_villages ORDER BY sequence_order ASC').all() as Array<Record<string, unknown>>;
  const allAssignments = db.prepare("SELECT * FROM salesman_beat_assignments WHERE status = 'ACTIVE'").all() as Array<Record<string, unknown>>;

  const vilById = new Map<string, Record<string, unknown>>();
  allVillages.forEach((v) => vilById.set(String(v.id), v));

  const beatById = new Map<string, Record<string, unknown>>();
  allBeats.forEach((b) => beatById.set(String(b.id), b));

  const mappingsByBeat = new Map<string, string[]>();
  const mappingsByVillage = new Map<string, string[]>();
  for (const m of allMappings) {
    const bid = String(m.beat_id);
    const vid = String(m.village_id);
    if (!mappingsByBeat.has(bid)) mappingsByBeat.set(bid, []);
    mappingsByBeat.get(bid)!.push(vid);
    if (!mappingsByVillage.has(vid)) mappingsByVillage.set(vid, []);
    mappingsByVillage.get(vid)!.push(bid);
  }

  // Primary active salesman per beat from salesman_beat_assignments
  const activeSalesmanByBeat = new Map<string, { salesmanId: string; salesmanName: string }>();
  for (const a of allAssignments) {
    const bid = String(a.beat_id);
    if (!activeSalesmanByBeat.has(bid)) {
      activeSalesmanByBeat.set(bid, {
        salesmanId: String(a.salesman_id),
        salesmanName: String(a.salesman_name),
      });
    }
  }

  // Sync state.beats
  const existingBeatMap = new Map(state.beats.map((b) => [b.id, b]));
  state.beats = allBeats.map((b) => {
    const bid = String(b.id);
    const prev = existingBeatMap.get(bid);
    const vids = mappingsByBeat.get(bid) || [];
    const vNames = vids.map((vid) => String(vilById.get(vid)?.name || '')).filter(Boolean);
    const sched = safeParseJson<BeatScheduleConfig>(String(b.schedule_json || '{}'), {});
    const primaryDay =
      sched.daysOfWeek?.[0] ||
      (String(b.frequency) === 'DAILY' ? 'DAILY' : String(b.frequency));
    const smInfo = activeSalesmanByBeat.get(bid);
    const shopCount = state.retailers.filter(
      (r) =>
        (r.villageId && vids.includes(r.villageId)) ||
        vNames.some((vn) => vn.toLowerCase() === (r.village || '').toLowerCase())
    ).length;

    const mappedFreq: Beat['visitFrequency'] =
      b.frequency === 'DAILY'
        ? 'DAILY'
        : b.frequency === 'ALTERNATE_WEEK'
        ? 'FORTNIGHTLY'
        : b.frequency === 'WEEKLY'
        ? 'WEEKLY'
        : 'CUSTOM';

    return {
      ...(prev || {}),
      id: bid,
      beatCode: String(b.beat_code),
      name: String(b.name),
      areaId: b.area_id ? String(b.area_id) : undefined,
      areaName: b.area_name ? String(b.area_name) : undefined,
      villageList: vNames,
      assignedSalesmanId: smInfo?.salesmanId || (b.assigned_salesman_id ? String(b.assigned_salesman_id) : ''),
      assignedSalesmanName: smInfo?.salesmanName || (b.assigned_salesman_name ? String(b.assigned_salesman_name) : undefined),
      backupSalesmanId: b.backup_salesman_id ? String(b.backup_salesman_id) : undefined,
      backupSalesmanName: b.backup_salesman_name ? String(b.backup_salesman_name) : undefined,
      visitFrequency: mappedFreq,
      dayOfWeek: primaryDay,
      routeSequence: Number(b.route_sequence || 1),
      isActive: String(b.status) === 'ACTIVE',
      totalShops: shopCount,
    };
  });

  // Sync state.villages
  const existingVilMap = new Map(state.villages.map((v) => [v.id, v]));
  state.villages = allVillages.map((v) => {
    const vid = String(v.id);
    const prev = existingVilMap.get(vid);
    const linkedBeatIds = mappingsByVillage.get(vid) || [];
    const firstBeat = linkedBeatIds[0] ? beatById.get(linkedBeatIds[0]) : undefined;
    const activeSmForVil = linkedBeatIds.map((bid) => activeSalesmanByBeat.get(bid)).find(Boolean);
    const areaObj = v.area_id ? state.areas.find((a) => a.id === String(v.area_id)) : undefined;

    return {
      ...(prev || {}),
      id: vid,
      villageCode: v.village_code ? String(v.village_code) : prev?.villageCode,
      name: String(v.name),
      hindiName: v.hindi_name ? String(v.hindi_name) : undefined,
      pincode: String(v.pincode || ''),
      tehsil: v.tehsil ? String(v.tehsil) : undefined,
      district: String(v.district || ''),
      state: String(v.state || 'Rajasthan'),
      areaId: v.area_id ? String(v.area_id) : firstBeat?.area_id ? String(firstBeat.area_id) : undefined,
      areaName: areaObj?.areaName || (firstBeat?.area_name ? String(firstBeat.area_name) : undefined),
      beatId: firstBeat ? String(firstBeat.id) : undefined,
      beatName: firstBeat ? String(firstBeat.name) : undefined,
      assignedSalesmanId: activeSmForVil?.salesmanId || undefined,
      assignedSalesmanName: activeSmForVil?.salesmanName || undefined,
      scheduleType: prev?.scheduleType || 'WEEKLY',
      visitDays: prev?.visitDays || ['MONDAY'],
      frequencyDays: prev?.frequencyDays || 7,
      routePriority: prev?.routePriority || 2,
      assignedShopIds: state.retailers
        .filter((r) => r.villageId === vid || (r.village || '').toLowerCase() === String(v.name).toLowerCase())
        .map((r) => r.id),
      isActive: String(v.status) === 'ACTIVE',
      notes: v.notes ? String(v.notes) : undefined,
      remarks: v.notes ? String(v.notes) : undefined,
      createdAt: String(v.created_at || now),
      updatedAt: String(v.updated_at || now),
    } as VillageRecord;
  });

  // Sync active Salesman Beat Assignments into state.salesmanAreaAssignments (grouped per salesman)
  const assignmentsBySalesman = new Map<string, Array<Record<string, unknown>>>();
  for (const a of allAssignments) {
    const sid = String(a.salesman_id);
    if (!assignmentsBySalesman.has(sid)) assignmentsBySalesman.set(sid, []);
    assignmentsBySalesman.get(sid)!.push(a);
  }
  const nonBeatLegacy = (state.salesmanAreaAssignments || []).filter((a) => !a.id.startsWith('sba-sync-'));
  const syncedAssignments: SalesmanAreaAssignment[] = [];
  for (const [sid, list] of assignmentsBySalesman.entries()) {
    const beatIds = Array.from(new Set(list.map((a) => String(a.beat_id))));
    const villageIds = Array.from(new Set(beatIds.flatMap((bid) => mappingsByBeat.get(bid) || [])));
    const areaIds = Array.from(
      new Set(
        beatIds
          .map((bid) => beatById.get(bid)?.area_id)
          .filter(Boolean)
          .map(String)
      )
    );
    const vilNames = new Set(villageIds.map((vid) => String(vilById.get(vid)?.name || '').toLowerCase()).filter(Boolean));
    const shopIds = state.retailers
      .filter(
        (r) =>
          r.status === 'APPROVED' &&
          ((r.villageId && villageIds.includes(r.villageId)) || vilNames.has((r.village || '').toLowerCase()))
      )
      .map((r) => r.id);
    const first = list[0];
    syncedAssignments.push({
      id: `sba-sync-${sid}`,
      salesmanId: sid,
      salesmanName: String(first.salesman_name),
      salesmanEmployeeId: first.salesman_employee_id ? String(first.salesman_employee_id) : undefined,
      assignmentMode: 'SELECTIVE',
      areaIds,
      beatIds,
      villageIds,
      routeSequenceVillages: villageIds,
      shopIds,
      visitFrequency: 'WEEKLY',
      effectiveDate: String(first.start_date || todayIstIso()),
      status: 'ACTIVE',
      notes: `Synced from ${beatIds.length} assigned beat(s)`,
      assignedById: String(first.assigned_by_id || 'system'),
      assignedByName: String(first.assigned_by_name || 'System'),
      createdAt: String(first.created_at || now),
      updatedAt: now,
    });
  }
  state.salesmanAreaAssignments = [...syncedAssignments, ...nonBeatLegacy.filter((a) => !assignmentsBySalesman.has(a.salesmanId))];
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function buildOverviewPayload(state: DbState) {
  const today = todayIstIso();
  const villagesRows = db.prepare('SELECT * FROM village_master ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  const beatsRows = db.prepare('SELECT * FROM beats_master ORDER BY route_sequence ASC, created_at DESC').all() as Array<Record<string, unknown>>;
  const bvRows = db.prepare('SELECT * FROM beat_villages ORDER BY sequence_order ASC').all() as Array<Record<string, unknown>>;
  const assignRows = db.prepare('SELECT * FROM salesman_beat_assignments ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  const reqRows = db.prepare('SELECT * FROM beat_change_requests ORDER BY created_at DESC LIMIT 100').all() as Array<Record<string, unknown>>;
  const histRows = db.prepare('SELECT * FROM beat_assignment_history ORDER BY created_at DESC LIMIT 150').all() as Array<Record<string, unknown>>;

  // Count shops per village (by villageId first, falling back to exact case-insensitive name match for legacy retailers)
  const shopsByVillageId = new Map<string, typeof state.retailers>();
  for (const v of villagesRows) {
    const vid = String(v.id);
    const vNameLower = String(v.name || '').trim().toLowerCase();
    const matched = state.retailers.filter(
      (r) =>
        r.status !== 'BLOCKED' &&
        (r.villageId === vid || (!r.villageId && (r.village || '').trim().toLowerCase() === vNameLower))
    );
    shopsByVillageId.set(vid, matched);
  }

  const beatMap = new Map<string, Record<string, unknown>>();
  beatsRows.forEach((b) => beatMap.set(String(b.id), b));

  const vilMap = new Map<string, Record<string, unknown>>();
  villagesRows.forEach((v) => vilMap.set(String(v.id), v));

  const beatsForVillage = new Map<string, Array<{ beatId: string; beatName: string; beatCode: string }>>();
  const villagesForBeat = new Map<string, Array<{ villageId: string; sequenceOrder: number }>>();
  for (const m of bvRows) {
    const bid = String(m.beat_id);
    const vid = String(m.village_id);
    const bObj = beatMap.get(bid);
    if (bObj) {
      if (!beatsForVillage.has(vid)) beatsForVillage.set(vid, []);
      beatsForVillage.get(vid)!.push({
        beatId: bid,
        beatName: String(bObj.name),
        beatCode: String(bObj.beat_code),
      });
    }
    if (!villagesForBeat.has(bid)) villagesForBeat.set(bid, []);
    villagesForBeat.get(bid)!.push({
      villageId: vid,
      sequenceOrder: Number(m.sequence_order || 1),
    });
  }

  const villagesDto: NormalizedVillageDto[] = villagesRows.map((v) => {
    const vid = String(v.id);
    const linkedBeats = beatsForVillage.get(vid) || [];
    const shops = shopsByVillageId.get(vid) || [];
    return {
      id: vid,
      villageCode: String(v.village_code || ''),
      name: String(v.name),
      hindiName: v.hindi_name ? String(v.hindi_name) : undefined,
      pincode: String(v.pincode || ''),
      tehsil: v.tehsil ? String(v.tehsil) : undefined,
      district: String(v.district || ''),
      state: String(v.state || 'Rajasthan'),
      areaId: v.area_id ? String(v.area_id) : undefined,
      status: String(v.status) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      notes: v.notes ? String(v.notes) : undefined,
      createdAt: String(v.created_at),
      createdById: v.created_by_id ? String(v.created_by_id) : undefined,
      createdByName: v.created_by_name ? String(v.created_by_name) : undefined,
      updatedAt: String(v.updated_at),
      beatCount: linkedBeats.length,
      shopCount: shops.length,
      assignedBeats: linkedBeats,
    };
  });

  // Visits today lookup by retailerId
  const visitedShopIdsToday = new Set<string>(
    (state.shopVisits || [])
      .filter((sv) => (sv.visitDate || (sv.startTime || '').slice(0, 10)) === today)
      .map((sv) => sv.retailerId)
  );

  const beatsDto: NormalizedBeatDto[] = beatsRows.map((b) => {
    const bid = String(b.id);
    const freq = (String(b.frequency || 'WEEKLY') as BeatFrequencyType);
    const schedule = safeParseJson<BeatScheduleConfig>(String(b.schedule_json || '{}'), {});
    const calc = computeNextScheduledBeatDate(
      freq,
      schedule,
      String(b.start_date || today),
      b.end_date ? String(b.end_date) : null
    );
    const mapped = villagesForBeat.get(bid) || [];
    const beatVillages = mapped
      .map((m) => {
        const vRow = vilMap.get(m.villageId);
        if (!vRow) return null;
        return {
          id: m.villageId,
          villageCode: String(vRow.village_code || ''),
          name: String(vRow.name),
          pincode: String(vRow.pincode || ''),
          district: String(vRow.district || ''),
          state: String(vRow.state || ''),
          status: (String(vRow.status) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') as 'ACTIVE' | 'INACTIVE',
          sequenceOrder: m.sequenceOrder,
          shopCount: (shopsByVillageId.get(m.villageId) || []).length,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const uniqueShopIds = new Set<string>();
    beatVillages.forEach((bv) => {
      (shopsByVillageId.get(bv.id) || []).forEach((s) => uniqueShopIds.add(s.id));
    });
    const completedToday = Array.from(uniqueShopIds).filter((sid) => visitedShopIdsToday.has(sid)).length;

    const activeSalesmen = assignRows
      .filter((a) => String(a.beat_id) === bid && String(a.status) === 'ACTIVE')
      .map((a) => ({
        assignmentId: String(a.id),
        salesmanId: String(a.salesman_id),
        salesmanName: String(a.salesman_name),
        startDate: String(a.start_date),
        endDate: a.end_date ? String(a.end_date) : undefined,
        status: String(a.status),
      }));

    return {
      id: bid,
      beatCode: String(b.beat_code),
      name: String(b.name),
      areaId: b.area_id ? String(b.area_id) : undefined,
      areaName: b.area_name ? String(b.area_name) : undefined,
      frequency: freq,
      schedule,
      scheduleSummary: calc.summary,
      startDate: String(b.start_date || today),
      endDate: b.end_date ? String(b.end_date) : undefined,
      nextScheduledDate: calc.nextDate,
      isActiveToday: String(b.status) === 'ACTIVE' && calc.isActiveToday,
      assignedSalesmanId: activeSalesmen[0]?.salesmanId || (b.assigned_salesman_id ? String(b.assigned_salesman_id) : undefined),
      assignedSalesmanName: activeSalesmen[0]?.salesmanName || (b.assigned_salesman_name ? String(b.assigned_salesman_name) : undefined),
      backupSalesmanId: b.backup_salesman_id ? String(b.backup_salesman_id) : undefined,
      backupSalesmanName: b.backup_salesman_name ? String(b.backup_salesman_name) : undefined,
      routeSequence: Number(b.route_sequence || 1),
      status: String(b.status) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      notes: b.notes ? String(b.notes) : undefined,
      createdAt: String(b.created_at),
      createdById: b.created_by_id ? String(b.created_by_id) : undefined,
      createdByName: b.created_by_name ? String(b.created_by_name) : undefined,
      updatedAt: String(b.updated_at),
      villageIds: beatVillages.map((bv) => bv.id),
      villages: beatVillages,
      totalShops: uniqueShopIds.size,
      completedVisitsToday: completedToday,
      pendingVisitsToday: Math.max(0, uniqueShopIds.size - completedToday),
      activeSalesmen,
    };
  });

  const assignmentsDto = assignRows.map((a) => {
    const bObj = beatsDto.find((b) => b.id === String(a.beat_id));
    return {
      id: String(a.id),
      salesmanId: String(a.salesman_id),
      salesmanName: String(a.salesman_name),
      salesmanEmployeeId: a.salesman_employee_id ? String(a.salesman_employee_id) : undefined,
      beatId: String(a.beat_id),
      beatName: bObj?.name || String(a.beat_id),
      beatCode: bObj?.beatCode || '',
      frequency: bObj?.frequency || 'WEEKLY',
      scheduleSummary: bObj?.scheduleSummary || '',
      nextScheduledDate: bObj?.nextScheduledDate || null,
      villageCount: bObj?.villages.length || 0,
      villages: bObj?.villages || [],
      startDate: String(a.start_date),
      endDate: a.end_date ? String(a.end_date) : undefined,
      status: String(a.status) as 'ACTIVE' | 'INACTIVE' | 'PAUSED' | 'ENDED',
      allowOverlapException: Number(a.allow_overlap_exception || 0) === 1,
      notes: a.notes ? String(a.notes) : undefined,
      assignedById: String(a.assigned_by_id),
      assignedByName: String(a.assigned_by_name),
      createdAt: String(a.created_at),
      updatedAt: String(a.updated_at),
    };
  });

  const changeRequestsDto = reqRows.map((r) => ({
    id: String(r.id),
    requestNumber: String(r.request_number),
    salesmanId: String(r.salesman_id),
    salesmanName: String(r.salesman_name),
    salesmanEmployeeId: r.salesman_employee_id ? String(r.salesman_employee_id) : undefined,
    requestType: String(r.request_type),
    oldBeatIds: safeParseJson<string[]>(String(r.old_beat_ids_json), []),
    oldBeatNames: safeParseJson<string[]>(String(r.old_beat_names_json), []),
    requestedBeatIds: safeParseJson<string[]>(String(r.requested_beat_ids_json), []),
    requestedBeatNames: safeParseJson<string[]>(String(r.requested_beat_names_json), []),
    oldVillageIds: safeParseJson<string[]>(String(r.old_village_ids_json), []),
    oldVillageNames: safeParseJson<string[]>(String(r.old_village_names_json), []),
    newVillageIds: safeParseJson<string[]>(String(r.new_village_ids_json), []),
    newVillageNames: safeParseJson<string[]>(String(r.new_village_names_json), []),
    reason: String(r.reason),
    status: String(r.status) as 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLARIFICATION_REQUIRED',
    reviewNote: r.review_note ? String(r.review_note) : undefined,
    reviewedById: r.reviewed_by_id ? String(r.reviewed_by_id) : undefined,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const historyDto = histRows.map((h) => ({
    id: String(h.id),
    entityType: String(h.entity_type),
    entityId: String(h.entity_id),
    action: String(h.action),
    salesmanId: h.salesman_id ? String(h.salesman_id) : undefined,
    salesmanName: h.salesman_name ? String(h.salesman_name) : undefined,
    beatId: h.beat_id ? String(h.beat_id) : undefined,
    beatName: h.beat_name ? String(h.beat_name) : undefined,
    oldSnapshot: safeParseJson(h.old_snapshot_json ? String(h.old_snapshot_json) : null, null),
    newSnapshot: safeParseJson(h.new_snapshot_json ? String(h.new_snapshot_json) : null, null),
    reason: h.reason ? String(h.reason) : undefined,
    actorId: String(h.actor_id),
    actorName: String(h.actor_name),
    actorRole: String(h.actor_role),
    createdAt: String(h.created_at),
  }));

  return {
    today,
    villages: villagesDto,
    beats: beatsDto,
    assignments: assignmentsDto,
    changeRequests: changeRequestsDto,
    history: historyDto,
    salesmen: state.users
      .filter((u) => u.role === 'SALESMAN')
      .map((u) => ({
        id: u.id,
        name: u.name,
        employeeId: u.employeeId,
        phone: u.phone,
        status: u.status,
      })),
  };
}

/**
 * Detect village-level conflicts with OTHER salesmen's active beat assignments,
 * AND duplicate active village assignments for the SAME salesman across multiple beats.
 */
function detectBeatAssignmentConflicts(salesmanId: string, beatIds: string[]) {
  if (beatIds.length === 0) {
    return {
      otherSalesmanConflicts: [] as BeatAssignmentConflict[],
      sameSalesmanOverlapVillages: [] as Array<{ villageId: string; villageName: string; beatNames: string[] }>,
      combinedVillages: [] as Array<{ id: string; name: string; pincode: string; district: string; state: string; beatNames: string[] }>,
    };
  }

  const placeholders = beatIds.map(() => '?').join(',');
  const selectedBeatVillages = db
    .prepare(
      `SELECT bv.beat_id, bm.name AS beat_name, bm.beat_code, vm.id AS village_id, vm.name AS village_name, vm.pincode, vm.district, vm.state
       FROM beat_villages bv
       JOIN beats_master bm ON bm.id = bv.beat_id
       JOIN village_master vm ON vm.id = bv.village_id
       WHERE bv.beat_id IN (${placeholders})
       ORDER BY bm.route_sequence ASC, bv.sequence_order ASC`
    )
    .all(...beatIds) as Array<{
    beat_id: string;
    beat_name: string;
    beat_code: string;
    village_id: string;
    village_name: string;
    pincode: string;
    district: string;
    state: string;
  }>;

  const combinedMap = new Map<
    string,
    { id: string; name: string; pincode: string; district: string; state: string; beatNames: string[] }
  >();
  for (const row of selectedBeatVillages) {
    const existing = combinedMap.get(row.village_id);
    if (existing) {
      if (!existing.beatNames.includes(row.beat_name)) existing.beatNames.push(row.beat_name);
    } else {
      combinedMap.set(row.village_id, {
        id: row.village_id,
        name: row.village_name,
        pincode: row.pincode || '',
        district: row.district || '',
        state: row.state || '',
        beatNames: [row.beat_name],
      });
    }
  }

  // Also check existing active beats already assigned to the SAME salesman
  const existingSameSalesmanRows = db
    .prepare(
      `SELECT sba.beat_id, bm.name AS beat_name, bv.village_id, vm.name AS village_name
       FROM salesman_beat_assignments sba
       JOIN beats_master bm ON bm.id = sba.beat_id
       JOIN beat_villages bv ON bv.beat_id = sba.beat_id
       JOIN village_master vm ON vm.id = bv.village_id
       WHERE sba.salesman_id = ? AND sba.status = 'ACTIVE' AND sba.beat_id NOT IN (${placeholders})`
    )
    .all(salesmanId, ...beatIds) as Array<{
    beat_id: string;
    beat_name: string;
    village_id: string;
    village_name: string;
  }>;

  const sameSalesmanOverlapMap = new Map<string, { villageId: string; villageName: string; beatNames: string[] }>();
  for (const item of combinedMap.values()) {
    if (item.beatNames.length > 1) {
      sameSalesmanOverlapMap.set(item.id, {
        villageId: item.id,
        villageName: item.name,
        beatNames: [...item.beatNames],
      });
    }
  }
  for (const row of existingSameSalesmanRows) {
    if (combinedMap.has(row.village_id)) {
      const target = sameSalesmanOverlapMap.get(row.village_id) || {
        villageId: row.village_id,
        villageName: row.village_name,
        beatNames: [...(combinedMap.get(row.village_id)?.beatNames || [])],
      };
      if (!target.beatNames.includes(row.beat_name)) target.beatNames.push(row.beat_name);
      sameSalesmanOverlapMap.set(row.village_id, target);
    }
  }

  const targetVillageIds = Array.from(combinedMap.keys());
  const otherSalesmanConflicts: BeatAssignmentConflict[] = [];

  if (targetVillageIds.length > 0) {
    const vPlaceholders = targetVillageIds.map(() => '?').join(',');
    const activeOtherRows = db
      .prepare(
        `SELECT sba.id AS assignment_id, sba.salesman_id, sba.salesman_name, sba.status AS assignment_status,
                sba.beat_id, bm.name AS beat_name, bm.beat_code,
                vm.id AS village_id, vm.name AS village_name, vm.pincode
         FROM salesman_beat_assignments sba
         JOIN beats_master bm ON bm.id = sba.beat_id
         JOIN beat_villages bv ON bv.beat_id = sba.beat_id
         JOIN village_master vm ON vm.id = bv.village_id
         WHERE sba.status = 'ACTIVE'
           AND sba.salesman_id != ?
           AND bv.village_id IN (${vPlaceholders})`
      )
      .all(salesmanId, ...targetVillageIds) as Array<{
      assignment_id: string;
      salesman_id: string;
      salesman_name: string;
      assignment_status: string;
      beat_id: string;
      beat_name: string;
      beat_code: string;
      village_id: string;
      village_name: string;
      pincode: string;
    }>;

    const seen = new Set<string>();
    for (const r of activeOtherRows) {
      const k = `${r.village_id}::${r.salesman_id}::${r.beat_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      otherSalesmanConflicts.push({
        villageId: r.village_id,
        villageName: r.village_name,
        pincode: r.pincode || '',
        existingSalesmanId: r.salesman_id,
        existingSalesmanName: r.salesman_name,
        existingBeatId: r.beat_id,
        existingBeatName: r.beat_name,
        existingBeatCode: r.beat_code || '',
        assignmentId: r.assignment_id,
        assignmentStatus: r.assignment_status,
      });
    }
  }

  return {
    otherSalesmanConflicts,
    sameSalesmanOverlapVillages: Array.from(sameSalesmanOverlapMap.values()),
    combinedVillages: Array.from(combinedMap.values()),
  };
}

export function registerBeatVillageRoutes(app: Express, ctx: BeatVillageRouteContext) {
  initNormalizedBeatTables();

  const { requireAuth, requireRoles, pushAudit, pushNotif, hasBillerWorkPerm } = ctx;

  function checkManagePerm(actor: StoredUser, res: Response): boolean {
    if (isAdminRole(actor.role)) return true;
    if (actor.role === 'BILLER') {
      const p = hasBillerWorkPerm(actor, 'manageAreasBeatsVillages');
      if (!p.allowed) {
        res.status(403).json({ error: p.reason || 'Permission required to manage villages & beats.' });
        return false;
      }
      return true;
    }
    res.status(403).json({ error: 'Only Admin or authorized Biller can perform this action.' });
    return false;
  }

  function checkAssignPerm(actor: StoredUser, res: Response): boolean {
    if (isAdminRole(actor.role)) return true;
    if (actor.role === 'BILLER') {
      const p = hasBillerWorkPerm(actor, 'assignSalesmanArea');
      if (!p.allowed) {
        res.status(403).json({ error: p.reason || 'Permission required to assign beats to salesmen.' });
        return false;
      }
      return true;
    }
    res.status(403).json({ error: 'Only Admin or authorized Biller can assign beats.' });
    return false;
  }

  // 1. MASTER OVERVIEW (Villages, Beats, Assignments, Change Requests, History)
  app.get('/api/beat-system/overview', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const state = loadState();
    ensureBeatSystemBootstrapped(state);
    res.json(buildOverviewPayload(state));
  });

  // 2. VILLAGE MASTER — CREATE
  app.post('/api/beat-system/villages', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkManagePerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const b = req.body || {};
    const name = String(b.name || '').trim();
    const district = String(b.district || '').trim();
    const stateName = String(b.state || 'Rajasthan').trim();
    const pincode = String(b.pincode || '').replace(/\D/g, '').slice(0, 6);
    const tehsil = b.tehsil ? String(b.tehsil).trim() : null;
    const status = String(b.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

    if (!name) {
      res.status(400).json({ error: 'Village Name is required.' });
      return;
    }
    if (!district) {
      res.status(400).json({ error: 'District is required.' });
      return;
    }
    if (pincode && pincode.length !== 6) {
      res.status(400).json({ error: 'PIN Code must be a valid 6-digit number.' });
      return;
    }

    // Check duplicate village name within the same district
    const dup = db
      .prepare('SELECT id, name, district FROM village_master WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND LOWER(TRIM(district)) = LOWER(TRIM(?))')
      .get(name, district) as { id: string; name: string; district: string } | undefined;
    if (dup) {
      res.status(409).json({
        error: `Village "${dup.name}" already exists in district "${dup.district}". Duplicate villages in the same district are not allowed.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM village_master').get() as { cnt: number };
    const villageCode = b.villageCode
      ? String(b.villageCode).trim().toUpperCase()
      : `VIL-${String((countRow?.cnt || 0) + 1).padStart(3, '0')}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
    const id = `vil-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    try {
      runInTx(() => {
        db.prepare(`
          INSERT INTO village_master (
            id, village_code, name, hindi_name, pincode, tehsil, district, state,
            area_id, status, notes, created_at, created_by_id, created_by_name, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id,
          villageCode,
          name,
          b.hindiName ? String(b.hindiName).trim() : null,
          pincode,
          tehsil,
          district,
          stateName,
          b.areaId ? String(b.areaId) : null,
          status,
          b.notes ? String(b.notes).trim() : null,
          now,
          actor.id,
          actor.name,
          now
        );

        recordBeatHistory({
          entityType: 'VILLAGE',
          entityId: id,
          action: 'VILLAGE_CREATED',
          newSnapshot: { id, villageCode, name, pincode, district, state: stateName, status },
          reason: 'Created in Village Master',
          actor,
        });
      });

      syncNormalizedToKvState(state);
      pushAudit(state, actor, 'VILLAGE_MGMT', `Created Village: ${name}`, `PIN: ${pincode || '-'} · District: ${district}, ${stateName}`, {
        module: 'VILLAGES',
        relatedId: id,
        village: name,
      });
      saveState(state);

      res.status(201).json({
        villageId: id,
        overview: buildOverviewPayload(state),
        bootstrap: buildBootstrapForUser(state, actor),
      });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Unable to create village (possible duplicate).',
      });
    }
  });

  // 3. VILLAGE MASTER — EDIT
  app.patch('/api/beat-system/villages/:id', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkManagePerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const existing = db.prepare('SELECT * FROM village_master WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Village not found.' });
      return;
    }

    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name).trim() : String(existing.name);
    const district = b.district !== undefined ? String(b.district).trim() : String(existing.district);
    const stateName = b.state !== undefined ? String(b.state).trim() : String(existing.state || 'Rajasthan');
    const pincode = b.pincode !== undefined ? String(b.pincode).replace(/\D/g, '').slice(0, 6) : String(existing.pincode || '');
    const status = b.status !== undefined ? (String(b.status).toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') : String(existing.status);

    if (!name || !district) {
      res.status(400).json({ error: 'Village Name and District are required.' });
      return;
    }
    if (pincode && pincode.length !== 6) {
      res.status(400).json({ error: 'PIN Code must be 6 digits.' });
      return;
    }

    const dup = db
      .prepare('SELECT id FROM village_master WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND LOWER(TRIM(district)) = LOWER(TRIM(?)) AND id != ?')
      .get(name, district, req.params.id);
    if (dup) {
      res.status(409).json({ error: `Duplicate village "${name}" already exists in district "${district}".` });
      return;
    }

    const now = new Date().toISOString();
    runInTx(() => {
      db.prepare(`
        UPDATE village_master
        SET name = ?, hindi_name = ?, pincode = ?, tehsil = ?, district = ?, state = ?,
            area_id = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        name,
        b.hindiName !== undefined ? String(b.hindiName).trim() || null : (existing.hindi_name ? String(existing.hindi_name) : null),
        pincode,
        b.tehsil !== undefined ? String(b.tehsil).trim() || null : (existing.tehsil ? String(existing.tehsil) : null),
        district,
        stateName,
        b.areaId !== undefined ? (b.areaId ? String(b.areaId) : null) : (existing.area_id ? String(existing.area_id) : null),
        status,
        b.notes !== undefined ? String(b.notes).trim() || null : (existing.notes ? String(existing.notes) : null),
        now,
        req.params.id
      );

      recordBeatHistory({
        entityType: 'VILLAGE',
        entityId: req.params.id,
        action: 'VILLAGE_UPDATED',
        oldSnapshot: { name: existing.name, pincode: existing.pincode, district: existing.district, state: existing.state, status: existing.status },
        newSnapshot: { name, pincode, district, state: stateName, status },
        reason: b.reason ? String(b.reason).trim() : 'Updated village details',
        actor,
      });
    });

    // Keep retailer village names aligned if village name was renamed
    if (name !== String(existing.name)) {
      state.retailers.forEach((r) => {
        if (r.villageId === req.params.id) r.village = name;
      });
    }

    syncNormalizedToKvState(state);
    pushAudit(state, actor, 'VILLAGE_MGMT', `Updated Village: ${name}`, `PIN: ${pincode || '-'} · District: ${district} · Status: ${status}`, {
      module: 'VILLAGES',
      relatedId: req.params.id,
      village: name,
    });
    saveState(state);

    res.json({
      overview: buildOverviewPayload(state),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // 4. VILLAGE MASTER — ACTIVATE / DEACTIVATE
  app.post('/api/beat-system/villages/:id/status', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkManagePerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const existing = db.prepare('SELECT * FROM village_master WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Village not found.' });
      return;
    }

    const nextStatus = String(req.body?.status || '').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const now = new Date().toISOString();

    runInTx(() => {
      db.prepare('UPDATE village_master SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, req.params.id);
      recordBeatHistory({
        entityType: 'VILLAGE',
        entityId: req.params.id,
        action: nextStatus === 'ACTIVE' ? 'VILLAGE_ACTIVATED' : 'VILLAGE_DEACTIVATED',
        oldSnapshot: { status: existing.status, name: existing.name },
        newSnapshot: { status: nextStatus, name: existing.name },
        reason: req.body?.reason ? String(req.body.reason) : `Marked ${nextStatus}`,
        actor,
      });
    });

    syncNormalizedToKvState(state);
    saveState(state);
    res.json({
      overview: buildOverviewPayload(state),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // 5. BEAT MANAGEMENT — CREATE BEAT (MULTIPLE VILLAGES FROM VILLAGE MASTER)
  app.post('/api/beat-system/beats', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkManagePerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Beat Name is required.' });
      return;
    }

    const rawVillageIds = Array.isArray(b.villageIds) ? b.villageIds.map((x: unknown) => String(x || '').trim()).filter(Boolean) : [];
    if (rawVillageIds.length === 0) {
      res.status(400).json({ error: 'Select at least 1 active village from Village Master for this Beat.' });
      return;
    }

    // Strict duplicate check inside same request
    const uniqueSet = new Set<string>();
    const dupIds: string[] = [];
    for (const vid of rawVillageIds) {
      if (uniqueSet.has(vid)) dupIds.push(vid);
      uniqueSet.add(vid);
    }
    if (dupIds.length > 0) {
      res.status(400).json({ error: 'Duplicate village detected in selection. The same village cannot be added twice to one Beat.' });
      return;
    }

    const villageIds = Array.from(uniqueSet);
    const placeholders = villageIds.map(() => '?').join(',');
    const foundVillages = db
      .prepare(`SELECT id, name, status FROM village_master WHERE id IN (${placeholders})`)
      .all(...villageIds) as Array<{ id: string; name: string; status: string }>;

    if (foundVillages.length !== villageIds.length) {
      res.status(400).json({ error: 'One or more selected villages do not exist in Village Master. Free-text village names are not allowed.' });
      return;
    }
    const inactive = foundVillages.filter((v) => v.status !== 'ACTIVE');
    if (inactive.length > 0) {
      res.status(400).json({
        error: `Inactive villages cannot be added to a new Beat: ${inactive.map((v) => v.name).join(', ')}`,
      });
      return;
    }

    const validFreqs: BeatFrequencyType[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'ALTERNATE_WEEK', 'CUSTOM', 'MANUAL'];
    const rawFreq = String(b.frequency || 'WEEKLY').toUpperCase() as BeatFrequencyType;
    const frequency: BeatFrequencyType = validFreqs.includes(rawFreq) ? rawFreq : 'WEEKLY';
    const schedule: BeatScheduleConfig = b.schedule && typeof b.schedule === 'object' ? b.schedule : {};
    const startDate = b.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.startDate)) ? String(b.startDate) : todayIstIso();
    const endDate = b.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.endDate)) ? String(b.endDate) : null;
    const status = String(b.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

    if (frequency === 'WEEKLY' && normalizeWeekdayList(schedule.daysOfWeek).length === 0) {
      res.status(400).json({ error: 'For Weekly frequency, select at least one day of the week.' });
      return;
    }

    const calc = computeNextScheduledBeatDate(frequency, schedule, startDate, endDate);
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM beats_master').get() as { cnt: number };
    const beatCode = b.beatCode
      ? String(b.beatCode).trim().toUpperCase()
      : `BEAT-${String((countRow?.cnt || 0) + 1).padStart(3, '0')}`;

    const codeExists = db.prepare('SELECT id FROM beats_master WHERE UPPER(beat_code) = UPPER(?)').get(beatCode);
    if (codeExists) {
      res.status(409).json({ error: `Beat Code "${beatCode}" already exists. Choose a unique code.` });
      return;
    }

    const areaObj = b.areaId ? state.areas.find((a) => a.id === String(b.areaId)) : undefined;
    const smObj = b.assignedSalesmanId ? state.users.find((u) => u.id === String(b.assignedSalesmanId) && u.role === 'SALESMAN') : undefined;
    const bsmObj = b.backupSalesmanId ? state.users.find((u) => u.id === String(b.backupSalesmanId) && u.role === 'SALESMAN') : undefined;

    const beatId = `beat-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();

    runInTx(() => {
      db.prepare(`
        INSERT INTO beats_master (
          id, beat_code, name, area_id, area_name, frequency, schedule_json,
          start_date, end_date, next_scheduled_date, assigned_salesman_id, assigned_salesman_name,
          backup_salesman_id, backup_salesman_name, route_sequence, status, notes,
          created_at, created_by_id, created_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        beatId,
        beatCode,
        name,
        areaObj?.id || null,
        areaObj?.areaName || null,
        frequency,
        JSON.stringify(schedule),
        startDate,
        endDate,
        calc.nextDate,
        smObj?.id || null,
        smObj?.name || null,
        bsmObj?.id || null,
        bsmObj?.name || null,
        Number(b.routeSequence || (countRow?.cnt || 0) + 1),
        status,
        b.notes ? String(b.notes).trim() : null,
        now,
        actor.id,
        actor.name,
        now
      );

      db.prepare(`
        INSERT INTO beat_schedules (
          beat_id, frequency, config_json, start_date, end_date, next_scheduled_date, is_manual_active, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(beatId, frequency, JSON.stringify(schedule), startDate, endDate, calc.nextDate, schedule.isManualActive ? 1 : 0, now);

      const insertBv = db.prepare(`
        INSERT INTO beat_villages (id, beat_id, village_id, sequence_order, added_at, added_by)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      villageIds.forEach((vid, idx) => {
        insertBv.run(`bv-${beatId}-${vid}`, beatId, vid, idx + 1, now, actor.name);
      });

      // If an optional Salesman was selected on Beat creation, create an active salesman_beat_assignment (only if no other-salesman conflict or allowConflictOverride)
      if (smObj) {
        db.prepare(`
          INSERT INTO salesman_beat_assignments (
            id, salesman_id, salesman_name, salesman_employee_id, beat_id,
            start_date, end_date, status, allow_overlap_exception, notes,
            assigned_by_id, assigned_by_name, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `sba-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          smObj.id,
          smObj.name,
          smObj.employeeId || null,
          beatId,
          startDate,
          endDate,
          status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
          0,
          'Assigned during Beat creation',
          actor.id,
          actor.name,
          now,
          now
        );
      }

      recordBeatHistory({
        entityType: 'BEAT',
        entityId: beatId,
        action: 'BEAT_CREATED',
        beatId,
        beatName: name,
        salesmanId: smObj?.id,
        salesmanName: smObj?.name,
        newSnapshot: {
          beatCode,
          name,
          frequency,
          schedule,
          startDate,
          endDate,
          status,
          villageCount: villageIds.length,
          villages: foundVillages.map((v) => ({ id: v.id, name: v.name })),
        },
        reason: `Created Beat with ${villageIds.length} village(s)`,
        actor,
      });
    });

    syncNormalizedToKvState(state);
    pushAudit(state, actor, 'AREA_MGMT', `Created Beat: ${name} (${beatCode})`, `Villages: ${villageIds.length} · Frequency: ${calc.summary} · Salesman: ${smObj?.name || 'Unassigned'}`, {
      module: 'VILLAGES',
      relatedId: beatId,
    });
    saveState(state);

    const overview = buildOverviewPayload(state);
    res.status(201).json({
      beat: overview.beats.find((x) => x.id === beatId),
      overview,
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // 6. BEAT MANAGEMENT — EDIT EXISTING BEAT (SAFE VILLAGE ADD/REMOVE + HISTORY)
  app.patch('/api/beat-system/beats/:id', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkManagePerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const beatId = req.params.id;
    const existing = db.prepare('SELECT * FROM beats_master WHERE id = ?').get(beatId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Beat not found.' });
      return;
    }

    const oldVillageRows = db
      .prepare(`SELECT bv.village_id, vm.name FROM beat_villages bv JOIN village_master vm ON vm.id = bv.village_id WHERE bv.beat_id = ? ORDER BY bv.sequence_order ASC`)
      .all(beatId) as Array<{ village_id: string; name: string }>;
    const oldVillageIds = oldVillageRows.map((r) => r.village_id);

    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name).trim() : String(existing.name);
    const beatCode = b.beatCode !== undefined ? String(b.beatCode).trim().toUpperCase() : String(existing.beat_code);
    if (!name) {
      res.status(400).json({ error: 'Beat Name cannot be empty.' });
      return;
    }
    const codeConflict = db.prepare('SELECT id FROM beats_master WHERE UPPER(beat_code) = UPPER(?) AND id != ?').get(beatCode, beatId);
    if (codeConflict) {
      res.status(409).json({ error: `Beat Code "${beatCode}" is already used by another Beat.` });
      return;
    }

    // Preserve existing villageIds if caller did not explicitly pass villageIds!
    let nextVillageIds = oldVillageIds;
    let foundNextVillages: Array<{ id: string; name: string; status: string }> = oldVillageRows.map((r) => ({
      id: r.village_id,
      name: r.name,
      status: 'ACTIVE',
    }));

    if (Array.isArray(b.villageIds)) {
      const rawIds = b.villageIds.map((x: unknown) => String(x || '').trim()).filter(Boolean);
      if (rawIds.length === 0) {
        res.status(400).json({ error: 'A Beat must have at least 1 village selected.' });
        return;
      }
      const dedup = new Set<string>();
      for (const vid of rawIds) {
        if (dedup.has(vid)) {
          res.status(400).json({ error: 'Duplicate village detected. Cannot attach the same village twice to one Beat.' });
          return;
        }
        dedup.add(vid);
      }
      nextVillageIds = Array.from(dedup);
      const placeholders = nextVillageIds.map(() => '?').join(',');
      foundNextVillages = db
        .prepare(`SELECT id, name, status FROM village_master WHERE id IN (${placeholders})`)
        .all(...nextVillageIds) as Array<{ id: string; name: string; status: string }>;

      if (foundNextVillages.length !== nextVillageIds.length) {
        res.status(400).json({ error: 'Invalid village IDs provided. All villages must come from Village Master.' });
        return;
      }

      // Disallow adding newly added INACTIVE villages (allow keeping already-attached ones)
      const newlyAddedInactive = foundNextVillages.filter(
        (v) => v.status !== 'ACTIVE' && !oldVillageIds.includes(v.id)
      );
      if (newlyAddedInactive.length > 0) {
        res.status(400).json({
          error: `Cannot add inactive villages: ${newlyAddedInactive.map((v) => v.name).join(', ')}`,
        });
        return;
      }

      // Check if any removed village has active shops or active route assignments — warn unless confirmVillageRemoval is true
      const removedIds = oldVillageIds.filter((vid) => !nextVillageIds.includes(vid));
      if (removedIds.length > 0 && !b.confirmVillageRemoval) {
        const affected: Array<{ villageId: string; villageName: string; shopCount: number; hasActiveAssignment: boolean }> = [];
        const hasActiveAssign = Boolean(
          db.prepare("SELECT id FROM salesman_beat_assignments WHERE beat_id = ? AND status = 'ACTIVE' LIMIT 1").get(beatId)
        );
        for (const rvid of removedIds) {
          const vObj = oldVillageRows.find((r) => r.village_id === rvid);
          const vNameLower = (vObj?.name || '').toLowerCase();
          const shopCount = state.retailers.filter(
            (r) => r.status !== 'BLOCKED' && (r.villageId === rvid || (r.village || '').toLowerCase() === vNameLower)
          ).length;
          if (shopCount > 0 || hasActiveAssign) {
            affected.push({
              villageId: rvid,
              villageName: vObj?.name || rvid,
              shopCount,
              hasActiveAssignment: hasActiveAssign,
            });
          }
        }
        if (affected.length > 0) {
          res.status(409).json({
            requiresRemovalConfirmation: true,
            affectedVillages: affected,
            error: `Removing ${affected.map((a) => `${a.villageName} (${a.shopCount} shops)`).join(', ')} affects active shops/route assignments. Confirm removal to proceed safely.`,
          });
          return;
        }
      }
    }

    const validFreqs: BeatFrequencyType[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'ALTERNATE_WEEK', 'CUSTOM', 'MANUAL'];
    const rawFreq = b.frequency !== undefined ? String(b.frequency).toUpperCase() : String(existing.frequency || 'WEEKLY');
    const frequency: BeatFrequencyType = validFreqs.includes(rawFreq as BeatFrequencyType) ? (rawFreq as BeatFrequencyType) : 'WEEKLY';
    const existingSchedule = safeParseJson<BeatScheduleConfig>(String(existing.schedule_json || '{}'), {});
    const schedule: BeatScheduleConfig = b.schedule && typeof b.schedule === 'object' ? b.schedule : existingSchedule;
    const startDate = b.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.startDate)) ? String(b.startDate) : String(existing.start_date || todayIstIso());
    const endDate = b.endDate !== undefined ? (b.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.endDate)) ? String(b.endDate) : null) : (existing.end_date ? String(existing.end_date) : null);
    const status = b.status !== undefined ? (String(b.status).toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') : String(existing.status || 'ACTIVE');

    if (frequency === 'WEEKLY' && normalizeWeekdayList(schedule.daysOfWeek).length === 0) {
      res.status(400).json({ error: 'For Weekly frequency, select at least one day of the week.' });
      return;
    }

    const calc = computeNextScheduledBeatDate(frequency, schedule, startDate, endDate);
    const areaObj = b.areaId !== undefined ? state.areas.find((a) => a.id === String(b.areaId)) : (existing.area_id ? state.areas.find((a) => a.id === String(existing.area_id)) : undefined);
    const smIdInput = b.assignedSalesmanId !== undefined ? String(b.assignedSalesmanId || '') : String(existing.assigned_salesman_id || '');
    const smObj = smIdInput ? state.users.find((u) => u.id === smIdInput && u.role === 'SALESMAN') : undefined;
    const now = new Date().toISOString();

    runInTx(() => {
      db.prepare(`
        UPDATE beats_master
        SET beat_code = ?, name = ?, area_id = ?, area_name = ?, frequency = ?, schedule_json = ?,
            start_date = ?, end_date = ?, next_scheduled_date = ?,
            assigned_salesman_id = ?, assigned_salesman_name = ?,
            route_sequence = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        beatCode,
        name,
        areaObj?.id || null,
        areaObj?.areaName || null,
        frequency,
        JSON.stringify(schedule),
        startDate,
        endDate,
        calc.nextDate,
        smObj?.id || null,
        smObj?.name || null,
        b.routeSequence !== undefined ? Number(b.routeSequence) : Number(existing.route_sequence || 1),
        status,
        b.notes !== undefined ? String(b.notes).trim() || null : (existing.notes ? String(existing.notes) : null),
        now,
        beatId
      );

      db.prepare(`
        INSERT INTO beat_schedules (beat_id, frequency, config_json, start_date, end_date, next_scheduled_date, is_manual_active, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(beat_id) DO UPDATE SET
          frequency = excluded.frequency,
          config_json = excluded.config_json,
          start_date = excluded.start_date,
          end_date = excluded.end_date,
          next_scheduled_date = excluded.next_scheduled_date,
          is_manual_active = excluded.is_manual_active,
          updated_at = excluded.updated_at
      `).run(beatId, frequency, JSON.stringify(schedule), startDate, endDate, calc.nextDate, schedule.isManualActive ? 1 : 0, now);

      // Update beat_villages atomically only if villageIds was passed
      if (Array.isArray(b.villageIds)) {
        db.prepare('DELETE FROM beat_villages WHERE beat_id = ?').run(beatId);
        const ins = db.prepare(`
          INSERT INTO beat_villages (id, beat_id, village_id, sequence_order, added_at, added_by)
          VALUES (?, ?, ?, ?, ?, ?)
        `);
        nextVillageIds.forEach((vid, idx) => {
          ins.run(`bv-${beatId}-${vid}`, beatId, vid, idx + 1, now, actor.name);
        });
      }

      // If assignedSalesmanId explicitly changed, update primary assignment safely
      if (b.assignedSalesmanId !== undefined && smIdInput !== String(existing.assigned_salesman_id || '')) {
        if (smObj) {
          const alreadyActive = db
            .prepare("SELECT id FROM salesman_beat_assignments WHERE salesman_id = ? AND beat_id = ? AND status = 'ACTIVE'")
            .get(smObj.id, beatId);
          if (!alreadyActive) {
            db.prepare(`
              INSERT INTO salesman_beat_assignments (
                id, salesman_id, salesman_name, salesman_employee_id, beat_id,
                start_date, end_date, status, allow_overlap_exception, notes,
                assigned_by_id, assigned_by_name, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, ?, ?, ?)
            `).run(
              `sba-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              smObj.id,
              smObj.name,
              smObj.employeeId || null,
              beatId,
              startDate,
              endDate,
              'Updated via Beat Editor',
              actor.id,
              actor.name,
              now,
              now
            );
          }
        }
      }

      recordBeatHistory({
        entityType: 'BEAT',
        entityId: beatId,
        action: 'BEAT_UPDATED',
        beatId,
        beatName: name,
        salesmanId: smObj?.id,
        salesmanName: smObj?.name,
        oldSnapshot: {
          beatCode: existing.beat_code,
          name: existing.name,
          frequency: existing.frequency,
          schedule: existingSchedule,
          status: existing.status,
          assignedSalesmanName: existing.assigned_salesman_name,
          villages: oldVillageRows.map((r) => ({ id: r.village_id, name: r.name })),
        },
        newSnapshot: {
          beatCode,
          name,
          frequency,
          schedule,
          status,
          assignedSalesmanName: smObj?.name || null,
          villages: foundNextVillages.map((v) => ({ id: v.id, name: v.name })),
        },
        reason: b.reason ? String(b.reason).trim() : `Updated Beat (${foundNextVillages.length} villages)`,
        actor,
      });
    });

    syncNormalizedToKvState(state);
    pushAudit(state, actor, 'AREA_MGMT', `Updated Beat: ${name}`, `Villages: ${nextVillageIds.length} · Schedule: ${calc.summary}`, {
      module: 'VILLAGES',
      relatedId: beatId,
    });
    saveState(state);

    const overview = buildOverviewPayload(state);
    res.json({
      beat: overview.beats.find((x) => x.id === beatId),
      overview,
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // 7. BEAT ASSIGNMENT — PREVIEW COMBINED VILLAGES & CONFLICTS BEFORE SAVING
  app.post('/api/beat-system/assignments/preview', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const state = loadState();
    ensureBeatSystemBootstrapped(state);
    const salesmanId = String(req.body?.salesmanId || '').trim();
    const beatIds: string[] = Array.isArray(req.body?.beatIds)
      ? Array.from(new Set<string>(req.body.beatIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)))
      : [];
    if (!salesmanId) {
      res.status(400).json({ error: 'salesmanId is required.' });
      return;
    }
    const analysis = detectBeatAssignmentConflicts(salesmanId, beatIds);
    res.json(analysis);
  });

  // 8. BEAT ASSIGNMENT — ASSIGN ONE OR MULTIPLE BEATS TO A SALESMAN (ATOMIC + CONFLICT GUARD)
  app.post('/api/beat-system/assignments', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkAssignPerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const b = req.body || {};
    const salesmanId = String(b.salesmanId || '').trim();
    const beatIds: string[] = Array.isArray(b.beatIds)
      ? Array.from(new Set<string>(b.beatIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)))
      : [];
    const startDate = b.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.startDate)) ? String(b.startDate) : todayIstIso();
    const endDate = b.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.endDate)) ? String(b.endDate) : null;
    const status = String(b.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const notes = b.notes ? String(b.notes).trim() : null;
    const allowSameSalesmanDuplicate = Boolean(b.allowSameSalesmanDuplicate);
    const conflictResolution = String(b.conflictResolution || '').toUpperCase(); // 'ALLOW_SHARED' | 'TRANSFER_FROM_EXISTING'
    const conflictReason = String(b.conflictReason || '').trim();

    const salesman = state.users.find((u) => u.id === salesmanId && u.role === 'SALESMAN');
    if (!salesman) {
      res.status(404).json({ error: 'Valid Salesman not found.' });
      return;
    }
    if (beatIds.length === 0) {
      res.status(400).json({ error: 'Select at least 1 Beat to assign.' });
      return;
    }

    const placeholders = beatIds.map(() => '?').join(',');
    const foundBeats = db
      .prepare(`SELECT id, name, beat_code, status FROM beats_master WHERE id IN (${placeholders})`)
      .all(...beatIds) as Array<{ id: string; name: string; beat_code: string; status: string }>;
    if (foundBeats.length !== beatIds.length) {
      res.status(400).json({ error: 'One or more selected Beats do not exist.' });
      return;
    }

    const analysis = detectBeatAssignmentConflicts(salesmanId, beatIds);

    // Block duplicate active village assignment for SAME salesman unless explicitly authorized
    if (status === 'ACTIVE' && analysis.sameSalesmanOverlapVillages.length > 0 && !allowSameSalesmanDuplicate) {
      res.status(409).json({
        conflictType: 'SAME_SALESMAN_DUPLICATE_VILLAGE',
        sameSalesmanOverlapVillages: analysis.sameSalesmanOverlapVillages,
        error: `Duplicate active village assignment for ${salesman.name}: ${analysis.sameSalesmanOverlapVillages.map((v) => v.villageName).join(', ')}. Explicitly authorize exception to continue.`,
      });
      return;
    }

    // Never silently remove or override another Salesman's active village assignment!
    if (status === 'ACTIVE' && analysis.otherSalesmanConflicts.length > 0) {
      if (!['ALLOW_SHARED', 'TRANSFER_FROM_EXISTING'].includes(conflictResolution)) {
        res.status(409).json({
          conflictType: 'OTHER_SALESMAN_VILLAGE_CONFLICT',
          conflicts: analysis.otherSalesmanConflicts,
          error: `Conflict detected: ${analysis.otherSalesmanConflicts.length} village(s) are already actively assigned to another Salesman. Review conflict details and confirm resolution.`,
        });
        return;
      }
      if (!conflictReason) {
        res.status(400).json({ error: 'A mandatory audit reason is required when resolving a Salesman village conflict.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const createdIds: string[] = [];

    runInTx(() => {
      // If explicitly transferring from existing conflicting beat assignments, deactivate ONLY those confirmed assignments and log history
      if (conflictResolution === 'TRANSFER_FROM_EXISTING' && analysis.otherSalesmanConflicts.length > 0) {
        const conflictAssignIds = Array.from(new Set(analysis.otherSalesmanConflicts.map((c) => c.assignmentId)));
        for (const caid of conflictAssignIds) {
          const oldA = db.prepare('SELECT * FROM salesman_beat_assignments WHERE id = ?').get(caid) as Record<string, unknown> | undefined;
          if (oldA) {
            db.prepare("UPDATE salesman_beat_assignments SET status = 'ENDED', end_date = ?, updated_at = ? WHERE id = ?")
              .run(todayIstIso(), now, caid);
            recordBeatHistory({
              entityType: 'ASSIGNMENT',
              entityId: caid,
              action: 'CONFLICT_TRANSFERRED_OUT',
              salesmanId: String(oldA.salesman_id),
              salesmanName: String(oldA.salesman_name),
              beatId: String(oldA.beat_id),
              oldSnapshot: oldA,
              newSnapshot: { status: 'ENDED', transferredToSalesman: salesman.name },
              reason: conflictReason,
              actor,
            });
          }
        }
      }

      for (const beat of foundBeats) {
        const existingSame = db
          .prepare("SELECT * FROM salesman_beat_assignments WHERE salesman_id = ? AND beat_id = ? AND status IN ('ACTIVE', 'PAUSED', 'INACTIVE') LIMIT 1")
          .get(salesman.id, beat.id) as Record<string, unknown> | undefined;

        if (existingSame) {
          db.prepare(`
            UPDATE salesman_beat_assignments
            SET start_date = ?, end_date = ?, status = ?, allow_overlap_exception = ?, notes = ?,
                assigned_by_id = ?, assigned_by_name = ?, updated_at = ?
            WHERE id = ?
          `).run(
            startDate,
            endDate,
            status,
            conflictResolution === 'ALLOW_SHARED' || allowSameSalesmanDuplicate ? 1 : 0,
            notes || (existingSame.notes ? String(existingSame.notes) : null),
            actor.id,
            actor.name,
            now,
            String(existingSame.id)
          );
          createdIds.push(String(existingSame.id));
        } else {
          const assignId = `sba-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
          db.prepare(`
            INSERT INTO salesman_beat_assignments (
              id, salesman_id, salesman_name, salesman_employee_id, beat_id,
              start_date, end_date, status, allow_overlap_exception, notes,
              assigned_by_id, assigned_by_name, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            assignId,
            salesman.id,
            salesman.name,
            salesman.employeeId || null,
            beat.id,
            startDate,
            endDate,
            status,
            conflictResolution === 'ALLOW_SHARED' || allowSameSalesmanDuplicate ? 1 : 0,
            notes,
            actor.id,
            actor.name,
            now,
            now
          );
          createdIds.push(assignId);
        }

        if (status === 'ACTIVE') {
          db.prepare('UPDATE beats_master SET assigned_salesman_id = ?, assigned_salesman_name = ?, updated_at = ? WHERE id = ?')
            .run(salesman.id, salesman.name, now, beat.id);
        }

        recordBeatHistory({
          entityType: 'ASSIGNMENT',
          entityId: createdIds[createdIds.length - 1],
          action: conflictResolution ? `BEAT_ASSIGNED_${conflictResolution}` : 'BEAT_ASSIGNED',
          salesmanId: salesman.id,
          salesmanName: salesman.name,
          beatId: beat.id,
          beatName: beat.name,
          newSnapshot: {
            salesmanName: salesman.name,
            beatName: beat.name,
            beatCode: beat.beat_code,
            startDate,
            endDate,
            status,
            combinedVillageCount: analysis.combinedVillages.length,
          },
          reason: conflictReason || notes || `Assigned ${beat.name} to ${salesman.name}`,
          actor,
        });
      }
    });

    syncNormalizedToKvState(state);
    pushNotif(state, {
      title: 'New Beat Assignment Active',
      message: `${actor.name} assigned ${foundBeats.length} beat(s) (${analysis.combinedVillages.length} villages) to ${salesman.name}.`,
      hindiMessage: `${actor.name} ने आपको ${foundBeats.length} बीट (${analysis.combinedVillages.length} गाँव) आवंटित किए हैं।`,
      type: 'SYSTEM',
      targetRole: 'SALESMAN',
      targetUserId: salesman.id,
    });
    pushAudit(state, actor, 'AREA_MGMT', `Assigned ${foundBeats.length} Beat(s) to ${salesman.name}`, `Beats: ${foundBeats.map((x) => x.name).join(', ')} · Villages: ${analysis.combinedVillages.length}`, {
      module: 'VILLAGES',
      relatedId: salesman.id,
    });
    saveState(state);

    res.status(201).json({
      assignmentIds: createdIds,
      combinedVillages: analysis.combinedVillages,
      overview: buildOverviewPayload(state),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // 9. BEAT ASSIGNMENT — ACTIVATE / DEACTIVATE / END / UPDATE DATES
  app.patch('/api/beat-system/assignments/:id', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkAssignPerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const existing = db.prepare('SELECT * FROM salesman_beat_assignments WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }

    const b = req.body || {};
    const validStatuses = ['ACTIVE', 'INACTIVE', 'PAUSED', 'ENDED'];
    const nextStatus = b.status && validStatuses.includes(String(b.status).toUpperCase())
      ? String(b.status).toUpperCase()
      : String(existing.status);
    const startDate = b.startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.startDate)) ? String(b.startDate) : String(existing.start_date);
    const endDate = b.endDate !== undefined ? (b.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.endDate)) ? String(b.endDate) : null) : (existing.end_date ? String(existing.end_date) : null);
    const now = new Date().toISOString();

    runInTx(() => {
      db.prepare(`
        UPDATE salesman_beat_assignments
        SET start_date = ?, end_date = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        startDate,
        endDate,
        nextStatus,
        b.notes !== undefined ? String(b.notes).trim() || null : (existing.notes ? String(existing.notes) : null),
        now,
        req.params.id
      );

      recordBeatHistory({
        entityType: 'ASSIGNMENT',
        entityId: req.params.id,
        action: `ASSIGNMENT_${nextStatus}`,
        salesmanId: String(existing.salesman_id),
        salesmanName: String(existing.salesman_name),
        beatId: String(existing.beat_id),
        oldSnapshot: { status: existing.status, startDate: existing.start_date, endDate: existing.end_date },
        newSnapshot: { status: nextStatus, startDate, endDate },
        reason: b.reason ? String(b.reason).trim() : `Assignment updated to ${nextStatus}`,
        actor,
      });
    });

    syncNormalizedToKvState(state);
    saveState(state);
    res.json({
      overview: buildOverviewPayload(state),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });

  // 10. SALESMAN PORTAL DATA — AUTO-REFLECTS ALL ASSIGNED BEATS, SCHEDULE, VILLAGES & SHOPS
  app.get('/api/beat-system/salesman-portal', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const targetSalesmanId =
      isAdminRole(actor.role) || actor.role === 'BILLER'
        ? String(req.query.salesmanId || actor.id)
        : actor.id;

    const overview = buildOverviewPayload(state);
    const today = overview.today;

    const myActiveAssignments = overview.assignments.filter(
      (a) => a.salesmanId === targetSalesmanId && a.status === 'ACTIVE' && (!a.endDate || a.endDate >= today)
    );
    const myBeatIds = new Set(myActiveAssignments.map((a) => a.beatId));

    const myBeats = overview.beats.filter((b) => myBeatIds.has(b.id) && b.status === 'ACTIVE');
    const todayActiveBeats = myBeats.filter((b) => b.isActiveToday);

    // Combine all unique villages across ALL assigned beats (e.g. Beat 1 + Beat 2)
    const villageMap = new Map<
      string,
      {
        id: string;
        villageCode: string;
        name: string;
        pincode: string;
        district: string;
        state: string;
        beatIds: string[];
        beatNames: string[];
        shops: Array<{
          id: string;
          shopName: string;
          ownerName: string;
          phone: string;
          village: string;
          villageId?: string;
          address: string;
          currentDue: number;
          status: string;
          visitedToday: boolean;
        }>;
      }
    >();

    const visitedTodayIds = new Set(
      (state.shopVisits || [])
        .filter((sv) => sv.salesmanId === targetSalesmanId && (sv.visitDate || (sv.startTime || '').slice(0, 10)) === today)
        .map((sv) => sv.retailerId)
    );

    for (const beat of myBeats) {
      for (const v of beat.villages) {
        const existing = villageMap.get(v.id);
        if (existing) {
          if (!existing.beatIds.includes(beat.id)) existing.beatIds.push(beat.id);
          if (!existing.beatNames.includes(beat.name)) existing.beatNames.push(beat.name);
        } else {
          const vNameLower = v.name.trim().toLowerCase();
          const vShops = state.retailers
            .filter(
              (r) =>
                r.status !== 'BLOCKED' &&
                (r.villageId === v.id || (!r.villageId && (r.village || '').trim().toLowerCase() === vNameLower))
            )
            .map((r) => ({
              id: r.id,
              shopName: r.shopName,
              ownerName: r.ownerName,
              phone: r.phone,
              village: r.village,
              villageId: r.villageId,
              address: r.address,
              currentDue: Number(r.currentDue || 0),
              status: r.status,
              visitedToday: visitedTodayIds.has(r.id),
            }));

          villageMap.set(v.id, {
            id: v.id,
            villageCode: v.villageCode,
            name: v.name,
            pincode: v.pincode,
            district: v.district,
            state: v.state,
            beatIds: [beat.id],
            beatNames: [beat.name],
            shops: vShops,
          });
        }
      }
    }

    const assignedVillages = Array.from(villageMap.values());
    const allTodayShops = assignedVillages.flatMap((v) => v.shops);
    const completedVisitsCount = allTodayShops.filter((s) => s.visitedToday).length;
    const pendingVisitsCount = Math.max(0, allTodayShops.length - completedVisitsCount);

    const nextScheduledBeat =
      myBeats
        .filter((b) => b.nextScheduledDate)
        .sort((a, b) => String(a.nextScheduledDate).localeCompare(String(b.nextScheduledDate)))[0] || null;

    const myChangeRequests = overview.changeRequests.filter((r) => r.salesmanId === targetSalesmanId);

    res.json({
      today,
      salesmanId: targetSalesmanId,
      assignedBeats: myBeats,
      todayActiveBeats,
      assignedVillages,
      totalAssignedVillages: assignedVillages.length,
      totalAssignedShops: allTodayShops.length,
      completedVisits: completedVisitsCount,
      pendingVisits: pendingVisitsCount,
      nextScheduledBeat: nextScheduledBeat
        ? {
            beatId: nextScheduledBeat.id,
            beatName: nextScheduledBeat.name,
            beatCode: nextScheduledBeat.beatCode,
            nextScheduledDate: nextScheduledBeat.nextScheduledDate,
            scheduleSummary: nextScheduledBeat.scheduleSummary,
          }
        : null,
      changeRequests: myChangeRequests,
      // Provide active beats & villages list for Beat Change Request form
      availableBeats: overview.beats
        .filter((b) => b.status === 'ACTIVE')
        .map((b) => ({
          id: b.id,
          name: b.name,
          beatCode: b.beatCode,
          scheduleSummary: b.scheduleSummary,
          villageCount: b.villages.length,
          villageNames: b.villages.map((v) => v.name),
        })),
      availableVillages: overview.villages
        .filter((v) => v.status === 'ACTIVE')
        .map((v) => ({
          id: v.id,
          name: v.name,
          pincode: v.pincode,
          district: v.district,
        })),
    });
  });

  // 11. SALESMAN BEAT CHANGE REQUEST — SUBMIT (REMAINS PENDING UNTIL BILLER APPROVES)
  app.post('/api/beat-system/change-requests', requireAuth, requireRoles('SALESMAN', 'ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const b = req.body || {};
    const salesmanId = actor.role === 'SALESMAN' ? actor.id : String(b.salesmanId || actor.id);
    const salesman = state.users.find((u) => u.id === salesmanId);
    if (!salesman) {
      res.status(404).json({ error: 'Salesman not found.' });
      return;
    }

    const validTypes = ['NEW_BEAT', 'ADD_VILLAGES', 'REMOVE_VILLAGES', 'CHANGE_BEAT'];
    const requestType = validTypes.includes(String(b.requestType || '').toUpperCase())
      ? String(b.requestType).toUpperCase()
      : 'CHANGE_BEAT';
    const reason = String(b.reason || '').trim();
    if (!reason || reason.length < 3) {
      res.status(400).json({ error: 'Please enter a valid reason for the Beat Change Request.' });
      return;
    }

    const overview = buildOverviewPayload(state);
    const currentAssignments = overview.assignments.filter((a) => a.salesmanId === salesman.id && a.status === 'ACTIVE');
    const oldBeatIds = currentAssignments.map((a) => a.beatId);
    const oldBeatNames = currentAssignments.map((a) => a.beatName);
    const oldVillageMap = new Map<string, string>();
    currentAssignments.forEach((a) => a.villages.forEach((v) => oldVillageMap.set(v.id, v.name)));
    const oldVillageIds = Array.from(oldVillageMap.keys());
    const oldVillageNames = Array.from(oldVillageMap.values());

    const requestedBeatIds: string[] = Array.isArray(b.requestedBeatIds)
      ? Array.from(new Set(b.requestedBeatIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)))
      : [];
    const requestedBeatNames = requestedBeatIds
      .map((bid) => overview.beats.find((bt) => bt.id === bid)?.name)
      .filter((x): x is string => Boolean(x));

    const newVillageIds: string[] = Array.isArray(b.newVillageIds)
      ? Array.from(new Set(b.newVillageIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)))
      : [];
    const newVillageNames = newVillageIds
      .map((vid) => overview.villages.find((vl) => vl.id === vid)?.name)
      .filter((x): x is string => Boolean(x));

    if (requestedBeatIds.length === 0 && newVillageIds.length === 0) {
      res.status(400).json({ error: 'Select at least one Beat or Village in your change request.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `bcr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM beat_change_requests').get() as { cnt: number };
    const reqNumber = `BCR-${String((countRow?.cnt || 0) + 1).padStart(4, '0')}`;

    runInTx(() => {
      db.prepare(`
        INSERT INTO beat_change_requests (
          id, request_number, salesman_id, salesman_name, salesman_employee_id, request_type,
          old_beat_ids_json, old_beat_names_json, requested_beat_ids_json, requested_beat_names_json,
          old_village_ids_json, old_village_names_json, new_village_ids_json, new_village_names_json,
          reason, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
      `).run(
        id,
        reqNumber,
        salesman.id,
        salesman.name,
        salesman.employeeId || null,
        requestType,
        JSON.stringify(oldBeatIds),
        JSON.stringify(oldBeatNames),
        JSON.stringify(requestedBeatIds),
        JSON.stringify(requestedBeatNames),
        JSON.stringify(oldVillageIds),
        JSON.stringify(oldVillageNames),
        JSON.stringify(newVillageIds),
        JSON.stringify(newVillageNames),
        reason,
        now,
        now
      );

      recordBeatHistory({
        entityType: 'CHANGE_REQUEST',
        entityId: id,
        action: 'CHANGE_REQUEST_SUBMITTED',
        salesmanId: salesman.id,
        salesmanName: salesman.name,
        oldSnapshot: { beats: oldBeatNames, villages: oldVillageNames },
        newSnapshot: { requestType, requestedBeats: requestedBeatNames, requestedVillages: newVillageNames },
        reason,
        actor,
      });
    });

    pushNotif(state, {
      title: `Beat Change Request ${reqNumber}`,
      message: `${salesman.name} submitted a ${requestType.replace(/_/g, ' ')} request: ${reason}`,
      hindiMessage: `${salesman.name} ने बीट परिवर्तन अनुरोध (${reqNumber}) भेजा है: ${reason}`,
      type: 'SYSTEM',
      targetRole: 'BILLER',
      relatedId: id,
    });
    saveState(state);

    res.status(201).json({
      requestId: id,
      requestNumber: reqNumber,
      status: 'PENDING',
    });
  });

  // 12. BILLER / ADMIN REVIEW OF BEAT CHANGE REQUEST (APPROVE / REJECT / CLARIFICATION_REQUIRED)
  app.post('/api/beat-system/change-requests/:id/review', requireAuth, requireRoles('ADMIN', 'BILLER'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!checkAssignPerm(actor, res)) return;
    const state = loadState();
    ensureBeatSystemBootstrapped(state);

    const existing = db.prepare('SELECT * FROM beat_change_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Beat change request not found.' });
      return;
    }

    const action = String(req.body?.action || '').toUpperCase();
    if (!['APPROVE', 'REJECT', 'CLARIFICATION_REQUIRED'].includes(action)) {
      res.status(400).json({ error: 'Action must be APPROVE, REJECT, or CLARIFICATION_REQUIRED.' });
      return;
    }
    const reviewNote = String(req.body?.reviewNote || '').trim();
    if ((action === 'REJECT' || action === 'CLARIFICATION_REQUIRED') && !reviewNote) {
      res.status(400).json({ error: 'Please provide a reason / clarification message.' });
      return;
    }

    const nextStatus =
      action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CLARIFICATION_REQUIRED';
    const now = new Date().toISOString();
    const today = todayIstIso();

    const salesmanId = String(existing.salesman_id);
    const salesmanName = String(existing.salesman_name);
    const salesmanEmpId = existing.salesman_employee_id ? String(existing.salesman_employee_id) : null;
    const requestType = String(existing.request_type);
    const reqBeatIds = safeParseJson<string[]>(String(existing.requested_beat_ids_json), []);
    const reqVillageIds = safeParseJson<string[]>(String(existing.new_village_ids_json), []);

    runInTx(() => {
      db.prepare(`
        UPDATE beat_change_requests
        SET status = ?, review_note = ?, reviewed_by_id = ?, reviewed_by_name = ?, reviewed_at = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, reviewNote || null, actor.id, actor.name, now, now, req.params.id);

      // ONLY activate the requested assignment when Biller/Admin explicitly APPROVES
      if (action === 'APPROVE') {
        if (requestType === 'NEW_BEAT' || requestType === 'CHANGE_BEAT') {
          for (const bid of reqBeatIds) {
            const existsActive = db
              .prepare("SELECT id FROM salesman_beat_assignments WHERE salesman_id = ? AND beat_id = ? AND status = 'ACTIVE'")
              .get(salesmanId, bid);
            if (!existsActive) {
              db.prepare(`
                INSERT INTO salesman_beat_assignments (
                  id, salesman_id, salesman_name, salesman_employee_id, beat_id,
                  start_date, end_date, status, allow_overlap_exception, notes,
                  assigned_by_id, assigned_by_name, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'ACTIVE', 1, ?, ?, ?, ?, ?)
              `).run(
                `sba-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
                salesmanId,
                salesmanName,
                salesmanEmpId,
                bid,
                today,
                `Approved Beat Change Request ${existing.request_number}`,
                actor.id,
                actor.name,
                now,
                now
              );
            }
            db.prepare('UPDATE beats_master SET assigned_salesman_id = ?, assigned_salesman_name = ?, updated_at = ? WHERE id = ?')
              .run(salesmanId, salesmanName, now, bid);
          }
        } else if (requestType === 'ADD_VILLAGES' && reqVillageIds.length > 0) {
          // Attach requested villages to the salesman's target beat (or first active assigned beat)
          const targetBeatId =
            reqBeatIds[0] ||
            (db.prepare("SELECT beat_id FROM salesman_beat_assignments WHERE salesman_id = ? AND status = 'ACTIVE' LIMIT 1").get(salesmanId) as { beat_id: string } | undefined)?.beat_id;
          if (targetBeatId) {
            const maxOrd = (db.prepare('SELECT MAX(sequence_order) AS m FROM beat_villages WHERE beat_id = ?').get(targetBeatId) as { m: number | null })?.m || 0;
            const ins = db.prepare(`INSERT OR IGNORE INTO beat_villages (id, beat_id, village_id, sequence_order, added_at, added_by) VALUES (?, ?, ?, ?, ?, ?)`);
            reqVillageIds.forEach((vid, idx) => {
              ins.run(`bv-${targetBeatId}-${vid}`, targetBeatId, vid, maxOrd + idx + 1, now, actor.name);
            });
          }
        } else if (requestType === 'REMOVE_VILLAGES' && reqVillageIds.length > 0) {
          // Remove requested villages from the salesman's active beat(s)
          const smActiveBeats = (
            db.prepare("SELECT beat_id FROM salesman_beat_assignments WHERE salesman_id = ? AND status = 'ACTIVE'").all(salesmanId) as Array<{ beat_id: string }>
          ).map((x) => x.beat_id);
          const del = db.prepare('DELETE FROM beat_villages WHERE beat_id = ? AND village_id = ?');
          for (const bid of smActiveBeats) {
            for (const vid of reqVillageIds) {
              del.run(bid, vid);
            }
          }
        }
      }

      recordBeatHistory({
        entityType: 'CHANGE_REQUEST',
        entityId: req.params.id,
        action: `CHANGE_REQUEST_${nextStatus}`,
        salesmanId,
        salesmanName,
        oldSnapshot: {
          oldBeats: safeParseJson(String(existing.old_beat_names_json), []),
          oldVillages: safeParseJson(String(existing.old_village_names_json), []),
        },
        newSnapshot: {
          status: nextStatus,
          requestedBeats: safeParseJson(String(existing.requested_beat_names_json), []),
          newVillages: safeParseJson(String(existing.new_village_names_json), []),
          reviewNote,
        },
        reason: reviewNote || `${nextStatus} by ${actor.name}`,
        actor,
      });
    });

    syncNormalizedToKvState(state);
    pushNotif(state, {
      title: `Beat Change Request ${existing.request_number}: ${nextStatus}`,
      message: `${actor.name} marked your Beat Change Request as ${nextStatus}${reviewNote ? `: ${reviewNote}` : ''}.`,
      hindiMessage: `आपका बीट परिवर्तन अनुरोध (${existing.request_number}) ${nextStatus} कर दिया गया है।`,
      type: 'SYSTEM',
      targetRole: 'SALESMAN',
      targetUserId: salesmanId,
      relatedId: req.params.id,
    });
    pushAudit(state, actor, 'AREA_MGMT', `Beat Change Request ${existing.request_number}: ${nextStatus}`, `Salesman: ${salesmanName} · Note: ${reviewNote || '-'}`, {
      module: 'VILLAGES',
      relatedId: req.params.id,
    });
    saveState(state);

    res.json({
      status: nextStatus,
      overview: buildOverviewPayload(state),
      bootstrap: buildBootstrapForUser(state, actor),
    });
  });
}

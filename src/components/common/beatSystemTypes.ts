export type BeatFrequencyType =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'ALTERNATE_WEEK'
  | 'CUSTOM'
  | 'MANUAL';

export interface BeatScheduleConfig {
  daysOfWeek?: string[];
  monthlyMode?: 'DATES' | 'WEEK_DAY';
  monthlyDates?: number[];
  monthlyWeek?: number;
  monthlyWeekday?: string;
  alternateStartWeek?: string;
  alternateIntervalWeeks?: number;
  customIntervalDays?: number;
  customDaysOfWeek?: string[];
  manualRunDate?: string;
  isManualActive?: boolean;
}

export interface MasterVillageDto {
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

export interface MasterBeatVillageItem {
  id: string;
  villageCode: string;
  name: string;
  pincode: string;
  district: string;
  state: string;
  status: 'ACTIVE' | 'INACTIVE';
  sequenceOrder: number;
  shopCount: number;
}

export interface MasterBeatDto {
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
  villages: MasterBeatVillageItem[];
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

export interface BeatAssignmentDto {
  id: string;
  salesmanId: string;
  salesmanName: string;
  salesmanEmployeeId?: string;
  beatId: string;
  beatName: string;
  beatCode: string;
  frequency: BeatFrequencyType;
  scheduleSummary: string;
  nextScheduledDate: string | null;
  villageCount: number;
  villages: MasterBeatVillageItem[];
  startDate: string;
  endDate?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'PAUSED' | 'ENDED';
  allowOverlapException: boolean;
  notes?: string;
  assignedById: string;
  assignedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BeatChangeRequestDto {
  id: string;
  requestNumber: string;
  salesmanId: string;
  salesmanName: string;
  salesmanEmployeeId?: string;
  requestType: 'NEW_BEAT' | 'ADD_VILLAGES' | 'REMOVE_VILLAGES' | 'CHANGE_BEAT';
  oldBeatIds: string[];
  oldBeatNames: string[];
  requestedBeatIds: string[];
  requestedBeatNames: string[];
  oldVillageIds: string[];
  oldVillageNames: string[];
  newVillageIds: string[];
  newVillageNames: string[];
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLARIFICATION_REQUIRED';
  reviewNote?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BeatHistoryDto {
  id: string;
  entityType: 'VILLAGE' | 'BEAT' | 'ASSIGNMENT' | 'CHANGE_REQUEST';
  entityId: string;
  action: string;
  salesmanId?: string;
  salesmanName?: string;
  beatId?: string;
  beatName?: string;
  oldSnapshot: Record<string, unknown> | null;
  newSnapshot: Record<string, unknown> | null;
  reason?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface BeatSystemOverviewPayload {
  today: string;
  villages: MasterVillageDto[];
  beats: MasterBeatDto[];
  assignments: BeatAssignmentDto[];
  changeRequests: BeatChangeRequestDto[];
  history: BeatHistoryDto[];
  salesmen: Array<{
    id: string;
    name: string;
    employeeId?: string;
    phone?: string;
    status: string;
  }>;
}

export interface BeatAssignmentConflictDto {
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

export interface SalesmanPortalBeatPayload {
  today: string;
  salesmanId: string;
  assignedBeats: MasterBeatDto[];
  todayActiveBeats: MasterBeatDto[];
  assignedVillages: Array<{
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
  }>;
  totalAssignedVillages: number;
  totalAssignedShops: number;
  completedVisits: number;
  pendingVisits: number;
  nextScheduledBeat: {
    beatId: string;
    beatName: string;
    beatCode: string;
    nextScheduledDate: string | null;
    scheduleSummary: string;
  } | null;
  changeRequests: BeatChangeRequestDto[];
  availableBeats: Array<{
    id: string;
    name: string;
    beatCode: string;
    scheduleSummary: string;
    villageCount: number;
    villageNames: string[];
  }>;
  availableVillages: Array<{
    id: string;
    name: string;
    pincode: string;
    district: string;
  }>;
}

export const ALL_WEEKDAYS = [
  { key: 'MONDAY', short: 'Mon', label: 'Monday' },
  { key: 'TUESDAY', short: 'Tue', label: 'Tuesday' },
  { key: 'WEDNESDAY', short: 'Wed', label: 'Wednesday' },
  { key: 'THURSDAY', short: 'Thu', label: 'Thursday' },
  { key: 'FRIDAY', short: 'Fri', label: 'Friday' },
  { key: 'SATURDAY', short: 'Sat', label: 'Saturday' },
  { key: 'SUNDAY', short: 'Sun', label: 'Sunday' },
] as const;

export const BEAT_FREQUENCY_OPTIONS: Array<{ value: BeatFrequencyType; label: string; desc: string }> = [
  { value: 'DAILY', label: 'Daily', desc: 'Runs every day from start date' },
  { value: 'WEEKLY', label: 'Weekly', desc: 'Select one or more days of the week' },
  { value: 'MONTHLY', label: 'Monthly', desc: 'Specific dates or week of month' },
  { value: 'ALTERNATE_WEEK', label: 'Alternate Week', desc: 'Every 2+ weeks from starting week' },
  { value: 'CUSTOM', label: 'Custom Schedule', desc: 'Custom repeat days & interval' },
  { value: 'MANUAL', label: 'Manual', desc: 'Runs only when manually activated' },
];

const WEEKDAY_IDX: Record<string, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

export function previewNextBeatDate(
  frequency: BeatFrequencyType,
  schedule: BeatScheduleConfig,
  startDate: string,
  endDate?: string
): string {
  const today = new Date().toISOString().slice(0, 10);
  const baseStart = startDate || today;
  const searchFrom = today > baseStart ? today : baseStart;
  if (endDate && searchFrom > endDate) return 'Schedule Ended';
  if (frequency === 'MANUAL') {
    if (schedule.isManualActive) return schedule.manualRunDate || today;
    return schedule.manualRunDate ? `${schedule.manualRunDate} (Manual)` : 'Manual Activation Only';
  }
  if (frequency === 'DAILY') return searchFrom;

  const parseD = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  };
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const addD = (d: Date, n: number) => {
    const c = new Date(d.getTime());
    c.setUTCDate(c.getUTCDate() + n);
    return c;
  };
  const startD = parseD(searchFrom);

  if (frequency === 'WEEKLY') {
    const days = (schedule.daysOfWeek || []).map((x) => WEEKDAY_IDX[x]).filter((x) => x !== undefined);
    const set = new Set(days.length ? days : [1]);
    for (let i = 0; i < 14; i++) {
      const c = addD(startD, i);
      const iso = fmt(c);
      if (endDate && iso > endDate) return 'No upcoming date';
      if (set.has(c.getUTCDay())) return iso;
    }
    return '—';
  }

  if (frequency === 'ALTERNATE_WEEK') {
    const interval = Math.max(2, Number(schedule.alternateIntervalWeeks || 2));
    const anchor = parseD(schedule.alternateStartWeek || baseStart);
    const anchorWeekStart = addD(anchor, -((anchor.getUTCDay() + 6) % 7));
    const days = (schedule.daysOfWeek || []).map((x) => WEEKDAY_IDX[x]).filter((x) => x !== undefined);
    const set = new Set(days.length ? days : [anchor.getUTCDay()]);
    for (let i = 0; i < interval * 14 + 7; i++) {
      const c = addD(startD, i);
      const iso = fmt(c);
      if (endDate && iso > endDate) return 'No upcoming date';
      const cws = addD(c, -((c.getUTCDay() + 6) % 7));
      const wkDiff = Math.round((cws.getTime() - anchorWeekStart.getTime()) / (7 * 86400000));
      if (wkDiff >= 0 && wkDiff % interval === 0 && set.has(c.getUTCDay())) return iso;
    }
    return '—';
  }

  if (frequency === 'MONTHLY') {
    if (schedule.monthlyMode === 'WEEK_DAY') {
      const wk = Math.min(5, Math.max(1, Number(schedule.monthlyWeek || 1)));
      const wd = WEEKDAY_IDX[schedule.monthlyWeekday || 'MONDAY'] ?? 1;
      for (let i = 0; i < 65; i++) {
        const c = addD(startD, i);
        const iso = fmt(c);
        if (endDate && iso > endDate) return 'No upcoming date';
        if (c.getUTCDay() !== wd) continue;
        const nth = Math.ceil(c.getUTCDate() / 7);
        const isLast = addD(c, 7).getUTCMonth() !== c.getUTCMonth();
        if ((wk < 5 && nth === wk) || (wk === 5 && isLast)) return iso;
      }
      return '—';
    }
    const dates = new Set((schedule.monthlyDates || [1]).map(Number).filter((n) => n >= 1 && n <= 31));
    if (dates.size === 0) dates.add(1);
    for (let i = 0; i < 65; i++) {
      const c = addD(startD, i);
      const iso = fmt(c);
      if (endDate && iso > endDate) return 'No upcoming date';
      if (dates.has(c.getUTCDate())) return iso;
    }
    return '—';
  }

  // CUSTOM
  const intervalDays = Math.max(1, Number(schedule.customIntervalDays || 3));
  const cDays = (schedule.customDaysOfWeek || []).map((x) => WEEKDAY_IDX[x]).filter((x) => x !== undefined);
  const baseD = parseD(baseStart);
  for (let i = 0; i < Math.max(45, intervalDays * 3); i++) {
    const c = addD(startD, i);
    const iso = fmt(c);
    if (endDate && iso > endDate) return 'No upcoming date';
    const diff = Math.round((c.getTime() - baseD.getTime()) / 86400000);
    const dayOk = cDays.length === 0 || cDays.includes(c.getUTCDay());
    const intOk = cDays.length > 0 ? true : diff >= 0 && diff % intervalDays === 0;
    if (dayOk && intOk) return iso;
  }
  return '—';
}

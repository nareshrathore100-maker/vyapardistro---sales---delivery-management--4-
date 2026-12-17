export type OfflineFieldRecordType = 'VISIT' | 'FOLLOW_UP' | 'KYC_UPDATE' | 'PRODUCT_ISSUE' | 'EXPIRY_REPORT';

export interface OfflineFieldQueueItem {
  localId: string;
  idempotencyKey: string;
  salesmanId: string;
  type: OfflineFieldRecordType;
  retailerId: string;
  shopName: string;
  payload: Record<string, any>;
  status: 'PENDING_SYNC' | 'SYNCED' | 'ERROR';
  errorMessage?: string;
  createdAt: string;
  syncedAt?: string;
}

const STORAGE_KEY = 'monika_salesman_field_offline_v1';

export function loadSalesmanOfflineQueue(salesmanId: string): OfflineFieldQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineFieldQueueItem[];
    return Array.isArray(parsed) ? parsed.filter((x) => x.salesmanId === salesmanId) : [];
  } catch {
    return [];
  }
}

export function enqueueSalesmanOfflineRecord(
  item: Omit<OfflineFieldQueueItem, 'localId' | 'idempotencyKey' | 'status' | 'createdAt'>
): OfflineFieldQueueItem {
  const created: OfflineFieldQueueItem = {
    ...item,
    localId: `offf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey: `${item.type}:${item.salesmanId}:${item.retailerId}:${Date.now()}`,
    status: 'PENDING_SYNC',
    createdAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      const existingRaw = window.localStorage.getItem(STORAGE_KEY);
      const all: OfflineFieldQueueItem[] = existingRaw ? JSON.parse(existingRaw) : [];
      all.unshift(created);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all.slice(0, 120)));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return created;
}

export function updateSalesmanOfflineItem(localId: string, patch: Partial<OfflineFieldQueueItem>): void {
  if (typeof window === 'undefined') return;
  try {
    const existingRaw = window.localStorage.getItem(STORAGE_KEY);
    const all: OfflineFieldQueueItem[] = existingRaw ? JSON.parse(existingRaw) : [];
    const next = all.map((x) => (x.localId === localId ? { ...x, ...patch } : x));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function removeSalesmanOfflineItem(localId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existingRaw = window.localStorage.getItem(STORAGE_KEY);
    const all: OfflineFieldQueueItem[] = existingRaw ? JSON.parse(existingRaw) : [];
    const next = all.filter((x) => x.localId !== localId);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

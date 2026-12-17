export type ShopkeeperTab =
  | 'home'
  | 'catalogue'
  | 'orders'
  | 'payments'
  | 'more'
  | 'image_orders'
  | 'repeat_order'
  | 'invoices'
  | 'schemes'
  | 'complaints'
  | 'notifications'
  | 'settings'
  | 'permissions'
  | 'offline';

export type ShopkeeperOrderFilter =
  | 'ALL'
  | 'PENDING'
  | 'PACKING'
  | 'PACKED'
  | 'BILLED'
  | 'READY_FOR_DELIVERY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'IMAGE_ORDERS'
  | 'DISCUSSIONS';

export const DEFAULT_SHOPKEEPER_NOTIF_PREFS = {
  orders: true,
  packing: true,
  billing: true,
  delivery: true,
  payments: true,
  schemes: true,
  notices: true,
  complaints: true,
};

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

export function formatShortDate(iso?: string, lang: 'hi' | 'en' = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getShopInitials(shopName?: string, ownerName?: string): string {
  const src = (shopName || ownerName || 'MI').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

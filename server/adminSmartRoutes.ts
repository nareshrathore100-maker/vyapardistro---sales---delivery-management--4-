import fs from 'node:fs';
import path from 'path';
import type { Express, Request, Response, NextFunction } from 'express';
import { db, loadState, saveState, getSafePaymentGatewayConfig } from './db.ts';
import type { DbState } from './db.ts';
import type { User, UserRole } from '../src/types/index.ts';

type StoredUser = DbState['users'][number];
type AuthedRequest = Request & { authUser?: StoredUser };

export interface AdminSmartRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: User,
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (state: DbState, n: Record<string, unknown>) => void;
}

function ensureAdminSmartTables(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_saved_filters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      module_key TEXT NOT NULL,
      filter_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function normalizePhone(raw?: string): string {
  return String(raw || '').replace(/\D/g, '').slice(-10);
}

export function registerAdminSmartRoutes(app: Express, deps: AdminSmartRouteDeps): void {
  ensureAdminSmartTables();
  const { requireAuth, requireRoles, pushAudit, pushNotif } = deps;

  // =========================================================================
  // 1. GLOBAL ADMIN SEARCH (12 RECORD TYPES)
  // =========================================================================
  app.get('/api/admin/global-search', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const rawQ = String(req.query.q || '').trim();
    if (rawQ.length < 2 || rawQ.length > 120) {
      res.json({ query: rawQ, results: [] });
      return;
    }
    const q = rawQ.toLowerCase();
    const state = loadState();
    const results: Array<{
      id: string;
      type:
        | 'SHOP'
        | 'ORDER'
        | 'BILL'
        | 'EMPLOYEE'
        | 'PRODUCT'
        | 'COMPANY'
        | 'VILLAGE'
        | 'BEAT'
        | 'PAYMENT'
        | 'COMPLAINT';
      title: string;
      subtitle: string;
      badge?: string;
      targetSection: string;
      targetSubTab: string;
      recordId: string;
    }> = [];

    const pushIf = (item: (typeof results)[number]) => {
      if (results.length < 48) results.push(item);
    };

    // Shops (name, owner, phone, village, code)
    for (const r of state.retailers) {
      if (
        (r.shopName || '').toLowerCase().includes(q) ||
        (r.ownerName || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.retailerCode || '').toLowerCase().includes(q) ||
        (r.village || '').toLowerCase().includes(q)
      ) {
        pushIf({
          id: `shop-${r.id}`,
          type: 'SHOP',
          title: r.shopName,
          subtitle: `${r.ownerName} · ${r.phone} · ${r.village || 'N/A'} · Due ₹${(r.currentDue || 0).toLocaleString('en-IN')}`,
          badge: r.status,
          targetSection: 'SEC_SHOPS',
          targetSubTab: 'ALL_SHOPS',
          recordId: r.id,
        });
      }
    }

    // Orders & Bills (order id, invoice/bill number, shop name)
    for (const o of state.orders) {
      const hasBillMatch = Boolean(o.busyInvoiceNumber && o.busyInvoiceNumber.toLowerCase().includes(q));
      const hasOrderMatch =
        (o.id || '').toLowerCase().includes(q) ||
        (o.retailerName || '').toLowerCase().includes(q) ||
        (o.salesmanName || '').toLowerCase().includes(q);
      if (hasBillMatch || hasOrderMatch) {
        pushIf({
          id: `order-${o.id}`,
          type: hasBillMatch ? 'BILL' : 'ORDER',
          title: hasBillMatch ? `Bill ${o.busyInvoiceNumber} (${o.id})` : `Order ${o.id}`,
          subtitle: `${o.retailerName} · ₹${(o.totalAmount || 0).toLocaleString('en-IN')} · ${o.status}`,
          badge: o.status,
          targetSection: 'SEC_ORDERS',
          targetSubTab: hasBillMatch ? 'BILLING_SYNC' : 'ALL_ORDERS',
          recordId: o.id,
        });
      }
    }

    // Employees (name, phone, username, employeeId) — zero credentials exposed
    for (const u of state.users) {
      if (u.role === 'RETAILER') continue;
      if (
        (u.name || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.employeeId || '').toLowerCase().includes(q)
      ) {
        pushIf({
          id: `emp-${u.id}`,
          type: 'EMPLOYEE',
          title: u.name,
          subtitle: `${u.role} · ${u.employeeId || u.username || ''} · ${u.phone}`,
          badge: u.role,
          targetSection: 'SEC_EMPLOYEES',
          targetSubTab: 'DIRECTORY',
          recordId: u.id,
        });
      }
    }

    // Products & Companies
    const matchedCompanies = new Set<string>();
    for (const p of state.products) {
      const brand = p.brand || '';
      if (brand && brand.toLowerCase().includes(q) && !matchedCompanies.has(brand.toLowerCase())) {
        matchedCompanies.add(brand.toLowerCase());
        pushIf({
          id: `company-${brand}`,
          type: 'COMPANY',
          title: brand,
          subtitle: `FMCG Brand / Company Master`,
          badge: 'COMPANY',
          targetSection: 'SEC_PRODUCTS',
          targetSubTab: 'PRODUCTS',
          recordId: brand,
        });
      }
      if (
        (p.name || '').toLowerCase().includes(q) ||
        (p.productCode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        brand.toLowerCase().includes(q)
      ) {
        pushIf({
          id: `prod-${p.id}`,
          type: 'PRODUCT',
          title: p.name,
          subtitle: `${brand || p.category} · Code ${p.productCode || p.id} · Stock ${p.stockCases ?? 0} cs`,
          badge: p.category,
          targetSection: 'SEC_PRODUCTS',
          targetSubTab: 'PRODUCTS',
          recordId: p.id,
        });
      }
    }

    // Villages
    for (const v of state.villages || []) {
      if (
        (v.name || '').toLowerCase().includes(q) ||
        (v.pincode || '').toLowerCase().includes(q) ||
        (v.district || '').toLowerCase().includes(q)
      ) {
        pushIf({
          id: `village-${v.id}`,
          type: 'VILLAGE',
          title: v.name,
          subtitle: `Village · ${v.district || 'Pali'} · PIN ${v.pincode || '-'}`,
          badge: v.isActive ? 'ACTIVE' : 'INACTIVE',
          targetSection: 'SEC_SALESMAN_BEAT',
          targetSubTab: 'VILLAGES_BEATS',
          recordId: v.id,
        });
      }
    }

    // Beats
    for (const b of state.beats || []) {
      if (
        (b.name || '').toLowerCase().includes(q) ||
        (b.dayOfWeek || '').toLowerCase().includes(q) ||
        (b.id || '').toLowerCase().includes(q)
      ) {
        pushIf({
          id: `beat-${b.id}`,
          type: 'BEAT',
          title: b.name,
          subtitle: `Beat · ${b.dayOfWeek || 'Scheduled'} · ${(b.villageList || []).length} villages`,
          badge: 'BEAT',
          targetSection: 'SEC_SALESMAN_BEAT',
          targetSubTab: 'VILLAGES_BEATS',
          recordId: b.id,
        });
      }
    }

    // Payments (receipt, UTR, cheque, shop)
    for (const pay of state.payments || []) {
      if (
        (pay.receiptNumber || '').toLowerCase().includes(q) ||
        (pay.upiTxnId || '').toLowerCase().includes(q) ||
        (pay.chequeNumber || '').toLowerCase().includes(q) ||
        (pay.retailerName || '').toLowerCase().includes(q)
      ) {
        pushIf({
          id: `pay-${pay.id}`,
          type: 'PAYMENT',
          title: `Receipt ${pay.receiptNumber}`,
          subtitle: `${pay.retailerName} · ₹${(pay.amount || 0).toLocaleString('en-IN')} · ${pay.mode} (${pay.status})`,
          badge: pay.status,
          targetSection: 'SEC_ACCOUNTS',
          targetSubTab: 'PAYMENTS_LEDGER',
          recordId: pay.id,
        });
      }
    }

    // Complaints
    for (const c of state.complaints || []) {
      if (
        (c.id || '').toLowerCase().includes(q) ||
        (c.complaintNumber || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        (c.retailerName || '').toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q)
      ) {
        pushIf({
          id: `comp-${c.id}`,
          type: 'COMPLAINT',
          title: `${c.complaintNumber || c.id} · ${(c.description || c.category).slice(0, 60)}`,
          subtitle: `${c.retailerName} · ${c.category} · ${c.status}`,
          badge: c.status,
          targetSection: 'SEC_COMPLAINTS',
          targetSubTab: 'ALL_COMPLAINTS',
          recordId: c.id,
        });
      }
    }

    res.json({ query: rawQ, total: results.length, results });
  });

  // =========================================================================
  // 2. LIVE SYSTEM HEALTH (REAL SQLITE, BACKUPS, INTEGRATIONS, SESSIONS)
  // =========================================================================
  app.get('/api/admin/system-health', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const dataDir = path.resolve(process.cwd(), 'data');
    const dbPath = path.join(dataDir, 'monika_erp.db');
    const walPath = `${dbPath}-wal`;
    const backupsDir = path.join(dataDir, 'backups');

    const dbBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
    const walBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;

    let integrityOk = true;
    let integrityMsg = 'ok';
    try {
      const check = db.prepare('PRAGMA quick_check(1)').get() as Record<string, string> | undefined;
      integrityMsg = check ? Object.values(check)[0] || 'ok' : 'ok';
      integrityOk = integrityMsg.toLowerCase() === 'ok';
    } catch (e) {
      integrityOk = false;
      integrityMsg = e instanceof Error ? e.message : 'check failed';
    }

    const tablesCountRow = db
      .prepare(`SELECT COUNT(*) as c FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
      .get() as { c: number };
    const activeSessionsRow = db
      .prepare(`SELECT COUNT(*) as c FROM sessions WHERE expires_at > ?`)
      .get(new Date().toISOString()) as { c: number };

    let backupFiles: Array<{ name: string; sizeBytes: number; modifiedAt: string }> = [];
    if (fs.existsSync(backupsDir)) {
      backupFiles = fs
        .readdirSync(backupsDir)
        .filter((f) => f.endsWith('.db') || f.endsWith('.json') || f.endsWith('.sqlite'))
        .map((f) => {
          const st = fs.statSync(path.join(backupsDir, f));
          return { name: f, sizeBytes: st.size, modifiedAt: st.mtime.toISOString() };
        })
        .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    }

    const intCfg = state.integrationSettings;
    const busyMode = intCfg?.busyIntegrationMode || 'MANUAL_CSV_AND_PDF';
    const busyApiConfigured = Boolean(busyMode === 'API_READY' && intCfg?.busyApiEndpoint?.trim());
    const gwCfg = getSafePaymentGatewayConfig();
    const gwEnabled = Boolean(gwCfg?.isActive && gwCfg?.isLiveReady);

    res.json({
      checkedAt: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      database: {
        engine: 'SQLite (WAL)',
        integrityOk,
        integrityMsg,
        dbSizeKb: Math.round(dbBytes / 1024),
        walSizeKb: Math.round(walBytes / 1024),
        tableCount: Number(tablesCountRow?.c || 0),
        activeSessions: Number(activeSessionsRow?.c || 0),
      },
      records: {
        users: state.users.length,
        admins: state.users.filter((u) => u.role === 'ADMIN' && !u.isBlocked && !u.isDisabled).length,
        shops: state.retailers.length,
        products: state.products.length,
        orders: state.orders.length,
        payments: state.payments.length,
        complaints: state.complaints.length,
        auditLogs: state.auditLogs.length,
      },
      backups: {
        count: backupFiles.length,
        latest: backupFiles[0] || null,
      },
      integrations: {
        busyMode,
        busyCompanyCode: intCfg?.busyCompanyCode || 'MI-SOJAT-01',
        busyApiConfigured,
        busyStatusLabel: busyApiConfigured
          ? 'External BUSY Connector Configured'
          : 'Manual CSV/JSON Export + PDF Invoice Link (BUSY Enterprises 21 Source of Truth)',
        whatsappRelayMode: intCfg?.whatsappRelayMode || 'DEEP_LINK',
        smsGatewayMode: intCfg?.smsGatewayMode || 'LOCAL_LOG',
        paymentGatewayActive: gwEnabled,
        paymentGatewayProvider: gwCfg?.provider || 'MANUAL_UPI',
      },
    });
  });

  // =========================================================================
  // 3. DUPLICATE MASTER RECORD SCANNER (SHOPS, EMPLOYEES, PRODUCTS)
  // =========================================================================
  app.get('/api/admin/duplicate-scan', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const state = loadState();
    const groups: Array<{
      id: string;
      entity: 'SHOP' | 'EMPLOYEE' | 'PRODUCT';
      reason: string;
      matchKey: string;
      records: Array<{ id: string; title: string; subtitle: string; status?: string }>;
    }> = [];

    // 1. Shops by phone
    const shopByPhone = new Map<string, typeof state.retailers>();
    for (const r of state.retailers) {
      const p = normalizePhone(r.phone);
      if (p.length >= 10) {
        const list = shopByPhone.get(p) || [];
        list.push(r);
        shopByPhone.set(p, list);
      }
    }
    for (const [phone, list] of shopByPhone.entries()) {
      if (list.length > 1) {
        groups.push({
          id: `dup-shop-phone-${phone}`,
          entity: 'SHOP',
          reason: 'Duplicate Shop Mobile Number',
          matchKey: phone,
          records: list.map((r) => ({
            id: r.id,
            title: r.shopName,
            subtitle: `${r.ownerName} · ${r.village || '-'} · ${r.phone}`,
            status: r.status,
          })),
        });
      }
    }

    // 2. Shops by name + village
    const shopByNameVillage = new Map<string, typeof state.retailers>();
    for (const r of state.retailers) {
      const key = `${(r.shopName || '').trim().toLowerCase()}|${(r.village || '').trim().toLowerCase()}`;
      if (key.length > 2) {
        const list = shopByNameVillage.get(key) || [];
        list.push(r);
        shopByNameVillage.set(key, list);
      }
    }
    for (const [key, list] of shopByNameVillage.entries()) {
      if (list.length > 1) {
        groups.push({
          id: `dup-shop-nv-${key}`,
          entity: 'SHOP',
          reason: 'Duplicate Shop Name in Same Village',
          matchKey: key.replace('|', ' · '),
          records: list.map((r) => ({
            id: r.id,
            title: r.shopName,
            subtitle: `${r.ownerName} · ${r.phone}`,
            status: r.status,
          })),
        });
      }
    }

    // 3. Employees by phone or username
    const empByPhone = new Map<string, typeof state.users>();
    for (const u of state.users) {
      if (u.role === 'RETAILER') continue;
      const p = normalizePhone(u.phone);
      if (p.length >= 10) {
        const list = empByPhone.get(p) || [];
        list.push(u);
        empByPhone.set(p, list);
      }
    }
    for (const [phone, list] of empByPhone.entries()) {
      if (list.length > 1) {
        groups.push({
          id: `dup-emp-phone-${phone}`,
          entity: 'EMPLOYEE',
          reason: 'Duplicate Employee Phone Number',
          matchKey: phone,
          records: list.map((u) => ({
            id: u.id,
            title: u.name,
            subtitle: `${u.role} · ${u.employeeId || u.username || '-'}`,
            status: u.status,
          })),
        });
      }
    }

    // 4. Products by SKU or name+brand
    const prodByKey = new Map<string, typeof state.products>();
    for (const p of state.products) {
      const key = `${(p.name || '').trim().toLowerCase()}|${(p.brand || '').trim().toLowerCase()}`;
      const list = prodByKey.get(key) || [];
      list.push(p);
      prodByKey.set(key, list);
    }
    for (const [key, list] of prodByKey.entries()) {
      if (list.length > 1) {
        groups.push({
          id: `dup-prod-${key}`,
          entity: 'PRODUCT',
          reason: 'Duplicate Product Name & Brand',
          matchKey: key.replace('|', ' · '),
          records: list.map((p) => ({
            id: p.id,
            title: p.name,
            subtitle: `${p.brand || '-'} · Code ${p.productCode || p.id} · ₹${p.ratePerUnit ?? p.mrp ?? 0}`,
            status: p.isArchived ? 'ARCHIVED' : 'ACTIVE',
          })),
        });
      }
    }

    res.json({
      scannedAt: new Date().toISOString(),
      duplicateCount: groups.length,
      groups,
    });
  });

  // =========================================================================
  // 4. SAVED REPORT & LISTING FILTERS (PERSISTED IN SQLITE)
  // =========================================================================
  app.get('/api/admin/saved-filters', requireAuth, requireRoles('ADMIN'), (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, name, module_key as moduleKey, filter_json as filterJson, created_by as createdBy, created_by_name as createdByName, created_at as createdAt
         FROM admin_saved_filters ORDER BY created_at DESC LIMIT 100`
      )
      .all() as Array<{
      id: string;
      name: string;
      moduleKey: string;
      filterJson: string;
      createdBy: string;
      createdByName: string;
      createdAt: string;
    }>;
    res.json({
      filters: rows.map((r) => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(r.filterJson);
        } catch {
          parsed = {};
        }
        return {
          id: r.id,
          name: r.name,
          moduleKey: r.moduleKey,
          filters: parsed,
          createdBy: r.createdBy,
          createdByName: r.createdByName,
          createdAt: r.createdAt,
        };
      }),
    });
  });

  app.post('/api/admin/saved-filters', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const name = String(req.body?.name || '').trim();
    const moduleKey = String(req.body?.moduleKey || 'REPORTS').trim().slice(0, 60);
    const filtersObj = req.body?.filters && typeof req.body.filters === 'object' ? req.body.filters : {};
    if (!name || name.length > 80) {
      res.status(400).json({ error: 'Filter name is required (max 80 characters).' });
      return;
    }
    const id = `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const actor = req.authUser!;
    db.prepare(
      `INSERT INTO admin_saved_filters (id, name, module_key, filter_json, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, moduleKey, JSON.stringify(filtersObj), actor.id, actor.name, now);

    res.status(201).json({
      success: true,
      filter: {
        id,
        name,
        moduleKey,
        filters: filtersObj,
        createdBy: actor.id,
        createdByName: actor.name,
        createdAt: now,
      },
    });
  });

  app.delete('/api/admin/saved-filters/:id', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const info = db.prepare(`DELETE FROM admin_saved_filters WHERE id = ?`).run(id);
    if (!info.changes) {
      res.status(404).json({ error: 'Saved filter not found.' });
      return;
    }
    res.json({ success: true, id });
  });

  // =========================================================================
  // 5. AUTHORIZED ADMIN BULK ACTIONS (WITH MANDATORY AUDIT TRAIL)
  // =========================================================================
  app.post('/api/admin/bulk-action', requireAuth, requireRoles('ADMIN'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const action = String(req.body?.action || '').trim();
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((x: unknown) => String(x)).filter(Boolean) : [];
    const reason = String(req.body?.reason || '').trim();

    if (!reason || reason.length < 3) {
      res.status(400).json({ error: 'A brief reason is required for bulk administrative actions.' });
      return;
    }

    const state = loadState();
    let affected = 0;

    if (action === 'BULK_APPROVE_ORDERS') {
      if (ids.length === 0) {
        res.status(400).json({ error: 'Select at least one order.' });
        return;
      }
      const idSet = new Set(ids);
      for (const o of state.orders) {
        if (idSet.has(o.id) && o.status === 'PENDING_APPROVAL') {
          o.status = 'PENDING_PACKING';
          affected += 1;
        }
      }
      pushAudit(
        state,
        actor,
        'ORDER_MODIFY',
        `Bulk Order Approval (${affected} orders)`,
        `Moved ${affected} pending orders to PENDING_PACKING. Reason: ${reason}`,
        { changeType: 'WORKFLOW', reason }
      );
      saveState(state);
      res.json({ success: true, affected });
      return;
    }

    if (action === 'BULK_SHOP_HOLD') {
      const holdMode = String(req.body?.holdMode || 'ACTIVE');
      if (!['ACTIVE', 'CREDIT_HOLD', 'ORDER_HOLD', 'INACTIVE_CLOSED'].includes(holdMode) || ids.length === 0) {
        res.status(400).json({ error: 'Valid holdMode and at least one shop ID are required.' });
        return;
      }
      const idSet = new Set(ids);
      for (const r of state.retailers) {
        if (idSet.has(r.id)) {
          r.holdMode = holdMode as typeof r.holdMode;
          affected += 1;
        }
      }
      pushAudit(
        state,
        actor,
        'POLICY_UPDATE',
        `Bulk Shop Status Update (${affected} shops)`,
        `Set holdMode=${holdMode} on ${affected} shops. Reason: ${reason}`,
        { changeType: 'RECORD_EDIT', reason }
      );
      saveState(state);
      res.json({ success: true, affected });
      return;
    }

    if (action === 'BULK_NOTIFY_STAFF') {
      const title = String(req.body?.title || 'Admin Operational Notice').trim().slice(0, 120);
      const message = String(req.body?.message || reason).trim().slice(0, 600);
      const targetRoles = Array.isArray(req.body?.targetRoles)
        ? req.body.targetRoles.map((r: unknown) => String(r))
        : ['BILLER', 'SALESMAN', 'PACKER', 'DELIVERY_BOY'];

      for (const role of targetRoles) {
        pushNotif(state, {
          targetRole: role,
          title,
          message,
          type: 'INFO',
        });
        affected += 1;
      }
      pushAudit(
        state,
        actor,
        'POLICY_UPDATE',
        `Bulk Staff Broadcast (${targetRoles.join(', ')})`,
        `${title}: ${message}`,
        { changeType: 'WORKFLOW', reason }
      );
      saveState(state);
      res.json({ success: true, affected });
      return;
    }

    res.status(400).json({ error: 'Unsupported bulk action.' });
  });
}

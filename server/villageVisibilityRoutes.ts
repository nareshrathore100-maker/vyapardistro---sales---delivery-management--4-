import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { db, loadState, saveState, type DbState } from './db.ts';
import type { StoredUser } from './seedData.ts';
import { isAdminRole } from './rbac.ts';
import type {
  CompanyVillageVisibilityRule,
  Product,
  ProductVillageVisibilityRule,
  Retailer,
  VillageRecord,
  VillageVisibilityAuditEntry,
  VillageVisibilityRulesPayload,
} from '../src/types/index.ts';
import {
  evaluateCompanyVillageVisibility,
  evaluateProductVillageVisibility,
  filterProductsForVillage,
  normalizeCompanyKey,
  normalizeVillageKey,
  resolveVillageContext,
} from '../src/utils/villageVisibility.ts';

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

export interface RegisterVillageVisibilityDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: StoredUser,
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
  emitRealtimeEvent?: (eventName: string, payload: Record<string, unknown>) => void;
}

let tablesInitialized = false;

export function ensureVillageVisibilityTables(): void {
  if (tablesInitialized) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS company_village_visibility (
      id TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      company_key TEXT NOT NULL,
      village_id TEXT NOT NULL,
      village_name TEXT NOT NULL,
      village_key TEXT NOT NULL,
      is_visible INTEGER NOT NULL DEFAULT 1,
      updated_by_id TEXT NOT NULL,
      updated_by_name TEXT NOT NULL,
      updated_by_role TEXT NOT NULL,
      reason TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(company_key, village_key)
    );

    CREATE INDEX IF NOT EXISTS idx_cvv_company_key ON company_village_visibility(company_key);
    CREATE INDEX IF NOT EXISTS idx_cvv_village_key ON company_village_visibility(village_key);

    CREATE TABLE IF NOT EXISTS product_village_visibility (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      company_name TEXT NOT NULL,
      company_key TEXT NOT NULL,
      village_id TEXT NOT NULL,
      village_name TEXT NOT NULL,
      village_key TEXT NOT NULL,
      is_visible INTEGER NOT NULL DEFAULT 1,
      updated_by_id TEXT NOT NULL,
      updated_by_name TEXT NOT NULL,
      updated_by_role TEXT NOT NULL,
      reason TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(product_id, village_key)
    );

    CREATE INDEX IF NOT EXISTS idx_pvv_product_id ON product_village_visibility(product_id);
    CREATE INDEX IF NOT EXISTS idx_pvv_village_key ON product_village_visibility(village_key);
    CREATE INDEX IF NOT EXISTS idx_pvv_company_key ON product_village_visibility(company_key);

    CREATE TABLE IF NOT EXISTS village_visibility_audit_log (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      company_name TEXT,
      product_id TEXT,
      product_name TEXT,
      village_id TEXT NOT NULL,
      village_name TEXT NOT NULL,
      village_key TEXT NOT NULL,
      previous_visibility TEXT NOT NULL,
      new_visibility TEXT NOT NULL,
      changed_by_id TEXT NOT NULL,
      changed_by_name TEXT NOT NULL,
      changed_by_role TEXT NOT NULL,
      reason TEXT,
      action_source TEXT NOT NULL DEFAULT 'SINGLE',
      batch_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vval_created_at ON village_visibility_audit_log(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_vval_village_key ON village_visibility_audit_log(village_key);
    CREATE INDEX IF NOT EXISTS idx_vval_changed_by ON village_visibility_audit_log(changed_by_id);
  `);
  tablesInitialized = true;
}

function mapCompanyRuleRow(r: Record<string, unknown>): CompanyVillageVisibilityRule {
  return {
    id: String(r.id),
    companyName: String(r.company_name),
    companyKey: String(r.company_key),
    villageId: String(r.village_id),
    villageName: String(r.village_name),
    villageKey: String(r.village_key),
    isVisible: Number(r.is_visible) !== 0,
    updatedById: String(r.updated_by_id),
    updatedByName: String(r.updated_by_name),
    updatedByRole: String(r.updated_by_role) === 'BILLER' ? 'BILLER' : 'ADMIN',
    reason: r.reason ? String(r.reason) : undefined,
    updatedAt: String(r.updated_at),
  };
}

function mapProductRuleRow(r: Record<string, unknown>): ProductVillageVisibilityRule {
  return {
    id: String(r.id),
    productId: String(r.product_id),
    productName: String(r.product_name),
    companyName: String(r.company_name),
    companyKey: String(r.company_key),
    villageId: String(r.village_id),
    villageName: String(r.village_name),
    villageKey: String(r.village_key),
    isVisible: Number(r.is_visible) !== 0,
    updatedById: String(r.updated_by_id),
    updatedByName: String(r.updated_by_name),
    updatedByRole: String(r.updated_by_role) === 'BILLER' ? 'BILLER' : 'ADMIN',
    reason: r.reason ? String(r.reason) : undefined,
    updatedAt: String(r.updated_at),
  };
}

function mapAuditRow(r: Record<string, unknown>): VillageVisibilityAuditEntry {
  return {
    id: String(r.id),
    entityType:
      r.entity_type === 'COMPANY' || r.entity_type === 'PRODUCT' ? r.entity_type : 'BULK',
    companyName: r.company_name ? String(r.company_name) : undefined,
    productId: r.product_id ? String(r.product_id) : undefined,
    productName: r.product_name ? String(r.product_name) : undefined,
    villageId: String(r.village_id),
    villageName: String(r.village_name),
    villageKey: String(r.village_key),
    previousVisibility: String(r.previous_visibility) === 'HIDDEN' ? 'HIDDEN' : 'VISIBLE',
    newVisibility: String(r.new_visibility) === 'HIDDEN' ? 'HIDDEN' : 'VISIBLE',
    changedById: String(r.changed_by_id),
    changedByName: String(r.changed_by_name),
    changedByRole: String(r.changed_by_role) === 'BILLER' ? 'BILLER' : 'ADMIN',
    reason: r.reason ? String(r.reason) : undefined,
    actionSource:
      r.action_source === 'BULK' ||
      r.action_source === 'RESTORE_HISTORY' ||
      r.action_source === 'RESTORE_DEFAULT'
        ? r.action_source
        : 'SINGLE',
    batchId: r.batch_id ? String(r.batch_id) : undefined,
    createdAt: String(r.created_at),
  };
}

/**
 * Loads all persisted village visibility rules from SQLite.
 * Safe to invoke from bootstrap, public catalog, search, and order validation paths.
 */
export function loadVillageVisibilityRules(): VillageVisibilityRulesPayload {
  ensureVillageVisibilityTables();
  const cRows = db
    .prepare('SELECT * FROM company_village_visibility ORDER BY company_name ASC, village_name ASC')
    .all() as Array<Record<string, unknown>>;
  const pRows = db
    .prepare('SELECT * FROM product_village_visibility ORDER BY company_name ASC, product_name ASC, village_name ASC')
    .all() as Array<Record<string, unknown>>;
  return {
    companyRules: cRows.map(mapCompanyRuleRow),
    productRules: pRows.map(mapProductRuleRow),
  };
}

/**
 * Role & Admin-granted Biller Permission Gate:
 * - Admin always has full access (and can override Biller restrictions).
 * - Biller requires explicit Admin grant: `billerPermissions.manageVillageVisibility === true`
 *   AND global role permission `billerCanManageVillageVisibility !== false`.
 * - All other roles are denied.
 */
export function canActorManageVillageVisibility(actor: StoredUser | undefined, state: DbState): boolean {
  if (!actor) return false;
  if (isAdminRole(actor.role)) return true;
  if (actor.role === 'BILLER') {
    const roleDefaultAllowed = state.companySettings.rolePermissions?.billerCanManageVillageVisibility !== false;
    return Boolean(roleDefaultAllowed && actor.billerPermissions?.manageVillageVisibility === true);
  }
  return false;
}

export interface UnifiedVillageItem {
  id: string;
  name: string;
  hindiName?: string;
  tehsil?: string;
  district?: string;
  pincode?: string;
  isActive: boolean;
  villageKey: string;
  retailerCount: number;
}

export function getUnifiedVillageList(state: DbState): UnifiedVillageItem[] {
  const byKey = new Map<string, UnifiedVillageItem>();

  const registerVillage = (v: {
    id: string;
    name: string;
    hindiName?: string;
    tehsil?: string;
    district?: string;
    pincode?: string;
    isActive?: boolean;
  }) => {
    const cleanName = String(v.name || '').trim();
    if (!cleanName) return;
    const key = normalizeVillageKey(cleanName);
    if (!key) return;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        id: String(v.id || `vil-${key.replace(/[^a-z0-9]+/g, '-')}`),
        name: cleanName,
        hindiName: v.hindiName,
        tehsil: v.tehsil,
        district: v.district,
        pincode: v.pincode,
        isActive: v.isActive !== false,
        villageKey: key,
        retailerCount: 0,
      });
    } else {
      if (!existing.tehsil && v.tehsil) existing.tehsil = v.tehsil;
      if (!existing.district && v.district) existing.district = v.district;
      if (!existing.hindiName && v.hindiName) existing.hindiName = v.hindiName;
      if (!existing.pincode && v.pincode) existing.pincode = v.pincode;
    }
  };

  // 1. From normalized SQLite village_master table if it exists
  try {
    const vmExists = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'village_master'")
      .get() as { name?: string } | undefined;
    if (vmExists?.name) {
      const rows = db
        .prepare('SELECT id, name, hindi_name, tehsil, district, pincode, status FROM village_master ORDER BY name ASC')
        .all() as Array<Record<string, unknown>>;
      for (const r of rows) {
        registerVillage({
          id: String(r.id),
          name: String(r.name),
          hindiName: r.hindi_name ? String(r.hindi_name) : undefined,
          tehsil: r.tehsil ? String(r.tehsil) : undefined,
          district: r.district ? String(r.district) : undefined,
          pincode: r.pincode ? String(r.pincode) : undefined,
          isActive: String(r.status || 'ACTIVE').toUpperCase() !== 'INACTIVE',
        });
      }
    }
  } catch {
    // Non-fatal if village_master hasn't been bootstrapped yet
  }

  // 2. From state.villages
  for (const v of state.villages || []) {
    registerVillage({
      id: v.id,
      name: v.name,
      hindiName: v.hindiName,
      tehsil: v.tehsil,
      district: v.district,
      pincode: v.pincode,
      isActive: v.isActive !== false,
    });
  }

  // 3. Ensure every retailer's registered village is included and count shops per village
  for (const ret of state.retailers || []) {
    const vName = String(ret.village || '').trim();
    if (!vName) continue;
    const key = normalizeVillageKey(vName);
    if (!key) continue;
    if (!byKey.has(key)) {
      registerVillage({
        id: ret.villageId || `vil-ret-${key.replace(/[^a-z0-9]+/g, '-')}`,
        name: vName,
        isActive: true,
      });
    }
    const item = byKey.get(key);
    if (item && ret.status === 'APPROVED') {
      item.retailerCount += 1;
    }
  }

  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export interface UnifiedCompanyItem {
  id: string;
  name: string;
  companyKey: string;
  hindiName?: string;
  status: 'ACTIVE' | 'INACTIVE';
  displayOrder: number;
  productCount: number;
  activeProductCount: number;
}

export function getUnifiedCompanyList(state: DbState): UnifiedCompanyItem[] {
  const byKey = new Map<string, UnifiedCompanyItem>();

  for (const c of state.companies || []) {
    const key = normalizeCompanyKey(c.name);
    if (!key) continue;
    byKey.set(key, {
      id: c.id,
      name: c.name.trim(),
      companyKey: key,
      hindiName: c.hindiName,
      status: c.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      displayOrder: c.displayOrder ?? 999,
      productCount: 0,
      activeProductCount: 0,
    });
  }

  for (const cd of state.companyDisplaySettings || []) {
    const key = normalizeCompanyKey(cd.companyName);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, {
      id: cd.id,
      name: cd.companyName.trim(),
      companyKey: key,
      hindiName: cd.hindiName,
      status: 'ACTIVE',
      displayOrder: cd.displayOrder ?? 999,
      productCount: 0,
      activeProductCount: 0,
    });
  }

  for (const p of state.products || []) {
    if (p.isArchived) continue;
    const cName = String(p.company || p.brand || '').trim();
    if (!cName) continue;
    const key = normalizeCompanyKey(cName);
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: `cmp-auto-${key.replace(/[^a-z0-9]+/g, '-')}`,
        name: cName,
        companyKey: key,
        status: 'ACTIVE',
        displayOrder: 999,
        productCount: 0,
        activeProductCount: 0,
      });
    }
    const item = byKey.get(key)!;
    item.productCount += 1;
    if (p.isActive !== false && p.availability !== 'DISCONTINUED') {
      item.activeProductCount += 1;
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
  );
}

/**
 * Backend enforcement helper called on POST /api/orders and POST /api/offline/sync-orders.
 * Strictly evaluates every requested product against the target shopkeeper's registered village.
 */
export function validateOrderItemsAgainstVillageVisibility(params: {
  state: DbState;
  retailer: Pick<Retailer, 'id' | 'shopName' | 'village' | 'villageId'>;
  productIds: string[];
  actorRole: string;
  adminOverride?: boolean;
}): {
  ok: boolean;
  villageName: string;
  blockedItems: Array<{
    productId: string;
    productName: string;
    companyName: string;
    reason: string;
    message: string;
  }>;
  error?: string;
} {
  const villages = getUnifiedVillageList(params.state);
  const villageCtx = resolveVillageContext(
    { villageId: params.retailer.villageId, village: params.retailer.village },
    villages
  );
  const rules = loadVillageVisibilityRules();
  const blockedItems: Array<{
    productId: string;
    productName: string;
    companyName: string;
    reason: string;
    message: string;
  }> = [];

  for (const pid of params.productIds) {
    const prod = params.state.products.find((p) => p.id === pid);
    if (!prod) continue;
    const evalRes = evaluateProductVillageVisibility({
      product: prod,
      village: villageCtx,
      companies: params.state.companies,
      rules,
      forCustomerOrdering: params.actorRole === 'RETAILER',
    });
    if (!evalRes.visible) {
      // Global company/product inactive cannot be bypassed by anyone;
      // village restrictions can only be bypassed by an Admin with explicit adminOverride
      const isGlobalBlock =
        evalRes.reason === 'GLOBAL_COMPANY_INACTIVE' || evalRes.reason === 'GLOBAL_PRODUCT_INACTIVE';
      if (isGlobalBlock || !(isAdminRole(params.actorRole) && params.adminOverride)) {
        blockedItems.push({
          productId: prod.id,
          productName: prod.name,
          companyName: prod.company || prod.brand || '',
          reason: evalRes.reason,
          message: evalRes.message,
        });
      }
    }
  }

  if (blockedItems.length > 0) {
    const vLabel = villageCtx?.villageName || params.retailer.village || 'selected village';
    const first = blockedItems[0];
    const summary =
      blockedItems.length === 1
        ? `Order rejected: ${first.message} (${vLabel})`
        : `Order rejected: ${blockedItems.length} item(s) are hidden or inactive in ${vLabel} (e.g., ${first.productName} — ${first.message})`;
    return {
      ok: false,
      villageName: vLabel,
      blockedItems,
      error: summary,
    };
  }

  return {
    ok: true,
    villageName: villageCtx?.villageName || params.retailer.village || '',
    blockedItems: [],
  };
}

function upsertCompanyRuleInternal(params: {
  companyName: string;
  villageId: string;
  villageName: string;
  villageKey: string;
  isVisible: boolean;
  actor: StoredUser;
  reason?: string;
  actionSource: 'SINGLE' | 'BULK' | 'RESTORE_HISTORY' | 'RESTORE_DEFAULT';
  batchId?: string;
  nowIso: string;
}): { changed: boolean; previousVisibility: 'VISIBLE' | 'HIDDEN'; newVisibility: 'VISIBLE' | 'HIDDEN' } {
  const companyKey = normalizeCompanyKey(params.companyName);
  const existing = db
    .prepare('SELECT id, is_visible FROM company_village_visibility WHERE company_key = ? AND village_key = ?')
    .get(companyKey, params.villageKey) as { id: string; is_visible: number } | undefined;

  const prevVisible = existing ? Number(existing.is_visible) !== 0 : true;
  const previousVisibility: 'VISIBLE' | 'HIDDEN' = prevVisible ? 'VISIBLE' : 'HIDDEN';
  const newVisibility: 'VISIBLE' | 'HIDDEN' = params.isVisible ? 'VISIBLE' : 'HIDDEN';

  if (prevVisible === params.isVisible && existing) {
    return { changed: false, previousVisibility, newVisibility };
  }

  const actorRole: 'ADMIN' | 'BILLER' = isAdminRole(params.actor.role) ? 'ADMIN' : 'BILLER';
  const ruleId = existing?.id || `cvv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  db.prepare(
    `INSERT INTO company_village_visibility (
      id, company_name, company_key, village_id, village_name, village_key,
      is_visible, updated_by_id, updated_by_name, updated_by_role, reason, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(company_key, village_key) DO UPDATE SET
      company_name = excluded.company_name,
      village_id = excluded.village_id,
      village_name = excluded.village_name,
      is_visible = excluded.is_visible,
      updated_by_id = excluded.updated_by_id,
      updated_by_name = excluded.updated_by_name,
      updated_by_role = excluded.updated_by_role,
      reason = excluded.reason,
      updated_at = excluded.updated_at`
  ).run(
    ruleId,
    params.companyName,
    companyKey,
    params.villageId,
    params.villageName,
    params.villageKey,
    params.isVisible ? 1 : 0,
    params.actor.id,
    params.actor.name,
    actorRole,
    params.reason || null,
    params.nowIso
  );

  if (prevVisible !== params.isVisible) {
    db.prepare(
      `INSERT INTO village_visibility_audit_log (
        id, entity_type, company_name, product_id, product_name,
        village_id, village_name, village_key,
        previous_visibility, new_visibility,
        changed_by_id, changed_by_name, changed_by_role,
        reason, action_source, batch_id, created_at
      ) VALUES (?, 'COMPANY', ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `vva-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      params.companyName,
      params.villageId,
      params.villageName,
      params.villageKey,
      previousVisibility,
      newVisibility,
      params.actor.id,
      params.actor.name,
      actorRole,
      params.reason || null,
      params.actionSource,
      params.batchId || null,
      params.nowIso
    );
  }

  return { changed: prevVisible !== params.isVisible, previousVisibility, newVisibility };
}

function upsertProductRuleInternal(params: {
  product: Pick<Product, 'id' | 'name' | 'company' | 'brand'>;
  villageId: string;
  villageName: string;
  villageKey: string;
  isVisible: boolean;
  actor: StoredUser;
  reason?: string;
  actionSource: 'SINGLE' | 'BULK' | 'RESTORE_HISTORY' | 'RESTORE_DEFAULT';
  batchId?: string;
  nowIso: string;
}): { changed: boolean; previousVisibility: 'VISIBLE' | 'HIDDEN'; newVisibility: 'VISIBLE' | 'HIDDEN' } {
  const companyName = String(params.product.company || params.product.brand || 'Other').trim();
  const companyKey = normalizeCompanyKey(companyName);
  const existing = db
    .prepare('SELECT id, is_visible FROM product_village_visibility WHERE product_id = ? AND village_key = ?')
    .get(params.product.id, params.villageKey) as { id: string; is_visible: number } | undefined;

  const prevVisible = existing ? Number(existing.is_visible) !== 0 : true;
  const previousVisibility: 'VISIBLE' | 'HIDDEN' = prevVisible ? 'VISIBLE' : 'HIDDEN';
  const newVisibility: 'VISIBLE' | 'HIDDEN' = params.isVisible ? 'VISIBLE' : 'HIDDEN';

  if (prevVisible === params.isVisible && existing) {
    return { changed: false, previousVisibility, newVisibility };
  }

  const actorRole: 'ADMIN' | 'BILLER' = isAdminRole(params.actor.role) ? 'ADMIN' : 'BILLER';
  const ruleId = existing?.id || `pvv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  db.prepare(
    `INSERT INTO product_village_visibility (
      id, product_id, product_name, company_name, company_key,
      village_id, village_name, village_key,
      is_visible, updated_by_id, updated_by_name, updated_by_role, reason, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(product_id, village_key) DO UPDATE SET
      product_name = excluded.product_name,
      company_name = excluded.company_name,
      company_key = excluded.company_key,
      village_id = excluded.village_id,
      village_name = excluded.village_name,
      is_visible = excluded.is_visible,
      updated_by_id = excluded.updated_by_id,
      updated_by_name = excluded.updated_by_name,
      updated_by_role = excluded.updated_by_role,
      reason = excluded.reason,
      updated_at = excluded.updated_at`
  ).run(
    ruleId,
    params.product.id,
    params.product.name,
    companyName,
    companyKey,
    params.villageId,
    params.villageName,
    params.villageKey,
    params.isVisible ? 1 : 0,
    params.actor.id,
    params.actor.name,
    actorRole,
    params.reason || null,
    params.nowIso
  );

  if (prevVisible !== params.isVisible) {
    db.prepare(
      `INSERT INTO village_visibility_audit_log (
        id, entity_type, company_name, product_id, product_name,
        village_id, village_name, village_key,
        previous_visibility, new_visibility,
        changed_by_id, changed_by_name, changed_by_role,
        reason, action_source, batch_id, created_at
      ) VALUES (?, 'PRODUCT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `vva-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      companyName,
      params.product.id,
      params.product.name,
      params.villageId,
      params.villageName,
      params.villageKey,
      previousVisibility,
      newVisibility,
      params.actor.id,
      params.actor.name,
      actorRole,
      params.reason || null,
      params.actionSource,
      params.batchId || null,
      params.nowIso
    );
  }

  return { changed: prevVisible !== params.isVisible, previousVisibility, newVisibility };
}

export function registerVillageVisibilityRoutes(app: Express, deps: RegisterVillageVisibilityDeps): void {
  const { requireAuth, pushAudit, emitRealtimeEvent } = deps;
  ensureVillageVisibilityTables();

  const requireVisibilityManager = (req: AuthedRequest, res: Response): { actor: StoredUser; state: DbState } | null => {
    const actor = req.authUser;
    const state = loadState();
    if (!actor || !canActorManageVillageVisibility(actor, state)) {
      res.status(403).json({
        error: 'Access Denied: You do not have Admin-granted permission to manage Company & Product Village Visibility.',
        code: 'VILLAGE_VISIBILITY_PERMISSION_DENIED',
      });
      return null;
    }
    return { actor, state };
  };

  // 1. Read-only active visibility rules for authenticated users (used by Salesman/Biller/Shopkeeper portals)
  app.get('/api/village-visibility/rules', requireAuth, (_req: AuthedRequest, res: Response) => {
    const rules = loadVillageVisibilityRules();
    res.json(rules);
  });

  // 2. Full Management Dashboard Summary (Admin or authorized Biller ONLY)
  app.get('/api/village-visibility/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const ctx = requireVisibilityManager(req, res);
    if (!ctx) return;
    const { actor, state } = ctx;
    const villages = getUnifiedVillageList(state);
    const companies = getUnifiedCompanyList(state);
    const rules = loadVillageVisibilityRules();
    const products = state.products
      .filter((p) => !p.isArchived)
      .map((p) => ({
        id: p.id,
        name: p.name,
        hindiName: p.hindiName,
        company: p.company || p.brand || 'Other',
        brand: p.brand,
        category: p.category,
        unit: p.unit,
        casePack: p.casePack,
        productCode: p.productCode,
        isActive: p.isActive !== false,
        availability: p.availability || 'AVAILABLE',
        imageUrl: p.imageUrl,
      }))
      .sort((a, b) => a.company.localeCompare(b.company) || a.name.localeCompare(b.name));

    const hiddenCompanyRulesCount = rules.companyRules.filter((r) => !r.isVisible).length;
    const hiddenProductRulesCount = rules.productRules.filter((r) => !r.isVisible).length;

    res.json({
      canManage: true,
      actorRole: isAdminRole(actor.role) ? 'ADMIN' : 'BILLER',
      companies,
      products,
      villages,
      companyRules: rules.companyRules,
      productRules: rules.productRules,
      stats: {
        totalCompanies: companies.length,
        activeCompanies: companies.filter((c) => c.status === 'ACTIVE').length,
        totalProducts: products.length,
        activeProducts: products.filter((p) => p.isActive && p.availability !== 'DISCONTINUED').length,
        totalVillages: villages.length,
        activeVillages: villages.filter((v) => v.isActive).length,
        hiddenCompanyRulesCount,
        hiddenProductRulesCount,
      },
    });
  });

  // 3. Village-aware Effective Product & Company Search API (Shopkeeper, Salesman, Biller, Admin)
  app.get('/api/village-visibility/effective-catalog', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const state = loadState();
    const villages = getUnifiedVillageList(state);

    let targetVillageId = String(req.query.villageId || '').trim();
    let targetVillageName = String(req.query.village || '').trim();
    const requestedRetailerId = String(req.query.retailerId || '').trim();

    if (actor.role === 'RETAILER') {
      const ownRet = state.retailers.find((r) => r.id === actor.retailerId);
      targetVillageId = ownRet?.villageId || '';
      targetVillageName = ownRet?.village || '';
    } else if (requestedRetailerId) {
      const ret = state.retailers.find((r) => r.id === requestedRetailerId);
      if (!ret) {
        res.status(404).json({ error: 'Selected shopkeeper not found.' });
        return;
      }
      targetVillageId = ret.villageId || '';
      targetVillageName = ret.village || '';
    }

    const villageCtx = resolveVillageContext(
      { villageId: targetVillageId, village: targetVillageName },
      villages
    );
    const rules = loadVillageVisibilityRules();
    const searchQ = String(req.query.search || '').trim().toLowerCase();
    const companyFilter = String(req.query.company || '').trim();

    let visibleProducts = filterProductsForVillage({
      products: state.products,
      village: villageCtx,
      companies: state.companies,
      rules,
      forCustomerOrdering: actor.role === 'RETAILER',
    });

    if (companyFilter && companyFilter.toUpperCase() !== 'ALL') {
      const ck = normalizeCompanyKey(companyFilter);
      visibleProducts = visibleProducts.filter(
        (p) => normalizeCompanyKey(p.company || p.brand) === ck
      );
    }

    if (searchQ) {
      visibleProducts = visibleProducts.filter(
        (p) =>
          p.name.toLowerCase().includes(searchQ) ||
          (p.hindiName || '').toLowerCase().includes(searchQ) ||
          (p.company || '').toLowerCase().includes(searchQ) ||
          (p.brand || '').toLowerCase().includes(searchQ) ||
          (p.productCode || '').toLowerCase().includes(searchQ)
      );
    }

    const visibleCompanyNames = Array.from(
      new Set(
        getUnifiedCompanyList(state)
          .filter(
            (c) =>
              evaluateCompanyVillageVisibility({
                companyName: c.name,
                village: villageCtx,
                companies: state.companies,
                companyRules: rules.companyRules,
              }).visible
          )
          .map((c) => c.name)
      )
    );

    // Strip sensitive cost/stock fields for non-privileged roles
    const safeProducts = visibleProducts.map((p) => {
      if (actor.role === 'RETAILER') {
        return {
          ...p,
          purchaseRate: undefined,
          lastPurchaseRate: undefined,
          weightedAvgPurchaseRate: undefined,
          stockValuation: undefined,
          stockCases: undefined,
          currentAvailableUnits: undefined,
        };
      }
      if (actor.role === 'SALESMAN') {
        return {
          ...p,
          purchaseRate: undefined,
          lastPurchaseRate: undefined,
          weightedAvgPurchaseRate: undefined,
          stockValuation: undefined,
        };
      }
      return p;
    });

    res.json({
      village: villageCtx
        ? { id: villageCtx.villageId, name: villageCtx.villageName, key: villageCtx.villageKey }
        : null,
      visibleCompanies: visibleCompanyNames,
      products: safeProducts,
      totalProducts: safeProducts.length,
    });
  });

  // 4. Update Company-wise Village Visibility (Single or Batch)
  app.post('/api/village-visibility/company', requireAuth, (req: AuthedRequest, res: Response) => {
    const ctx = requireVisibilityManager(req, res);
    if (!ctx) return;
    const { actor, state } = ctx;
    const body = req.body || {};
    const villages = getUnifiedVillageList(state);
    const reason = String(body.reason || '').trim().slice(0, 400) || undefined;
    const nowIso = new Date().toISOString();

    const rawEntries: Array<{
      companyName?: string;
      villageId?: string;
      villageName?: string;
      isVisible?: boolean;
    }> = Array.isArray(body.updates) ? body.updates : [body];

    if (rawEntries.length === 0) {
      res.status(400).json({ error: 'At least one company visibility update is required.' });
      return;
    }

    const batchId = rawEntries.length > 1 ? `vvb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}` : undefined;
    let changedCount = 0;

    try {
      db.exec('BEGIN');
      for (const entry of rawEntries) {
        const companyName = String(entry.companyName || '').trim();
        if (!companyName) {
          throw new Error('Company name is required.');
        }
        const vCtx = resolveVillageContext(
          { villageId: entry.villageId, villageName: entry.villageName },
          villages
        );
        if (!vCtx) {
          throw new Error('Valid village selection is required.');
        }
        const isVisible = Boolean(entry.isVisible);
        const r = upsertCompanyRuleInternal({
          companyName,
          villageId: vCtx.villageId,
          villageName: vCtx.villageName,
          villageKey: vCtx.villageKey,
          isVisible,
          actor,
          reason,
          actionSource: rawEntries.length > 1 ? 'BULK' : 'SINGLE',
          batchId,
          nowIso,
        });
        if (r.changed) changedCount += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update company village visibility.' });
      return;
    }

    if (changedCount > 0) {
      pushAudit(
        state,
        actor,
        'VISIBILITY_UPDATE',
        'Company Village Visibility Updated',
        `${changedCount} company-village rule(s) updated${reason ? ` · Reason: ${reason}` : ''}`,
        { module: 'PRODUCT_VISIBILITY' }
      );
      saveState(state);
      emitRealtimeEvent?.('village_visibility_updated', {
        entityType: 'COMPANY',
        changedCount,
        updatedBy: actor.name,
        timestamp: nowIso,
      });
    }

    res.json({
      success: true,
      changedCount,
      rules: loadVillageVisibilityRules(),
    });
  });

  // 5. Update Product-wise Village Visibility (Single or Batch)
  app.post('/api/village-visibility/product', requireAuth, (req: AuthedRequest, res: Response) => {
    const ctx = requireVisibilityManager(req, res);
    if (!ctx) return;
    const { actor, state } = ctx;
    const body = req.body || {};
    const villages = getUnifiedVillageList(state);
    const reason = String(body.reason || '').trim().slice(0, 400) || undefined;
    const nowIso = new Date().toISOString();

    const rawEntries: Array<{
      productId?: string;
      villageId?: string;
      villageName?: string;
      isVisible?: boolean;
    }> = Array.isArray(body.updates) ? body.updates : [body];

    if (rawEntries.length === 0) {
      res.status(400).json({ error: 'At least one product visibility update is required.' });
      return;
    }

    const currentRules = loadVillageVisibilityRules();
    const batchId = rawEntries.length > 1 ? `vvb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}` : undefined;
    let changedCount = 0;
    const warnings: string[] = [];

    try {
      db.exec('BEGIN');
      for (const entry of rawEntries) {
        const prod = state.products.find((p) => p.id === String(entry.productId || '').trim());
        if (!prod) {
          throw new Error(`Product not found: ${entry.productId}`);
        }
        const vCtx = resolveVillageContext(
          { villageId: entry.villageId, villageName: entry.villageName },
          villages
        );
        if (!vCtx) {
          throw new Error('Valid village selection is required.');
        }
        const isVisible = Boolean(entry.isVisible);

        // Enforce Priority Rule: Warn if parent company is hidden in this village when enabling product
        if (isVisible) {
          const compEval = evaluateCompanyVillageVisibility({
            companyName: prod.company || prod.brand || '',
            village: vCtx,
            companies: state.companies,
            companyRules: currentRules.companyRules,
          });
          if (!compEval.visible) {
            warnings.push(
              `${prod.name} remains hidden in ${vCtx.villageName} because its parent company (${prod.company || prod.brand}) is hidden there.`
            );
          }
        }

        const r = upsertProductRuleInternal({
          product: prod,
          villageId: vCtx.villageId,
          villageName: vCtx.villageName,
          villageKey: vCtx.villageKey,
          isVisible,
          actor,
          reason,
          actionSource: rawEntries.length > 1 ? 'BULK' : 'SINGLE',
          batchId,
          nowIso,
        });
        if (r.changed) changedCount += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update product village visibility.' });
      return;
    }

    if (changedCount > 0) {
      pushAudit(
        state,
        actor,
        'VISIBILITY_UPDATE',
        'Product Village Visibility Updated',
        `${changedCount} product-village rule(s) updated${reason ? ` · Reason: ${reason}` : ''}`,
        { module: 'PRODUCT_VISIBILITY' }
      );
      saveState(state);
      emitRealtimeEvent?.('village_visibility_updated', {
        entityType: 'PRODUCT',
        changedCount,
        updatedBy: actor.name,
        timestamp: nowIso,
      });
    }

    res.json({
      success: true,
      changedCount,
      warnings,
      rules: loadVillageVisibilityRules(),
    });
  });

  // 6. Bulk Visibility Control (All 6 bulk operations with atomic transaction & full audit history)
  app.post('/api/village-visibility/bulk', requireAuth, (req: AuthedRequest, res: Response) => {
    const ctx = requireVisibilityManager(req, res);
    if (!ctx) return;
    const { actor, state } = ctx;
    const body = req.body || {};
    const action = String(body.action || '').trim().toUpperCase();
    const reason = String(body.reason || '').trim().slice(0, 400) || undefined;
    const villagesMaster = getUnifiedVillageList(state);
    const nowIso = new Date().toISOString();
    const batchId = `vvb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const rawVillageInputs: Array<{ villageId?: string; villageName?: string }> = Array.isArray(body.villages)
      ? body.villages
      : body.villageId || body.villageName
      ? [{ villageId: body.villageId, villageName: body.villageName }]
      : [];

    const resolvedVillages = rawVillageInputs
      .map((vi) =>
        resolveVillageContext(
          { villageId: vi.villageId, villageName: vi.villageName },
          villagesMaster
        )
      )
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const companyName = String(body.companyName || '').trim();
    const productIds: string[] = Array.isArray(body.productIds)
      ? body.productIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    let changedCount = 0;

    try {
      db.exec('BEGIN');

      if (action === 'HIDE_COMPANY_IN_VILLAGE' || action === 'SHOW_COMPANY_IN_VILLAGE') {
        if (!companyName || resolvedVillages.length === 0) {
          throw new Error('Company and at least one village are required.');
        }
        const isVisible = action === 'SHOW_COMPANY_IN_VILLAGE';
        for (const vCtx of resolvedVillages) {
          const r = upsertCompanyRuleInternal({
            companyName,
            villageId: vCtx.villageId,
            villageName: vCtx.villageName,
            villageKey: vCtx.villageKey,
            isVisible,
            actor,
            reason: reason || (isVisible ? 'Bulk show company in village' : 'Bulk hide company in village'),
            actionSource: 'BULK',
            batchId,
            nowIso,
          });
          if (r.changed) changedCount += 1;
        }
      } else if (action === 'HIDE_PRODUCTS_IN_VILLAGES' || action === 'SHOW_PRODUCTS_IN_VILLAGES') {
        if (productIds.length === 0 || resolvedVillages.length === 0) {
          throw new Error('Select at least one product and one village.');
        }
        const isVisible = action === 'SHOW_PRODUCTS_IN_VILLAGES';
        for (const pid of productIds) {
          const prod = state.products.find((p) => p.id === pid);
          if (!prod) continue;
          for (const vCtx of resolvedVillages) {
            const r = upsertProductRuleInternal({
              product: prod,
              villageId: vCtx.villageId,
              villageName: vCtx.villageName,
              villageKey: vCtx.villageKey,
              isVisible,
              actor,
              reason: reason || (isVisible ? 'Bulk show selected products' : 'Bulk hide selected products'),
              actionSource: 'BULK',
              batchId,
              nowIso,
            });
            if (r.changed) changedCount += 1;
          }
        }
      } else if (action === 'HIDE_COMPANY_PRODUCTS_IN_VILLAGES') {
        if (!companyName || resolvedVillages.length === 0) {
          throw new Error('Company and at least one village are required.');
        }
        const cKey = normalizeCompanyKey(companyName);
        const compProducts = state.products.filter(
          (p) => !p.isArchived && normalizeCompanyKey(p.company || p.brand) === cKey
        );
        if (compProducts.length === 0) {
          throw new Error(`No products found under company "${companyName}".`);
        }
        for (const prod of compProducts) {
          for (const vCtx of resolvedVillages) {
            const r = upsertProductRuleInternal({
              product: prod,
              villageId: vCtx.villageId,
              villageName: vCtx.villageName,
              villageKey: vCtx.villageKey,
              isVisible: false,
              actor,
              reason: reason || `Bulk hide all ${companyName} products in ${vCtx.villageName}`,
              actionSource: 'BULK',
              batchId,
              nowIso,
            });
            if (r.changed) changedCount += 1;
          }
        }
      } else if (action === 'RESTORE_DEFAULT') {
        // Restore default visibility (VISIBLE) for selected company/products/villages or all hidden rules if no filter supplied
        const existingRules = loadVillageVisibilityRules();
        const villageKeySet = new Set(resolvedVillages.map((v) => v.villageKey));
        const companyKeyFilter = companyName ? normalizeCompanyKey(companyName) : '';
        const productIdSet = new Set(productIds);

        for (const cr of existingRules.companyRules) {
          if (cr.isVisible) continue;
          if (villageKeySet.size > 0 && !villageKeySet.has(cr.villageKey)) continue;
          if (companyKeyFilter && cr.companyKey !== companyKeyFilter) continue;
          if (productIdSet.size > 0) continue; // Only product restore requested
          const r = upsertCompanyRuleInternal({
            companyName: cr.companyName,
            villageId: cr.villageId,
            villageName: cr.villageName,
            villageKey: cr.villageKey,
            isVisible: true,
            actor,
            reason: reason || 'Restored default visibility',
            actionSource: 'RESTORE_DEFAULT',
            batchId,
            nowIso,
          });
          if (r.changed) changedCount += 1;
        }

        for (const pr of existingRules.productRules) {
          if (pr.isVisible) continue;
          if (villageKeySet.size > 0 && !villageKeySet.has(pr.villageKey)) continue;
          if (companyKeyFilter && pr.companyKey !== companyKeyFilter) continue;
          if (productIdSet.size > 0 && !productIdSet.has(pr.productId)) continue;
          const prod = state.products.find((p) => p.id === pr.productId) || {
            id: pr.productId,
            name: pr.productName,
            company: pr.companyName,
          };
          const r = upsertProductRuleInternal({
            product: prod,
            villageId: pr.villageId,
            villageName: pr.villageName,
            villageKey: pr.villageKey,
            isVisible: true,
            actor,
            reason: reason || 'Restored default visibility',
            actionSource: 'RESTORE_DEFAULT',
            batchId,
            nowIso,
          });
          if (r.changed) changedCount += 1;
        }
      } else {
        throw new Error(`Unsupported bulk action: ${action}`);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk visibility update failed.' });
      return;
    }

    if (changedCount > 0) {
      pushAudit(
        state,
        actor,
        'VISIBILITY_BULK_UPDATE',
        `Bulk Village Visibility: ${action}`,
        `${changedCount} rule(s) updated${companyName ? ` · Company: ${companyName}` : ''}${reason ? ` · Reason: ${reason}` : ''}`,
        { module: 'PRODUCT_VISIBILITY', relatedId: batchId }
      );
      saveState(state);
      emitRealtimeEvent?.('village_visibility_updated', {
        entityType: 'BULK',
        action,
        changedCount,
        updatedBy: actor.name,
        timestamp: nowIso,
      });
    }

    res.json({
      success: true,
      action,
      batchId,
      changedCount,
      rules: loadVillageVisibilityRules(),
    });
  });

  // 7. Visibility History Audit Log with Search, Date Range, Changed By & Entity Filters
  app.get('/api/village-visibility/history', requireAuth, (req: AuthedRequest, res: Response) => {
    const ctx = requireVisibilityManager(req, res);
    if (!ctx) return;

    const search = String(req.query.search || '').trim().toLowerCase();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const changedBy = String(req.query.changedBy || '').trim().toLowerCase();
    const changedByRole = String(req.query.changedByRole || '').trim().toUpperCase();
    const entityType = String(req.query.entityType || '').trim().toUpperCase();
    const village = String(req.query.village || '').trim().toLowerCase();
    const limit = Math.min(500, Math.max(20, Number(req.query.limit || 200)));

    const where: string[] = [];
    const params: Array<string | number | null> = [];

    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where.push('substr(created_at, 1, 10) >= ?');
      params.push(dateFrom);
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where.push('substr(created_at, 1, 10) <= ?');
      params.push(dateTo);
    }
    if (changedByRole === 'ADMIN' || changedByRole === 'BILLER') {
      where.push('changed_by_role = ?');
      params.push(changedByRole);
    }
    if (entityType === 'COMPANY' || entityType === 'PRODUCT') {
      where.push('entity_type = ?');
      params.push(entityType);
    }
    if (village) {
      where.push('(LOWER(village_name) LIKE ? OR LOWER(village_key) LIKE ?)');
      params.push(`%${village}%`, `%${village}%`);
    }
    if (changedBy) {
      where.push('(LOWER(changed_by_name) LIKE ? OR LOWER(changed_by_id) = ?)');
      params.push(`%${changedBy}%`, changedBy);
    }
    if (search) {
      where.push(
        "(LOWER(COALESCE(company_name, '')) LIKE ? OR LOWER(COALESCE(product_name, '')) LIKE ? OR LOWER(village_name) LIKE ? OR LOWER(changed_by_name) LIKE ? OR LOWER(COALESCE(reason, '')) LIKE ?)"
      );
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const sql = `SELECT * FROM village_visibility_audit_log ${
      where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    } ORDER BY created_at DESC LIMIT ?`;
    params.push(limit);

    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const entries = rows.map(mapAuditRow);

    // Distinct actors list for filter dropdown
    const actorsRows = db
      .prepare(
        'SELECT DISTINCT changed_by_id, changed_by_name, changed_by_role FROM village_visibility_audit_log ORDER BY changed_by_name ASC'
      )
      .all() as Array<{ changed_by_id: string; changed_by_name: string; changed_by_role: string }>;

    res.json({
      entries,
      actors: actorsRows.map((a) => ({
        id: a.changed_by_id,
        name: a.changed_by_name,
        role: a.changed_by_role,
      })),
    });
  });

  // 8. Restore Previous Visibility Setting from an Audit Log Entry
  app.post('/api/village-visibility/history/:id/restore', requireAuth, (req: AuthedRequest, res: Response) => {
    const ctx = requireVisibilityManager(req, res);
    if (!ctx) return;
    const { actor, state } = ctx;
    const auditId = String(req.params.id || '').trim();
    const row = db
      .prepare('SELECT * FROM village_visibility_audit_log WHERE id = ?')
      .get(auditId) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Visibility history entry not found.' });
      return;
    }

    const entry = mapAuditRow(row);
    const restoreVisible = entry.previousVisibility === 'VISIBLE';
    const customReason = String(req.body?.reason || '').trim().slice(0, 300);
    const reason =
      customReason ||
      `Restored previous setting (${entry.previousVisibility}) from history entry ${entry.id}`;
    const nowIso = new Date().toISOString();

    let changed = false;
    try {
      db.exec('BEGIN');
      if (entry.entityType === 'COMPANY' && entry.companyName) {
        const r = upsertCompanyRuleInternal({
          companyName: entry.companyName,
          villageId: entry.villageId,
          villageName: entry.villageName,
          villageKey: entry.villageKey,
          isVisible: restoreVisible,
          actor,
          reason,
          actionSource: 'RESTORE_HISTORY',
          nowIso,
        });
        changed = r.changed;
      } else if (entry.entityType === 'PRODUCT' && entry.productId) {
        const prod = state.products.find((p) => p.id === entry.productId) || {
          id: entry.productId,
          name: entry.productName || entry.productId,
          company: entry.companyName || 'Other',
        };
        const r = upsertProductRuleInternal({
          product: prod,
          villageId: entry.villageId,
          villageName: entry.villageName,
          villageKey: entry.villageKey,
          isVisible: restoreVisible,
          actor,
          reason,
          actionSource: 'RESTORE_HISTORY',
          nowIso,
        });
        changed = r.changed;
      } else {
        throw new Error('Cannot restore this history entry type.');
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore previous setting.' });
      return;
    }

    if (changed) {
      pushAudit(
        state,
        actor,
        'VISIBILITY_RESTORE',
        `Restored Village Visibility (${entry.entityType})`,
        `${entry.productName || entry.companyName} in ${entry.villageName} → ${entry.previousVisibility}`,
        { module: 'PRODUCT_VISIBILITY', relatedId: entry.id }
      );
      saveState(state);
      emitRealtimeEvent?.('village_visibility_updated', {
        entityType: entry.entityType,
        restoredFromId: entry.id,
        updatedBy: actor.name,
        timestamp: nowIso,
      });
    }

    res.json({
      success: true,
      changed,
      restoredTo: entry.previousVisibility,
      rules: loadVillageVisibilityRules(),
    });
  });
}

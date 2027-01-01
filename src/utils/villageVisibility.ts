import type {
  CompanyMasterRecord,
  CompanyVillageVisibilityRule,
  Product,
  ProductVillageVisibilityRule,
  VillageRecord,
  VillageVisibilityEvaluation,
  VillageVisibilityRulesPayload,
} from '../types/index.ts';

/**
 * Normalizes a company name to a canonical lowercase matching key.
 */
export function normalizeCompanyKey(companyName?: string | null): string {
  return String(companyName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Normalizes a village name into a canonical matching key.
 * Handles bilingual formats like "सीतापुर (Sitapur)" or "Sojat City" consistently
 * while preserving distinct villages cleanly.
 */
export function normalizeVillageKey(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  // If bilingual format "Hindi (English)", extract the parenthetical English token if ASCII letters exist
  const parenMatch = s.match(/\(([^)]+)\)/);
  if (parenMatch && /[a-zA-Z]/.test(parenMatch[1])) {
    return parenMatch[1].trim().replace(/\s+/g, ' ').toLowerCase();
  }
  return s.replace(/\s+/g, ' ').toLowerCase();
}

export interface ResolvedVillageContext {
  villageId: string;
  villageName: string;
  villageKey: string;
  alternateKeys: string[];
}

/**
 * Resolves a village context from either a villageId, villageName, or retailer's village fields
 * against the master villages list (if available).
 */
export function resolveVillageContext(
  input: { villageId?: string | null; villageName?: string | null; village?: string | null },
  villages: Array<Pick<VillageRecord, 'id' | 'name' | 'hindiName'>> = []
): ResolvedVillageContext | null {
  const rawId = String(input.villageId || '').trim();
  const rawName = String(input.villageName || input.village || '').trim();
  if (!rawId && !rawName) return null;

  const altKeys = new Set<string>();
  const addKey = (val?: string | null) => {
    const t = String(val || '').trim();
    if (!t) return;
    altKeys.add(t.replace(/\s+/g, ' ').toLowerCase());
    const norm = normalizeVillageKey(t);
    if (norm) altKeys.add(norm);
  };

  addKey(rawName);

  let matched: Pick<VillageRecord, 'id' | 'name' | 'hindiName'> | undefined;
  if (rawId) {
    matched = villages.find((v) => v.id === rawId);
  }
  if (!matched && rawName) {
    const targetNorm = normalizeVillageKey(rawName);
    const targetLower = rawName.replace(/\s+/g, ' ').toLowerCase();
    matched = villages.find((v) => {
      const vLower = v.name.trim().replace(/\s+/g, ' ').toLowerCase();
      const vNorm = normalizeVillageKey(v.name);
      const vHi = (v.hindiName || '').trim().replace(/\s+/g, ' ').toLowerCase();
      return (
        vLower === targetLower ||
        vNorm === targetNorm ||
        (vHi && (vHi === targetLower || vHi === targetNorm))
      );
    });
  }

  if (matched) {
    addKey(matched.name);
    addKey(matched.hindiName);
    return {
      villageId: matched.id,
      villageName: matched.name,
      villageKey: normalizeVillageKey(matched.name) || matched.id.toLowerCase(),
      alternateKeys: Array.from(altKeys),
    };
  }

  const key = normalizeVillageKey(rawName) || rawId.toLowerCase();
  return {
    villageId: rawId || `vil-name-${key.replace(/[^a-z0-9]+/g, '-')}`,
    villageName: rawName || rawId,
    villageKey: key,
    alternateKeys: Array.from(altKeys),
  };
}

function ruleMatchesVillage(
  rule: { villageId: string; villageKey: string; villageName: string },
  ctx: ResolvedVillageContext
): boolean {
  if (rule.villageId && ctx.villageId && rule.villageId === ctx.villageId) return true;
  const rk = rule.villageKey || normalizeVillageKey(rule.villageName);
  if (rk && rk === ctx.villageKey) return true;
  if (rk && ctx.alternateKeys.includes(rk)) return true;
  const rNameNorm = normalizeVillageKey(rule.villageName);
  if (rNameNorm && (rNameNorm === ctx.villageKey || ctx.alternateKeys.includes(rNameNorm))) return true;
  return false;
}

/**
 * Checks whether a company is globally active based on CompanyMasterRecord list.
 */
export function isCompanyGloballyActive(
  companyName?: string | null,
  companies: Array<Pick<CompanyMasterRecord, 'name' | 'status'>> = []
): boolean {
  const key = normalizeCompanyKey(companyName);
  if (!key) return true;
  const rec = companies.find((c) => normalizeCompanyKey(c.name) === key);
  if (!rec) return true;
  return rec.status !== 'INACTIVE';
}

/**
 * Checks whether a product is globally active (Level 2 of the priority hierarchy).
 */
export function isProductGloballyActive(
  product: Pick<Product, 'isActive' | 'isArchived' | 'availability'>,
  options?: { forCustomerOrdering?: boolean }
): boolean {
  if (product.isArchived === true) return false;
  if (product.isActive === false) return false;
  if (product.availability === 'DISCONTINUED') return false;
  if (options?.forCustomerOrdering && product.availability === 'HIDDEN_FROM_SHOPKEEPER') return false;
  return true;
}

/**
 * Evaluates Company visibility in a specific village using levels 1 & 3 of the hierarchy:
 *  1. Global Company Status
 *  3. Company-wise Village Restriction
 */
export function evaluateCompanyVillageVisibility(params: {
  companyName: string;
  village: ResolvedVillageContext | null;
  companies?: Array<Pick<CompanyMasterRecord, 'name' | 'status'>>;
  companyRules: CompanyVillageVisibilityRule[];
}): {
  visible: boolean;
  globalActive: boolean;
  villageAllowed: boolean;
  reason: 'VISIBLE' | 'GLOBAL_COMPANY_INACTIVE' | 'COMPANY_HIDDEN_IN_VILLAGE';
  rule?: CompanyVillageVisibilityRule;
} {
  const globalActive = isCompanyGloballyActive(params.companyName, params.companies);
  if (!globalActive) {
    return {
      visible: false,
      globalActive: false,
      villageAllowed: false,
      reason: 'GLOBAL_COMPANY_INACTIVE',
    };
  }
  if (!params.village) {
    return {
      visible: true,
      globalActive: true,
      villageAllowed: true,
      reason: 'VISIBLE',
    };
  }
  const cKey = normalizeCompanyKey(params.companyName);
  const matchingRule = params.companyRules.find(
    (r) => (r.companyKey || normalizeCompanyKey(r.companyName)) === cKey && ruleMatchesVillage(r, params.village!)
  );
  if (matchingRule && matchingRule.isVisible === false) {
    return {
      visible: false,
      globalActive: true,
      villageAllowed: false,
      reason: 'COMPANY_HIDDEN_IN_VILLAGE',
      rule: matchingRule,
    };
  }
  return {
    visible: true,
    globalActive: true,
    villageAllowed: true,
    reason: 'VISIBLE',
    rule: matchingRule,
  };
}

/**
 * Strict 4-Level Priority & Inheritance Evaluator:
 *  1. Global Company Status
 *  2. Global Product Status
 *  3. Company-wise Village Restriction
 *  4. Product-wise Village Restriction
 *
 * A product CANNOT become visible in a village if its parent company is hidden there
 * or if the company or product is globally inactive.
 */
export function evaluateProductVillageVisibility(params: {
  product: Pick<Product, 'id' | 'name' | 'company' | 'brand' | 'isActive' | 'isArchived' | 'availability'>;
  village: ResolvedVillageContext | null;
  companies?: Array<Pick<CompanyMasterRecord, 'name' | 'status'>>;
  rules: VillageVisibilityRulesPayload;
  forCustomerOrdering?: boolean;
}): VillageVisibilityEvaluation {
  const companyName = params.product.company || params.product.brand || '';
  const globalCompanyActive = isCompanyGloballyActive(companyName, params.companies);
  const globalProductActive = isProductGloballyActive(params.product, {
    forCustomerOrdering: params.forCustomerOrdering,
  });

  const companyEval = evaluateCompanyVillageVisibility({
    companyName,
    village: params.village,
    companies: params.companies,
    companyRules: params.rules.companyRules || [],
  });

  let productVillageAllowed = true;
  if (params.village) {
    const prodRule = (params.rules.productRules || []).find(
      (r) => r.productId === params.product.id && ruleMatchesVillage(r, params.village!)
    );
    if (prodRule && prodRule.isVisible === false) {
      productVillageAllowed = false;
    }
  }

  // Level 1: Global Company Status
  if (!globalCompanyActive) {
    return {
      visible: false,
      reason: 'GLOBAL_COMPANY_INACTIVE',
      message: `${companyName || 'Parent company'} is globally inactive.`,
      globalCompanyActive: false,
      globalProductActive,
      companyVisibleInVillage: false,
      productVisibleInVillage: productVillageAllowed,
      blockedByCompanyInVillage: false,
    };
  }

  // Level 2: Global Product Status
  if (!globalProductActive) {
    return {
      visible: false,
      reason: 'GLOBAL_PRODUCT_INACTIVE',
      message: `${params.product.name} is globally inactive or unavailable.`,
      globalCompanyActive: true,
      globalProductActive: false,
      companyVisibleInVillage: companyEval.villageAllowed,
      productVisibleInVillage: productVillageAllowed,
      blockedByCompanyInVillage: false,
    };
  }

  // Level 3: Company-wise Village Restriction (overrides product visibility)
  if (!companyEval.villageAllowed) {
    return {
      visible: false,
      reason: 'COMPANY_HIDDEN_IN_VILLAGE',
      message: `${companyName || 'Company'} is hidden in ${params.village?.villageName || 'this village'}.`,
      globalCompanyActive: true,
      globalProductActive: true,
      companyVisibleInVillage: false,
      productVisibleInVillage: productVillageAllowed,
      blockedByCompanyInVillage: true,
    };
  }

  // Level 4: Product-wise Village Restriction
  if (!productVillageAllowed) {
    return {
      visible: false,
      reason: 'PRODUCT_HIDDEN_IN_VILLAGE',
      message: `${params.product.name} is hidden in ${params.village?.villageName || 'this village'}.`,
      globalCompanyActive: true,
      globalProductActive: true,
      companyVisibleInVillage: true,
      productVisibleInVillage: false,
      blockedByCompanyInVillage: false,
    };
  }

  return {
    visible: true,
    reason: 'VISIBLE',
    message: 'Visible',
    globalCompanyActive: true,
    globalProductActive: true,
    companyVisibleInVillage: true,
    productVisibleInVillage: true,
    blockedByCompanyInVillage: false,
  };
}

/**
 * Convenience filter returning only products visible in the resolved village context.
 */
export function filterProductsForVillage<T extends Product>(params: {
  products: T[];
  village: ResolvedVillageContext | null;
  companies?: Array<Pick<CompanyMasterRecord, 'name' | 'status'>>;
  rules: VillageVisibilityRulesPayload;
  forCustomerOrdering?: boolean;
}): T[] {
  return params.products.filter(
    (product) =>
      evaluateProductVillageVisibility({
        product,
        village: params.village,
        companies: params.companies,
        rules: params.rules,
        forCustomerOrdering: params.forCustomerOrdering,
      }).visible
  );
}

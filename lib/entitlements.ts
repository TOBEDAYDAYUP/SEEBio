import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type PlanTier =
  | "free"
  | "plus"
  | "pro"
  | "max"
  // Legacy R2-R6 aliases preserved for backward compatibility
  | "individual"
  | "analyst"
  | "professional_api"
  | "enterprise";

export type CanonicalAlphaTier = "free" | "plus" | "pro" | "max";

export type FeatureKey =
  | "company_research_basic"
  | "catalyst_calendar"
  | "cash_runway_budget"
  | "trial_changes"
  | "advanced_screener"
  | "drug_rnpv_mcts"
  | "financing_dilution_sim"
  | "implied_probability"
  | "xlsx_export"
  | "pit_history"
  | "ownership_graph"
  | "event_studies"
  | "api_v1_access"
  | "mcp_access"
  | "sso_team_audit"
  // Round 7 additions
  | "product_revenue_intelligence"
  | "corporate_dcf"
  | "reverse_dcf"
  | "ai_research_queries"
  | "advanced_data_queries";

export type PlanConfig = {
  tier: PlanTier;
  label: string;
  monthlyPriceUsd: number | null;
  annualPriceUsd: number | null;
  apiRequestsPerMinute: number;
  maxWatchlistItems: number | null;
  aiQueriesPerMonth: number;
  excelExportsPerMonth: number;
  dataExportsPerMonth: number;
  features: Record<FeatureKey, boolean>;
};

export type DataLicenseFlag = {
  commercialUseAllowed: boolean;
  redistributionAllowed: boolean;
  testingAccessAllowed?: boolean;
  status: string;
  note: string;
};

const ALL_FEATURES: FeatureKey[] = [
  "company_research_basic",
  "catalyst_calendar",
  "cash_runway_budget",
  "trial_changes",
  "advanced_screener",
  "drug_rnpv_mcts",
  "financing_dilution_sim",
  "implied_probability",
  "xlsx_export",
  "pit_history",
  "ownership_graph",
  "event_studies",
  "api_v1_access",
  "mcp_access",
  "sso_team_audit",
  "product_revenue_intelligence",
  "corporate_dcf",
  "reverse_dcf",
  "ai_research_queries",
  "advanced_data_queries",
];

function allow(keys: FeatureKey[]): Record<FeatureKey, boolean> {
  const set = new Set(keys);
  return Object.fromEntries(ALL_FEATURES.map((k) => [k, set.has(k)])) as Record<FeatureKey, boolean>;
}

const PLUS_KEYS: FeatureKey[] = [
  "company_research_basic",
  "catalyst_calendar",
  "cash_runway_budget",
  "trial_changes",
  "ownership_graph",
  "advanced_screener",
  "financing_dilution_sim",
];

const PRO_KEYS: FeatureKey[] = [
  ...PLUS_KEYS,
  "product_revenue_intelligence",
  "corporate_dcf",
  "reverse_dcf",
  "drug_rnpv_mcts",
  "implied_probability",
  "xlsx_export",
  "pit_history",
  "event_studies",
  "ai_research_queries",
];

const MAX_KEYS: FeatureKey[] = [
  ...PRO_KEYS,
  "api_v1_access",
  "mcp_access",
  "advanced_data_queries",
];

export const PLAN_ENTITLEMENTS: Record<PlanTier, PlanConfig> = {
  free: {
    tier: "free",
    label: "Free",
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    apiRequestsPerMinute: 10,
    maxWatchlistItems: 10,
    aiQueriesPerMonth: 0,
    excelExportsPerMonth: 0,
    dataExportsPerMonth: 0,
    features: allow(["company_research_basic"]),
  },
  plus: {
    tier: "plus",
    label: "Plus",
    monthlyPriceUsd: 9.9,
    annualPriceUsd: 99,
    apiRequestsPerMinute: 30,
    maxWatchlistItems: 50,
    aiQueriesPerMonth: 0,
    excelExportsPerMonth: 0,
    dataExportsPerMonth: 5,
    features: allow(PLUS_KEYS),
  },
  pro: {
    tier: "pro",
    label: "Pro",
    monthlyPriceUsd: 19.9,
    annualPriceUsd: 199,
    apiRequestsPerMinute: 60,
    maxWatchlistItems: 250,
    aiQueriesPerMonth: 50,
    excelExportsPerMonth: 25,
    dataExportsPerMonth: 50,
    features: allow(PRO_KEYS),
  },
  max: {
    tier: "max",
    label: "Max",
    monthlyPriceUsd: 69.9,
    annualPriceUsd: 699,
    apiRequestsPerMinute: 300,
    maxWatchlistItems: null,
    aiQueriesPerMonth: 300,
    excelExportsPerMonth: 250,
    dataExportsPerMonth: 500,
    features: allow(MAX_KEYS),
  },
  // Legacy aliases retained so existing tests keep passing without breaking API callers
  individual: {
    tier: "individual",
    label: "Individual (Legacy -> Plus)",
    monthlyPriceUsd: 14.99,
    annualPriceUsd: 149,
    apiRequestsPerMinute: 30,
    maxWatchlistItems: 50,
    aiQueriesPerMonth: 0,
    excelExportsPerMonth: 0,
    dataExportsPerMonth: 5,
    features: allow(["company_research_basic", "catalyst_calendar", "cash_runway_budget", "trial_changes"]),
  },
  analyst: {
    tier: "analyst",
    label: "Analyst (Legacy -> Pro)",
    monthlyPriceUsd: 149,
    annualPriceUsd: 1490,
    apiRequestsPerMinute: 120,
    maxWatchlistItems: null,
    aiQueriesPerMonth: 150,
    excelExportsPerMonth: 100,
    dataExportsPerMonth: 200,
    features: allow(PRO_KEYS),
  },
  professional_api: {
    tier: "professional_api",
    label: "Professional API (Legacy -> Max)",
    monthlyPriceUsd: 499,
    annualPriceUsd: 4990,
    apiRequestsPerMinute: 600,
    maxWatchlistItems: null,
    aiQueriesPerMonth: 500,
    excelExportsPerMonth: 500,
    dataExportsPerMonth: 1000,
    features: allow(MAX_KEYS),
  },
  enterprise: {
    tier: "enterprise",
    label: "Enterprise",
    monthlyPriceUsd: null,
    annualPriceUsd: null,
    apiRequestsPerMinute: 3000,
    maxWatchlistItems: null,
    aiQueriesPerMonth: 5000,
    excelExportsPerMonth: 5000,
    dataExportsPerMonth: 10000,
    features: allow([...MAX_KEYS, "sso_team_audit"]),
  },
};

export function loadAlphaConfig(): {
  billingEnabled: boolean;
  internalAlphaMode: boolean;
  realCheckoutAllowed: boolean;
  allowNonCommercialQuotesDuringTesting: boolean;
  commercialDataLicensingFlags: Record<string, DataLicenseFlag>;
  alphaModuleReadiness: Record<string, string>;
} {
  try {
    const p = path.join(process.cwd(), "config", "alpha-plans.json");
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, "utf-8"));
      const billingEnabled = Boolean(raw.billingEnabled);
      return {
        billingEnabled,
        internalAlphaMode: Boolean(raw.internalAlphaMode),
        realCheckoutAllowed: Boolean(raw.realCheckoutAllowed),
        allowNonCommercialQuotesDuringTesting:
          !billingEnabled && Boolean(raw.allowNonCommercialQuotesDuringTesting),
        commercialDataLicensingFlags: raw.commercialDataLicensingFlags ?? {},
        alphaModuleReadiness: raw.alphaModuleReadiness ?? {},
      };
    }
  } catch {
    // Fail safe: billing ALWAYS disabled if config unreadable!
  }
  return {
    billingEnabled: false,
    internalAlphaMode: true,
    realCheckoutAllowed: false,
    allowNonCommercialQuotesDuringTesting: true,
    commercialDataLicensingFlags: {},
    alphaModuleReadiness: {},
  };
}

export function normalizePlanTier(plan: unknown): PlanTier {
  const s = typeof plan === "string" ? plan.trim().toLowerCase() : "";
  if (s in PLAN_ENTITLEMENTS) return s as PlanTier;
  return "free";
}

/**
 * Server-side entitlement check. Keeps local/Alpha research open when billingEnabled=false.
 * Never authorizes real billing mutations.
 */
export function checkEntitlement(
  plan: unknown,
  feature: FeatureKey,
  billingEnabled: boolean,
): { allowed: boolean; tier: PlanTier; reason: string } {
  const tier = normalizePlanTier(plan);
  if (!billingEnabled) {
    return {
      allowed: true,
      tier,
      reason: "Internal Alpha / billing disabled — research features open for evaluation.",
    };
  }
  const allowed = PLAN_ENTITLEMENTS[tier].features[feature];
  return {
    allowed,
    tier,
    reason: allowed
      ? `Included in ${PLAN_ENTITLEMENTS[tier].label} plan.`
      : `Feature '${feature}' requires a higher tier than ${PLAN_ENTITLEMENTS[tier].label}.`,
  };
}

export function checkCommercialSourceEligibility(
  sourceKey: string,
  isPaidContext: boolean,
  billingEnabledOverride?: boolean,
): { allowed: boolean; testingOverride: boolean; status: string; note: string } {
  const cfg = loadAlphaConfig();
  const effectiveBillingEnabled = billingEnabledOverride ?? cfg.billingEnabled;
  const allowTestingOverride =
    !effectiveBillingEnabled &&
    (cfg.allowNonCommercialQuotesDuringTesting || billingEnabledOverride === false);
  const flag = cfg.commercialDataLicensingFlags[sourceKey];
  if (!flag) {
    return {
      allowed: !isPaidContext || allowTestingOverride,
      testingOverride: isPaidContext && allowTestingOverride,
      status: "UNKNOWN_LICENSE",
      note: "Source licensing not declared in config/alpha-plans.json.",
    };
  }
  if (isPaidContext && !flag.commercialUseAllowed) {
    if (allowTestingOverride && flag.testingAccessAllowed !== false) {
      return {
        allowed: true,
        testingOverride: true,
        status: "OPEN_FOR_TESTING_REPLACE_BEFORE_PAID",
        note: "Open for Alpha/testing while billingEnabled=false; automatically blocked once billingEnabled=true until replaced with a licensed commercial vendor.",
      };
    }
    return { allowed: false, testingOverride: false, status: flag.status, note: flag.note };
  }
  return { allowed: true, testingOverride: false, status: flag.status, note: flag.note };
}

// Lightweight in-memory usage tracker & sliding-window API rate limiter (for single-node Alpha; swap to Redis in prod!)
const _exportUsage = new Map<string, number>();
const _apiBuckets = new Map<string, number[]>();

export function checkExportQuota(
  userId: string,
  plan: unknown,
  exportKind: "excel" | "data" | "ai",
  billingEnabled: boolean,
  consume = false,
): { allowed: boolean; used: number; limit: number; remaining: number } {
  const tier = normalizePlanTier(plan);
  const cfg = PLAN_ENTITLEMENTS[tier];
  const limit =
    exportKind === "excel"
      ? cfg.excelExportsPerMonth
      : exportKind === "ai"
        ? cfg.aiQueriesPerMonth
        : cfg.dataExportsPerMonth;
  const key = `${userId}:${exportKind}`;
  const used = _exportUsage.get(key) ?? 0;
  if (!billingEnabled) {
    return { allowed: true, used, limit, remaining: Math.max(0, limit - used) };
  }
  if (used >= limit) {
    return { allowed: false, used, limit, remaining: 0 };
  }
  if (consume) _exportUsage.set(key, used + 1);
  const newUsed = consume ? used + 1 : used;
  return { allowed: true, used: newUsed, limit, remaining: Math.max(0, limit - newUsed) };
}

export function checkApiRateLimit(
  clientKey: string,
  plan: unknown,
  nowMs = Date.now(),
): { allowed: boolean; limitPerMin: number; currentCount: number } {
  const tier = normalizePlanTier(plan);
  const limitPerMin = PLAN_ENTITLEMENTS[tier].apiRequestsPerMinute;
  const windowStart = nowMs - 60_000;
  const arr = (_apiBuckets.get(clientKey) ?? []).filter((t) => t > windowStart);
  if (arr.length >= limitPerMin) {
    _apiBuckets.set(clientKey, arr);
    return { allowed: false, limitPerMin, currentCount: arr.length };
  }
  arr.push(nowMs);
  _apiBuckets.set(clientKey, arr);
  return { allowed: true, limitPerMin, currentCount: arr.length };
}

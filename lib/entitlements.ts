export type PlanTier =
  | "free"
  | "individual"
  | "pro"
  | "analyst"
  | "professional_api"
  | "enterprise";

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
  | "sso_team_audit";

export type PlanConfig = {
  tier: PlanTier;
  label: string;
  monthlyPriceUsd: number | null;
  apiRequestsPerMinute: number;
  maxWatchlistItems: number | null;
  features: Record<FeatureKey, boolean>;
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
];

function allow(keys: FeatureKey[]): Record<FeatureKey, boolean> {
  const set = new Set(keys);
  return Object.fromEntries(ALL_FEATURES.map((k) => [k, set.has(k)])) as Record<
    FeatureKey,
    boolean
  >;
}

const INDIVIDUAL_KEYS: FeatureKey[] = [
  "company_research_basic",
  "catalyst_calendar",
  "cash_runway_budget",
  "trial_changes",
];

const PRO_KEYS: FeatureKey[] = [
  ...INDIVIDUAL_KEYS,
  "advanced_screener",
  "drug_rnpv_mcts",
  "financing_dilution_sim",
  "implied_probability",
  "xlsx_export",
];

const ANALYST_KEYS: FeatureKey[] = [
  ...PRO_KEYS,
  "pit_history",
  "ownership_graph",
  "event_studies",
];

const API_KEYS: FeatureKey[] = [
  ...ANALYST_KEYS,
  "api_v1_access",
  "mcp_access",
];

export const PLAN_ENTITLEMENTS: Record<PlanTier, PlanConfig> = {
  free: {
    tier: "free",
    label: "Free",
    monthlyPriceUsd: 0,
    apiRequestsPerMinute: 10,
    maxWatchlistItems: 10,
    features: allow(["company_research_basic"]),
  },
  individual: {
    tier: "individual",
    label: "Individual",
    monthlyPriceUsd: 14.99,
    apiRequestsPerMinute: 30,
    maxWatchlistItems: 50,
    features: allow(INDIVIDUAL_KEYS),
  },
  pro: {
    tier: "pro",
    label: "Pro",
    monthlyPriceUsd: 49.99,
    apiRequestsPerMinute: 60,
    maxWatchlistItems: 250,
    features: allow(PRO_KEYS),
  },
  analyst: {
    tier: "analyst",
    label: "Analyst",
    monthlyPriceUsd: 149,
    apiRequestsPerMinute: 120,
    maxWatchlistItems: null,
    features: allow(ANALYST_KEYS),
  },
  professional_api: {
    tier: "professional_api",
    label: "Professional API",
    monthlyPriceUsd: 499,
    apiRequestsPerMinute: 600,
    maxWatchlistItems: null,
    features: allow(API_KEYS),
  },
  enterprise: {
    tier: "enterprise",
    label: "Enterprise",
    monthlyPriceUsd: null,
    apiRequestsPerMinute: 3000,
    maxWatchlistItems: null,
    features: allow([...API_KEYS, "sso_team_audit"]),
  },
};

export function normalizePlanTier(plan: unknown): PlanTier {
  const s = typeof plan === "string" ? plan.trim().toLowerCase() : "";
  if (s in PLAN_ENTITLEMENTS) return s as PlanTier;
  return "free";
}

/**
 * Server-side entitlement check. Keeps local/dev research open when billingEnabled=false
 * (backward-compatible with lib/plan.ts). Never authorizes billing mutations.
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
      reason: "Billing disabled — research features open for local/evaluation mode.",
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

/**
 * Canonical SEE BIO Financial Domain Entrypoint (R8-04).
 * Re-exports authoritative calculation engines, provenance types, freshness rules,
 * and shared modeling defaults so components & APIs never duplicate financial formulas.
 */

export * from "./financial-status";
export {
  CASH_STALE_THRESHOLD_DAYS as MCTS_CASH_STALE_DAYS,
  DEFAULT_RD_ALLOCATION_RATIO,
  MODEL_VERSION,
} from "./valuation";
export {
  DEBT_STALE_THRESHOLD_DAYS,
  OCF_CASH_LAG_THRESHOLD_DAYS,
  OCF_STALE_THRESHOLD_DAYS,
  assessDebtFreshness,
  assessOcfFreshness,
  computeCashRunway,
  computeFinancingDilution,
  computePerShareBridge,
  monthsBetweenIso,
  resolveAvailableCashForValuation,
  resolveDebtForValuation,
  resolveProvenancedUsd,
} from "./biotech-finance";
export { computeCapitalStructure } from "./capital-structure";
export {
  classifyCompanyValuationModel,
  computeTerminalValue,
  computeWacc,
  normalizeProvenance,
  runCorporateDcf,
  runProductPatentAdjustedDcf,
  runValuationOverlapAudit,
  solveReverseDcfGrowth,
  solveReverseDcfMulti,
} from "./institutional-valuation";
export type {
  CanonicalInputProvenance,
  CashFlowMode,
  CompanyValuationClass,
  CorporateDcfInputs,
  CorporateDcfOutput,
  ReinvestmentMode,
  TerminalValueMode,
} from "./institutional-valuation";

/** Shared baseline assumption registry defaults (explicitly MODEL_ASSUMPTION). */
export const SHARED_VALUATION_DEFAULTS = {
  riskFreeRateFallback: 0.052,
  riskFreeDateFallback: "2026-12-31",
  equityRiskPremium: 0.05,
  statutoryCorporateTaxRate: 0.21,
  terminalGrowthFallback: 0.02,
  terminalRoicFallback: 0.14,
  exitMultipleFallback: 10.0,
  defaultWaccFallback: 0.095,
  defaultForecastYears: 5,
  defaultCogsPct: 0.25,
  defaultRdPct: 0.25,
  defaultSgaPct: 0.25,
  defaultDaPct: 0.04,
  defaultCapexPct: 0.035,
  defaultNwcPctOfDeltaRev: 0.08,
  defaultCurrency: "USD",
} as const;

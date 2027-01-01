export type ImpliedPosInput = {
  marketCapUsd: number;
  otherNetAssetValueUsd: number;
  targetSuccessValueUsd: number;
  targetFailureValueUsd: number;
  activeClinicalProgramCount?: number;
  historicalBaseRate?: number | null;
};

export type ImpliedPosFeasibility =
  | "feasible"
  | "inconsistent_assumptions_below_zero"
  | "inconsistent_assumptions_above_one"
  | "non_positive_spread"
  | "invalid_inputs";

export type ImpliedPosSurfaceCell = {
  successValueMultiplier: number;
  otherNavDeltaPct: number;
  rawImpliedPos: number | null;
  feasible: boolean;
};

export type ImpliedPosResult = {
  feasibilityStatus: ImpliedPosFeasibility;
  /** Null whenever rawImpliedPos falls outside [0, 1] or assumptions are invalid (NO silent clamping). */
  impliedPos: number | null;
  rawImpliedPos: number | null;
  identifiability:
    | "single_asset_identifiable"
    | "conditional_single_asset_holding_others_constant";
  identifiabilityNote: string;
  diagnostic: string;
  assumptionGapVsBaseRate: number | null;
  upsideFromCurrentUsd: number | null;
  downsideFromCurrentUsd: number | null;
  sensitivitySurface: ImpliedPosSurfaceCell[];
  disclosure: string;
};

export function solveMarketImpliedProbability(
  input: ImpliedPosInput,
): ImpliedPosResult {
  const {
    marketCapUsd,
    otherNetAssetValueUsd,
    targetSuccessValueUsd,
    targetFailureValueUsd,
    activeClinicalProgramCount = 1,
    historicalBaseRate = null,
  } = input;

  const isMulti = activeClinicalProgramCount > 1;
  const identifiability: ImpliedPosResult["identifiability"] = isMulti
    ? "conditional_single_asset_holding_others_constant"
    : "single_asset_identifiable";
  const identifiabilityNote = isMulti
    ? `Company has ${activeClinicalProgramCount} active clinical programs; a single market price cannot uniquely identify independent success probabilities. Result reflects a conditional probability for the target asset holding other asset values constant.`
    : "Single-asset model conditional on the specified non-target net asset value and binary payoffs.";

  const disclosure =
    "Model-conditional implied probability only. Does not incorporate unmodeled future financing terms, M&A option value, or parameter uncertainty unless included in inputs.";

  if (
    !Number.isFinite(marketCapUsd) ||
    !Number.isFinite(otherNetAssetValueUsd) ||
    !Number.isFinite(targetSuccessValueUsd) ||
    !Number.isFinite(targetFailureValueUsd) ||
    marketCapUsd < 0
  ) {
    return {
      feasibilityStatus: "invalid_inputs",
      impliedPos: null,
      rawImpliedPos: null,
      identifiability,
      identifiabilityNote,
      diagnostic: "All valuation inputs must be finite numbers with marketCapUsd >= 0.",
      assumptionGapVsBaseRate: null,
      upsideFromCurrentUsd: null,
      downsideFromCurrentUsd: null,
      sensitivitySurface: [],
      disclosure,
    };
  }

  const spread = targetSuccessValueUsd - targetFailureValueUsd;
  if (spread <= 0) {
    return {
      feasibilityStatus: "non_positive_spread",
      impliedPos: null,
      rawImpliedPos: null,
      identifiability,
      identifiabilityNote,
      diagnostic:
        "Success payoff must strictly exceed failure payoff to solve for implied probability.",
      assumptionGapVsBaseRate: null,
      upsideFromCurrentUsd: null,
      downsideFromCurrentUsd: null,
      sensitivitySurface: [],
      disclosure,
    };
  }

  const raw = (marketCapUsd - otherNetAssetValueUsd - targetFailureValueUsd) / spread;
  let feasibilityStatus: ImpliedPosFeasibility = "feasible";
  let impliedPos: number | null = raw;
  let diagnostic = "Implied probability lies within [0%, 100%] under stated assumptions.";

  if (raw < 0) {
    feasibilityStatus = "inconsistent_assumptions_below_zero";
    impliedPos = null;
    diagnostic = `Raw implied probability is ${(raw * 100).toFixed(1)}% (< 0%). Market equity value sits below Other NAV + Failure Value; review cash/debt, burn, failure cost, or overstated asset values (not clamped to 0%).`;
  } else if (raw > 1) {
    feasibilityStatus = "inconsistent_assumptions_above_one";
    impliedPos = null;
    diagnostic = `Raw implied probability is ${(raw * 100).toFixed(1)}% (> 100%). Market equity value exceeds Other NAV + Success Value; peak sales, other pipeline assets, or M&A optionality may be understated (not clamped to 100%).`;
  }

  const mults = [0.7, 0.85, 1.0, 1.15, 1.3];
  const navDeltas = [-20, 0, 20];
  const sensitivitySurface: ImpliedPosSurfaceCell[] = [];
  for (const sm of mults) {
    for (const nd of navDeltas) {
      const sVal = targetSuccessValueUsd * sm;
      const oNav = otherNetAssetValueUsd * (1 + nd / 100);
      const sp = sVal - targetFailureValueUsd;
      const cellRaw = sp > 0 ? (marketCapUsd - oNav - targetFailureValueUsd) / sp : null;
      sensitivitySurface.push({
        successValueMultiplier: sm,
        otherNavDeltaPct: nd,
        rawImpliedPos: cellRaw !== null ? Number(cellRaw.toFixed(6)) : null,
        feasible: cellRaw !== null && cellRaw >= 0 && cellRaw <= 1,
      });
    }
  }

  const validBase =
    typeof historicalBaseRate === "number" &&
    Number.isFinite(historicalBaseRate) &&
    historicalBaseRate >= 0 &&
    historicalBaseRate <= 1
      ? historicalBaseRate
      : null;

  return {
    feasibilityStatus,
    impliedPos: impliedPos !== null ? Number(impliedPos.toFixed(6)) : null,
    rawImpliedPos: Number(raw.toFixed(6)),
    identifiability,
    identifiabilityNote,
    diagnostic,
    assumptionGapVsBaseRate:
      impliedPos !== null && validBase !== null
        ? Number((impliedPos - validBase).toFixed(6))
        : null,
    upsideFromCurrentUsd: otherNetAssetValueUsd + targetSuccessValueUsd - marketCapUsd,
    downsideFromCurrentUsd: otherNetAssetValueUsd + targetFailureValueUsd - marketCapUsd,
    sensitivitySurface,
    disclosure,
  };
}

export function solveMarketImpliedPeakSales(input: {
  marketCapUsd: number;
  otherNetAssetValueUsd: number;
  assumedPos: number;
  targetFailureValueUsd: number;
  /** Dollars of discounted success-case value created per $1 of annual peak sales. */
  successValuePerPeakDollar: number;
}) {
  const {
    marketCapUsd,
    otherNetAssetValueUsd,
    assumedPos,
    targetFailureValueUsd,
    successValuePerPeakDollar,
  } = input;
  if (
    !Number.isFinite(marketCapUsd) ||
    !Number.isFinite(otherNetAssetValueUsd) ||
    !Number.isFinite(assumedPos) ||
    !Number.isFinite(targetFailureValueUsd) ||
    !Number.isFinite(successValuePerPeakDollar) ||
    assumedPos <= 0 ||
    assumedPos > 1 ||
    successValuePerPeakDollar <= 0
  ) {
    return {
      feasible: false,
      impliedSuccessValueUsd: null,
      impliedPeakSalesUsd: null,
      diagnostic: "Assumed PoS must be in (0, 1] and successValuePerPeakDollar > 0.",
    };
  }
  const requiredSuccessValue =
    (marketCapUsd - otherNetAssetValueUsd - (1 - assumedPos) * targetFailureValueUsd) /
    assumedPos;
  const impliedPeakSales = requiredSuccessValue / successValuePerPeakDollar;
  if (impliedPeakSales < 0) {
    return {
      feasible: false,
      impliedSuccessValueUsd: requiredSuccessValue,
      impliedPeakSalesUsd: impliedPeakSales,
      diagnostic:
        "Implied peak sales are negative under current market cap and assumptions (not clamped to 0).",
    };
  }
  return {
    feasible: true,
    impliedSuccessValueUsd: requiredSuccessValue,
    impliedPeakSalesUsd: impliedPeakSales,
    diagnostic: "One-variable-at-a-time conditional peak sales solution.",
  };
}

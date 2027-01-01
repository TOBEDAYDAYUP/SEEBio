import {
  DEBT_STALE_THRESHOLD_DAYS,
  OCF_STALE_THRESHOLD_DAYS,
  assessOcfFreshness,
  resolveAvailableCashForValuation,
  resolveDebtForValuation,
} from "./biotech-finance.ts";
import type { CompanyFinancials } from "./public-types.ts";

export const DEFAULT_FRESHNESS_THRESHOLD_DAYS = 180;

export type FinancialFieldStatus =
  | "VERIFIED_POSITIVE"
  | "VERIFIED_ZERO"
  | "UNKNOWN"
  | "STALE"
  | "PARTIAL"
  | "CONFLICTED"
  | "MISSING";

export type ResolvedFinancialValue<T = number> = {
  /** Authoritative value allowed inside downstream valuation formulas; null when ineligible. */
  valuationValue: T | null;
  /** Raw disclosed historical value preserved for transparency/reference even when stale/partial/uncertain. */
  rawDisclosedValue: T | null;
  status: FinancialFieldStatus;
  eligibleForValuation: boolean;
  asOfDate: string | null;
  source: string | null;
  basis: string | null;
  note: string;
};

export type SharesResolution = {
  actualCommon: ResolvedFinancialValue<number>;
  dilutedWeightedAvg: ResolvedFinancialValue<number>;
  legacyFallback: ResolvedFinancialValue<number>;
  equityBridgeBasis:
    | "ACTUAL_COMMON_OUTSTANDING"
    | "DILUTED_WEIGHTED_AVG"
    | "LEGACY_SHARES"
    | "UNKNOWN";
  equityBridgeShares: number | null;
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isStaleIso(dateIso: string | null | undefined, asOfIso: string, maxDays = DEFAULT_FRESHNESS_THRESHOLD_DAYS): boolean {
  if (!dateIso) return false;
  const a = Date.parse(`${asOfIso.slice(0, 10)}T00:00:00Z`);
  const d = Date.parse(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(d)) return false;
  return (a - d) / 86_400_000 > maxDays;
}

/**
 * Canonical debt resolver: NEVER coerces Unknown / Stale / Partial / Conflicted / Missing debt to 0.
 */
export function resolveDebtField(
  fin: Partial<CompanyFinancials> | null | undefined,
  asOf: string,
): ResolvedFinancialValue<number> {
  if (!fin) {
    return {
      valuationValue: null,
      rawDisclosedValue: null,
      status: "MISSING",
      eligibleForValuation: false,
      asOfDate: null,
      source: null,
      basis: null,
      note: "No company financials record available.",
    };
  }
  const evalRes = resolveDebtForValuation({
    totalDebtUsd: fin.totalDebtUsd ?? null,
    debtDate: fin.debtDate ?? null,
    debtLtUsd: fin.debtLtUsd ?? null,
    debtStUsd: fin.debtStUsd ?? null,
    debtCompleteness: fin.debtCompleteness ?? null,
    debtIsStale: fin.debtIsStale ?? null,
    debtMethod: fin.debtMethod ?? null,
    asOf,
    thresholdDays: DEBT_STALE_THRESHOLD_DAYS,
  });

  if (fin.debtCompleteness === "conflicted" || fin.debtVerificationTier === "CONFLICTED") {
    return {
      valuationValue: null,
      rawDisclosedValue: evalRes.historicalDebtUsd,
      status: "CONFLICTED",
      eligibleForValuation: false,
      asOfDate: fin.debtDate ?? null,
      source: fin.debtFilingAccn ? `SEC ${fin.debtFilingForm ?? "Filing"} (${fin.debtFilingAccn})` : (fin.source ?? null),
      basis: fin.debtMethod ?? null,
      note: fin.debtAuditNote ?? "Conflicting debt disclosures detected; excluded from default valuation.",
    };
  }

  let status: FinancialFieldStatus = "UNKNOWN";
  if (evalRes.valuationEligible && evalRes.valuationDebtUsd !== null) {
    status = evalRes.valuationDebtUsd === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE";
  } else if (evalRes.freshness === "stale" && evalRes.historicalDebtUsd !== null) {
    status = "STALE";
  } else if (fin.debtCompleteness === "partial_lt" || fin.debtCompleteness === "partial_st") {
    status = "PARTIAL";
  } else if (fin.totalDebtUsd === null || fin.totalDebtUsd === undefined) {
    status = fin.debtCompleteness === "unavailable" ? "MISSING" : "UNKNOWN";
  }

  return {
    valuationValue: evalRes.valuationEligible ? evalRes.valuationDebtUsd : null,
    rawDisclosedValue: evalRes.historicalDebtUsd,
    status,
    eligibleForValuation: evalRes.valuationEligible,
    asOfDate: fin.debtDate ?? null,
    source: fin.debtFilingAccn ? `SEC ${fin.debtFilingForm ?? "Filing"} (${fin.debtFilingAccn})` : (fin.source ?? null),
    basis: fin.debtMethod ?? fin.debtCompleteness ?? null,
    note: evalRes.exclusionReason ?? "Verified complete and fresh debt.",
  };
}

/**
 * Canonical cash resolver: NEVER falls back to raw cashUsd when cash basis is uncertain or conflicted.
 */
export function resolveCashField(
  fin: Partial<CompanyFinancials> | null | undefined,
  asOf: string,
): ResolvedFinancialValue<number> {
  if (!fin) {
    return {
      valuationValue: null,
      rawDisclosedValue: null,
      status: "MISSING",
      eligibleForValuation: false,
      asOfDate: null,
      source: null,
      basis: null,
      note: "No company financials record available.",
    };
  }
  const raw = isFiniteNum(fin.cashUsd) ? fin.cashUsd : null;
  const resolved = resolveAvailableCashForValuation({
    cashUsd: raw,
    cashDate: fin.cashDate ?? null,
    cashBasis: fin.cashBasis ?? null,
    restrictedCashUsd: fin.restrictedCashUsd ?? null,
    restrictedCashDate: fin.restrictedCashDate ?? null,
    cashBasisUncertain: fin.cashBasisUncertain ?? null,
  });
  const dateRef = fin.cashDate ?? fin.period ?? null;
  const stale = isStaleIso(dateRef, asOf, DEFAULT_FRESHNESS_THRESHOLD_DAYS);
  const src = fin.cashFilingAccn
    ? `SEC ${fin.cashFilingForm ?? "Filing"} (${fin.cashFilingAccn})`
    : (fin.source ?? null);

  if (resolved.uncertain || fin.cashBasisUncertain === true) {
    return {
      valuationValue: null,
      rawDisclosedValue: raw,
      status: "UNKNOWN",
      eligibleForValuation: false,
      asOfDate: dateRef,
      source: src,
      basis: fin.cashBasis ?? "uncertain",
      note: "Cash basis uncertain (restricted cash treatment unresolved); excluded rather than coerced.",
    };
  }
  if (resolved.availableCashUsd === null) {
    return {
      valuationValue: null,
      rawDisclosedValue: raw,
      status: raw === null ? "MISSING" : "UNKNOWN",
      eligibleForValuation: false,
      asOfDate: dateRef,
      source: src,
      basis: fin.cashBasis ?? null,
      note: "Unrestricted cash is unavailable.",
    };
  }
  if (stale) {
    return {
      valuationValue: null,
      rawDisclosedValue: resolved.availableCashUsd,
      status: "STALE",
      eligibleForValuation: false,
      asOfDate: dateRef,
      source: src,
      basis: fin.cashBasis ?? null,
      note: `Cash observation (${dateRef}) exceeds ${DEFAULT_FRESHNESS_THRESHOLD_DAYS}-day freshness threshold.`,
    };
  }
  const val = resolved.availableCashUsd;
  return {
    valuationValue: val,
    rawDisclosedValue: raw ?? val,
    status: val === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE",
    eligibleForValuation: true,
    asOfDate: dateRef,
    source: src,
    basis: fin.cashBasis ?? "unrestricted",
    note: resolved.reason ?? "Verified unrestricted cash.",
  };
}

export function resolveShortTermInvestmentsField(
  fin: Partial<CompanyFinancials> | null | undefined,
  asOf?: string,
): ResolvedFinancialValue<number> {
  if (!fin || !isFiniteNum(fin.shortTermInvUsd)) {
    return {
      valuationValue: null,
      rawDisclosedValue: null,
      status: "MISSING",
      eligibleForValuation: false,
      asOfDate: fin?.shortTermInvDate ?? null,
      source: fin?.source ?? null,
      basis: null,
      note: "Short-term investments not disclosed (kept as MISSING, not coerced to zero).",
    };
  }
  const dateRef = fin.shortTermInvDate ?? fin.cashDate ?? null;
  if (asOf && isStaleIso(dateRef, asOf, DEFAULT_FRESHNESS_THRESHOLD_DAYS)) {
    return {
      valuationValue: null,
      rawDisclosedValue: fin.shortTermInvUsd,
      status: "STALE",
      eligibleForValuation: false,
      asOfDate: dateRef,
      source: fin.source ?? null,
      basis: "sec_balance_sheet",
      note: `Short-term investments date (${dateRef}) exceeds ${DEFAULT_FRESHNESS_THRESHOLD_DAYS}-day freshness threshold.`,
    };
  }
  return {
    valuationValue: fin.shortTermInvUsd,
    rawDisclosedValue: fin.shortTermInvUsd,
    status: fin.shortTermInvUsd === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE",
    eligibleForValuation: true,
    asOfDate: dateRef,
    source: fin.source ?? null,
    basis: "sec_balance_sheet",
    note: "Disclosed short-term marketable investments.",
  };
}

export function resolveRevenueField(
  fin: Partial<CompanyFinancials> | null | undefined,
): ResolvedFinancialValue<number> {
  if (!fin || !isFiniteNum(fin.revenueUsd)) {
    return {
      valuationValue: null,
      rawDisclosedValue: null,
      status: "MISSING",
      eligibleForValuation: false,
      asOfDate: fin?.period ?? null,
      source: fin?.source ?? null,
      basis: null,
      note: "Annual SEC revenue not available.",
    };
  }
  return {
    valuationValue: fin.revenueUsd,
    rawDisclosedValue: fin.revenueUsd,
    status: fin.revenueUsd === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE",
    eligibleForValuation: true,
    asOfDate: fin.period ?? null,
    source: fin.source ?? null,
    basis: "annual_sec_revenue",
    note: "Disclosed annual SEC revenue.",
  };
}

export function resolveOcfField(
  fin: Partial<CompanyFinancials> | null | undefined,
  asOf: string,
): ResolvedFinancialValue<number> {
  if (!fin) {
    return {
      valuationValue: null,
      rawDisclosedValue: null,
      status: "MISSING",
      eligibleForValuation: false,
      asOfDate: null,
      source: null,
      basis: null,
      note: "No company financials record available.",
    };
  }
  const fresh = assessOcfFreshness(
    fin.ocfQPeriod ?? fin.ocfStaleQPeriod ?? null,
    asOf,
    fin.cashDate ?? null,
    OCF_STALE_THRESHOLD_DAYS,
  );
  const raw = isFiniteNum(fin.ocfQUsd) ? fin.ocfQUsd : isFiniteNum(fin.ocfStaleQUsd) ? fin.ocfStaleQUsd : null;
  if (fresh.isStale || fin.ocfIsStale === true || fin.ocfMethod === "stale_standalone_ocf") {
    return {
      valuationValue: null,
      rawDisclosedValue: raw,
      status: "STALE",
      eligibleForValuation: false,
      asOfDate: fin.ocfQPeriod ?? fin.ocfStaleQPeriod ?? null,
      source: fin.source ?? null,
      basis: fin.ocfMethod ?? "stale_standalone_ocf",
      note: fresh.lagsCashFiling
        ? `Standalone OCF lags cash date by ${fresh.cashLagDays}d.`
        : fresh.futureDisclosure
          ? "OCF period is after asOf date."
          : `Standalone quarterly OCF is stale (${fresh.ageDays ?? "?"}d old).`,
    };
  }
  if (!isFiniteNum(fin.ocfQUsd)) {
    return {
      valuationValue: null,
      rawDisclosedValue: raw,
      status: "MISSING",
      eligibleForValuation: false,
      asOfDate: fin.ocfQPeriod ?? null,
      source: fin.source ?? null,
      basis: fin.ocfMethod ?? null,
      note: "Standalone quarterly OCF unavailable.",
    };
  }
  return {
    valuationValue: fin.ocfQUsd,
    rawDisclosedValue: fin.ocfQUsd,
    status: fin.ocfQUsd === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE",
    eligibleForValuation: true,
    asOfDate: fin.ocfQPeriod ?? null,
    source: fin.source ?? null,
    basis: fin.ocfMethod ?? "standalone_quarter",
    note: "Verified standalone quarterly operating cash flow.",
  };
}

/**
 * Separates Actual Common Shares Outstanding (balance-sheet / cover-page) from
 * Diluted Weighted-Average EPS Shares so the two share bases are never silently mixed.
 */
export function resolveSharesField(
  fin: Partial<CompanyFinancials> | null | undefined,
): SharesResolution {
  const mk = (v: unknown, dt: string | null, basis: string, missingNote: string): ResolvedFinancialValue<number> => {
    if (!isFiniteNum(v) || v <= 0) {
      return {
        valuationValue: null,
        rawDisclosedValue: isFiniteNum(v) ? v : null,
        status: isFiniteNum(v) && v === 0 ? "UNKNOWN" : "MISSING",
        eligibleForValuation: false,
        asOfDate: dt,
        source: fin?.source ?? null,
        basis,
        note: missingNote,
      };
    }
    return {
      valuationValue: v,
      rawDisclosedValue: v,
      status: "VERIFIED_POSITIVE",
      eligibleForValuation: true,
      asOfDate: dt,
      source: fin?.source ?? null,
      basis,
      note: `Verified ${basis}.`,
    };
  };

  const actualCommon = mk(
    fin?.actualSharesOutstanding,
    fin?.sharesDate ?? null,
    "actual_common_outstanding",
    "Actual common shares outstanding not disclosed separately.",
  );
  const dilutedWeightedAvg = mk(
    fin?.dilutedWeightedShares,
    fin?.dilutedSharesDate ?? fin?.period ?? null,
    "diluted_weighted_avg_eps",
    "Diluted weighted-average EPS shares not disclosed (never silently substituted for actual common shares).",
  );
  const legacyFallback = mk(
    fin?.sharesOutstanding,
    fin?.sharesDate ?? null,
    fin?.sharesKind ?? "legacy_shares",
    "No share count available.",
  );

  if (actualCommon.eligibleForValuation) {
    return {
      actualCommon,
      dilutedWeightedAvg,
      legacyFallback,
      equityBridgeBasis: "ACTUAL_COMMON_OUTSTANDING",
      equityBridgeShares: actualCommon.valuationValue,
    };
  }
  if (legacyFallback.eligibleForValuation) {
    return {
      actualCommon,
      dilutedWeightedAvg,
      legacyFallback,
      equityBridgeBasis: "LEGACY_SHARES",
      equityBridgeShares: legacyFallback.valuationValue,
    };
  }
  if (dilutedWeightedAvg.eligibleForValuation) {
    return {
      actualCommon,
      dilutedWeightedAvg,
      legacyFallback,
      equityBridgeBasis: "DILUTED_WEIGHTED_AVG",
      equityBridgeShares: dilutedWeightedAvg.valuationValue,
    };
  }
  return {
    actualCommon,
    dilutedWeightedAvg,
    legacyFallback,
    equityBridgeBasis: "UNKNOWN",
    equityBridgeShares: null,
  };
}

export function resolveOwnershipField(opts: {
  economicShare: number | null | undefined;
  verificationStatus?: string | null;
  sourceUrl?: string | null;
}): ResolvedFinancialValue<number> {
  const s = opts.economicShare;
  const st = (opts.verificationStatus || "").toUpperCase();
  if (!isFiniteNum(s) || s < 0 || s > 1) {
    return {
      valuationValue: null,
      rawDisclosedValue: isFiniteNum(s) ? s : null,
      status: "UNKNOWN",
      eligibleForValuation: false,
      asOfDate: null,
      source: opts.sourceUrl ?? null,
      basis: st || "unverified",
      note: "Drug economic ownership share unverified; never defaulted to 100%.",
    };
  }
  const verified = st === "VERIFIED" || st === "VERIFIED_ECONOMIC_RIGHTS";
  return {
    valuationValue: verified ? s : null,
    rawDisclosedValue: s,
    status: verified ? (s === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE") : "PARTIAL",
    eligibleForValuation: verified,
    asOfDate: null,
    source: opts.sourceUrl ?? null,
    basis: st || "unverified",
    note: verified ? "Verified economic ownership share." : "Unverified economic share; excluded from default valuation.",
  };
}

export function resolveRoyaltyField(rate: number | null | undefined, disclosed: boolean): ResolvedFinancialValue<number> {
  if (!isFiniteNum(rate) || rate < 0 || rate > 1) {
    return {
      valuationValue: null,
      rawDisclosedValue: null,
      status: "UNKNOWN",
      eligibleForValuation: false,
      asOfDate: null,
      source: null,
      basis: null,
      note: "Royalty rate undisclosed or unknown.",
    };
  }
  return {
    valuationValue: disclosed ? rate : null,
    rawDisclosedValue: rate,
    status: disclosed ? (rate === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE") : "PARTIAL",
    eligibleForValuation: disclosed,
    asOfDate: null,
    source: null,
    basis: disclosed ? "contract_disclosed" : "estimated",
    note: disclosed ? "Disclosed royalty rate." : "Estimated royalty rate.",
  };
}

export function resolvePipelineValueField(
  mctsUsd: number | null | undefined,
  status: string | null | undefined,
): ResolvedFinancialValue<number> {
  const st = (status || "").toLowerCase();
  if (!isFiniteNum(mctsUsd) || st !== "completed") {
    return {
      valuationValue: null,
      rawDisclosedValue: isFiniteNum(mctsUsd) ? mctsUsd : null,
      status: !st || st === "missing" ? "MISSING" : "UNKNOWN",
      eligibleForValuation: false,
      asOfDate: null,
      source: "mcts.sqlite",
      basis: status ?? "unavailable",
      note: "Pipeline rNPV unavailable or unverified rights; exclusion does NOT imply zero asset value.",
    };
  }
  return {
    valuationValue: mctsUsd,
    rawDisclosedValue: mctsUsd,
    status: mctsUsd === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE",
    eligibleForValuation: true,
    asOfDate: null,
    source: "mcts.sqlite",
    basis: "pipeline_mcts_completed",
    note: "Completed pipeline MCTS scenario estimate.",
  };
}

export function computeSafeNetCash(
  cash: ResolvedFinancialValue<number>,
  sti: ResolvedFinancialValue<number>,
  debt: ResolvedFinancialValue<number>,
): { value: number | null; status: FinancialFieldStatus | "SUPPRESSED"; note: string } {
  if (!cash.eligibleForValuation || cash.valuationValue === null) {
    return { value: null, status: "SUPPRESSED", note: `Cash is ${cash.status}; Net Cash suppressed.` };
  }
  if (!debt.eligibleForValuation || debt.valuationValue === null) {
    return { value: null, status: "SUPPRESSED", note: `Debt is ${debt.status}; Net Cash suppressed.` };
  }
  const stiVal = sti.eligibleForValuation && sti.valuationValue !== null ? sti.valuationValue : 0;
  const stiNote = sti.eligibleForValuation ? "Includes disclosed STI." : "STI missing/stale; excluded conservatively (cash-only minus debt).";
  const value = cash.valuationValue + stiVal - debt.valuationValue;
  return {
    value,
    status: value === 0 ? "VERIFIED_ZERO" : "VERIFIED_POSITIVE",
    note: stiNote,
  };
}

export function computeSafeNetCashPerShare(
  netCash: { value: number | null; status: FinancialFieldStatus | "SUPPRESSED" },
  shares: SharesResolution,
): { value: number | null; status: FinancialFieldStatus | "SUPPRESSED"; basis: string; note: string } {
  if (netCash.value === null) {
    return { value: null, status: "SUPPRESSED", basis: shares.equityBridgeBasis, note: "Net Cash suppressed." };
  }
  if (!shares.equityBridgeShares || shares.equityBridgeShares <= 0) {
    return { value: null, status: "SUPPRESSED", basis: "UNKNOWN", note: "Share count unavailable; per-share value suppressed (never 0)." };
  }
  return {
    value: netCash.value / shares.equityBridgeShares,
    status: "VERIFIED_POSITIVE",
    basis: shares.equityBridgeBasis,
    note: `Computed using ${shares.equityBridgeBasis}.`,
  };
}

export function formatCellToken(res: ResolvedFinancialValue<number>): string {
  if (res.eligibleForValuation && res.valuationValue !== null) return String(res.valuationValue);
  if (res.status === "STALE") return "STALE";
  if (res.status === "PARTIAL") return "PARTIAL";
  if (res.status === "CONFLICTED") return "CONFLICTED";
  if (res.status === "MISSING") return "MISSING";
  return "UNKNOWN";
}

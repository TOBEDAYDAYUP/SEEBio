export type RunwayStatus =
  | "covered"
  | "tight"
  | "net_inflow"
  | "unknown"
  | "stale_cash"
  | "stale_ocf"
  | "unavailable_cash";

export type ValueProvenance =
  | "verified"
  | "verified_zero"
  | "model_estimate"
  | "unavailable"
  | "user_assumption"
  | "not_applicable";

export const OCF_STALE_THRESHOLD_DAYS = 180;
export const OCF_CASH_LAG_THRESHOLD_DAYS = 110;

export type OcfFreshnessResult = {
  isStale: boolean;
  ageDays: number | null;
  futureDisclosure: boolean;
  lagsCashFiling: boolean;
  cashLagDays: number | null;
};

/**
 * Assess standalone quarterly OCF freshness independently from cash balance freshness.
 * Rejects missing/invalid dates, future periods, >180d old quarters, and quarters lagging
 * the balance-sheet cash date by >110 days.
 */
export function assessOcfFreshness(
  ocfPeriod: string | null | undefined,
  asOf: string | null | undefined,
  cashDate?: string | null,
  thresholdDays = OCF_STALE_THRESHOLD_DAYS,
  maxCashLagDays = OCF_CASH_LAG_THRESHOLD_DAYS,
): OcfFreshnessResult {
  if (!ocfPeriod || !asOf) {
    return {
      isStale: true,
      ageDays: null,
      futureDisclosure: false,
      lagsCashFiling: false,
      cashLagDays: null,
    };
  }
  const oMs = Date.parse(ocfPeriod.slice(0, 10) + "T00:00:00Z");
  const aMs = Date.parse(asOf.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(oMs) || !Number.isFinite(aMs)) {
    return {
      isStale: true,
      ageDays: null,
      futureDisclosure: false,
      lagsCashFiling: false,
      cashLagDays: null,
    };
  }
  const ageDays = Math.floor((aMs - oMs) / 86_400_000);
  if (ageDays < 0) {
    return {
      isStale: true,
      ageDays,
      futureDisclosure: true,
      lagsCashFiling: false,
      cashLagDays: null,
    };
  }
  let cashLagDays: number | null = null;
  let lagsCashFiling = false;
  if (cashDate) {
    const cMs = Date.parse(cashDate.slice(0, 10) + "T00:00:00Z");
    if (Number.isFinite(cMs)) {
      cashLagDays = Math.floor((cMs - oMs) / 86_400_000);
      lagsCashFiling = cashLagDays > maxCashLagDays;
    }
  }
  return {
    isStale: ageDays > thresholdDays || lagsCashFiling,
    ageDays,
    futureDisclosure: false,
    lagsCashFiling,
    cashLagDays,
  };
}

export type CashRunwayInput = {
  cashUsd: number | null | undefined;
  shortTermInvUsd?: number | null;
  includeShortTermInv?: boolean;
  restrictedCashUsd?: number | null;
  completedFinancingUsd?: number | null;
  ocfLatestQUsd: number | null | undefined;
  ocfQPeriod?: string | null;
  ocfIsStale?: boolean;
  ocfStaleQPeriod?: string | null;
  asOf?: string | null;
  cashDate?: string | null;
  ocf4QAvgUsd?: number | null;
  ocfAnnualProxyUsd?: number | null;
  nextWindowStartMonths?: number | null;
  nextWindowEndMonths?: number | null;
  cashStale?: boolean;
  allowStaleCash?: boolean;
};

export type CashRunwayResult = {
  status: RunwayStatus;
  /** Gross unrestricted cash + optional STI - restricted cash + completed financing (debt NOT deducted). */
  effectiveLiquidityUsd: number | null;
  monthlyBurnLatestUsd: number | null;
  monthlyBurn4QAvgUsd: number | null;
  runwayMonthsLatest: number | null;
  runwayMonths4QAvg: number | null;
  headroomToStartMonths: number | null;
  headroomToEndMonths: number | null;
  staleCashOverridden: boolean;
  ocfStale: boolean;
  note: string;
};

/**
 * Resolve a USD field without coercing unknown `null` values to `0`.
 * Explicit string overrides (including "0") become `user_assumption`.
 */
export function resolveProvenancedUsd(
  reportedUsd: number | null | undefined,
  overrideMillionsStr: string | null | undefined,
  opts: { allowNegative?: boolean } = {},
): { value: number | null; provenance: ValueProvenance } {
  const trimmed = (overrideMillionsStr ?? "").trim();
  if (trimmed !== "") {
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && (opts.allowNegative || parsed >= 0)) {
      return { value: parsed * 1e6, provenance: "user_assumption" };
    }
    return { value: null, provenance: "unavailable" };
  }
  if (reportedUsd === null || reportedUsd === undefined || !Number.isFinite(reportedUsd)) {
    return { value: null, provenance: "unavailable" };
  }
  if (!opts.allowNegative && reportedUsd < 0) {
    return { value: null, provenance: "unavailable" };
  }
  if (reportedUsd === 0) {
    return { value: 0, provenance: "verified_zero" };
  }
  return { value: reportedUsd, provenance: "verified" };
}

/**
 * Compute cash runway from verified standalone quarterly operating cash flow (OCF).
 * - Net cash inflow (OCF >= 0) never produces negative runway months.
 * - Missing/unknown OCF (including annual FY/4 proxy only) never produces Infinity.
 * - Formula for negative quarterly OCF: Liquidity / (|OCF_Q| / 3).
 */
export function computeCashRunway(input: CashRunwayInput): CashRunwayResult {
  if (
    input.cashUsd === null ||
    input.cashUsd === undefined ||
    !Number.isFinite(input.cashUsd)
  ) {
    return {
      status: "unavailable_cash",
      effectiveLiquidityUsd: null,
      monthlyBurnLatestUsd: null,
      monthlyBurn4QAvgUsd: null,
      runwayMonthsLatest: null,
      runwayMonths4QAvg: null,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      staleCashOverridden: false,
      ocfStale: false,
      note: "Cash balance unavailable — runway cannot be estimated.",
    };
  }

  const sti =
    input.includeShortTermInv && input.shortTermInvUsd && input.shortTermInvUsd > 0
      ? input.shortTermInvUsd
      : 0;
  const restricted =
    input.restrictedCashUsd && input.restrictedCashUsd > 0
      ? input.restrictedCashUsd
      : 0;
  const financing =
    input.completedFinancingUsd && input.completedFinancingUsd > 0
      ? input.completedFinancingUsd
      : 0;
  const effectiveLiquidityUsd = Math.max(
    0,
    input.cashUsd + sti - restricted + financing,
  );

  const calcMonths = (ocfQ: number | null | undefined) => {
    if (ocfQ === null || ocfQ === undefined || !Number.isFinite(ocfQ)) {
      return { burn: null as number | null, months: null as number | null };
    }
    if (ocfQ >= 0) {
      return { burn: 0, months: null as number | null };
    }
    const burn = Math.abs(ocfQ) / 3;
    return { burn, months: effectiveLiquidityUsd / burn };
  };

  const hasLatestOcf =
    input.ocfLatestQUsd !== null &&
    input.ocfLatestQUsd !== undefined &&
    Number.isFinite(input.ocfLatestQUsd);
  const ocfFreshness =
    input.ocfIsStale === true
      ? {
          isStale: true,
          ageDays: null as number | null,
          futureDisclosure: false,
          lagsCashFiling: false,
          cashLagDays: null as number | null,
        }
      : hasLatestOcf && input.asOf
        ? assessOcfFreshness(input.ocfQPeriod ?? null, input.asOf, input.cashDate ?? null)
        : {
            isStale: false,
            ageDays: null as number | null,
            futureDisclosure: false,
            lagsCashFiling: false,
            cashLagDays: null as number | null,
          };

  const latest = ocfFreshness.isStale
    ? { burn: null as number | null, months: null as number | null }
    : calcMonths(input.ocfLatestQUsd);
  const avg4 = ocfFreshness.isStale
    ? { burn: null as number | null, months: null as number | null }
    : calcMonths(input.ocf4QAvgUsd);

  if (input.cashStale && !input.allowStaleCash) {
    return {
      status: "stale_cash",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: latest.burn,
      monthlyBurn4QAvgUsd: avg4.burn,
      runwayMonthsLatest: latest.months,
      runwayMonths4QAvg: avg4.months,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      staleCashOverridden: false,
      ocfStale: ocfFreshness.isStale,
      note: ocfFreshness.isStale
        ? "Both cash filing and standalone quarterly OCF are stale (>180d); runway conclusions paused."
        : "Cash filing is stale (>180d); default runway risk conclusion paused.",
    };
  }

  const staleCashOverridden = Boolean(input.cashStale && input.allowStaleCash);

  // Round 3 Task 2 / Codex #3: Independent OCF freshness guard.
  // Stale standalone quarters NEVER produce "Cash-Generating" or runway months, even if allowStaleCash=true.
  if (ocfFreshness.isStale) {
    const periodLabel = input.ocfStaleQPeriod || input.ocfQPeriod || "unknown period";
    return {
      status: "stale_ocf",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: null,
      monthlyBurn4QAvgUsd: null,
      runwayMonthsLatest: null,
      runwayMonths4QAvg: null,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      staleCashOverridden,
      ocfStale: true,
      note: ocfFreshness.lagsCashFiling
        ? `Standalone quarterly OCF (${periodLabel}) lags cash balance date (${input.cashDate}) by ${ocfFreshness.cashLagDays}d (>110d); excluded from current runway.`
        : `Standalone quarterly OCF (${periodLabel}) is stale (>180d); historical quarter excluded from current runway.`,
    };
  }

  if (!hasLatestOcf) {
    const hasProxy =
      input.ocfAnnualProxyUsd !== null &&
      input.ocfAnnualProxyUsd !== undefined &&
      Number.isFinite(input.ocfAnnualProxyUsd);
    return {
      status: "unknown",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: null,
      monthlyBurn4QAvgUsd: avg4.burn,
      runwayMonthsLatest: null,
      runwayMonths4QAvg: avg4.months,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      staleCashOverridden,
      ocfStale: false,
      note: hasProxy
        ? "Verified standalone quarterly OCF unavailable (FY/4 annual proxy is shown separately and excluded from verified runway)."
        : "Quarterly operating cash flow unavailable — runway unknown (never assumed infinite).",
    };
  }

  if (input.ocfLatestQUsd! >= 0) {
    return {
      status: "net_inflow",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: 0,
      monthlyBurn4QAvgUsd: avg4.burn,
      runwayMonthsLatest: null,
      runwayMonths4QAvg: avg4.months,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      staleCashOverridden,
      ocfStale: false,
      note: "Net operating cash inflow in latest fresh standalone quarter (cash-generating; runway N/A).",
    };
  }

  const runway = latest.months!;
  const headroomStart =
    input.nextWindowStartMonths !== null &&
    input.nextWindowStartMonths !== undefined &&
    Number.isFinite(input.nextWindowStartMonths)
      ? runway - input.nextWindowStartMonths
      : null;
  const headroomEnd =
    input.nextWindowEndMonths !== null &&
    input.nextWindowEndMonths !== undefined &&
    Number.isFinite(input.nextWindowEndMonths)
      ? runway - input.nextWindowEndMonths
      : null;

  const isTight =
    runway < 12 ||
    (headroomEnd !== null && headroomEnd < 3) ||
    (headroomStart !== null && headroomStart < 0);

  return {
    status: isTight ? "tight" : "covered",
    effectiveLiquidityUsd,
    monthlyBurnLatestUsd: latest.burn,
    monthlyBurn4QAvgUsd: avg4.burn,
    runwayMonthsLatest: runway,
    runwayMonths4QAvg: avg4.months,
    headroomToStartMonths: headroomStart,
    headroomToEndMonths: headroomEnd,
    staleCashOverridden,
    ocfStale: false,
    note: staleCashOverridden
      ? "Stale cash override active (>180d). Treat runway estimate as illustrative."
      : isTight
        ? "Runway leaves narrow or negative headroom before next catalyst window."
        : "Estimated runway covers the next upcoming catalyst window.",
  };
}

export type FinancingInstrument = "equity_follow_on" | "atm" | "convertible";

export type ConvertibleLeg = {
  label: "Unconverted (Debt)" | "If-Converted (Shares)";
  cashAddedUsd: number;
  debtAddedUsd: number;
  newShares: number;
  postShares: number;
  dilutionPct: number;
  ownershipChangePct: number;
};

export type FinancingInput = {
  existingShares: number;
  sharePrice: number;
  raiseAmountUsd: number;
  /** Offering discount (%) used strictly for equity_follow_on and atm. */
  discountPct?: number;
  /** Conversion premium (%) above reference share price used strictly for convertible. */
  conversionPremiumPct?: number;
  feePct?: number;
  instrument: FinancingInstrument;
  shelfCapacityUsd?: number | null;
  shelfAvailableUsd?: number | null;
};

export type FinancingResult = {
  valid: boolean;
  instrument: FinancingInstrument;
  offerPrice: number | null;
  newShares: number;
  postShares: number;
  dilutionPct: number;
  ownershipChangePct: number;
  netCashProceedsUsd: number;
  feesUsd: number;
  debtAddedUsd: number;
  convertibleLegs?: {
    conversionPrice: number;
    unconverted: ConvertibleLeg;
    ifConverted: ConvertibleLeg;
    simplificationNotice: string;
  };
  shelfRemainingUsd: number | null;
  shelfWarning: string | null;
  note: string;
};

/**
 * Pure financing & dilution scenario calculator.
 * - Equity/ATM: uses offering `discountPct`, adds zero debt, increases shares.
 * - Convertible: uses `conversionPremiumPct` (never conflated with discount),
 *   deducts fees ONCE, and returns TWO mutually exclusive legs:
 *   1) Unconverted: net cash proceeds added, principal added to debt, shares unchanged.
 *   2) If-Converted: same net cash proceeds, zero principal debt added, shares issued at conversion price.
 *   Pre-financing existing debt is preserved separately by the bridge caller.
 */
export function computeFinancingDilution(
  input: FinancingInput,
): FinancingResult {
  const existing = Number.isFinite(input.existingShares) ? input.existingShares : 0;
  const price = Number.isFinite(input.sharePrice) ? input.sharePrice : 0;
  const raise = Number.isFinite(input.raiseAmountUsd)
    ? Math.max(0, input.raiseAmountUsd)
    : 0;
  const feeRate = Math.max(0, Math.min(50, input.feePct ?? 0)) / 100;

  if (existing <= 0 || price <= 0) {
    return {
      valid: false,
      instrument: input.instrument,
      offerPrice: null,
      newShares: 0,
      postShares: Math.max(0, existing),
      dilutionPct: 0,
      ownershipChangePct: 0,
      netCashProceedsUsd: 0,
      feesUsd: 0,
      debtAddedUsd: 0,
      shelfRemainingUsd: input.shelfAvailableUsd ?? null,
      shelfWarning: null,
      note: "Existing shares and a strictly positive reference share price are required.",
    };
  }

  const feesUsd = raise * feeRate;
  const netCashProceedsUsd = Math.max(0, raise - feesUsd);
  const shelfAvail =
    input.shelfAvailableUsd !== null && input.shelfAvailableUsd !== undefined
      ? Math.max(0, input.shelfAvailableUsd)
      : null;
  const shelfRemainingUsd = shelfAvail !== null ? shelfAvail - raise : null;
  const shelfWarning =
    shelfAvail !== null && raise > shelfAvail
      ? `Planned raise exceeds available shelf capacity by ${((raise - shelfAvail) / 1e6).toFixed(1)}M USD.`
      : null;

  if (input.instrument === "convertible") {
    const premiumPct = Math.max(0, Math.min(500, input.conversionPremiumPct ?? 0));
    const conversionPrice = price * (1 + premiumPct / 100);
    const convShares = raise > 0 && conversionPrice > 0 ? raise / conversionPrice : 0;
    const postConvShares = existing + convShares;
    const dilutionPct = (convShares / existing) * 100;
    const ownershipChangePct = (existing / postConvShares - 1) * 100;

    return {
      valid: true,
      instrument: "convertible",
      offerPrice: conversionPrice,
      newShares: 0,
      postShares: existing,
      dilutionPct: 0,
      ownershipChangePct: 0,
      netCashProceedsUsd,
      feesUsd,
      debtAddedUsd: raise,
      convertibleLegs: {
        conversionPrice,
        unconverted: {
          label: "Unconverted (Debt)",
          cashAddedUsd: netCashProceedsUsd,
          debtAddedUsd: raise,
          newShares: 0,
          postShares: existing,
          dilutionPct: 0,
          ownershipChangePct: 0,
        },
        ifConverted: {
          label: "If-Converted (Shares)",
          cashAddedUsd: netCashProceedsUsd,
          debtAddedUsd: 0,
          newShares: convShares,
          postShares: postConvShares,
          dilutionPct,
          ownershipChangePct,
        },
        simplificationNotice:
          "Simplified convertible scenario: excludes coupon interest, call/put/make-whole provisions, capped calls, and embedded option value.",
      },
      shelfRemainingUsd,
      shelfWarning,
      note:
        "Mutually exclusive convertible legs: never double-count debt principal and conversion shares in the same column.",
    };
  }

  const discount = Math.max(0, Math.min(99, input.discountPct ?? 0)) / 100;
  const offerPrice = price * (1 - discount);
  if (offerPrice <= 0) {
    return {
      valid: false,
      instrument: input.instrument,
      offerPrice: null,
      newShares: 0,
      postShares: existing,
      dilutionPct: 0,
      ownershipChangePct: 0,
      netCashProceedsUsd: 0,
      feesUsd: 0,
      debtAddedUsd: 0,
      shelfRemainingUsd,
      shelfWarning,
      note: "Offering price must be strictly positive (discount must be < 100%).",
    };
  }

  const newShares = raise > 0 ? raise / offerPrice : 0;
  const postShares = existing + newShares;
  const dilutionPct = (newShares / existing) * 100;
  const ownershipChangePct = (existing / postShares - 1) * 100;

  return {
    valid: true,
    instrument: input.instrument,
    offerPrice,
    newShares,
    postShares,
    dilutionPct,
    ownershipChangePct,
    netCashProceedsUsd,
    feesUsd,
    debtAddedUsd: 0,
    shelfRemainingUsd,
    shelfWarning,
    note:
      input.instrument === "atm"
        ? "ATM offering issues equity incrementally at market less sales discount and fees (no debt added)."
        : "Follow-on equity issuance reflects immediate share dilution and net proceeds after fees (no debt added).",
  };
}

export type BridgeInput = {
  valuationDate: string;
  marketedPvUsd: number;
  marketedProvenance?: ValueProvenance;
  riskAdjustedPipelineUsd: number | null;
  pipelineProvenance?: ValueProvenance;
  /** Gross unrestricted cash / liquidity (before debt subtraction). */
  netCashUsd: number | null;
  cashProvenance?: ValueProvenance;
  /** Total debt (kept strictly separate from unrestricted cash). */
  debtUsd: number | null | undefined;
  debtProvenance?: ValueProvenance;
  unallocatedHqUsd?: number | null;
  hqProvenance?: ValueProvenance;
  dilutedShares: number | null | undefined;
  sharesKind?: string | null;
  allowBasicSharesAsProxy?: boolean;
  staleCash?: boolean;
  staleCashOverridden?: boolean;
  currencyMismatch?: boolean;
  rightsUnverified?: boolean;
};

export type BridgeResult = {
  status: "ok" | "suppressed";
  label: "Scenario Valuation";
  valuationDate: string;
  equityValueUsd: number | null;
  perShareUsd: number | null;
  derivedNetCashUsd: number | null;
  staleCashWarning: boolean;
  components: {
    marketedPvUsd: number;
    riskAdjustedPipelineUsd: number | null;
    grossCashUsd: number | null;
    debtUsd: number | null;
    unallocatedHqUsd: number;
    netCashUsd: number | null;
  };
  provenance: {
    marketed: ValueProvenance;
    pipeline: ValueProvenance;
    cash: ValueProvenance;
    debt: ValueProvenance;
    hq: ValueProvenance;
    shares: ValueProvenance;
  };
  suppressionReasons: string[];
};

/**
 * Per-share equity valuation bridge (Scenario Valuation, NOT a target price).
 * Formula: (Marketed PV + Risk-Adjusted Pipeline + Gross Unrestricted Cash - Total Debt - Unallocated HQ) / Diluted Shares.
 * Never coerces unknown debt, unavailable pipeline, or basic-only shares silently to 0 / diluted.
 */
export function computePerShareBridge(input: BridgeInput): BridgeResult {
  const suppressionReasons: string[] = [];

  // Round 3 Task 3 / Codex #1: Modeled valuations (Commercial DCF & Pipeline MCTS) are
  // strictly labeled `model_estimate`, never `verified` SEC disclosures.
  const marketedProv: ValueProvenance =
    input.marketedProvenance === "verified"
      ? "model_estimate"
      : (input.marketedProvenance ??
        (input.marketedPvUsd === 0 ? "not_applicable" : "model_estimate"));

  const cashProv: ValueProvenance =
    input.cashProvenance ??
    (input.netCashUsd === null || !Number.isFinite(input.netCashUsd)
      ? "unavailable"
      : input.netCashUsd === 0
        ? "verified_zero"
        : "verified");

  const debtProv: ValueProvenance =
    input.debtProvenance ??
    (input.debtUsd === null || input.debtUsd === undefined || !Number.isFinite(input.debtUsd)
      ? "unavailable"
      : input.debtUsd === 0
        ? "verified_zero"
        : "verified");

  const pipelineProv: ValueProvenance =
    input.pipelineProvenance === "verified"
      ? "model_estimate"
      : (input.pipelineProvenance ??
        (input.riskAdjustedPipelineUsd === null || !Number.isFinite(input.riskAdjustedPipelineUsd)
          ? "unavailable"
          : input.riskAdjustedPipelineUsd === 0
            ? "not_applicable"
            : "model_estimate"));

  const hqVal =
    input.unallocatedHqUsd !== null &&
    input.unallocatedHqUsd !== undefined &&
    Number.isFinite(input.unallocatedHqUsd)
      ? Math.max(0, input.unallocatedHqUsd)
      : 0;
  const hqProv: ValueProvenance = input.hqProvenance ?? "user_assumption";

  let sharesProv: ValueProvenance = "unavailable";
  if (
    input.dilutedShares === null ||
    input.dilutedShares === undefined ||
    !Number.isFinite(input.dilutedShares) ||
    input.dilutedShares <= 0
  ) {
    suppressionReasons.push("Share count missing or non-positive.");
    sharesProv = "unavailable";
  } else if (
    input.sharesKind === "CommonOutstanding" &&
    !input.allowBasicSharesAsProxy
  ) {
    suppressionReasons.push(
      "Only basic common shares outstanding (not diluted) are available; opt in explicitly to use as proxy.",
    );
    sharesProv = "unavailable";
  } else if (input.sharesKind === "CommonOutstanding" && input.allowBasicSharesAsProxy) {
    sharesProv = "user_assumption";
  } else {
    sharesProv = "verified";
  }

  if (input.currencyMismatch) {
    suppressionReasons.push("Currency mismatch between financials and share price.");
  }
  if (input.rightsUnverified) {
    suppressionReasons.push("Commercialization rights / royalty split unverified.");
  }
  if (cashProv === "unavailable" || input.netCashUsd === null || !Number.isFinite(input.netCashUsd)) {
    suppressionReasons.push("Cash balance unavailable for equity bridge.");
  }
  if (input.staleCash && !input.staleCashOverridden) {
    suppressionReasons.push("Cash filing is stale (>180d) without explicit override.");
  }
  if (debtProv === "unavailable" || input.debtUsd === null || input.debtUsd === undefined || !Number.isFinite(input.debtUsd)) {
    suppressionReasons.push("Total debt unknown (SEC unavailable) — enter an explicit assumption to compute equity value.");
  }
  if (pipelineProv === "unavailable") {
    suppressionReasons.push("Pipeline valuation unavailable — resolve data issue before computing full per-share value.");
  }

  const grossCash =
    input.netCashUsd !== null && Number.isFinite(input.netCashUsd)
      ? input.netCashUsd
      : null;
  const debtVal =
    debtProv !== "unavailable" &&
    input.debtUsd !== null &&
    input.debtUsd !== undefined &&
    Number.isFinite(input.debtUsd)
      ? Math.max(0, input.debtUsd)
      : null;
  const pipeVal =
    pipelineProv === "not_applicable"
      ? 0
      : input.riskAdjustedPipelineUsd !== null && Number.isFinite(input.riskAdjustedPipelineUsd)
        ? input.riskAdjustedPipelineUsd
        : null;

  const derivedNetCashUsd =
    grossCash !== null && debtVal !== null ? grossCash - debtVal : null;
  const staleCashWarning = Boolean(input.staleCash && input.staleCashOverridden);

  if (suppressionReasons.length > 0 || pipeVal === null || grossCash === null || debtVal === null) {
    return {
      status: "suppressed",
      label: "Scenario Valuation",
      valuationDate: input.valuationDate,
      equityValueUsd: null,
      perShareUsd: null,
      derivedNetCashUsd,
      staleCashWarning,
      components: {
        marketedPvUsd: input.marketedPvUsd,
        riskAdjustedPipelineUsd: pipeVal,
        grossCashUsd: grossCash,
        debtUsd: debtVal,
        unallocatedHqUsd: hqVal,
        netCashUsd: grossCash,
      },
      provenance: {
        marketed: marketedProv,
        pipeline: pipelineProv,
        cash: cashProv,
        debt: debtProv,
        hq: hqProv,
        shares: sharesProv,
      },
      suppressionReasons,
    };
  }

  const equityValueUsd = input.marketedPvUsd + pipeVal + grossCash - debtVal - hqVal;
  const perShareUsd = equityValueUsd / input.dilutedShares!;
  return {
    status: "ok",
    label: "Scenario Valuation",
    valuationDate: input.valuationDate,
    equityValueUsd,
    perShareUsd,
    derivedNetCashUsd,
    staleCashWarning,
    components: {
      marketedPvUsd: input.marketedPvUsd,
      riskAdjustedPipelineUsd: pipeVal,
      grossCashUsd: grossCash,
      debtUsd: debtVal,
      unallocatedHqUsd: hqVal,
      netCashUsd: grossCash,
    },
    provenance: {
      marketed: marketedProv,
      pipeline: pipelineProv,
      cash: cashProv,
      debt: debtProv,
      hq: hqProv,
      shares: sharesProv,
    },
    suppressionReasons: [],
  };
}

export function monthsBetweenIso(fromIso: string, toIso: string): number | null {
  const f = Date.parse(fromIso.slice(0, 10) + "T00:00:00Z");
  const t = Date.parse(toIso.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(f) || !Number.isFinite(t)) return null;
  return (t - f) / (30.4375 * 86_400_000);
}

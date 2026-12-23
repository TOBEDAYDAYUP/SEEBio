export type RunwayStatus =
  | "covered"
  | "tight"
  | "net_inflow"
  | "unknown"
  | "stale_cash"
  | "unavailable_cash";

export type CashRunwayInput = {
  cashUsd: number | null | undefined;
  shortTermInvUsd?: number | null;
  includeShortTermInv?: boolean;
  restrictedCashUsd?: number | null;
  completedFinancingUsd?: number | null;
  ocfLatestQUsd: number | null | undefined;
  ocf4QAvgUsd?: number | null;
  nextWindowStartMonths?: number | null;
  nextWindowEndMonths?: number | null;
  cashStale?: boolean;
};

export type CashRunwayResult = {
  status: RunwayStatus;
  effectiveLiquidityUsd: number | null;
  monthlyBurnLatestUsd: number | null;
  monthlyBurn4QAvgUsd: number | null;
  runwayMonthsLatest: number | null;
  runwayMonths4QAvg: number | null;
  headroomToStartMonths: number | null;
  headroomToEndMonths: number | null;
  note: string;
};

/**
 * Compute cash runway from quarterly operating cash flow (OCF).
 * - Net cash inflow (OCF >= 0) never produces negative runway months.
 * - Missing/unknown OCF never produces Infinity.
 * - Formula for negative quarterly OCF: Cash / (|OCF_Q| / 3).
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

  const latest = calcMonths(input.ocfLatestQUsd);
  const avg4 = calcMonths(input.ocf4QAvgUsd);

  if (input.cashStale) {
    return {
      status: "stale_cash",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: latest.burn,
      monthlyBurn4QAvgUsd: avg4.burn,
      runwayMonthsLatest: latest.months,
      runwayMonths4QAvg: avg4.months,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      note: "Cash filing is stale (>180d); default runway risk conclusion paused.",
    };
  }

  if (
    input.ocfLatestQUsd === null ||
    input.ocfLatestQUsd === undefined ||
    !Number.isFinite(input.ocfLatestQUsd)
  ) {
    return {
      status: "unknown",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: null,
      monthlyBurn4QAvgUsd: avg4.burn,
      runwayMonthsLatest: null,
      runwayMonths4QAvg: avg4.months,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      note: "Quarterly operating cash flow unavailable — runway unknown (never assumed infinite).",
    };
  }

  if (input.ocfLatestQUsd >= 0) {
    return {
      status: "net_inflow",
      effectiveLiquidityUsd,
      monthlyBurnLatestUsd: 0,
      monthlyBurn4QAvgUsd: avg4.burn,
      runwayMonthsLatest: null,
      runwayMonths4QAvg: avg4.months,
      headroomToStartMonths: null,
      headroomToEndMonths: null,
      note: "Net operating cash inflow in latest quarter (cash-generating; runway N/A).",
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
    note: isTight
      ? "Runway leaves narrow or negative headroom before next catalyst window."
      : "Estimated runway covers the next upcoming catalyst window.",
  };
}

export type FinancingInstrument = "equity_follow_on" | "atm" | "convertible";

export type FinancingInput = {
  existingShares: number;
  sharePrice: number;
  raiseAmountUsd: number;
  discountPct?: number;
  feePct?: number;
  instrument: FinancingInstrument;
  delayMonths?: number;
  costIncreasePct?: number;
  shelfCapacityUsd?: number | null;
  shelfAvailableUsd?: number | null;
};

export type FinancingResult = {
  valid: boolean;
  offerPrice: number | null;
  newShares: number;
  postShares: number;
  dilutionPct: number;
  ownershipChangePct: number;
  netCashProceedsUsd: number;
  feesUsd: number;
  debtAddedUsd: number;
  shelfRemainingUsd: number | null;
  shelfWarning: string | null;
  note: string;
};

/**
 * Pure financing & dilution scenario calculator.
 * Example: 100M shares + $80M @ $4, 0% discount, 0% fees
 * => +20M shares (+20%), ownership change -16.67%, net cash +$80M.
 */
export function computeFinancingDilution(
  input: FinancingInput,
): FinancingResult {
  const existing = Math.max(0, input.existingShares);
  const price = Math.max(0, input.sharePrice);
  const raise = Math.max(0, input.raiseAmountUsd);
  const discount = Math.max(0, Math.min(95, input.discountPct ?? 0)) / 100;
  const feeRate = Math.max(0, Math.min(50, input.feePct ?? 0)) / 100;

  if (existing <= 0 || price <= 0) {
    return {
      valid: false,
      offerPrice: null,
      newShares: 0,
      postShares: existing,
      dilutionPct: 0,
      ownershipChangePct: 0,
      netCashProceedsUsd: 0,
      feesUsd: 0,
      debtAddedUsd: 0,
      shelfRemainingUsd: input.shelfAvailableUsd ?? null,
      shelfWarning: null,
      note: "Existing diluted shares and reference share price are required.",
    };
  }

  const feesUsd = raise * feeRate;
  const netCashProceedsUsd = Math.max(0, raise - feesUsd);
  let offerPrice = price * (1 - discount);
  let newShares = 0;
  let debtAddedUsd = 0;

  if (input.instrument === "convertible") {
    // Convertible note adds debt immediately; shares shown are potential conversion shares at premium.
    const conversionPremium = discount > 0 ? discount : 0;
    offerPrice = price * (1 + conversionPremium);
    newShares = offerPrice > 0 ? raise / offerPrice : 0;
    debtAddedUsd = raise;
  } else {
    newShares = offerPrice > 0 ? raise / offerPrice : 0;
  }

  const postShares = existing + newShares;
  const dilutionPct = (newShares / existing) * 100;
  const ownershipChangePct = (existing / postShares - 1) * 100;

  const shelfAvail =
    input.shelfAvailableUsd !== null && input.shelfAvailableUsd !== undefined
      ? Math.max(0, input.shelfAvailableUsd)
      : null;
  const shelfRemainingUsd = shelfAvail !== null ? shelfAvail - raise : null;
  const shelfWarning =
    shelfAvail !== null && raise > shelfAvail
      ? `Planned raise exceeds available shelf capacity by ${((raise - shelfAvail) / 1e6).toFixed(1)}M USD.`
      : null;

  return {
    valid: true,
    offerPrice,
    newShares,
    postShares,
    dilutionPct,
    ownershipChangePct,
    netCashProceedsUsd,
    feesUsd,
    debtAddedUsd,
    shelfRemainingUsd,
    shelfWarning,
    note:
      input.instrument === "convertible"
        ? "Convertible note increases debt immediately; share count reflects potential full conversion."
        : input.instrument === "atm"
          ? "ATM offering issues equity incrementally at market less sales discount and fees."
          : "Follow-on equity issuance reflects immediate share dilution and net proceeds after fees.",
  };
}

export type BridgeInput = {
  valuationDate: string;
  marketedPvUsd: number;
  riskAdjustedPipelineUsd: number | null;
  netCashUsd: number | null;
  debtUsd?: number | null;
  unallocatedHqUsd?: number | null;
  dilutedShares: number | null | undefined;
  currencyMismatch?: boolean;
  rightsUnverified?: boolean;
};

export type BridgeResult = {
  status: "ok" | "suppressed";
  label: "Scenario Valuation";
  valuationDate: string;
  equityValueUsd: number | null;
  perShareUsd: number | null;
  components: {
    marketedPvUsd: number;
    riskAdjustedPipelineUsd: number;
    netCashUsd: number;
    debtUsd: number;
    unallocatedHqUsd: number;
  };
  suppressionReasons: string[];
};

/**
 * Per-share equity valuation bridge (Scenario Valuation, NOT a target price).
 * Formula: (Marketed PV + Risk-Adjusted Pipeline + Net Cash - Debt - Unallocated HQ) / Diluted Shares.
 * Example: ($800M + $400M + $200M - $150M - $100M) / 100M = $11.50/share.
 */
export function computePerShareBridge(input: BridgeInput): BridgeResult {
  const suppressionReasons: string[] = [];
  if (
    input.dilutedShares === null ||
    input.dilutedShares === undefined ||
    !Number.isFinite(input.dilutedShares) ||
    input.dilutedShares <= 0
  ) {
    suppressionReasons.push("Diluted share count missing or non-positive.");
  }
  if (input.currencyMismatch) {
    suppressionReasons.push("Currency mismatch between financials and share price.");
  }
  if (input.rightsUnverified) {
    suppressionReasons.push("Commercialization rights / royalty split unverified.");
  }
  if (input.netCashUsd === null || !Number.isFinite(input.netCashUsd)) {
    suppressionReasons.push("Cash balance unavailable for net-cash bridge.");
  }

  const pipeline =
    input.riskAdjustedPipelineUsd !== null &&
    Number.isFinite(input.riskAdjustedPipelineUsd)
      ? input.riskAdjustedPipelineUsd
      : 0;
  const netCash =
    input.netCashUsd !== null && Number.isFinite(input.netCashUsd)
      ? input.netCashUsd
      : 0;
  const debt =
    input.debtUsd !== null &&
    input.debtUsd !== undefined &&
    Number.isFinite(input.debtUsd)
      ? Math.max(0, input.debtUsd)
      : 0;
  const hq =
    input.unallocatedHqUsd !== null &&
    input.unallocatedHqUsd !== undefined &&
    Number.isFinite(input.unallocatedHqUsd)
      ? Math.max(0, input.unallocatedHqUsd)
      : 0;

  if (suppressionReasons.length > 0) {
    return {
      status: "suppressed",
      label: "Scenario Valuation",
      valuationDate: input.valuationDate,
      equityValueUsd: null,
      perShareUsd: null,
      components: {
        marketedPvUsd: input.marketedPvUsd,
        riskAdjustedPipelineUsd: pipeline,
        netCashUsd: netCash,
        debtUsd: debt,
        unallocatedHqUsd: hq,
      },
      suppressionReasons,
    };
  }

  const equityValueUsd = input.marketedPvUsd + pipeline + netCash - debt - hq;
  const perShareUsd = equityValueUsd / input.dilutedShares!;
  return {
    status: "ok",
    label: "Scenario Valuation",
    valuationDate: input.valuationDate,
    equityValueUsd,
    perShareUsd,
    components: {
      marketedPvUsd: input.marketedPvUsd,
      riskAdjustedPipelineUsd: pipeline,
      netCashUsd: netCash,
      debtUsd: debt,
      unallocatedHqUsd: hq,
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

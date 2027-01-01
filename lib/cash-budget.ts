export type BurnRateMode =
  | "latest_quarter"
  | "trailing_4q_avg"
  | "conservative_max_burn"
  | "user_defined";

export type BudgetScenarioName = "base" | "bear" | "bull" | "custom";

export type CashBudgetInput = {
  asOf: string;
  availableLiquidityUsd: number | null;
  cashBasisUncertain?: boolean;
  cashStale?: boolean;
  ocfLatestQUsd: number | null;
  ocf4qAvgUsd?: number | null;
  ocfIsStale?: boolean;
  ocfMethod?: string | null;
  burnMode?: BurnRateMode;
  userQuarterlyOcfUsd?: number | null;
  minCashFloorUsd?: number;
  debtServiceByQuarterUsd?: number[];
  plannedFinancingByQuarterUsd?: number[];
  /** Informational only — NEVER added to available liquidity or cash schedule. */
  unusedAtmCapacityUsd?: number | null;
  unusedShelfCapacityUsd?: number | null;
  quarters?: number;
  burnMultiplier?: number;
};

export type BudgetQuarterRow = {
  quarterIndex: number;
  quarterLabel: string;
  endDateIso: string;
  openingCashUsd: number;
  operatingCashFlowUsd: number;
  debtServiceUsd: number;
  plannedFinancingUsd: number;
  closingCashUsd: number;
  belowFloor: boolean;
  exhausted: boolean;
};

export type CashBudgetResult = {
  scenario: BudgetScenarioName;
  status:
    | "ok"
    | "insufficient_data"
    | "stale_cash"
    | "stale_ocf"
    | "uncertain_cash_basis";
  burnModeUsed: BurnRateMode;
  baselineQuarterlyOcfUsd: number | null;
  effectiveQuarterlyOcfUsd: number | null;
  minCashFloorUsd: number;
  startingLiquidityUsd: number | null;
  unusedAtmExcludedUsd: number;
  unusedShelfExcludedUsd: number;
  exhaustionQuarterIndex: number | null;
  exhaustionDateIso: string | null;
  firstBelowFloorQuarterIndex: number | null;
  schedule: BudgetQuarterRow[];
  disclosure: string;
};

export type CatalystInput = {
  id: string;
  title: string;
  date: string;
  kind: string;
};

export type CatalystCoverageVerdict =
  | "Funded Through Next Catalyst"
  | "Limited Cash Buffer"
  | "Financing Likely Required"
  | "Insufficient Disclosed Data"
  | "Positive Operating Cash Flow";

export type CatalystCoverageRow = {
  catalystId: string;
  title: string;
  kind: string;
  date: string;
  daysUntilCatalyst: number | null;
  monthsUntilCatalyst: number | null;
  expectedCashAtCatalystUsd: number | null;
  minRequiredCashUsd: number;
  fundingGapUsd: number | null;
  fundingCoverageRatio: number | null;
  runwayBufferMonths: number | null;
  financingRequiredBeforeCatalyst: boolean | null;
  verdict: CatalystCoverageVerdict;
};

export type SensitivityCell = {
  delayMonths: number;
  burnIncreasePct: number;
  effectiveCatalystMonths: number | null;
  runwayMonths: number | null;
  fundingGapUsd: number | null;
  verdict: CatalystCoverageVerdict;
};

function addMonthsIso(iso: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.slice(0, 10));
  if (!m) return iso;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const total = year * 12 + monthIdx + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const maxDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = Math.min(day, maxDay);
  return `${ny}-${String(nm + 1).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}

function diffDaysIso(fromIso: string, toIso: string): number | null {
  const a = Date.parse(fromIso.slice(0, 10) + "T00:00:00Z");
  const b = Date.parse(toIso.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

function isProxyOcfMethod(method?: string | null): boolean {
  return method === "annual_div4" || method === "annual_div4_proxy";
}

function resolveQuarterlyOcf(input: CashBudgetInput): number | null {
  const mode = input.burnMode ?? "latest_quarter";
  if (mode === "user_defined") {
    return typeof input.userQuarterlyOcfUsd === "number" &&
      Number.isFinite(input.userQuarterlyOcfUsd)
      ? input.userQuarterlyOcfUsd
      : null;
  }
  if (input.ocfIsStale || input.ocfMethod === "stale_standalone_ocf") return null;
  if (isProxyOcfMethod(input.ocfMethod)) return null;

  const latest =
    typeof input.ocfLatestQUsd === "number" && Number.isFinite(input.ocfLatestQUsd)
      ? input.ocfLatestQUsd
      : null;
  const avg4 =
    typeof input.ocf4qAvgUsd === "number" && Number.isFinite(input.ocf4qAvgUsd)
      ? input.ocf4qAvgUsd
      : null;

  if (mode === "trailing_4q_avg") return avg4 ?? latest;
  if (mode === "conservative_max_burn") {
    if (latest !== null && avg4 !== null) return Math.min(latest, avg4);
    return latest ?? avg4;
  }
  return latest;
}

export function buildForwardCashBudget(
  input: CashBudgetInput,
  scenario: BudgetScenarioName = "base",
): CashBudgetResult {
  const quarters = Math.max(1, Math.min(20, Math.floor(input.quarters ?? 12)));
  const minFloor = Math.max(0, Number(input.minCashFloorUsd ?? 0) || 0);
  const burnMode = input.burnMode ?? "latest_quarter";
  const unusedAtm = Math.max(0, Number(input.unusedAtmCapacityUsd ?? 0) || 0);
  const unusedShelf = Math.max(0, Number(input.unusedShelfCapacityUsd ?? 0) || 0);

  const baseEmpty = (
    status: CashBudgetResult["status"],
    disclosure: string,
  ): CashBudgetResult => ({
    scenario,
    status,
    burnModeUsed: burnMode,
    baselineQuarterlyOcfUsd: null,
    effectiveQuarterlyOcfUsd: null,
    minCashFloorUsd: minFloor,
    startingLiquidityUsd:
      typeof input.availableLiquidityUsd === "number" &&
      Number.isFinite(input.availableLiquidityUsd)
        ? input.availableLiquidityUsd
        : null,
    unusedAtmExcludedUsd: unusedAtm,
    unusedShelfExcludedUsd: unusedShelf,
    exhaustionQuarterIndex: null,
    exhaustionDateIso: null,
    firstBelowFloorQuarterIndex: null,
    schedule: [],
    disclosure,
  });

  if (input.cashBasisUncertain) {
    return baseEmpty(
      "uncertain_cash_basis",
      "Cash budget paused because restricted vs unrestricted cash basis is uncertain.",
    );
  }
  if (
    input.availableLiquidityUsd === null ||
    !Number.isFinite(input.availableLiquidityUsd) ||
    input.availableLiquidityUsd < 0
  ) {
    return baseEmpty(
      "insufficient_data",
      "Available unrestricted liquidity is unavailable; unused ATM/shelf capacity is never treated as cash on hand.",
    );
  }
  if (input.cashStale) {
    return baseEmpty(
      "stale_cash",
      "Cash filing is older than 180 days; forward cash budget paused rather than projecting stale cash.",
    );
  }

  const baseOcf = resolveQuarterlyOcf(input);
  if (baseOcf === null) {
    return baseEmpty(
      input.ocfIsStale ? "stale_ocf" : "insufficient_data",
      input.ocfIsStale
        ? "Latest SEC operating cash flow quarter is older than 180 days; excluded from verified burn."
        : isProxyOcfMethod(input.ocfMethod)
          ? "Only annual OCF / 4 proxy is available; excluded from verified quarterly cash budget."
          : "Verified standalone quarterly OCF is unavailable.",
    );
  }

  // Scenario multipliers apply strictly to cash burn when OCF is negative (and symmetrically
  // scale net inflow conservatively in bear / favorably in bull only when explicitly requested).
  const defaultMult =
    scenario === "bear" ? 1.2 : scenario === "bull" ? 0.9 : 1.0;
  const mult =
    typeof input.burnMultiplier === "number" && Number.isFinite(input.burnMultiplier)
      ? Math.max(0, input.burnMultiplier)
      : defaultMult;

  const effectiveOcf =
    baseOcf < 0
      ? baseOcf * mult
      : scenario === "bear"
        ? baseOcf * 0.9
        : scenario === "bull"
          ? baseOcf * 1.1
          : baseOcf;

  const schedule: BudgetQuarterRow[] = [];
  let cash = input.availableLiquidityUsd;
  let exhaustionQuarterIndex: number | null = null;
  let exhaustionDateIso: string | null = null;
  let firstBelowFloorQuarterIndex: number | null = null;

  for (let q = 1; q <= quarters; q++) {
    const opening = cash;
    const debtSvc = Math.max(0, Number(input.debtServiceByQuarterUsd?.[q - 1] ?? 0) || 0);
    const finIn = Math.max(
      0,
      Number(input.plannedFinancingByQuarterUsd?.[q - 1] ?? 0) || 0,
    );
    const closing = opening + effectiveOcf - debtSvc + finIn;
    const endDateIso = addMonthsIso(input.asOf, q * 3);
    const belowFloor = closing < minFloor;
    const exhausted = closing <= 0;

    if (firstBelowFloorQuarterIndex === null && belowFloor) {
      firstBelowFloorQuarterIndex = q;
    }
    if (exhaustionQuarterIndex === null && exhausted) {
      exhaustionQuarterIndex = q;
      exhaustionDateIso = endDateIso;
    }

    schedule.push({
      quarterIndex: q,
      quarterLabel: `Q+${q}`,
      endDateIso,
      openingCashUsd: opening,
      operatingCashFlowUsd: effectiveOcf,
      debtServiceUsd: debtSvc,
      plannedFinancingUsd: finIn,
      closingCashUsd: closing,
      belowFloor,
      exhausted,
    });
    cash = closing;
  }

  return {
    scenario,
    status: "ok",
    burnModeUsed: burnMode,
    baselineQuarterlyOcfUsd: baseOcf,
    effectiveQuarterlyOcfUsd: effectiveOcf,
    minCashFloorUsd: minFloor,
    startingLiquidityUsd: input.availableLiquidityUsd,
    unusedAtmExcludedUsd: unusedAtm,
    unusedShelfExcludedUsd: unusedShelf,
    exhaustionQuarterIndex,
    exhaustionDateIso,
    firstBelowFloorQuarterIndex,
    schedule,
    disclosure:
      "Unused ATM/shelf capacity and unconfirmed milestones are excluded from starting liquidity and operating inflows.",
  };
}

function classifyVerdict(
  expectedCash: number | null,
  minFloor: number,
  runwayBufferMonths: number | null,
  quarterlyOcf: number | null,
): CatalystCoverageVerdict {
  if (expectedCash === null || quarterlyOcf === null) {
    return "Insufficient Disclosed Data";
  }
  if (quarterlyOcf >= 0 && expectedCash >= minFloor) {
    return "Positive Operating Cash Flow";
  }
  if (expectedCash < minFloor) {
    return "Financing Likely Required";
  }
  if (runwayBufferMonths !== null && runwayBufferMonths < 6) {
    return "Limited Cash Buffer";
  }
  return "Funded Through Next Catalyst";
}

export function evaluateCatalystFundingCoverage(
  budget: CashBudgetResult,
  catalysts: CatalystInput[],
  asOf: string,
  extraDelayMonths = 0,
): CatalystCoverageRow[] {
  return catalysts.map((cat) => {
    const rawDays = diffDaysIso(asOf, cat.date);
    const days = rawDays !== null ? rawDays + Math.round(extraDelayMonths * 30.4375) : null;
    const months = days !== null ? days / 30.4375 : null;
    const qOcf = budget.effectiveQuarterlyOcfUsd;
    const startCash = budget.startingLiquidityUsd;

    if (budget.status !== "ok" || qOcf === null || startCash === null || months === null || months < 0) {
      return {
        catalystId: cat.id,
        title: cat.title,
        kind: cat.kind,
        date: cat.date,
        daysUntilCatalyst: days,
        monthsUntilCatalyst: months !== null ? Number(months.toFixed(2)) : null,
        expectedCashAtCatalystUsd: null,
        minRequiredCashUsd: budget.minCashFloorUsd,
        fundingGapUsd: null,
        fundingCoverageRatio: null,
        runwayBufferMonths: null,
        financingRequiredBeforeCatalyst: null,
        verdict: "Insufficient Disclosed Data",
      };
    }

    const monthlyOcf = qOcf / 3;
    const quartersElapsed = Math.floor(months / 3);
    const debtThrough = budget.schedule
      .slice(0, quartersElapsed)
      .reduce((sum, r) => sum + r.debtServiceUsd, 0);
    const finThrough = budget.schedule
      .slice(0, quartersElapsed)
      .reduce((sum, r) => sum + r.plannedFinancingUsd, 0);
    const expectedCash = startCash + monthlyOcf * months - debtThrough + finThrough;
    const gap = Math.max(0, budget.minCashFloorUsd - expectedCash);
    const monthlyBurn = monthlyOcf < 0 ? -monthlyOcf : 0;
    const cashNeededToCatalyst = monthlyBurn * months + debtThrough + budget.minCashFloorUsd;
    const ratio = cashNeededToCatalyst > 0 ? (startCash + finThrough) / cashNeededToCatalyst : null;
    const bufferMonths =
      monthlyBurn > 0 ? (expectedCash - budget.minCashFloorUsd) / monthlyBurn : null;

    return {
      catalystId: cat.id,
      title: cat.title,
      kind: cat.kind,
      date: cat.date,
      daysUntilCatalyst: days,
      monthsUntilCatalyst: Number(months.toFixed(2)),
      expectedCashAtCatalystUsd: expectedCash,
      minRequiredCashUsd: budget.minCashFloorUsd,
      fundingGapUsd: gap,
      fundingCoverageRatio: ratio !== null ? Number(ratio.toFixed(3)) : null,
      runwayBufferMonths: bufferMonths !== null ? Number(bufferMonths.toFixed(2)) : null,
      financingRequiredBeforeCatalyst: gap > 0,
      verdict: classifyVerdict(expectedCash, budget.minCashFloorUsd, bufferMonths, qOcf),
    };
  });
}

export function buildFundingSensitivityMatrix(
  input: CashBudgetInput,
  catalystMonths: number | null,
  delaysMonths: number[] = [0, 3, 6, 12],
  burnIncreasesPct: number[] = [0, 10, 20, 50],
): SensitivityCell[] {
  const baseBudget = buildForwardCashBudget(input, "base");
  const cells: SensitivityCell[] = [];
  for (const delay of delaysMonths) {
    for (const bump of burnIncreasesPct) {
      if (
        baseBudget.status !== "ok" ||
        baseBudget.startingLiquidityUsd === null ||
        baseBudget.baselineQuarterlyOcfUsd === null ||
        catalystMonths === null
      ) {
        cells.push({
          delayMonths: delay,
          burnIncreasePct: bump,
          effectiveCatalystMonths: catalystMonths !== null ? catalystMonths + delay : null,
          runwayMonths: null,
          fundingGapUsd: null,
          verdict: "Insufficient Disclosed Data",
        });
        continue;
      }
      const qOcf =
        baseBudget.baselineQuarterlyOcfUsd < 0
          ? baseBudget.baselineQuarterlyOcfUsd * (1 + bump / 100)
          : baseBudget.baselineQuarterlyOcfUsd;
      const mOcf = qOcf / 3;
      const effMonths = catalystMonths + delay;
      const expectedCash = baseBudget.startingLiquidityUsd + mOcf * effMonths;
      const floor = baseBudget.minCashFloorUsd;
      const gap = Math.max(0, floor - expectedCash);
      const runwayMonths = mOcf < 0 ? baseBudget.startingLiquidityUsd / -mOcf : null;
      const buffer = mOcf < 0 ? (expectedCash - floor) / -mOcf : null;
      cells.push({
        delayMonths: delay,
        burnIncreasePct: bump,
        effectiveCatalystMonths: Number(effMonths.toFixed(1)),
        runwayMonths: runwayMonths !== null ? Number(runwayMonths.toFixed(1)) : null,
        fundingGapUsd: gap,
        verdict: classifyVerdict(expectedCash, floor, buffer, qOcf),
      });
    }
  }
  return cells;
}

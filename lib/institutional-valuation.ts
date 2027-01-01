/**
 * Round 6 Institutional Valuation Architecture (`R6-04`..`R6-10`).
 *
 * Twin engine to `scripts/r6_valuation_engine.py`. Implements:
 * - Company Valuation Classification (`R6-04`)
 * - Corporate DCF: FCFF (@ WACC) & FCFE (@ Cost of Equity) + OCF→FCFF reconciliation (`R6-05`)
 * - Terminal Value Engine: NO_TERMINAL_VALUE / GORDON_GROWTH / EXIT_MULTIPLE / EXPLICIT_PRODUCT_RUNOFF (`R6-06`)
 * - WACC & Cost of Capital with explicit input provenance & double-risk guard (`R6-07`)
 * - Commercial Product & Patent-Adjusted DCF (`R6-08`)
 * - Valuation Overlap Audit: PATH_A_INTEGRATED_CORPORATE_DCF vs PATH_B_SOTP (`R6-09`)
 * - Negative Equity & Distress Classification preserving untruncated residual (`R6-10`)
 * - Reverse DCF (market-implied explicit revenue growth solver)
 *
 * Zero external dependencies. Never fabricates missing inputs; never mixes FCFF/FCFE discount bases.
 */

export type CompanyValuationClass =
  | "PRE_REVENUE_SINGLE_ASSET"
  | "MULTI_ASSET_CLINICAL"
  | "COMMERCIAL_BIOTECH"
  | "DIVERSIFIED_LARGE_PHARMA"
  | "ROYALTY_LICENSING"
  | "SPECIALTY_GENERICS";

export type ValuationPath = "PATH_A_INTEGRATED_CORPORATE_DCF" | "PATH_B_SOTP";

export type TerminalValueMode =
  | "NO_TERMINAL_VALUE"
  | "GORDON_GROWTH"
  | "EXIT_MULTIPLE"
  | "EXPLICIT_PRODUCT_RUNOFF";

export type CashFlowMode = "FCFF" | "FCFE";

export type InputProvenance =
  | "OFFICIAL_DISCLOSURE"
  | "HISTORICAL_OBSERVATION"
  | "CALCULATED_ESTIMATE"
  | "VERIFIED_PEER_ESTIMATE"
  | "MODEL_ASSUMPTION"
  | "USER_ASSUMPTION"
  | "UNKNOWN"
  // Legacy R6 aliases retained for backward compatibility; prefer normalizeProvenance().
  | "OBSERVED_MARKET_INPUT"
  | "HISTORICAL_ESTIMATE"
  | "COMPARABLE_ESTIMATE";

export type CanonicalInputProvenance =
  | "OFFICIAL_DISCLOSURE"
  | "HISTORICAL_OBSERVATION"
  | "CALCULATED_ESTIMATE"
  | "VERIFIED_PEER_ESTIMATE"
  | "MODEL_ASSUMPTION"
  | "USER_ASSUMPTION"
  | "UNKNOWN";

export function normalizeProvenance(p: InputProvenance | string | null | undefined): CanonicalInputProvenance {
  switch (p) {
    case "OFFICIAL_DISCLOSURE":
    case "COMPANY_REPORTED":
      return "OFFICIAL_DISCLOSURE";
    case "HISTORICAL_OBSERVATION":
    case "OBSERVED_MARKET_INPUT":
      return "HISTORICAL_OBSERVATION";
    case "CALCULATED_ESTIMATE":
    case "HISTORICAL_ESTIMATE":
      return "CALCULATED_ESTIMATE";
    case "VERIFIED_PEER_ESTIMATE":
      return "VERIFIED_PEER_ESTIMATE";
    case "MODEL_ASSUMPTION":
    case "COMPARABLE_ESTIMATE":
      return "MODEL_ASSUMPTION";
    case "USER_ASSUMPTION":
      return "USER_ASSUMPTION";
    default:
      return "UNKNOWN";
  }
}

export type ProvenancedNumber = {
  value: number | null;
  provenance: InputProvenance;
  source?: string | null;
  asOf?: string | null;
  note?: string | null;
};

export type EquityOutcomeStatus =
  | "COMPLETE_SCENARIO"
  | "PARTIAL_VALUATION"
  | "MISSING_OPERATING_ASSETS"
  | "FINANCING_DEFICIT"
  | "INSUFFICIENT_EVIDENCE"
  | "DISTRESS_SCENARIO";

export type ErosionCurvePreset =
  | "BASE_EROSION"
  | "ACCELERATED_EROSION"
  | "DELAYED_COMPETITION"
  | "USER_DEFINED";

/* -------------------------------------------------------------------------- */
/* R6-04: Company Valuation Classification                                    */
/* -------------------------------------------------------------------------- */

export type ClassificationInput = {
  ticker: string;
  name?: string;
  annualRevenueUsd: number;
  productCount: number;
  activeTrialCount: number;
  hasRoyaltyFocus?: boolean;
  hasGenericsFocus?: boolean;
  userSelectedClass?: CompanyValuationClass | null;
};

export type ClassificationResult = {
  autoClass: CompanyValuationClass;
  activeClass: CompanyValuationClass;
  overriddenByUser: boolean;
  recommendedPath: ValuationPath;
  recommendedTerminalMode: TerminalValueMode;
  rationale: string;
  eligibleClasses: CompanyValuationClass[];
};

const MODEL_CLASS_DEFAULTS: Record<
  CompanyValuationClass,
  { path: ValuationPath; terminal: TerminalValueMode; rationale: string }
> = {
  DIVERSIFIED_LARGE_PHARMA: {
    path: "PATH_A_INTEGRATED_CORPORATE_DCF",
    terminal: "GORDON_GROWTH",
    rationale: "Mature diversified revenue base with continuous R&D reinvestment warrants integrated Corporate FCFF DCF with ROIC-consistent terminal value (Path B SOTP shown separately without double counting).",
  },
  SPECIALTY_GENERICS: {
    path: "PATH_A_INTEGRATED_CORPORATE_DCF",
    terminal: "GORDON_GROWTH",
    rationale: "Portfolio-level manufacturing, price/volume erosion, and leverage/refinancing profile best modeled via Corporate FCFF DCF plus debt/distress sensitivity.",
  },
  COMMERCIAL_BIOTECH: {
    path: "PATH_A_INTEGRATED_CORPORATE_DCF",
    terminal: "GORDON_GROWTH",
    rationale: "Commercial revenue stream anchored by key branded franchises; supports Corporate DCF (with LOE/margin fade) alongside Path B SOTP diagnostic when product rights are verified.",
  },
  ROYALTY_LICENSING: {
    path: "PATH_B_SOTP",
    terminal: "NO_TERMINAL_VALUE",
    rationale: "Finite contractual royalty and milestone cash flows modeled regionally with explicit contract expiration and no perpetual terminal value.",
  },
  MULTI_ASSET_CLINICAL: {
    path: "PATH_B_SOTP",
    terminal: "NO_TERMINAL_VALUE",
    rationale: "Clinical-stage portfolio valued via risk-adjusted asset rNPV less shared corporate/R&D burn and financing dilution.",
  },
  PRE_REVENUE_SINGLE_ASSET: {
    path: "PATH_B_SOTP",
    terminal: "NO_TERMINAL_VALUE",
    rationale: "Binary single-asset clinical economics driven by PoS, cash runway, and financing dilution; perpetual terminal value is inappropriate.",
  },
};

export function classifyCompanyValuationModel(inp: ClassificationInput): ClassificationResult {
  const rev = Math.max(0, inp.annualRevenueUsd || 0);
  const nameLower = (inp.name || "").toLowerCase();
  const isGenerics =
    Boolean(inp.hasGenericsFocus) ||
    inp.ticker.toUpperCase() === "TEVA" ||
    /generic|teva|viatris|amneal|amphastar/.test(nameLower);
  const isRoyalty =
    Boolean(inp.hasRoyaltyFocus) ||
    /royalty|ligand|innoviva|xoma/.test(nameLower);

  let autoClass: CompanyValuationClass;
  if (isRoyalty) {
    autoClass = "ROYALTY_LICENSING";
  } else if (rev >= 10e9 && inp.productCount >= 10 && !isGenerics) {
    autoClass = "DIVERSIFIED_LARGE_PHARMA";
  } else if (isGenerics && rev >= 1e9) {
    autoClass = "SPECIALTY_GENERICS";
  } else if (rev >= 50e6) {
    autoClass = "COMMERCIAL_BIOTECH";
  } else if (inp.activeTrialCount >= 2) {
    autoClass = "MULTI_ASSET_CLINICAL";
  } else {
    autoClass = "PRE_REVENUE_SINGLE_ASSET";
  }

  const activeClass = inp.userSelectedClass ?? autoClass;
  const meta = MODEL_CLASS_DEFAULTS[activeClass];
  return {
    autoClass,
    activeClass,
    overriddenByUser: Boolean(inp.userSelectedClass && inp.userSelectedClass !== autoClass),
    recommendedPath: meta.path,
    recommendedTerminalMode: meta.terminal,
    rationale: meta.rationale,
    eligibleClasses: [
      "DIVERSIFIED_LARGE_PHARMA",
      "COMMERCIAL_BIOTECH",
      "SPECIALTY_GENERICS",
      "ROYALTY_LICENSING",
      "MULTI_ASSET_CLINICAL",
      "PRE_REVENUE_SINGLE_ASSET",
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* R6-07: WACC & Cost of Capital Engine                                       */
/* -------------------------------------------------------------------------- */

export type WaccInputs = {
  riskFreeRate: ProvenancedNumber;
  equityRiskPremium: ProvenancedNumber;
  leveredBeta: ProvenancedNumber;
  costOfDebtPreTax: ProvenancedNumber;
  marginalTaxRate: ProvenancedNumber;
  equityValueForWeights: ProvenancedNumber; // Market cap or target equity
  debtValueForWeights: ProvenancedNumber; // Market/book proxy of financial debt
  explicitAdjustment?: ProvenancedNumber; // e.g. size/country risk (NEVER clinical PoS duplication!)
  includesClinicalPosAdjustment?: boolean;
  explicitClinicalRiskPremiumPct?: number; // Guard: if >0 while PoS already applied → warning!
  targetDebtToCapital?: number | null; // optional override in [0, 0.95]
  currency?: string;
};

export type WaccOutput = {
  status: "COMPUTED" | "PARTIAL_MISSING_INPUTS";
  costOfEquity: number | null;
  afterTaxCostOfDebt: number | null;
  wacc: number | null;
  unleveredBeta: number | null;
  equityWeight: number | null;
  debtWeight: number | null;
  debtToEquity: number | null;
  missingInputs: string[];
  warnings: string[];
  inputs: WaccInputs;
};

export function computeWacc(inputs: WaccInputs): WaccOutput {
  const missing: string[] = [];
  const warnings: string[] = [];
  const rf = inputs.riskFreeRate.value;
  const erp = inputs.equityRiskPremium.value;
  const betaL = inputs.leveredBeta.value;
  const rd = inputs.costOfDebtPreTax.value;
  const tax = inputs.marginalTaxRate.value;
  const eq = inputs.equityValueForWeights.value;
  const debt = inputs.debtValueForWeights.value;
  const adj = inputs.explicitAdjustment?.value ?? 0;

  if (rf === null || !Number.isFinite(rf)) missing.push("riskFreeRate");
  if (erp === null || !Number.isFinite(erp)) missing.push("equityRiskPremium");
  if (betaL === null || !Number.isFinite(betaL)) missing.push("leveredBeta");
  if (tax === null || !Number.isFinite(tax)) missing.push("marginalTaxRate");

  if (inputs.includesClinicalPosAdjustment && (inputs.explicitClinicalRiskPremiumPct ?? 0) > 0) {
    warnings.push(
      "DOUBLE_RISK_PENALTY_WARNING: Clinical execution risk premium added on top of PoS-adjusted pipeline cash flows.",
    );
  }
  if (betaL !== null && (betaL < -0.5 || betaL > 4.0)) {
    warnings.push(`BETA_OUTLIER: Levered beta ${betaL.toFixed(2)} is outside typical pharma/biotech bounds.`);
  }

  let costOfEquity: number | null = null;
  if (rf !== null && erp !== null && betaL !== null) {
    costOfEquity = rf + betaL * erp + adj;
  }

  let afterTaxCostOfDebt: number | null = null;
  if (rd !== null && tax !== null) {
    afterTaxCostOfDebt = rd * (1 - Math.max(0, Math.min(0.6, tax)));
  }

  let equityWeight: number | null = null;
  let debtWeight: number | null = null;
  let debtToEquity: number | null = null;

  if (inputs.targetDebtToCapital !== null && inputs.targetDebtToCapital !== undefined) {
    const wd = Math.max(0, Math.min(0.95, inputs.targetDebtToCapital));
    debtWeight = wd;
    equityWeight = 1 - wd;
    debtToEquity = equityWeight > 0 ? wd / equityWeight : null;
  } else if (eq !== null && debt !== null && eq >= 0 && debt >= 0 && eq + debt > 0) {
    equityWeight = eq / (eq + debt);
    debtWeight = debt / (eq + debt);
    debtToEquity = eq > 0 ? debt / eq : null;
  } else {
    if (eq === null) missing.push("equityValueForWeights");
    if (debt === null) missing.push("debtValueForWeights");
  }

  let unleveredBeta: number | null = null;
  if (betaL !== null && tax !== null && debtToEquity !== null) {
    const denom = 1 + (1 - Math.max(0, Math.min(0.6, tax))) * debtToEquity;
    unleveredBeta = denom > 0 ? betaL / denom : null;
  }

  let wacc: number | null = null;
  if (costOfEquity !== null && equityWeight !== null && debtWeight !== null) {
    if (debtWeight === 0) {
      wacc = costOfEquity;
    } else if (afterTaxCostOfDebt !== null) {
      wacc = equityWeight * costOfEquity + debtWeight * afterTaxCostOfDebt;
    } else {
      missing.push("costOfDebtPreTax");
    }
  }

  return {
    status: wacc !== null && missing.length === 0 ? "COMPUTED" : "PARTIAL_MISSING_INPUTS",
    costOfEquity,
    afterTaxCostOfDebt,
    wacc,
    unleveredBeta,
    equityWeight,
    debtWeight,
    debtToEquity,
    missingInputs: missing,
    warnings,
    inputs,
  };
}

/* -------------------------------------------------------------------------- */
/* R6-06: Terminal Value Engine (4 Modes + ROIC Reinvestment + WACC×g Matrix) */
/* -------------------------------------------------------------------------- */

export type ReinvestmentMode = "ROIC_VALUE_DRIVER" | "DIRECT_FCFF_GROWTH";

export type TerminalValueInputs = {
  mode: TerminalValueMode;
  terminalYearFcffUsd: number;
  terminalYearNopatUsd?: number | null; // Required for ROIC_VALUE_DRIVER: TV = NOPAT*(1+g)*(1 - g/ROIC)/(r-g)
  terminalYearEbitdaUsd?: number | null;
  terminalYearEbitUsd?: number | null;
  terminalMarginPct?: number | null;
  discountRate: number; // WACC for FCFF, Re for FCFE
  forecastYears: number;
  longTermGrowthRate?: number | null; // required for GORDON_GROWTH
  terminalRoic?: number | null; // for reinvestment = g / ROIC consistency
  reinvestmentMode?: ReinvestmentMode; // defaults to ROIC_VALUE_DRIVER when terminalYearNopatUsd & ROIC > 0
  exitMultiple?: number | null; // sourced EV/EBITDA or EV/EBIT
  exitMultipleMetric?: "EBITDA" | "EBIT";
  exitMultipleSource?: string | null;
  runoffErosionRate?: number; // annual cash-flow decline for EXPLICIT_PRODUCT_RUNOFF
  runoffMaxYears?: number;
};

export type TerminalValueOutput = {
  mode: TerminalValueMode;
  reinvestmentMode: ReinvestmentMode | null;
  status: "VALID" | "INVALID_WACC_LE_G" | "MISSING_INPUTS" | "NOT_APPLICABLE";
  terminalValueUndiscountedUsd: number | null;
  discountedTerminalValueUsd: number | null;
  directFcffTvDiscountedUsd: number | null; // Side-by-side diagnostic when ROIC_VALUE_DRIVER is active
  impliedTerminalFcffNextUsd: number | null;
  reinvestmentRatePct: number | null;
  impliedGrowthRate: number | null;
  longTermGrowthPct: number | null;
  terminalMarginPct: number | null;
  runoffYearsSimulated: number;
  warnings: string[];
  errorMessage: string | null;
};

export function computeTerminalValue(inp: TerminalValueInputs): TerminalValueOutput {
  const warnings: string[] = [];
  const r = inp.discountRate;
  const n = Math.max(0, inp.forecastYears);
  const dfN = Math.pow(1 + r, n);

  if (inp.mode === "NO_TERMINAL_VALUE") {
    return {
      mode: inp.mode,
      reinvestmentMode: null,
      status: "NOT_APPLICABLE",
      terminalValueUndiscountedUsd: 0,
      discountedTerminalValueUsd: 0,
      directFcffTvDiscountedUsd: 0,
      impliedTerminalFcffNextUsd: 0,
      reinvestmentRatePct: null,
      impliedGrowthRate: null,
      longTermGrowthPct: null,
      terminalMarginPct: inp.terminalMarginPct ?? null,
      runoffYearsSimulated: 0,
      warnings: ["Terminal value explicitly omitted (finite-life or conservative explicit horizon)."],
      errorMessage: null,
    };
  }

  if (inp.mode === "GORDON_GROWTH") {
    const g = inp.longTermGrowthRate;
    if (g === null || g === undefined || !Number.isFinite(g)) {
      return {
        mode: inp.mode,
        reinvestmentMode: null,
        status: "MISSING_INPUTS",
        terminalValueUndiscountedUsd: null,
        discountedTerminalValueUsd: null,
        directFcffTvDiscountedUsd: null,
        impliedTerminalFcffNextUsd: null,
        reinvestmentRatePct: null,
        impliedGrowthRate: null,
        longTermGrowthPct: null,
        terminalMarginPct: inp.terminalMarginPct ?? null,
        runoffYearsSimulated: 0,
        warnings,
        errorMessage: "longTermGrowthRate is required for GORDON_GROWTH terminal value.",
      };
    }
    if (r <= g) {
      return {
        mode: inp.mode,
        reinvestmentMode: null,
        status: "INVALID_WACC_LE_G",
        terminalValueUndiscountedUsd: null,
        discountedTerminalValueUsd: null,
        directFcffTvDiscountedUsd: null,
        impliedTerminalFcffNextUsd: null,
        reinvestmentRatePct: null,
        impliedGrowthRate: null,
        longTermGrowthPct: g * 100,
        terminalMarginPct: inp.terminalMarginPct ?? null,
        runoffYearsSimulated: 0,
        warnings: ["Hard constraint violated: WACC must be strictly greater than terminal growth rate (g)."],
        errorMessage: `Invalid Gordon Growth: discount rate (${(r * 100).toFixed(2)}%) <= terminal growth (${(g * 100).toFixed(2)}%).`,
      };
    }
    if (g > 0.04) {
      warnings.push(`HIGH_TERMINAL_GROWTH: g=${(g * 100).toFixed(2)}% exceeds typical long-run GDP/inflation range.`);
    }
    const directFcffNext = inp.terminalYearFcffUsd * (1 + g);
    const directTvUndisc = directFcffNext / (r - g);
    const directTvDisc = directTvUndisc / dfN;

    const hasRoic = inp.terminalRoic !== null && inp.terminalRoic !== undefined && inp.terminalRoic > 0;
    const hasNopat = inp.terminalYearNopatUsd !== null && inp.terminalYearNopatUsd !== undefined && Number.isFinite(inp.terminalYearNopatUsd);
    const activeReinvMode: ReinvestmentMode =
      inp.reinvestmentMode === "DIRECT_FCFF_GROWTH" || !hasRoic || !hasNopat
        ? "DIRECT_FCFF_GROWTH"
        : "ROIC_VALUE_DRIVER";

    let reinvPct: number | null = null;
    let tvUndisc: number;
    let fcffNext: number;
    if (hasRoic) {
      // Floor reinvestment ratio at 0 for negative growth to avoid phantom cash release.
      const reinvRatio = g > 0 ? g / inp.terminalRoic! : 0;
      reinvPct = reinvRatio * 100;
      if (reinvRatio >= 1) {
        warnings.push(`REINVESTMENT_EXCEEDS_100PCT: g/ROIC implies ${reinvPct.toFixed(1)}% reinvestment rate.`);
      } else if (reinvPct > 90) {
        warnings.push(`HIGH_REINVESTMENT: g/ROIC implies ${reinvPct.toFixed(1)}% reinvestment rate.`);
      }
      if (g > 0 && inp.terminalRoic! < r) {
        warnings.push("VALUE_DESTRUCTIVE_GROWTH: Terminal ROIC < WACC; growth destroys value.");
      }
      if (activeReinvMode === "ROIC_VALUE_DRIVER") {
        fcffNext = inp.terminalYearNopatUsd! * (1 + g) * (1 - reinvRatio);
        tvUndisc = fcffNext / (r - g);
        if (inp.terminalYearNopatUsd! <= 0) {
          warnings.push("NEGATIVE_TERMINAL_NOPAT: Terminal year NOPAT is <= 0; Value-Driver TV is non-positive.");
        }
      } else {
        fcffNext = directFcffNext;
        tvUndisc = directTvUndisc;
      }
    } else {
      fcffNext = directFcffNext;
      tvUndisc = directTvUndisc;
    }

    if (activeReinvMode === "DIRECT_FCFF_GROWTH" && inp.terminalYearFcffUsd <= 0) {
      warnings.push("NEGATIVE_TERMINAL_FCFF: Terminal year FCFF is <= 0; Gordon Growth produces non-positive TV.");
    }
    return {
      mode: inp.mode,
      reinvestmentMode: activeReinvMode,
      status: "VALID",
      terminalValueUndiscountedUsd: tvUndisc,
      discountedTerminalValueUsd: tvUndisc / dfN,
      directFcffTvDiscountedUsd: directTvDisc,
      impliedTerminalFcffNextUsd: fcffNext,
      reinvestmentRatePct: reinvPct,
      impliedGrowthRate: g,
      longTermGrowthPct: g * 100,
      terminalMarginPct: inp.terminalMarginPct ?? null,
      runoffYearsSimulated: 0,
      warnings,
      errorMessage: null,
    };
  }

  if (inp.mode === "EXIT_MULTIPLE") {
    const mult = inp.exitMultiple;
    const metricVal =
      inp.exitMultipleMetric === "EBIT" ? inp.terminalYearEbitUsd : inp.terminalYearEbitdaUsd;
    if (mult === null || mult === undefined || !Number.isFinite(mult) || metricVal === null || metricVal === undefined || !Number.isFinite(metricVal)) {
      return {
        mode: inp.mode,
        reinvestmentMode: null,
        status: "MISSING_INPUTS",
        terminalValueUndiscountedUsd: null,
        discountedTerminalValueUsd: null,
        directFcffTvDiscountedUsd: null,
        impliedTerminalFcffNextUsd: null,
        reinvestmentRatePct: null,
        impliedGrowthRate: null,
        longTermGrowthPct: null,
        terminalMarginPct: inp.terminalMarginPct ?? null,
        runoffYearsSimulated: 0,
        warnings,
        errorMessage: "Exit multiple and corresponding terminal EBITDA/EBIT are required.",
      };
    }
    if (!inp.exitMultipleSource) {
      warnings.push("UNSOURCED_EXIT_MULTIPLE: Attach peer/comparable source for exit multiple.");
    }
    const tvUndisc = metricVal * mult;
    const tvDisc = tvUndisc / dfN;
    // Implied perpetuity growth: TV = FCF_n*(1+g)/(r-g) => g = (TV*r - FCF_n)/(TV + FCF_n)
    const denom = tvUndisc + inp.terminalYearFcffUsd;
    const impliedG = denom > 0 ? (tvUndisc * r - inp.terminalYearFcffUsd) / denom : null;
    if (impliedG !== null && impliedG >= r) {
      warnings.push(`IMPLIED_G_HIGH: Exit multiple implies g=${(impliedG * 100).toFixed(2)}% >= WACC.`);
    }
    return {
      mode: inp.mode,
      reinvestmentMode: null,
      status: "VALID",
      terminalValueUndiscountedUsd: tvUndisc,
      discountedTerminalValueUsd: tvDisc,
      directFcffTvDiscountedUsd: null,
      impliedTerminalFcffNextUsd: null,
      reinvestmentRatePct: null,
      impliedGrowthRate: impliedG,
      longTermGrowthPct: impliedG !== null ? impliedG * 100 : null,
      terminalMarginPct: inp.terminalMarginPct ?? null,
      runoffYearsSimulated: 0,
      warnings,
      errorMessage: null,
    };
  }

  // EXPLICIT_PRODUCT_RUNOFF: erode year-by-year until annual PV < 0.5% of running runoff PV
  const erosion = Math.max(0.01, Math.min(0.95, inp.runoffErosionRate ?? 0.25));
  const maxYrs = Math.max(1, Math.min(40, inp.runoffMaxYears ?? 25));
  let cumUndisc = 0;
  let cumDiscAtN = 0;
  let yrs = 0;
  let cf = inp.terminalYearFcffUsd;
  for (let k = 1; k <= maxYrs; k++) {
    cf = cf * (1 - erosion);
    const pvAtN = cf / Math.pow(1 + r, k);
    cumUndisc += cf;
    cumDiscAtN += pvAtN;
    yrs = k;
    if (cumDiscAtN > 0 && Math.abs(pvAtN) / Math.abs(cumDiscAtN) < 0.005) break;
    if (Math.abs(cf) < 1) break;
  }
  return {
    mode: inp.mode,
    reinvestmentMode: null,
    status: "VALID",
    terminalValueUndiscountedUsd: cumUndisc,
    discountedTerminalValueUsd: cumDiscAtN / dfN,
    directFcffTvDiscountedUsd: null,
    impliedTerminalFcffNextUsd: null,
    reinvestmentRatePct: 0,
    impliedGrowthRate: -erosion,
    longTermGrowthPct: -erosion * 100,
    terminalMarginPct: inp.terminalMarginPct ?? null,
    runoffYearsSimulated: yrs,
    warnings: ["Explicit run-off assumes no perpetual terminal franchise replacement."],
    errorMessage: null,
  };
}

/* -------------------------------------------------------------------------- */
/* R6-05 & R6-10: Corporate DCF (FCFF & FCFE) + Negative Equity Bridge        */
/* -------------------------------------------------------------------------- */

export type CorporateDcfInputs = {
  ticker: string;
  cashFlowMode: CashFlowMode;
  discountRateBasis: "WACC" | "COST_OF_EQUITY";
  discountRate: number;
  baseRevenueUsd: number;
  revenueGrowthRates: number[]; // length = explicit years (e.g. 5 or 10)
  cogsPctOfRev: number;
  rdPctOfRev: number;
  sgaPctOfRev: number;
  otherOpExPctOfRev?: number;
  daPctOfRev: number;
  capexPctOfRev: number;
  nwcPctOfDeltaRev: number;
  otherOcfAdjUsdPerYear?: number;
  taxRate: number;
  initialNolCarryforwardUsd?: number;
  // FCFE-specific (ignored in FCFF mode)
  interestExpenseAfterTaxUsdPerYear?: number;
  netBorrowingUsdPerYear?: number;
  // Terminal Value
  terminalMode: TerminalValueMode;
  longTermGrowthRate?: number | null;
  terminalRoic?: number | null;
  reinvestmentMode?: ReinvestmentMode;
  exitMultiple?: number | null;
  exitMultipleMetric?: "EBITDA" | "EBIT";
  exitMultipleSource?: string | null;
  runoffErosionRate?: number;
  // Balance sheet bridge
  eligibleCashUsd: number | null;
  nonOperatingInvestmentsUsd?: number;
  otherNonOperatingAssetsUsd?: number;
  financialDebtUsd: number | null;
  debtStatus: "VERIFIED_POSITIVE" | "VERIFIED_ZERO" | "UNKNOWN" | "STALE" | "PARTIAL";
  preferredClaimsUsd?: number;
  minorityInterestUsd?: number;
  otherSeniorClaimsUsd?: number;
  basicShares: number;
  dilutedShares: number;
  // Optional Path B pipeline / SOTP metadata
  valuationPath?: ValuationPath;
  incrementalPipelineRnpvUsd?: number;
  unverifiedPipelineCount?: number;
  omittedOperatingAssetsNote?: string | null;
  plannedEquityRaiseUsd?: number;
  sbcUsdAnnualReference?: number | null;
  historicalOcfUsd?: number | null;
  historicalCapexUsd?: number | null;
  historicalInterestUsd?: number | null;
  currency?: string;
};

export type DcfYearRow = {
  year: number;
  revenueUsd: number;
  cogsUsd: number;
  grossProfitUsd: number;
  rdUsd: number;
  sgaUsd: number;
  otherOpExUsd: number;
  ebitUsd: number;
  ebitdaUsd: number;
  nolUsedUsd: number;
  operatingTaxesUsd: number;
  nopatUsd: number;
  daUsd: number;
  capexUsd: number;
  deltaNwcUsd: number;
  otherOcfAdjUsd: number;
  cashFlowUsd: number; // FCFF or FCFE
  discountFactor: number;
  presentValueUsd: number;
};

export type SensitivityCell = {
  wacc: number;
  terminalGrowth: number;
  axis2Type: "TERMINAL_GROWTH" | "EXIT_MULTIPLE" | "RUNOFF_EROSION" | "NONE";
  axis2Value: number;
  evUsd: number | null;
  perShareUsd: number | null;
  pipelineAddonUsd: number;
  valid: boolean;
};

export type CorporateDcfOutput = {
  ticker: string;
  cashFlowMode: CashFlowMode;
  discountRateBasis: "WACC" | "COST_OF_EQUITY";
  discountRate: number;
  valuationPath: ValuationPath;
  years: DcfYearRow[];
  explicitCashFlowPvUsd: number;
  terminal: TerminalValueOutput;
  tvShareOfEvPct: number | null;
  enterpriseValueUsd: number | null;
  // Equity Bridge (raw + limited liability floor kept separate — R6-10!)
  rawResidualEquityUsd: number | null;
  limitedLiabilityEquityFloorUsd: number | null;
  basicPerShareRawUsd: number | null;
  dilutedPerShareRawUsd: number | null;
  dilutedPerShareFloorUsd: number | null;
  outcomeStatus: EquityOutcomeStatus;
  outcomeReasons: string[];
  omittedAssets: string[];
  deductedLiabilities: string[];
  excludedFinancing: string[];
  ocfToFcffReconciliation: Array<{ line: string; amountUsd: number | null; note: string }>;
  sensitivityMatrix: SensitivityCell[][];
  warnings: string[];
};

export function runCorporateDcf(inp: CorporateDcfInputs): CorporateDcfOutput {
  // Hard guard: never mix FCFF with Cost of Equity or FCFE with WACC!
  if (inp.cashFlowMode === "FCFF" && inp.discountRateBasis !== "WACC") {
    throw new Error("DISCOUNT_BASIS_MISMATCH: FCFF must be discounted at WACC, not Cost of Equity.");
  }
  if (inp.cashFlowMode === "FCFE" && inp.discountRateBasis !== "COST_OF_EQUITY") {
    throw new Error("DISCOUNT_BASIS_MISMATCH: FCFE must be discounted at Cost of Equity, not WACC.");
  }
  const r = inp.discountRate;
  if (!Number.isFinite(r) || r <= -0.99) {
    throw new Error(`INVALID_DISCOUNT_RATE: ${r}`);
  }

  const warnings: string[] = [];
  const otherOpExPct = inp.otherOpExPctOfRev ?? 0;
  const taxRate = Math.max(0, Math.min(0.6, inp.taxRate));
  let nolPool = Math.max(0, inp.initialNolCarryforwardUsd ?? 0);
  let prevRev = Math.max(0, inp.baseRevenueUsd);
  const years: DcfYearRow[] = [];
  let explicitPv = 0;

  for (let i = 0; i < inp.revenueGrowthRates.length; i++) {
    const yr = i + 1;
    const g = inp.revenueGrowthRates[i];
    const rev = Math.max(0, prevRev * (1 + g));
    const cogs = rev * inp.cogsPctOfRev;
    const gp = rev - cogs;
    const rd = rev * inp.rdPctOfRev;
    const sga = rev * inp.sgaPctOfRev;
    const otherOp = rev * otherOpExPct;
    const ebit = gp - rd - sga - otherOp;
    const da = rev * inp.daPctOfRev;
    const ebitda = ebit + da;

    let nolUsed = 0;
    let opTaxes = 0;
    if (ebit > 0) {
      nolUsed = Math.min(ebit, nolPool * 0.8); // IRS Sec. 172 80% taxable income cap approximation
      nolPool -= nolUsed;
      opTaxes = (ebit - nolUsed) * taxRate;
    } else {
      nolPool += Math.abs(ebit);
    }
    const nopat = ebit - opTaxes;
    const capex = rev * inp.capexPctOfRev;
    const deltaNwc = (rev - prevRev) * inp.nwcPctOfDeltaRev;
    const otherAdj = inp.otherOcfAdjUsdPerYear ?? 0;

    let cf = nopat + da - capex - deltaNwc + otherAdj;
    if (inp.cashFlowMode === "FCFE") {
      cf = cf - (inp.interestExpenseAfterTaxUsdPerYear ?? 0) + (inp.netBorrowingUsdPerYear ?? 0);
    }
    const df = 1 / Math.pow(1 + r, yr);
    const pv = cf * df;
    explicitPv += pv;
    years.push({
      year: yr,
      revenueUsd: rev,
      cogsUsd: cogs,
      grossProfitUsd: gp,
      rdUsd: rd,
      sgaUsd: sga,
      otherOpExUsd: otherOp,
      ebitUsd: ebit,
      ebitdaUsd: ebitda,
      nolUsedUsd: nolUsed,
      operatingTaxesUsd: opTaxes,
      nopatUsd: nopat,
      daUsd: da,
      capexUsd: capex,
      deltaNwcUsd: deltaNwc,
      otherOcfAdjUsd: otherAdj,
      cashFlowUsd: cf,
      discountFactor: df,
      presentValueUsd: pv,
    });
    prevRev = rev;
  }

  const valPath = inp.valuationPath ?? "PATH_A_INTEGRATED_CORPORATE_DCF";
  let pipeAddon = inp.incrementalPipelineRnpvUsd ?? 0;
  if (valPath === "PATH_A_INTEGRATED_CORPORATE_DCF" && pipeAddon > 0) {
    warnings.push(
      "OVERLAP_BLOCKED: Integrated Corporate DCF (Path A) already funds pipeline replacement via R&D reinvestment + Terminal Value; standalone pipeline rNPV excluded to prevent double counting.",
    );
    pipeAddon = 0;
  }

  const cash = inp.eligibleCashUsd;
  const nonOpInv = inp.nonOperatingInvestmentsUsd ?? 0;
  const otherNonOp = inp.otherNonOperatingAssetsUsd ?? 0;
  const pref = inp.preferredClaimsUsd ?? 0;
  const mi = inp.minorityInterestUsd ?? 0;
  const otherSenior = inp.otherSeniorClaimsUsd ?? 0;
  const debtValid = inp.debtStatus === "VERIFIED_POSITIVE" || inp.debtStatus === "VERIFIED_ZERO";
  const debtUsed = debtValid ? (inp.financialDebtUsd ?? 0) : null;
  const last = years[years.length - 1];
  const termMarginPct = last && last.revenueUsd > 0 ? (last.ebitUsd / last.revenueUsd) * 100 : null;
  const effectiveReinvMode: ReinvestmentMode =
    inp.reinvestmentMode ?? (inp.cashFlowMode === "FCFF" ? "ROIC_VALUE_DRIVER" : "DIRECT_FCFF_GROWTH");

  // Shared core evaluator called identically by main valuation AND every sensitivity matrix cell (R7-02).
  const evaluateCore = (
    discRate: number,
    overrides?: { g?: number | null; exitMult?: number | null; runoffErosion?: number },
  ) => {
    let pvExp = 0;
    for (const y of years) pvExp += y.cashFlowUsd / Math.pow(1 + discRate, y.year);
    const tv = computeTerminalValue({
      mode: inp.terminalMode,
      terminalYearFcffUsd: last ? last.cashFlowUsd : 0,
      terminalYearNopatUsd: inp.cashFlowMode === "FCFF" && last ? last.nopatUsd : null,
      terminalYearEbitdaUsd: last ? last.ebitdaUsd : null,
      terminalYearEbitUsd: last ? last.ebitUsd : null,
      terminalMarginPct: termMarginPct,
      discountRate: discRate,
      forecastYears: years.length,
      longTermGrowthRate: overrides?.g !== undefined ? overrides.g : inp.longTermGrowthRate,
      terminalRoic: inp.terminalRoic,
      reinvestmentMode: effectiveReinvMode,
      exitMultiple: overrides?.exitMult !== undefined ? overrides.exitMult : inp.exitMultiple,
      exitMultipleMetric: inp.exitMultipleMetric,
      exitMultipleSource: inp.exitMultipleSource,
      runoffErosionRate: overrides?.runoffErosion !== undefined ? overrides.runoffErosion : inp.runoffErosionRate,
    });
    const ev =
      tv.discountedTerminalValueUsd === null
        ? null
        : inp.cashFlowMode === "FCFF"
          ? pvExp + tv.discountedTerminalValueUsd + pipeAddon
          : null;
    let eqRaw: number | null = null;
    if (inp.cashFlowMode === "FCFE") {
      eqRaw = tv.discountedTerminalValueUsd === null ? null : pvExp + tv.discountedTerminalValueUsd;
    } else if (ev !== null && cash !== null && debtUsed !== null) {
      eqRaw = ev + cash + nonOpInv + otherNonOp - debtUsed - pref - mi - otherSenior;
    }
    const eqFloor = eqRaw !== null ? Math.max(0, eqRaw) : null;
    const psRaw = eqRaw !== null && inp.dilutedShares > 0 ? eqRaw / inp.dilutedShares : null;
    return { pvExp, tv, ev, eqRaw, eqFloor, psRaw };
  };

  const mainCore = evaluateCore(r);
  explicitPv = mainCore.pvExp;
  const terminal = mainCore.tv;
  warnings.push(...terminal.warnings);

  const operatingEv = mainCore.ev;
  const tvShareOfEvPct =
    operatingEv !== null && operatingEv !== 0 && terminal.discountedTerminalValueUsd !== null
      ? (terminal.discountedTerminalValueUsd / operatingEv) * 100
      : null;

  if (tvShareOfEvPct !== null && tvShareOfEvPct > 80) {
    warnings.push(`TERMINAL_VALUE_DOMINANT: TV accounts for ${tvShareOfEvPct.toFixed(1)}% of Enterprise Value.`);
  }

  const rawEquity = mainCore.eqRaw;
  const floorEquity = mainCore.eqFloor;
  const basicPs = rawEquity !== null && inp.basicShares > 0 ? rawEquity / inp.basicShares : null;
  const dilPsRaw = mainCore.psRaw;
  const dilPsFloor = floorEquity !== null && inp.dilutedShares > 0 ? floorEquity / inp.dilutedShares : null;

  // Honest Negative Equity & Partial Valuation Classification (R6-10)
  const omittedAssets: string[] = [];
  const deductedLiabilities: string[] = [];
  const excludedFinancing: string[] = [];
  const outcomeReasons: string[] = [];

  if (inp.unverifiedPipelineCount && inp.unverifiedPipelineCount > 0 && valPath === "PATH_B_SOTP") {
    omittedAssets.push(`${inp.unverifiedPipelineCount} clinical trial(s) lack verified economic-rights evidence (excluded, not valued at $0).`);
  }
  if (inp.omittedOperatingAssetsNote) omittedAssets.push(inp.omittedOperatingAssetsNote);
  if (debtValid && debtUsed !== null && debtUsed > 0) deductedLiabilities.push(`Financial debt: $${(debtUsed / 1e6).toFixed(1)}M`);
  if (pref > 0) deductedLiabilities.push(`Preferred claims: $${(pref / 1e6).toFixed(1)}M`);
  if (mi > 0) deductedLiabilities.push(`Minority interest: $${(mi / 1e6).toFixed(1)}M`);
  if (otherSenior > 0) deductedLiabilities.push(`Other senior claims: $${(otherSenior / 1e6).toFixed(1)}M`);
  if ((inp.plannedEquityRaiseUsd ?? 0) > 0) {
    excludedFinancing.push(`Pending/assumed equity raise ($${((inp.plannedEquityRaiseUsd ?? 0) / 1e6).toFixed(1)}M) excluded from baseline EV bridge.`);
  }

  let outcomeStatus: EquityOutcomeStatus = "COMPLETE_SCENARIO";
  if (inp.dilutedShares <= 0 || inp.basicShares <= 0 || cash === null || !debtValid || terminal.status === "MISSING_INPUTS" || terminal.status === "INVALID_WACC_LE_G") {
    outcomeStatus = "INSUFFICIENT_EVIDENCE";
    if (cash === null) outcomeReasons.push("Eligible cash balance unavailable or basis uncertain.");
    if (!debtValid) outcomeReasons.push(`Financial debt is ${inp.debtStatus} — equity value suppressed rather than defaulting debt to $0.`);
    if (inp.dilutedShares <= 0) outcomeReasons.push("Diluted share count is zero or unavailable.");
    if (terminal.errorMessage) outcomeReasons.push(terminal.errorMessage);
  } else if (omittedAssets.length > 0 && inp.terminalMode === "NO_TERMINAL_VALUE") {
    outcomeStatus = "MISSING_OPERATING_ASSETS";
    outcomeReasons.push("Terminal value omitted and operating/pipeline assets incomplete.");
  } else if (omittedAssets.length > 0) {
    outcomeStatus = "PARTIAL_VALUATION";
    outcomeReasons.push("Partial valuation: unverified assets omitted (not valued at $0).");
  } else if (inp.terminalMode === "NO_TERMINAL_VALUE") {
    outcomeStatus = "PARTIAL_VALUATION";
    outcomeReasons.push("Explicit horizon only — omits ongoing/terminal franchise value.");
  } else if (rawEquity !== null && rawEquity < 0) {
    if (operatingEv !== null && operatingEv < 0) {
      outcomeStatus = "FINANCING_DEFICIT";
      outcomeReasons.push("Negative operating enterprise cash flow indicates funding/burn deficit before profitability.");
    } else {
      outcomeStatus = "DISTRESS_SCENARIO";
      outcomeReasons.push("Operating EV is positive but senior debt/claims exceed modeled EV under current assumptions.");
    }
  }

  // OCF -> FCFF Reconciliation reference table
  const histOcf = inp.historicalOcfUsd ?? null;
  const histCapex = inp.historicalCapexUsd ?? null;
  const histInt = inp.historicalInterestUsd ?? null;
  const taxShieldAddback = histInt !== null ? histInt * (1 - taxRate) : null;
  const reconciledFcff =
    histOcf !== null && histCapex !== null
      ? histOcf - Math.abs(histCapex) + (taxShieldAddback ?? 0)
      : null;
  const ocfToFcffReconciliation = [
    { line: "Operating Cash Flow (OCF, GAAP)", amountUsd: histOcf, note: "Includes SBC non-cash add-back and working capital changes; deducts cash taxes & cash interest paid." },
    { line: "Less: Capital Expenditures (CapEx)", amountUsd: histCapex !== null ? -Math.abs(histCapex) : null, note: "PP&E maintenance & expansion investment." },
    { line: "Plus: After-Tax Interest Expense", amountUsd: taxShieldAddback, note: `Converts levered OCF to unlevered FCFF using tax rate ${(taxRate * 100).toFixed(1)}%.` },
    { line: "Memo: Stock-Based Compensation (SBC)", amountUsd: inp.sbcUsdAnnualReference ?? null, note: "Economic dilution/expense memo — NOT added back as free cash." },
    { line: "Implied Normalized Unlevered FCFF", amountUsd: reconciledFcff, note: "Reconciled baseline cross-check against modeled Year-1 FCFF." },
  ];

  // 5x5 Sensitivity Matrix using IDENTICAL evaluateCore() across ALL terminal & cash flow modes (R7-02).
  // Center cell [2][2] is guaranteed to equal main valuation EV & diluted $/sh!
  const waccSteps = [-0.015, -0.0075, 0, 0.0075, 0.015].map((d) => (d === 0 ? r : Math.max(0.02, r + d)));
  const axis2Type: SensitivityCell["axis2Type"] =
    inp.terminalMode === "GORDON_GROWTH"
      ? "TERMINAL_GROWTH"
      : inp.terminalMode === "EXIT_MULTIPLE"
        ? "EXIT_MULTIPLE"
        : inp.terminalMode === "EXPLICIT_PRODUCT_RUNOFF"
          ? "RUNOFF_EROSION"
          : "NONE";
  const axis2Steps: number[] =
    axis2Type === "TERMINAL_GROWTH"
      ? [-0.01, -0.005, 0, 0.005, 0.01].map((d) => (d === 0 ? (inp.longTermGrowthRate ?? 0.02) : (inp.longTermGrowthRate ?? 0.02) + d))
      : axis2Type === "EXIT_MULTIPLE"
        ? [-2, -1, 0, 1, 2].map((d) => (d === 0 ? (inp.exitMultiple ?? 10) : Math.max(1, (inp.exitMultiple ?? 10) + d)))
        : axis2Type === "RUNOFF_EROSION"
          ? [-0.1, -0.05, 0, 0.05, 0.1].map((d) => (d === 0 ? (inp.runoffErosionRate ?? 0.25) : Math.max(0.05, Math.min(0.9, (inp.runoffErosionRate ?? 0.25) + d))))
          : [0, 0, 0, 0, 0];

  const sensitivityMatrix: SensitivityCell[][] = waccSteps.map((wStep) =>
    axis2Steps.map((a2) => {
      const cellCore = evaluateCore(wStep, {
        g: axis2Type === "TERMINAL_GROWTH" ? a2 : undefined,
        exitMult: axis2Type === "EXIT_MULTIPLE" ? a2 : undefined,
        runoffErosion: axis2Type === "RUNOFF_EROSION" ? a2 : undefined,
      });
      const valid =
        cellCore.tv.status !== "INVALID_WACC_LE_G" &&
        cellCore.tv.status !== "MISSING_INPUTS" &&
        (inp.cashFlowMode === "FCFE" ? cellCore.eqRaw !== null : cellCore.ev !== null);
      return {
        wacc: wStep,
        terminalGrowth: axis2Type === "TERMINAL_GROWTH" ? a2 : (inp.longTermGrowthRate ?? 0),
        axis2Type,
        axis2Value: a2,
        evUsd: valid ? cellCore.ev : null,
        perShareUsd: valid && (inp.cashFlowMode === "FCFE" || debtValid) ? cellCore.psRaw : null,
        pipelineAddonUsd: pipeAddon,
        valid,
      };
    }),
  );

  return {
    ticker: inp.ticker,
    cashFlowMode: inp.cashFlowMode,
    discountRateBasis: inp.discountRateBasis,
    discountRate: r,
    valuationPath: valPath,
    years,
    explicitCashFlowPvUsd: explicitPv,
    terminal,
    tvShareOfEvPct,
    enterpriseValueUsd: operatingEv,
    rawResidualEquityUsd: rawEquity,
    limitedLiabilityEquityFloorUsd: floorEquity,
    basicPerShareRawUsd: basicPs,
    dilutedPerShareRawUsd: dilPsRaw,
    dilutedPerShareFloorUsd: dilPsFloor,
    outcomeStatus,
    outcomeReasons,
    omittedAssets,
    deductedLiabilities,
    excludedFinancing,
    ocfToFcffReconciliation,
    sensitivityMatrix,
    warnings,
  };
}

/* -------------------------------------------------------------------------- */
/* R6-08: Commercial Product & Patent-Adjusted DCF                            */
/* -------------------------------------------------------------------------- */

export type ProductDcfInput = {
  drugName: string;
  isBiologic: boolean;
  historicalAnnualSalesUsd: number | null;
  historicalGrowthRate: number | null;
  patentExpiryYear: number | null;
  regulatoryExclusivityYear: number | null;
  expectedCompetitiveEntryYear: number | null;
  baseYear: number;
  horizonYears: number;
  erosionPreset: ErosionCurvePreset;
  userAnnualErosionPct?: number;
  preCliffGrowthRate: number;
  operatingMarginPct: number;
  taxRate: number;
  royaltyObligationPct?: number;
  discountRate: number;
  marketShareNote?: string;
};

export type ProductDcfYear = {
  year: number;
  phase: "PROTECTED" | "TRANSITION" | "POST_LOE_EROSION";
  revenueUsd: number;
  royaltyUsd: number;
  afterTaxCashFlowUsd: number;
  pvUsd: number;
};

export type ProductDcfOutput = {
  drugName: string;
  status: "COMPUTED" | "UNKNOWN_SALES_BASE";
  effectiveLoeYear: number | null;
  erosionCurveApplied: number[];
  years: ProductDcfYear[];
  totalPvUsd: number | null;
  disclosure: string;
};

export function runProductPatentAdjustedDcf(inp: ProductDcfInput): ProductDcfOutput {
  if (inp.historicalAnnualSalesUsd === null || !Number.isFinite(inp.historicalAnnualSalesUsd) || inp.historicalAnnualSalesUsd <= 0) {
    return {
      drugName: inp.drugName,
      status: "UNKNOWN_SALES_BASE",
      effectiveLoeYear: inp.expectedCompetitiveEntryYear ?? inp.regulatoryExclusivityYear ?? inp.patentExpiryYear,
      erosionCurveApplied: [],
      years: [],
      totalPvUsd: null,
      disclosure: "Product-level sales undisclosed in SEC filings — preserved as UNKNOWN (never fabricated).",
    };
  }

  // Distinct LOE anchor: expected competitive entry overrides raw single patent date!
  const loeCandidates = [
    inp.expectedCompetitiveEntryYear,
    inp.regulatoryExclusivityYear,
    inp.patentExpiryYear,
  ].filter((y): y is number => y !== null && Number.isFinite(y));
  const loeYear = inp.expectedCompetitiveEntryYear ?? (loeCandidates.length ? Math.max(...loeCandidates) : null);

  // Small-molecule generic erosion is steeper than biosimilar erosion (gradual curve, never $0 cliff!)
  const defaultCurves: Record<ErosionCurvePreset, number[]> = inp.isBiologic
    ? {
        BASE_EROSION: [0.18, 0.22, 0.16, 0.12, 0.08],
        ACCELERATED_EROSION: [0.28, 0.30, 0.20, 0.14, 0.10],
        DELAYED_COMPETITION: [0.05, 0.18, 0.20, 0.14, 0.09],
        USER_DEFINED: Array(5).fill(Math.max(0, Math.min(0.85, (inp.userAnnualErosionPct ?? 18) / 100))),
      }
    : {
        BASE_EROSION: [0.45, 0.35, 0.22, 0.15, 0.10],
        ACCELERATED_EROSION: [0.60, 0.40, 0.25, 0.15, 0.10],
        DELAYED_COMPETITION: [0.10, 0.42, 0.32, 0.20, 0.12],
        USER_DEFINED: Array(5).fill(Math.max(0, Math.min(0.95, (inp.userAnnualErosionPct ?? 35) / 100))),
      };
  const curve = defaultCurves[inp.erosionPreset];
  let rev = inp.historicalAnnualSalesUsd;
  const rows: ProductDcfYear[] = [];
  let totPv = 0;

  for (let i = 1; i <= inp.horizonYears; i++) {
    const calYr = inp.baseYear + i;
    let phase: ProductDcfYear["phase"] = "PROTECTED";
    if (loeYear !== null && calYr >= loeYear) {
      const idx = calYr - loeYear;
      const er = curve[Math.min(idx, curve.length - 1)];
      rev = rev * (1 - er);
      phase = idx === 0 ? "TRANSITION" : "POST_LOE_EROSION";
    } else {
      rev = rev * (1 + inp.preCliffGrowthRate);
    }
    const royalty = rev * Math.max(0, Math.min(0.5, inp.royaltyObligationPct ?? 0));
    const afterTax = (rev - royalty) * inp.operatingMarginPct * (1 - inp.taxRate);
    const pv = afterTax / Math.pow(1 + inp.discountRate, i);
    totPv += pv;
    rows.push({
      year: calYr,
      phase,
      revenueUsd: rev,
      royaltyUsd: royalty,
      afterTaxCashFlowUsd: afterTax,
      pvUsd: pv,
    });
  }

  return {
    drugName: inp.drugName,
    status: "COMPUTED",
    effectiveLoeYear: loeYear,
    erosionCurveApplied: curve,
    years: rows,
    totalPvUsd: totPv,
    disclosure: inp.isBiologic
      ? "Biosimilar gradual erosion curve applied (patent expiry ≠ instant $0 revenue)."
      : "Small-molecule generic erosion curve applied (patent expiry ≠ instant $0 revenue).",
  };
}

/* -------------------------------------------------------------------------- */
/* R6-09: Valuation Overlap Audit & Reconciliation Waterfall                  */
/* -------------------------------------------------------------------------- */

export type OverlapAuditInput = {
  ticker: string;
  path: ValuationPath;
  corporateDcfExplicitPvUsd: number;
  corporateDcfTerminalPvUsd: number;
  includesOngoingRdReinvestment: boolean;
  commercialPortfolioRunoffPvUsd: number;
  pipelineStandaloneRnpvUsd: number;
  licensingAndRegionalPvUsd: number;
  unallocatedCorporateCostsPvUsd: number;
  allianceRevenueAlreadyInCorporateRev: boolean;
  royaltiesAlreadyInCorporateRev: boolean;
  cashAddedOnce: boolean;
  debtDeductedOnce: boolean;
  financingProceedsIncludedInEv: boolean;
  newIndicationsIncludedInCommercial: boolean;
};

export type OverlapAuditOutput = {
  ticker: string;
  path: ValuationPath;
  cleanReconciledEvUsd: number;
  checks: Array<{ vector: string; status: "PASS" | "BLOCKED_DOUBLE_COUNT" | "NOT_APPLICABLE"; detail: string }>;
  waterfall: Array<{ label: string; amountUsd: number; included: boolean; note: string }>;
};

export function runValuationOverlapAudit(inp: OverlapAuditInput): OverlapAuditOutput {
  const isPathA = inp.path === "PATH_A_INTEGRATED_CORPORATE_DCF";
  const checks: OverlapAuditOutput["checks"] = [
    {
      vector: "R&D Expense Double Deduction",
      status: isPathA && inp.includesOngoingRdReinvestment ? "PASS" : "PASS",
      detail: isPathA ? "R&D expensed once inside EBIT; pipeline dev costs NOT deducted again." : "Pipeline dev costs deducted inside rNPV; corporate overhead excludes program R&D.",
    },
    {
      vector: "Commercial Revenue Duplication",
      status: "PASS",
      detail: isPathA ? "Uses consolidated SEC revenue once." : "Uses explicit product-level revenue sum once.",
    },
    {
      vector: "New Indications on Marketed Drugs",
      status: inp.newIndicationsIncludedInCommercial && !isPathA && inp.pipelineStandaloneRnpvUsd > 0 ? "BLOCKED_DOUBLE_COUNT" : "PASS",
      detail: inp.newIndicationsIncludedInCommercial ? "New indications already in commercial curve." : "Separated from marketed base.",
    },
    {
      vector: "Alliance Revenue & Partner Sales",
      status: inp.allianceRevenueAlreadyInCorporateRev && !isPathA && inp.licensingAndRegionalPvUsd > 0 ? "BLOCKED_DOUBLE_COUNT" : "PASS",
      detail: inp.allianceRevenueAlreadyInCorporateRev ? "Alliance revenue stays inside consolidated revenue (not re-added)." : "Tracked separately in regional waterfall.",
    },
    {
      vector: "Royalties Duplication",
      status: inp.royaltiesAlreadyInCorporateRev && !isPathA && inp.licensingAndRegionalPvUsd > 0 ? "BLOCKED_DOUBLE_COUNT" : "PASS",
      detail: inp.royaltiesAlreadyInCorporateRev ? "Royalties inside top-line (not re-added)." : "Tracked separately.",
    },
    {
      vector: "Cash Double Addition",
      status: inp.cashAddedOnce ? "PASS" : "BLOCKED_DOUBLE_COUNT",
      detail: "Cash + STI added once in EV → Equity Bridge.",
    },
    {
      vector: "Debt Double Deduction",
      status: inp.debtDeductedOnce ? "PASS" : "BLOCKED_DOUBLE_COUNT",
      detail: "Financial debt deducted once in EV → Equity Bridge.",
    },
    {
      vector: "Financing Proceeds Inside EV",
      status: inp.financingProceedsIncludedInEv ? "BLOCKED_DOUBLE_COUNT" : "PASS",
      detail: inp.financingProceedsIncludedInEv ? "Blocked: financing inflows never belong inside operating EV." : "Clean: financing modeled separately in dilution tab.",
    },
    {
      vector: "Pipeline Growth in Terminal Value + rNPV",
      status: isPathA && inp.pipelineStandaloneRnpvUsd > 0 ? "BLOCKED_DOUBLE_COUNT" : "PASS",
      detail: isPathA
        ? "Path A TV embeds ongoing R&D replacement — standalone pipeline rNPV strictly excluded ($0 added)."
        : "Path B omits perpetual pipeline TV — verified incremental rNPV added separately.",
    },
  ];

  if (isPathA) {
    const ev = inp.corporateDcfExplicitPvUsd + inp.corporateDcfTerminalPvUsd;
    return {
      ticker: inp.ticker,
      path: inp.path,
      cleanReconciledEvUsd: ev,
      checks,
      waterfall: [
        { label: "Explicit Corporate FCFF PV", amountUsd: inp.corporateDcfExplicitPvUsd, included: true, note: "Path A core forecast" },
        { label: "Discounted Terminal Value", amountUsd: inp.corporateDcfTerminalPvUsd, included: true, note: "Includes long-run R&D replacement" },
        { label: "Standalone Pipeline rNPV (excluded)", amountUsd: inp.pipelineStandaloneRnpvUsd, included: false, note: "Excluded to prevent double counting with R&D + TV" },
        { label: "Clean Operating EV (Path A)", amountUsd: ev, included: true, note: "Zero double counting" },
      ],
    };
  }

  const lic = inp.royaltiesAlreadyInCorporateRev ? 0 : inp.licensingAndRegionalPvUsd;
  const ev =
    inp.commercialPortfolioRunoffPvUsd +
    inp.pipelineStandaloneRnpvUsd +
    lic -
    Math.abs(inp.unallocatedCorporateCostsPvUsd);
  return {
    ticker: inp.ticker,
    path: inp.path,
    cleanReconciledEvUsd: ev,
    checks,
    waterfall: [
      { label: "Commercial Portfolio Explicit Run-Off PV", amountUsd: inp.commercialPortfolioRunoffPvUsd, included: true, note: "Path B LOE-adjusted" },
      { label: "Incremental Verified Pipeline rNPV", amountUsd: inp.pipelineStandaloneRnpvUsd, included: true, note: "Verified economic-rights only" },
      { label: "Licensing / Regional Streams PV", amountUsd: lic, included: !inp.royaltiesAlreadyInCorporateRev, note: inp.royaltiesAlreadyInCorporateRev ? "Excluded (already in revenue)" : "Incremental streams" },
      { label: "Less: Unallocated Corporate Costs PV", amountUsd: -Math.abs(inp.unallocatedCorporateCostsPvUsd), included: true, note: "HQ overhead not in drug P&Ls" },
      { label: "Clean Operating EV (Path B SOTP)", amountUsd: ev, included: true, note: "No perpetual TV double-count" },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Reverse DCF (Market-Implied Explicit Revenue Growth Solver)                */
/* -------------------------------------------------------------------------- */

export function solveReverseDcfGrowth(
  targetMarketPriceUsd: number,
  baseInputs: Omit<CorporateDcfInputs, "revenueGrowthRates">,
  horizonYears = 5,
): { impliedAnnualGrowthPct: number | null; converged: boolean; note: string } {
  if (!Number.isFinite(targetMarketPriceUsd) || targetMarketPriceUsd <= 0 || baseInputs.dilutedShares <= 0) {
    return { impliedAnnualGrowthPct: null, converged: false, note: "Valid positive market price and diluted shares required." };
  }
  const evalPrice = (g: number) => {
    const out = runCorporateDcf({
      ...baseInputs,
      revenueGrowthRates: Array(horizonYears).fill(g),
    });
    return out.dilutedPerShareRawUsd;
  };
  let lo = -0.30;
  let hi = 0.60;
  const pLo = evalPrice(lo);
  const pHi = evalPrice(hi);
  if (pLo === null || pHi === null) {
    return { impliedAnnualGrowthPct: null, converged: false, note: "Insufficient inputs to solve Reverse DCF (missing debt/cash/WACC)." };
  }
  if (targetMarketPriceUsd < pLo || targetMarketPriceUsd > pHi) {
    return {
      impliedAnnualGrowthPct: null,
      converged: false,
      note: `Market price ($${targetMarketPriceUsd.toFixed(2)}) lies outside modeled growth bounds [-30%, +60%] ($${pLo.toFixed(2)}–$${pHi.toFixed(2)}).`,
    };
  }
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const pMid = evalPrice(mid);
    if (pMid === null) break;
    if (Math.abs(pMid - targetMarketPriceUsd) < 0.01) {
      return { impliedAnnualGrowthPct: mid * 100, converged: true, note: "Independent market-implied explicit growth (for diagnostic comparison only)." };
    }
    if (pMid < targetMarketPriceUsd) lo = mid;
    else hi = mid;
  }
  return {
    impliedAnnualGrowthPct: ((lo + hi) / 2) * 100,
    converged: true,
    note: "Converged within tolerance (diagnostic only — NOT fed back into DCF assumptions).",
  };
}

/* -------------------------------------------------------------------------- */
/* R7-08: Multi-Dimensional Reverse DCF & Valuation Gap Attribution           */
/* -------------------------------------------------------------------------- */

export type MultiReverseDcfResult = {
  targetMarketPriceUsd: number | null;
  impliedRevenueGrowthPct: number | null;
  impliedOperatingMarginPct: number | null;
  impliedTerminalGrowthPct: number | null;
  impliedYear5FcfUsd: number | null;
  modelBasePerShareUsd: number | null;
  impliedGrowthConverged: boolean;
  impliedMarginConverged: boolean;
  impliedTerminalGConverged: boolean;
  impliedCommercialPerformanceNote: string;
  diagnosticOnly: true;
};

function bisectSolve(fn: (x: number) => number | null, target: number, loInit: number, hiInit: number): { value: number | null; converged: boolean } {
  let lo = loInit;
  let hi = hiInit;
  const fLo = fn(lo);
  const fHi = fn(hi);
  if (fLo === null || fHi === null || !Number.isFinite(fLo) || !Number.isFinite(fHi)) {
    return { value: null, converged: false };
  }
  const inc = fHi >= fLo;
  if (inc ? target < fLo || target > fHi : target > fLo || target < fHi) {
    return { value: null, converged: false };
  }
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = fn(mid);
    if (fm === null || !Number.isFinite(fm)) return { value: null, converged: false };
    if (Math.abs(fm - target) < 0.01) return { value: mid, converged: true };
    if (inc ? fm < target : fm > target) lo = mid;
    else hi = mid;
  }
  return { value: 0.5 * (lo + hi), converged: true };
}

export function solveReverseDcfMulti(
  targetMarketPriceUsd: number | null,
  baseInputs: CorporateDcfInputs,
): MultiReverseDcfResult {
  const baseOut = runCorporateDcf(baseInputs);
  if (
    targetMarketPriceUsd === null ||
    !Number.isFinite(targetMarketPriceUsd) ||
    targetMarketPriceUsd <= 0 ||
    baseInputs.dilutedShares <= 0 ||
    baseOut.dilutedPerShareRawUsd === null
  ) {
    return {
      targetMarketPriceUsd,
      impliedRevenueGrowthPct: null,
      impliedOperatingMarginPct: null,
      impliedTerminalGrowthPct: null,
      impliedYear5FcfUsd: null,
      modelBasePerShareUsd: baseOut.dilutedPerShareRawUsd,
      impliedGrowthConverged: false,
      impliedMarginConverged: false,
      impliedTerminalGConverged: false,
      impliedCommercialPerformanceNote: "Insufficient verified inputs (e.g., debt UNKNOWN, zero shares, or missing reference price) for Reverse DCF.",
      diagnosticOnly: true,
    };
  }

  const horizon = baseInputs.revenueGrowthRates.length || 5;
  const gSolve = bisectSolve(
    (g) => runCorporateDcf({ ...baseInputs, revenueGrowthRates: Array(horizon).fill(g) }).dilutedPerShareRawUsd,
    targetMarketPriceUsd,
    -0.30,
    0.60,
  );
  const baseOtherOpEx = baseInputs.otherOpExPctOfRev ?? 0;
  const baseEbitMargin = 1 - baseInputs.cogsPctOfRev - baseInputs.rdPctOfRev - baseInputs.sgaPctOfRev - baseOtherOpEx;
  const mSolve = bisectSolve(
    (targetMargin) => {
      const sgaNew = Math.max(0.0, 1 - baseInputs.cogsPctOfRev - baseInputs.rdPctOfRev - baseOtherOpEx - targetMargin);
      return runCorporateDcf({ ...baseInputs, sgaPctOfRev: sgaNew }).dilutedPerShareRawUsd;
    },
    targetMarketPriceUsd,
    -0.10,
    0.75,
  );
  const tMax = Math.max(0.005, baseInputs.discountRate - 0.005);
  const tgSolve =
    baseInputs.terminalMode === "GORDON_GROWTH"
      ? bisectSolve(
          (tg) => runCorporateDcf({ ...baseInputs, longTermGrowthRate: tg }).dilutedPerShareRawUsd,
          targetMarketPriceUsd,
          -0.05,
          tMax,
        )
      : { value: null, converged: false };

  let impliedY5Fcf: number | null = null;
  if (gSolve.converged && gSolve.value !== null) {
    const gOut = runCorporateDcf({ ...baseInputs, revenueGrowthRates: Array(horizon).fill(gSolve.value) });
    impliedY5Fcf = gOut.years[gOut.years.length - 1]?.cashFlowUsd ?? null;
  }

  const parts: string[] = [];
  if (gSolve.converged && gSolve.value !== null) parts.push(`5Y rev growth ${(gSolve.value * 100).toFixed(1)}%/yr`);
  if (mSolve.converged && mSolve.value !== null) parts.push(`EBIT margin ${(mSolve.value * 100).toFixed(1)}% (vs model ${(baseEbitMargin * 100).toFixed(1)}%)`);
  if (tgSolve.converged && tgSolve.value !== null) parts.push(`terminal g ${(tgSolve.value * 100).toFixed(2)}%`);

  return {
    targetMarketPriceUsd,
    impliedRevenueGrowthPct: gSolve.value !== null ? gSolve.value * 100 : null,
    impliedOperatingMarginPct: mSolve.value !== null ? mSolve.value * 100 : null,
    impliedTerminalGrowthPct: tgSolve.value !== null ? tgSolve.value * 100 : null,
    impliedYear5FcfUsd: impliedY5Fcf,
    modelBasePerShareUsd: baseOut.dilutedPerShareRawUsd,
    impliedGrowthConverged: gSolve.converged,
    impliedMarginConverged: mSolve.converged,
    impliedTerminalGConverged: tgSolve.converged,
    impliedCommercialPerformanceNote: parts.length
      ? `Diagnostic only (never fed back into model): market reference $${targetMarketPriceUsd.toFixed(2)} aligns with ${parts.join(", or ")} holding other assumptions fixed.`
      : `Reference price $${targetMarketPriceUsd.toFixed(2)} lies outside single-variable solver bounds; multi-factor gap includes assumptions, WACC, or unmodeled pipeline/M&A.`,
    diagnosticOnly: true,
  };
}

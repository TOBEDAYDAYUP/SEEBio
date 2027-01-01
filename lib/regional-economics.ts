/**
 * Round 5 Regional Economic Rights, Territory Resolution & Waterfall Engine.
 *
 * Models multi-dimensional rights: Drug x Indication x Territory x Agreement x Time.
 * Keeps regional deterministic cash flows strictly separated from MCTS stochastic
 * decision trees. Never double-counts overlapping markets and never assumes 100%
 * ownership for unverified or uncovered territories.
 */

export type CanonicalRegion =
  | "US"
  | "CA"
  | "EU"
  | "UK"
  | "OTHER_EUROPE"
  | "CN"
  | "HK_MO_TW"
  | "JP"
  | "ROW";

export const ALL_CANONICAL_REGIONS: readonly CanonicalRegion[] = [
  "US",
  "CA",
  "EU",
  "UK",
  "OTHER_EUROPE",
  "CN",
  "HK_MO_TW",
  "JP",
  "ROW",
] as const;

export const TERRITORY_MACROS: Record<string, CanonicalRegion[]> = {
  US: ["US"],
  UNITED_STATES: ["US"],
  CA: ["CA"],
  CANADA: ["CA"],
  NORTH_AMERICA: ["US", "CA"],
  EU: ["EU"],
  EUROPEAN_UNION: ["EU"],
  UK: ["UK"],
  UNITED_KINGDOM: ["UK"],
  OTHER_EUROPE: ["OTHER_EUROPE"],
  EUROPE: ["EU", "UK", "OTHER_EUROPE"],
  CN: ["CN"],
  CHINA: ["CN"],
  HK_MO_TW: ["HK_MO_TW"],
  GREATER_CHINA: ["CN", "HK_MO_TW"],
  JP: ["JP"],
  JAPAN: ["JP"],
  ROW: ["ROW"],
  REST_OF_WORLD: ["ROW"],
  WORLDWIDE: [...ALL_CANONICAL_REGIONS],
  GLOBAL: [...ALL_CANONICAL_REGIONS],
};

export type EconomicDisclosureTag =
  | "CONTRACT_DISCLOSED"
  | "COMPANY_REPORTED"
  | "HISTORICAL"
  | "USER_ASSUMPTION"
  | "UNKNOWN"
  | "ESTIMATED_RANGE";

export type RegionalInterestType =
  | "direct_product_sales"
  | "sales_based_royalty"
  | "tiered_royalty"
  | "profit_sharing"
  | "co_commercialization"
  | "cost_sharing"
  | "milestone_payments"
  | "sublicensing_income"
  | "mixed"
  | "unknown";

export type RoyaltyTierSpec = {
  salesFloorUsd: number;
  salesCeilingUsd: number | null;
  rateLowPct: number | null;
  rateHighPct: number | null;
  rateLabel?: string | null;
  disclosureStatus: EconomicDisclosureTag;
};

export type RegionalRightSpec = {
  rightId: string;
  agreementId: string;
  drugId: string;
  indicationId: string; // "ALL" or normalized indication
  territoryCode: string; // e.g. "US", "WORLDWIDE_EX_US", "GREATER_CHINA", "EUROPE"
  excludedRegions?: CanonicalRegion[];
  rightsHolder: string;
  counterparty: string | null;
  interestType: RegionalInterestType;
  profitSharePct?: number | null; // 0..100 (% of Eligible Profit, NOT Net Sales!)
  profitBasis?: string | null;
  costSharePct?: number | null; // 0..100 (% of Shared/Dev/Commercial cost)
  costCategory?: string | null;
  royaltyTiers?: RoyaltyTierSpec[];
  milestoneReceiptsUsd?: number;
  milestonePaymentsUsd?: number;
  sublicensingSharePct?: number | null;
  effectiveDate?: string | null;
  terminationDate?: string | null;
  precedenceRank?: number; // higher wins (e.g., amendment > original, reversion > license)
  exclusivity?: string | null;
  reportingCurrency?: string;
  sourceUrl?: string | null;
  sourceSection?: string | null;
  verificationStatus: "VERIFIED" | "PARTIAL" | "UNVERIFIED" | "TERMINATED";
  disclosureStatus: EconomicDisclosureTag;
};

export type TerritoryResolutionIssue = {
  code:
    | "OVERLAPPING_TERRITORY"
    | "MISSING_TERRITORY"
    | "UNSUPPORTED_AGREEMENT"
    | "MISSING_COST_BASIS"
    | "UNDEFINED_ROYALTY"
    | "DOUBLE_COUNTING_PREVENTED"
    | "HISTORICAL_VALIDITY"
    | "CURRENCY_MISMATCH"
    | "OWNERSHIP_CONFLICT";
  region?: CanonicalRegion;
  message: string;
  rightIds?: string[];
};

/**
 * Expand a territory code (incl. WORLDWIDE_EX_* patterns) into unique canonical disjoint regions.
 */
export function expandTerritory(
  territoryCode: string,
  explicitExclusions: CanonicalRegion[] = [],
): CanonicalRegion[] {
  const norm = territoryCode.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  const excl = new Set<CanonicalRegion>(explicitExclusions);

  if (norm.startsWith("WORLDWIDE_EX_") || norm.startsWith("GLOBAL_EX_")) {
    const tail = norm.replace(/^(WORLDWIDE|GLOBAL)_EX_/, "");
    const tailRegions = TERRITORY_MACROS[tail] ?? [];
    for (const r of tailRegions) excl.add(r);
    return ALL_CANONICAL_REGIONS.filter((r) => !excl.has(r));
  }
  if (norm === "EX_US" || norm === "OUTSIDE_US" || norm === "OUTSIDE_UNITED_STATES") {
    excl.add("US");
    return ALL_CANONICAL_REGIONS.filter((r) => !excl.has(r));
  }
  if (norm === "EX_CHINA" || norm === "EX_GREATER_CHINA") {
    if (norm === "EX_GREATER_CHINA") {
      excl.add("CN");
      excl.add("HK_MO_TW");
    } else {
      excl.add("CN");
    }
    return ALL_CANONICAL_REGIONS.filter((r) => !excl.has(r));
  }

  const base = TERRITORY_MACROS[norm] ?? [];
  return base.filter((r) => !excl.has(r));
}

export function isRightActiveOnDate(r: RegionalRightSpec, asOfIso: string): boolean {
  if (r.verificationStatus === "TERMINATED") return false;
  if (r.effectiveDate && r.effectiveDate.slice(0, 10) > asOfIso.slice(0, 10)) return false;
  if (r.terminationDate && r.terminationDate.slice(0, 10) < asOfIso.slice(0, 10)) return false;
  return true;
}

export type ResolvedTerritoryMap = {
  asOf: string;
  drugId: string;
  indicationId: string;
  byRegion: Record<CanonicalRegion, RegionalRightSpec | null>;
  conflicts: Record<CanonicalRegion, RegionalRightSpec[]>;
  uncoveredRegions: CanonicalRegion[];
  issues: TerritoryResolutionIssue[];
};

/**
 * Resolve active, non-overlapping territory rights on `asOf` for Drug x Indication.
 * Higher `precedenceRank`, then later `effectiveDate`, then more specific indication/territory wins.
 * Same-rank overlapping active agreements are flagged as OWNERSHIP_CONFLICT and never summed twice.
 */
export function resolveTerritories(params: {
  drugId: string;
  indicationId?: string;
  asOf: string;
  rights: RegionalRightSpec[];
  expectedCurrency?: string;
}): ResolvedTerritoryMap {
  const ind = (params.indicationId || "ALL").trim().toUpperCase();
  const issues: TerritoryResolutionIssue[] = [];
  const byRegion = {} as Record<CanonicalRegion, RegionalRightSpec | null>;
  const conflicts = {} as Record<CanonicalRegion, RegionalRightSpec[]>;
  for (const reg of ALL_CANONICAL_REGIONS) {
    byRegion[reg] = null;
    conflicts[reg] = [];
  }

  const matching = params.rights.filter((r) => {
    if (r.drugId.trim().toLowerCase() !== params.drugId.trim().toLowerCase()) return false;
    const rInd = (r.indicationId || "ALL").trim().toUpperCase();
    if (rInd !== "ALL" && ind !== "ALL" && rInd !== ind) return false;
    if (!isRightActiveOnDate(r, params.asOf)) {
      issues.push({
        code: "HISTORICAL_VALIDITY",
        message: `Excluded inactive/terminated right ${r.rightId} on asOf=${params.asOf}.`,
        rightIds: [r.rightId],
      });
      return false;
    }
    if (
      params.expectedCurrency &&
      r.reportingCurrency &&
      r.reportingCurrency.toUpperCase() !== params.expectedCurrency.toUpperCase()
    ) {
      issues.push({
        code: "CURRENCY_MISMATCH",
        message: `Right ${r.rightId} currency (${r.reportingCurrency}) differs from expected (${params.expectedCurrency}).`,
        rightIds: [r.rightId],
      });
    }
    return true;
  });

  // Collect candidates per canonical disjoint region
  const candidates = {} as Record<CanonicalRegion, Array<{ right: RegionalRightSpec; span: number; specInd: number }>>;
  for (const reg of ALL_CANONICAL_REGIONS) candidates[reg] = [];

  for (const r of matching) {
    const regions = expandTerritory(r.territoryCode, r.excludedRegions ?? []);
    if (!regions.length) {
      issues.push({
        code: "UNSUPPORTED_AGREEMENT",
        message: `Unrecognized territory code '${r.territoryCode}' on right ${r.rightId}.`,
        rightIds: [r.rightId],
      });
      continue;
    }
    const specInd = (r.indicationId || "ALL").toUpperCase() === "ALL" ? 0 : 1;
    for (const reg of regions) {
      candidates[reg].push({ right: r, span: regions.length, specInd });
    }
  }

  const uncoveredRegions: CanonicalRegion[] = [];
  for (const reg of ALL_CANONICAL_REGIONS) {
    const list = candidates[reg];
    if (!list.length) {
      uncoveredRegions.push(reg);
      continue;
    }
    // Sort by precedenceRank desc, indication specificity desc, narrower territory span asc, effectiveDate desc
    list.sort((a, b) => {
      const pr = (b.right.precedenceRank ?? 10) - (a.right.precedenceRank ?? 10);
      if (pr !== 0) return pr;
      const si = b.specInd - a.specInd;
      if (si !== 0) return si;
      const sp = a.span - b.span; // US (1) beats North America (2)
      if (sp !== 0) return sp;
      return (b.right.effectiveDate ?? "").localeCompare(a.right.effectiveDate ?? "");
    });

    if (list.length > 1) {
      const top = list[0];
      const runner = list[1];
      const samePriorityTie =
        (top.right.precedenceRank ?? 10) === (runner.right.precedenceRank ?? 10) &&
        top.specInd === runner.specInd &&
        top.span === runner.span &&
        (top.right.effectiveDate ?? "") === (runner.right.effectiveDate ?? "");
      if (samePriorityTie) {
        conflicts[reg] = list.map((x) => x.right);
        issues.push({
          code: "OWNERSHIP_CONFLICT",
          region: reg,
          message: `Unresolved tie-rank ownership conflict in ${reg}: ${list.map((x) => x.right.rightId).join(" vs ")}.`,
          rightIds: list.map((x) => x.right.rightId),
        });
        byRegion[reg] = null; // Refuse to guess or double-count!
        continue;
      }
      issues.push({
        code: "DOUBLE_COUNTING_PREVENTED",
        region: reg,
        message: `Overlapping territory in ${reg}; resolved to ${top.right.rightId} (${top.right.territoryCode}) over ${runner.right.rightId} (${runner.right.territoryCode}).`,
        rightIds: [top.right.rightId, runner.right.rightId],
      });
    }
    byRegion[reg] = list[0].right;
  }

  if (uncoveredRegions.length > 0) {
    issues.push({
      code: "MISSING_TERRITORY",
      message: `No verified agreement covers: ${uncoveredRegions.join(", ")} (kept UNKNOWN, never defaulted to 100%).`,
    });
  }

  return {
    asOf: params.asOf,
    drugId: params.drugId,
    indicationId: ind,
    byRegion,
    conflicts,
    uncoveredRegions,
    issues,
  };
}

export type RegionalSalesInputs = {
  grossSalesUsd: number;
  grossToNetPct?: number; // e.g. 25 means 25% rebate/discount -> netSales = gross * 0.75
  cogsPctOfNet?: number;
  distributionExpenseUsd?: number;
  commercialExpenseUsd?: number;
  sharedDevExpenseUsd?: number; // only shared portion applicable to contract cost-sharing
  otherEligibleCostsUsd?: number;
  sublicensingIncomeUsd?: number;
  taxRatePct?: number;
  isUserAssumption?: boolean;
};

export type RegionWaterfallOutput = {
  region: CanonicalRegion;
  rightId: string | null;
  interestType: RegionalInterestType;
  disclosureStatus: EconomicDisclosureTag;
  grossSalesUsd: number;
  netSalesUsd: number;
  eligibleCostsUsd: number | null;
  eligibleProfitUsd: number | null;
  companyProfitShareLowUsd: number | null;
  companyProfitShareHighUsd: number | null;
  royaltyLowUsd: number | null;
  royaltyHighUsd: number | null;
  sharedDevCostBearerUsd: number;
  milestoneNetUsd: number;
  sublicensingBenefitUsd: number;
  netPreTaxBenefitLowUsd: number | null;
  netPreTaxBenefitHighUsd: number | null;
  netAfterTaxBenefitLowUsd: number | null;
  netAfterTaxBenefitHighUsd: number | null;
  unknownTerms: string[];
  formulaNote: string;
};

export type GlobalRegionalWaterfallResult = {
  drugId: string;
  asOf: string;
  byRegion: RegionWaterfallOutput[];
  knownEconomicBenefitLowUsd: number;
  knownEconomicBenefitHighUsd: number;
  unknownExposureNetSalesUsd: number;
  coveredRegionsCount: number;
  unknownRegionsCount: number;
  valuationClassification: "COMPLETE_REGIONAL_SCENARIO" | "PARTIAL_REGIONAL_SCENARIO" | "UNVERIFIED_RIGHTS";
  requiredAssumptions: string[];
  issues: TerritoryResolutionIssue[];
};

/** Compute progressive tiered royalties strictly bracket-by-bracket. */
export function computeProgressiveTieredRoyalties(
  netSalesUsd: number,
  tiers: RoyaltyTierSpec[],
): { lowUsd: number | null; highUsd: number | null; incomplete: boolean } {
  if (!tiers.length) return { lowUsd: null, highUsd: null, incomplete: true };
  const sorted = [...tiers].sort((a, b) => a.salesFloorUsd - b.salesFloorUsd);
  let low = 0;
  let high = 0;
  let incomplete = false;
  for (const t of sorted) {
    if (netSalesUsd <= t.salesFloorUsd) continue;
    const cap = t.salesCeilingUsd === null ? netSalesUsd : Math.min(netSalesUsd, t.salesCeilingUsd);
    const bracketSales = Math.max(0, cap - t.salesFloorUsd);
    if (bracketSales <= 0) continue;
    if (t.rateLowPct === null || t.rateHighPct === null) {
      incomplete = true;
      continue;
    }
    low += bracketSales * (Math.max(0, t.rateLowPct) / 100);
    high += bracketSales * (Math.max(t.rateLowPct, t.rateHighPct) / 100);
  }
  if (incomplete) return { lowUsd: null, highUsd: null, incomplete: true };
  return { lowUsd: low, highUsd: high, incomplete: false };
}

export function computeRegionalWaterfall(params: {
  resolution: ResolvedTerritoryMap;
  salesByRegion: Partial<Record<CanonicalRegion, RegionalSalesInputs>>;
  /** Optional milestone receipts/payments booked at global/agreement level (deduped once). */
  agreementLevelMilestoneNetUsd?: number;
}): GlobalRegionalWaterfallResult {
  const outputs: RegionWaterfallOutput[] = [];
  const allIssues = [...params.resolution.issues];
  const reqAssumptions = new Set<string>();
  let knownLow = 0;
  let knownHigh = 0;
  let unknownExposureSales = 0;
  let coveredCount = 0;
  let unknownCount = 0;

  for (const reg of ALL_CANONICAL_REGIONS) {
    const right = params.resolution.byRegion[reg];
    const inp = params.salesByRegion[reg];
    const gross = Math.max(0, inp?.grossSalesUsd ?? 0);
    const gtn = Math.max(0, Math.min(100, inp?.grossToNetPct ?? 0)) / 100;
    const netSales = gross * (1 - gtn);
    const cogs = netSales * (Math.max(0, Math.min(100, inp?.cogsPctOfNet ?? 0)) / 100);
    const dist = Math.max(0, inp?.distributionExpenseUsd ?? 0);
    const comm = Math.max(0, inp?.commercialExpenseUsd ?? 0);
    const otherElig = Math.max(0, inp?.otherEligibleCostsUsd ?? 0);
    const sharedDev = Math.max(0, inp?.sharedDevExpenseUsd ?? 0);
    const subLic = Math.max(0, inp?.sublicensingIncomeUsd ?? 0);
    const tax = Math.max(0, Math.min(100, inp?.taxRatePct ?? 0)) / 100;

    if (!right) {
      if (netSales > 0) unknownExposureSales += netSales;
      unknownCount += 1;
      reqAssumptions.add(`Verify agreement ownership & terms for ${reg}`);
      outputs.push({
        region: reg,
        rightId: null,
        interestType: "unknown",
        disclosureStatus: "UNKNOWN",
        grossSalesUsd: gross,
        netSalesUsd: netSales,
        eligibleCostsUsd: null,
        eligibleProfitUsd: null,
        companyProfitShareLowUsd: null,
        companyProfitShareHighUsd: null,
        royaltyLowUsd: null,
        royaltyHighUsd: null,
        sharedDevCostBearerUsd: 0,
        milestoneNetUsd: 0,
        sublicensingBenefitUsd: 0,
        netPreTaxBenefitLowUsd: null,
        netPreTaxBenefitHighUsd: null,
        netAfterTaxBenefitLowUsd: null,
        netAfterTaxBenefitHighUsd: null,
        unknownTerms: ["No verified agreement covering this region"],
        formulaNote: "Excluded from known economic benefit (NOT assumed $0 or 100%).",
      });
      continue;
    }

    coveredCount += 1;
    const unknownTerms: string[] = [];
    const devCostBearer =
      right.costSharePct !== null && right.costSharePct !== undefined
        ? sharedDev * (Math.max(0, Math.min(100, right.costSharePct)) / 100)
        : 0;
    const milestoneNet = (right.milestoneReceiptsUsd ?? 0) - (right.milestonePaymentsUsd ?? 0);
    const subLicBen =
      right.sublicensingSharePct !== null && right.sublicensingSharePct !== undefined
        ? subLic * (Math.max(0, Math.min(100, right.sublicensingSharePct)) / 100)
        : 0;

    const statusTag: EconomicDisclosureTag = inp?.isUserAssumption
      ? "USER_ASSUMPTION"
      : right.disclosureStatus;

    let eligCosts: number | null = null;
    let eligProfit: number | null = null;
    let psLow: number | null = null;
    let psHigh: number | null = null;
    let royLow: number | null = null;
    let royHigh: number | null = null;
    let preTaxLow: number | null = null;
    let preTaxHigh: number | null = null;
    let formulaNote = "";

    if (right.interestType === "direct_product_sales") {
      eligCosts = cogs + dist + comm + otherElig;
      eligProfit = netSales - eligCosts;
      // Direct 100% commercial ownership in this region (distinct from profit_sharing!)
      preTaxLow = eligProfit - devCostBearer + milestoneNet + subLicBen;
      preTaxHigh = preTaxLow;
      formulaNote = "Direct regional sales: (Net Sales - COGS - Dist - Commercial - Other) - Shared Dev + Milestones";
    } else if (
      right.interestType === "profit_sharing" ||
      right.interestType === "co_commercialization"
    ) {
      if (right.profitSharePct === null || right.profitSharePct === undefined) {
        unknownTerms.push("Profit-sharing percentage undisclosed");
        allIssues.push({
          code: "MISSING_COST_BASIS",
          region: reg,
          message: `Profit-share % missing for ${right.rightId} in ${reg}.`,
          rightIds: [right.rightId],
        });
      } else {
        // IMPORTANT: 50% Profit Sharing != 50% Net Sales!
        // Eligible profit deducts commercial/COGS/distribution expenses ONCE inside profit pool.
        eligCosts = cogs + dist + comm + otherElig;
        eligProfit = netSales - eligCosts;
        const pct = Math.max(0, Math.min(100, right.profitSharePct)) / 100;
        psLow = eligProfit * pct;
        psHigh = psLow;
        // NOTE: Do NOT deduct `comm` a second time via costSharePct! Only separate shared R&D (`sharedDev`).
        preTaxLow = psLow - devCostBearer + milestoneNet + subLicBen;
        preTaxHigh = psHigh - devCostBearer + milestoneNet + subLicBen;
        formulaNote = `Eligible Profit = Net Sales - Eligible Costs (${(pct * 100).toFixed(1)}% share); no double deduction of commercial expense.`;
      }
    } else if (
      right.interestType === "sales_based_royalty" ||
      right.interestType === "tiered_royalty"
    ) {
      const tiers = right.royaltyTiers ?? [];
      const tr = computeProgressiveTieredRoyalties(netSales, tiers);
      if (tr.incomplete || tr.lowUsd === null || tr.highUsd === null) {
        unknownTerms.push("Exact numeric royalty tier rate undisclosed/redacted");
        allIssues.push({
          code: "UNDEFINED_ROYALTY",
          region: reg,
          message: `Royalty rate range missing or incomplete for ${right.rightId} in ${reg}.`,
          rightIds: [right.rightId],
        });
        reqAssumptions.add(`Supply explicit royalty % assumption for ${right.drugId} (${reg})`);
      } else {
        royLow = tr.lowUsd;
        royHigh = tr.highUsd;
        preTaxLow = royLow - devCostBearer + milestoneNet + subLicBen;
        preTaxHigh = royHigh - devCostBearer + milestoneNet + subLicBen;
        formulaNote = "Progressive tiered royalty = Sum(bracket Net Sales * tier rate %) - Shared Dev + Milestones";
      }
    } else {
      unknownTerms.push(`Interest type '${right.interestType}' requires explicit assumption`);
    }

    if (preTaxLow !== null && preTaxHigh !== null) {
      const aftLow = preTaxLow * (1 - tax);
      const aftHigh = preTaxHigh * (1 - tax);
      knownLow += aftLow;
      knownHigh += aftHigh;
      outputs.push({
        region: reg,
        rightId: right.rightId,
        interestType: right.interestType,
        disclosureStatus: statusTag,
        grossSalesUsd: gross,
        netSalesUsd: netSales,
        eligibleCostsUsd: eligCosts,
        eligibleProfitUsd: eligProfit,
        companyProfitShareLowUsd: psLow,
        companyProfitShareHighUsd: psHigh,
        royaltyLowUsd: royLow,
        royaltyHighUsd: royHigh,
        sharedDevCostBearerUsd: devCostBearer,
        milestoneNetUsd: milestoneNet,
        sublicensingBenefitUsd: subLicBen,
        netPreTaxBenefitLowUsd: preTaxLow,
        netPreTaxBenefitHighUsd: preTaxHigh,
        netAfterTaxBenefitLowUsd: aftLow,
        netAfterTaxBenefitHighUsd: aftHigh,
        unknownTerms,
        formulaNote,
      });
    } else {
      if (netSales > 0) unknownExposureSales += netSales;
      outputs.push({
        region: reg,
        rightId: right.rightId,
        interestType: right.interestType,
        disclosureStatus: "UNKNOWN",
        grossSalesUsd: gross,
        netSalesUsd: netSales,
        eligibleCostsUsd: eligCosts,
        eligibleProfitUsd: eligProfit,
        companyProfitShareLowUsd: null,
        companyProfitShareHighUsd: null,
        royaltyLowUsd: null,
        royaltyHighUsd: null,
        sharedDevCostBearerUsd: devCostBearer,
        milestoneNetUsd: milestoneNet,
        sublicensingBenefitUsd: subLicBen,
        netPreTaxBenefitLowUsd: null,
        netPreTaxBenefitHighUsd: null,
        netAfterTaxBenefitLowUsd: null,
        netAfterTaxBenefitHighUsd: null,
        unknownTerms,
        formulaNote: "Incomplete contractual terms — preserved as UNKNOWN (never defaulted).",
      });
    }
  }

  const agrMs = params.agreementLevelMilestoneNetUsd ?? 0;
  knownLow += agrMs;
  knownHigh += agrMs;

  const hasAnyKnown = outputs.some((o) => o.netAfterTaxBenefitLowUsd !== null);
  const allComplete = outputs.every((o) => o.netAfterTaxBenefitLowUsd !== null || o.netSalesUsd === 0);
  const classification = !hasAnyKnown
    ? "UNVERIFIED_RIGHTS"
    : allComplete && unknownCount === 0
      ? "COMPLETE_REGIONAL_SCENARIO"
      : "PARTIAL_REGIONAL_SCENARIO";

  return {
    drugId: params.resolution.drugId,
    asOf: params.resolution.asOf,
    byRegion: outputs,
    knownEconomicBenefitLowUsd: knownLow,
    knownEconomicBenefitHighUsd: knownHigh,
    unknownExposureNetSalesUsd: unknownExposureSales,
    coveredRegionsCount: coveredCount,
    unknownRegionsCount: unknownCount,
    valuationClassification: classification,
    requiredAssumptions: [...reqAssumptions],
    issues: allIssues,
  };
}

/** Restrict legacy scalar economicShare ONLY to uniform worldwide structures. */
export function isScalarCompatibilityAllowed(rights: RegionalRightSpec[], asOf: string): boolean {
  const active = rights.filter((r) => isRightActiveOnDate(r, asOf));
  if (active.length !== 1) return false;
  const expanded = expandTerritory(active[0].territoryCode, active[0].excludedRegions ?? []);
  return (
    expanded.length === ALL_CANONICAL_REGIONS.length &&
    (active[0].interestType === "direct_product_sales" ||
      active[0].interestType === "profit_sharing" ||
      active[0].interestType === "co_commercialization")
  );
}

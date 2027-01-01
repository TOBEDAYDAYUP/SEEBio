import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  classifyCompanyValuationModel,
  computeTerminalValue,
  computeWacc,
  runCorporateDcf,
  runProductPatentAdjustedDcf,
  runValuationOverlapAudit,
  solveReverseDcfGrowth,
} = require("../lib/institutional-valuation.ts");
const { computeProgressiveTieredRoyalties, computeRegionalWaterfall, resolveTerritories } = require("../lib/regional-economics.ts");

const baseDcf = {
  ticker: "TEST",
  cashFlowMode: "FCFF" as const,
  discountRateBasis: "WACC" as const,
  discountRate: 0.08,
  baseRevenueUsd: 1_000_000_000,
  revenueGrowthRates: [0.05, 0.05, 0.05, 0.05, 0.05],
  cogsPctOfRev: 0.2,
  rdPctOfRev: 0.2,
  sgaPctOfRev: 0.2,
  daPctOfRev: 0.04,
  capexPctOfRev: 0.04,
  nwcPctOfDeltaRev: 0.08,
  taxRate: 0.21,
  terminalMode: "GORDON_GROWTH" as const,
  longTermGrowthRate: 0.02,
  terminalRoic: 0.15,
  eligibleCashUsd: 200_000_000,
  financialDebtUsd: 100_000_000,
  debtStatus: "VERIFIED_POSITIVE" as const,
  basicShares: 100_000_000,
  dilutedShares: 105_000_000,
};

test("1-4. Zero growth, negative growth, WACC = g, and WACC < g guards", () => {
  const zeroG = runCorporateDcf({ ...baseDcf, revenueGrowthRates: [0, 0, 0, 0, 0], longTermGrowthRate: 0 });
  assert.equal(zeroG.terminal.status, "VALID");
  assert.ok(zeroG.enterpriseValueUsd! > 0);

  const negG = runCorporateDcf({ ...baseDcf, revenueGrowthRates: [-0.05, -0.05, -0.05, -0.05, -0.05], longTermGrowthRate: -0.02 });
  assert.equal(negG.terminal.status, "VALID");
  assert.ok(negG.enterpriseValueUsd! < zeroG.enterpriseValueUsd!);

  const eqWaccG = computeTerminalValue({ mode: "GORDON_GROWTH", terminalYearFcffUsd: 100, discountRate: 0.05, forecastYears: 5, longTermGrowthRate: 0.05 });
  assert.equal(eqWaccG.status, "INVALID_WACC_LE_G");
  assert.equal(eqWaccG.discountedTerminalValueUsd, null);

  const ltWaccG = computeTerminalValue({ mode: "GORDON_GROWTH", terminalYearFcffUsd: 100, discountRate: 0.04, forecastYears: 5, longTermGrowthRate: 0.05 });
  assert.equal(ltWaccG.status, "INVALID_WACC_LE_G");
  assert.equal(ltWaccG.discountedTerminalValueUsd, null);
});

test("5-8. Negative FCFF, negative net cash, positive net cash, and negative equity residual", () => {
  const negFcf = runCorporateDcf({ ...baseDcf, cogsPctOfRev: 0.7, rdPctOfRev: 0.4, sgaPctOfRev: 0.3 });
  assert.ok(negFcf.explicitCashFlowPvUsd < 0);
  assert.ok(negFcf.rawResidualEquityUsd! < 0);
  assert.equal(negFcf.limitedLiabilityEquityFloorUsd, 0);
  assert.equal(negFcf.outcomeStatus, "FINANCING_DEFICIT");

  const negNetCash = runCorporateDcf({ ...baseDcf, eligibleCashUsd: 50_000_000, financialDebtUsd: 10_000_000_000 });
  assert.ok(negNetCash.rawResidualEquityUsd! < 0);
  assert.equal(negNetCash.limitedLiabilityEquityFloorUsd, 0);
  assert.equal(negNetCash.outcomeStatus, "DISTRESS_SCENARIO");

  const posNetCash = runCorporateDcf({ ...baseDcf, eligibleCashUsd: 500_000_000, financialDebtUsd: 0, debtStatus: "VERIFIED_ZERO" });
  assert.equal(posNetCash.outcomeStatus, "COMPLETE_SCENARIO");
  assert.ok(posNetCash.rawResidualEquityUsd! > posNetCash.enterpriseValueUsd!);
});

test("9-10. Missing terminal inputs and missing/unknown debt suppress equity value", () => {
  const missTv = runCorporateDcf({ ...baseDcf, terminalMode: "EXIT_MULTIPLE", exitMultiple: null });
  assert.equal(missTv.terminal.status, "MISSING_INPUTS");
  assert.equal(missTv.outcomeStatus, "INSUFFICIENT_EVIDENCE");
  assert.equal(missTv.rawResidualEquityUsd, null);

  const missDebt = runCorporateDcf({ ...baseDcf, financialDebtUsd: null, debtStatus: "UNKNOWN" });
  assert.equal(missDebt.rawResidualEquityUsd, null);
  assert.equal(missDebt.outcomeStatus, "INSUFFICIENT_EVIDENCE");
});

test("11-12. Unknown royalty and multiple territories in regional engine", () => {
  const res = resolveTerritories({
    drugId: "d1",
    asOf: "2026-12-31",
    rights: [
      { rightId: "r1", agreementId: "a1", drugId: "d1", indicationId: "ALL", territoryCode: "US", rightsHolder: "X", counterparty: "Y", interestType: "profit_sharing", profitSharePct: 50, verificationStatus: "VERIFIED", disclosureStatus: "CONTRACT_DISCLOSED" },
      { rightId: "r2", agreementId: "a1", drugId: "d1", indicationId: "ALL", territoryCode: "EU", rightsHolder: "X", counterparty: "Y", interestType: "sales_based_royalty", royaltyTiers: [{ salesFloorUsd: 0, salesCeilingUsd: null, rateLowPct: null, rateHighPct: null, disclosureStatus: "UNKNOWN" }], verificationStatus: "PARTIAL", disclosureStatus: "UNKNOWN" },
    ],
  });
  const wf = computeRegionalWaterfall({ resolution: res, salesByRegion: { US: { grossSalesUsd: 100e6 }, EU: { grossSalesUsd: 100e6 } } });
  assert.equal(wf.byRegion.find((r: { region: string }) => r.region === "EU")?.netPreTaxBenefitLowUsd, null);
  assert.equal(computeProgressiveTieredRoyalties(100e6, []).incomplete, true);
});

test("13-14. Patent expiration erosion (never instant $0) and partial ownership classification", () => {
  const prod = runProductPatentAdjustedDcf({
    drugName: "DrugX",
    isBiologic: true,
    hist_sales_usd: undefined as unknown as number,
    historicalAnnualSalesUsd: 1_000_000_000,
    historicalGrowthRate: 0.05,
    patentExpiryYear: 2028,
    regulatoryExclusivityYear: 2029,
    expectedCompetitiveEntryYear: null,
    baseYear: 2026,
    horizonYears: 6,
    erosionPreset: "BASE_EROSION",
    preCliffGrowthRate: 0.05,
    operatingMarginPct: 0.3,
    taxRate: 0.21,
    discountRate: 0.09,
  } as Parameters<typeof runProductPatentAdjustedDcf>[0]);
  assert.equal(prod.effectiveLoeYear, 2029);
  const yr2029 = prod.years.find((y: { year: number }) => y.year === 2029)!;
  assert.equal(yr2029.phase, "TRANSITION");
  assert.ok(yr2029.revenueUsd > 500_000_000); // NOT $0!

  const part = runCorporateDcf({ ...baseDcf, unverifiedPipelineCount: 4, valuationPath: "PATH_B_SOTP" });
  assert.equal(part.outcomeStatus, "PARTIAL_VALUATION");
});

test("15-16. FCFF/FCFE discount basis guard, mixed financing, and WACC double-risk warning", () => {
  assert.throws(() => runCorporateDcf({ ...baseDcf, discountRateBasis: "COST_OF_EQUITY" }), /DISCOUNT_BASIS_MISMATCH/);
  assert.throws(() => runCorporateDcf({ ...baseDcf, cashFlowMode: "FCFE", discountRateBasis: "WACC" }), /DISCOUNT_BASIS_MISMATCH/);

  const fcfe = runCorporateDcf({ ...baseDcf, cashFlowMode: "FCFE", discountRateBasis: "COST_OF_EQUITY", discountRate: 0.1, interestExpenseAfterTaxUsdPerYear: 10e6, netBorrowingUsdPerYear: 5e6 });
  assert.ok(fcfe.rawResidualEquityUsd !== null && fcfe.enterpriseValueUsd === null);

  const wacc = computeWacc({
    riskFreeRate: { value: 0.052, provenance: "OBSERVED_MARKET_INPUT" },
    equityRiskPremium: { value: 0.05, provenance: "MODEL_ASSUMPTION" },
    leveredBeta: { value: 0.8, provenance: "HISTORICAL_ESTIMATE" },
    costOfDebtPreTax: { value: 0.055, provenance: "HISTORICAL_ESTIMATE" },
    marginalTaxRate: { value: 0.21, provenance: "HISTORICAL_ESTIMATE" },
    equityValueForWeights: { value: 8e9, provenance: "OBSERVED_MARKET_INPUT" },
    debtValueForWeights: { value: 2e9, provenance: "OBSERVED_MARKET_INPUT" },
    includesClinicalPosAdjustment: true,
    explicitClinicalRiskPremiumPct: 3,
  });
  assert.ok(wacc.warnings.some((w: string) => w.includes("DOUBLE_RISK_PENALTY")));
  assert.ok(Math.abs(wacc.wacc! - (0.8 * 0.092 + 0.2 * (0.055 * 0.79))) < 1e-9);
});

test("17-20. Large numerical stability, zero shares suppression, overlap audit, & Reverse DCF", () => {
  const big = runCorporateDcf({ ...baseDcf, baseRevenueUsd: 250_000_000_000, eligibleCashUsd: 50_000_000_000, financialDebtUsd: 100_000_000_000, basicShares: 5_000_000_000, dilutedShares: 5_100_000_000 });
  assert.ok(Number.isFinite(big.dilutedPerShareRawUsd!));

  const zeroSh = runCorporateDcf({ ...baseDcf, basicShares: 0, dilutedShares: 0 });
  assert.equal(zeroSh.outcomeStatus, "INSUFFICIENT_EVIDENCE");
  assert.equal(zeroSh.dilutedPerShareRawUsd, null);

  const ov = runValuationOverlapAudit({
    ticker: "BMY",
    path: "PATH_A_INTEGRATED_CORPORATE_DCF",
    corporateDcfExplicitPvUsd: 35e9,
    corporateDcfTerminalPvUsd: 134e9,
    includesOngoingRdReinvestment: true,
    commercialPortfolioRunoffPvUsd: 35e9,
    pipelineStandaloneRnpvUsd: 944.5e6,
    licensingAndRegionalPvUsd: 0,
    unallocatedCorporateCostsPvUsd: 0,
    allianceRevenueAlreadyInCorporateRev: true,
    royaltiesAlreadyInCorporateRev: true,
    cashAddedOnce: true,
    debtDeductedOnce: true,
    financingProceedsIncludedInEv: false,
    newIndicationsIncludedInCommercial: true,
  });
  assert.equal(ov.cleanReconciledEvUsd, 169e9); // $944.5M NOT double-counted!
  assert.ok(ov.checks.some((c: { status: string }) => c.status === "BLOCKED_DOUBLE_COUNT"));

  const rev = solveReverseDcfGrowth(baseDcf.baseRevenueUsd * 0.04 / 100_000_000 + 25, baseDcf, 5);
  assert.equal(rev.converged, true);

  const cls = classifyCompanyValuationModel({ ticker: "TEVA", name: "Teva Pharmaceutical", annualRevenueUsd: 17e9, productCount: 1000, activeTrialCount: 5 });
  assert.equal(cls.activeClass, "SPECIALTY_GENERICS");
});

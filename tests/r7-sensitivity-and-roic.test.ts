import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  computeTerminalValue,
  normalizeProvenance,
  runCorporateDcf,
  solveReverseDcfMulti,
} = require("../lib/institutional-valuation.ts");

const base = {
  ticker: "R7TEST",
  cashFlowMode: "FCFF" as const,
  discountRateBasis: "WACC" as const,
  discountRate: 0.085,
  baseRevenueUsd: 10_000_000_000,
  revenueGrowthRates: [0.04, 0.03, 0.02, 0.01, 0.01],
  cogsPctOfRev: 0.22,
  rdPctOfRev: 0.18,
  sgaPctOfRev: 0.24,
  daPctOfRev: 0.04,
  capexPctOfRev: 0.035,
  nwcPctOfDeltaRev: 0.08,
  taxRate: 0.21,
  terminalMode: "GORDON_GROWTH" as const,
  longTermGrowthRate: 0.02,
  terminalRoic: 0.15,
  exitMultiple: 11.0,
  exitMultipleSource: "TEST_PROXY",
  runoffErosionRate: 0.25,
  eligibleCashUsd: 2_000_000_000,
  financialDebtUsd: 1_500_000_000,
  debtStatus: "VERIFIED_POSITIVE" as const,
  basicShares: 500_000_000,
  dilutedShares: 510_000_000,
};

test("R7-02: sensitivity center cell matches main model across Path A, Path B + pipeline, and all 4 TV modes", () => {
  const pathA = runCorporateDcf({ ...base, valuationPath: "PATH_A_INTEGRATED_CORPORATE_DCF", incrementalPipelineRnpvUsd: 900e6 });
  assert.ok(Math.abs(pathA.sensitivityMatrix[2][2].evUsd! - pathA.enterpriseValueUsd!) < 1e-4);
  assert.ok(Math.abs(pathA.sensitivityMatrix[2][2].perShareUsd! - pathA.dilutedPerShareRawUsd!) < 1e-6);
  assert.equal(pathA.sensitivityMatrix[2][2].pipelineAddonUsd, 0);

  // Critical R7-02 fix: Path B SOTP MUST include incrementalPipelineRnpvUsd in EVERY sensitivity cell!
  const pathB = runCorporateDcf({ ...base, valuationPath: "PATH_B_SOTP", incrementalPipelineRnpvUsd: 900e6 });
  assert.ok(Math.abs(pathB.sensitivityMatrix[2][2].evUsd! - pathB.enterpriseValueUsd!) < 1e-4);
  assert.ok(Math.abs(pathB.sensitivityMatrix[2][2].perShareUsd! - pathB.dilutedPerShareRawUsd!) < 1e-6);
  assert.equal(pathB.sensitivityMatrix[0][0].pipelineAddonUsd, 900e6);
  assert.ok(Math.abs((pathB.sensitivityMatrix[2][2].evUsd! - pathA.sensitivityMatrix[2][2].evUsd!) - 900e6) < 1e-4);

  // EXIT_MULTIPLE mode updates matrix cleanly and matches center cell!
  const exitM = runCorporateDcf({ ...base, terminalMode: "EXIT_MULTIPLE", valuationPath: "PATH_B_SOTP", incrementalPipelineRnpvUsd: 500e6 });
  assert.equal(exitM.sensitivityMatrix[2][2].axis2Type, "EXIT_MULTIPLE");
  assert.ok(Math.abs(exitM.sensitivityMatrix[2][2].evUsd! - exitM.enterpriseValueUsd!) < 1e-4);
  assert.ok(exitM.sensitivityMatrix[2][4].evUsd! > exitM.sensitivityMatrix[2][0].evUsd!);

  // EXPLICIT_PRODUCT_RUNOFF mode
  const runoff = runCorporateDcf({ ...base, terminalMode: "EXPLICIT_PRODUCT_RUNOFF", valuationPath: "PATH_B_SOTP", incrementalPipelineRnpvUsd: 400e6 });
  assert.equal(runoff.sensitivityMatrix[2][2].axis2Type, "RUNOFF_EROSION");
  assert.ok(Math.abs(runoff.sensitivityMatrix[2][2].evUsd! - runoff.enterpriseValueUsd!) < 1e-4);

  // NO_TERMINAL_VALUE mode preserves pipeline add-on!
  const noTv = runCorporateDcf({ ...base, terminalMode: "NO_TERMINAL_VALUE", valuationPath: "PATH_B_SOTP", incrementalPipelineRnpvUsd: 750e6 });
  assert.equal(noTv.sensitivityMatrix[2][2].axis2Type, "NONE");
  assert.ok(Math.abs(noTv.sensitivityMatrix[2][2].evUsd! - noTv.enterpriseValueUsd!) < 1e-4);
  assert.ok(Math.abs(noTv.sensitivityMatrix[2][2].evUsd! - (noTv.explicitCashFlowPvUsd + 750e6)) < 1e-4);
});

test("R7-02: FCFE sensitivity matches center cell and UNKNOWN debt suppresses per-share in every FCFF cell", () => {
  const fcfe = runCorporateDcf({
    ...base,
    cashFlowMode: "FCFE",
    discountRateBasis: "COST_OF_EQUITY",
    discountRate: 0.1,
    interestExpenseAfterTaxUsdPerYear: 50e6,
    netBorrowingUsdPerYear: 10e6,
  });
  assert.equal(fcfe.sensitivityMatrix[2][2].evUsd, null);
  assert.ok(Math.abs(fcfe.sensitivityMatrix[2][2].perShareUsd! - fcfe.dilutedPerShareRawUsd!) < 1e-6);

  const unkDebt = runCorporateDcf({ ...base, financialDebtUsd: null, debtStatus: "UNKNOWN" });
  assert.equal(unkDebt.dilutedPerShareRawUsd, null);
  for (const row of unkDebt.sensitivityMatrix) {
    for (const cell of row) {
      assert.equal(cell.perShareUsd, null, "UNKNOWN debt must suppress $/sh in EVERY sensitivity cell");
      assert.ok(cell.evUsd === null || Number.isFinite(cell.evUsd));
    }
  }
});

test("R7-02: ROIC_VALUE_DRIVER terminal value embeds g / ROIC reinvestment economically", () => {
  const hiRoic = computeTerminalValue({
    mode: "GORDON_GROWTH",
    terminalYearFcffUsd: 100,
    terminalYearNopatUsd: 100,
    discountRate: 0.09,
    forecastYears: 5,
    longTermGrowthRate: 0.02,
    terminalRoic: 0.2,
    reinvestmentMode: "ROIC_VALUE_DRIVER",
  });
  const loRoic = computeTerminalValue({
    mode: "GORDON_GROWTH",
    terminalYearFcffUsd: 100,
    terminalYearNopatUsd: 100,
    discountRate: 0.09,
    forecastYears: 5,
    longTermGrowthRate: 0.02,
    terminalRoic: 0.1,
    reinvestmentMode: "ROIC_VALUE_DRIVER",
  });
  assert.equal(hiRoic.reinvestmentMode, "ROIC_VALUE_DRIVER");
  assert.ok(Math.abs(hiRoic.impliedTerminalFcffNextUsd! - (100 * 1.02 * 0.9)) < 1e-9);
  assert.ok(Math.abs(loRoic.impliedTerminalFcffNextUsd! - (100 * 1.02 * 0.8)) < 1e-9);
  assert.ok(hiRoic.discountedTerminalValueUsd! > loRoic.discountedTerminalValueUsd!);
  assert.ok(hiRoic.directFcffTvDiscountedUsd! > hiRoic.discountedTerminalValueUsd!);

  // Negative growth floors reinvestment at 0 (no phantom cash release)
  const negG = computeTerminalValue({
    mode: "GORDON_GROWTH",
    terminalYearFcffUsd: 100,
    terminalYearNopatUsd: 100,
    discountRate: 0.09,
    forecastYears: 5,
    longTermGrowthRate: -0.02,
    terminalRoic: 0.15,
  });
  assert.equal(negG.reinvestmentRatePct, 0);
  assert.ok(Math.abs(negG.impliedTerminalFcffNextUsd! - 98) < 1e-9);
});

test("R7-01 & R7-08: provenance normalization and multi-dimensional Reverse DCF", () => {
  assert.equal(normalizeProvenance("OBSERVED_MARKET_INPUT"), "HISTORICAL_OBSERVATION");
  assert.equal(normalizeProvenance("COMPANY_REPORTED"), "OFFICIAL_DISCLOSURE");
  assert.equal(normalizeProvenance("COMPARABLE_ESTIMATE"), "MODEL_ASSUMPTION");
  assert.equal(normalizeProvenance("VERIFIED_PEER_ESTIMATE"), "VERIFIED_PEER_ESTIMATE");

  const baseOut = runCorporateDcf(base);
  const rev = solveReverseDcfMulti(baseOut.dilutedPerShareRawUsd! * 1.25, base);
  assert.equal(rev.diagnosticOnly, true);
  assert.equal(rev.impliedGrowthConverged, true);
  assert.ok(rev.impliedRevenueGrowthPct! > 2.2); // Higher price => higher implied growth!
  assert.ok(rev.impliedYear5FcfUsd! > baseOut.years[4].cashFlowUsd);
});

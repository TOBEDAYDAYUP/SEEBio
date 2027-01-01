import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const {
  solveMarketImpliedProbability,
  solveMarketImpliedPeakSales,
} = req("../lib/implied-probability.ts") as typeof import("../lib/implied-probability");

test("exact algebraic market-implied PoS inversion and multi-asset identifiability", () => {
  // Hand-check: (500 - 100 - (-50)) / (1000 - (-50)) = 450 / 1050 = 0.428571...
  const res = solveMarketImpliedProbability({
    marketCapUsd: 500e6,
    otherNetAssetValueUsd: 100e6,
    targetSuccessValueUsd: 1000e6,
    targetFailureValueUsd: -50e6,
    activeClinicalProgramCount: 3,
    historicalBaseRate: 0.3,
  });
  assert.equal(res.feasibilityStatus, "feasible");
  assert.ok(Math.abs((res.impliedPos ?? 0) - 450 / 1050) < 1e-5);
  assert.equal(res.identifiability, "conditional_single_asset_holding_others_constant");
  assert.ok(Math.abs((res.assumptionGapVsBaseRate ?? 0) - (450 / 1050 - 0.3)) < 1e-5);
  assert.equal(res.sensitivitySurface.length, 15);
});

test("out-of-range solutions return null impliedPos without silent clamping", () => {
  const belowZero = solveMarketImpliedProbability({
    marketCapUsd: 40e6,
    otherNetAssetValueUsd: 100e6,
    targetSuccessValueUsd: 500e6,
    targetFailureValueUsd: 0,
  });
  assert.equal(belowZero.feasibilityStatus, "inconsistent_assumptions_below_zero");
  assert.equal(belowZero.impliedPos, null);
  assert.ok((belowZero.rawImpliedPos ?? 0) < 0);

  const aboveOne = solveMarketImpliedProbability({
    marketCapUsd: 900e6,
    otherNetAssetValueUsd: 100e6,
    targetSuccessValueUsd: 500e6,
    targetFailureValueUsd: 0,
  });
  assert.equal(aboveOne.feasibilityStatus, "inconsistent_assumptions_above_one");
  assert.equal(aboveOne.impliedPos, null);
  assert.ok((aboveOne.rawImpliedPos ?? 0) > 1);

  const badSpread = solveMarketImpliedProbability({
    marketCapUsd: 500e6,
    otherNetAssetValueUsd: 100e6,
    targetSuccessValueUsd: 200e6,
    targetFailureValueUsd: 200e6,
  });
  assert.equal(badSpread.feasibilityStatus, "non_positive_spread");
  assert.equal(badSpread.impliedPos, null);
});

test("solveMarketImpliedPeakSales computes exact conditional peak sales", () => {
  // marketCap=500, otherNAV=100, pos=0.5, failure=0 -> required success=800; / 2.0 = 400
  const out = solveMarketImpliedPeakSales({
    marketCapUsd: 500e6,
    otherNetAssetValueUsd: 100e6,
    assumedPos: 0.5,
    targetFailureValueUsd: 0,
    successValuePerPeakDollar: 2.0,
  });
  assert.equal(out.feasible, true);
  assert.equal(out.impliedSuccessValueUsd, 800e6);
  assert.equal(out.impliedPeakSalesUsd, 400e6);
});

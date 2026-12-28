import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const req = createRequire(import.meta.url);
const finance = req("../lib/biotech-finance.ts") as Record<string, any>;
const valuation = req("../lib/valuation.ts") as Record<string, any>;

test("R01: convertible note separates mutually exclusive unconverted (debt) and if-converted (shares) legs", () => {
  // Pre-financing equity $500M, 100M shares, raise $80M, ref price $4, conv premium 25%, fee 2%
  const res = finance.computeFinancingDilution({
    existingShares: 100e6,
    sharePrice: 4,
    raiseAmountUsd: 80e6,
    conversionPremiumPct: 25,
    discountPct: 0,
    feePct: 2,
    instrument: "convertible",
  });
  assert.equal(res.valid, true);
  assert.equal(res.feesUsd, 1.6e6);
  assert.equal(res.netCashProceedsUsd, 78.4e6);
  assert.ok(res.convertibleLegs, "convertibleLegs must exist for convertible instrument");
  assert.equal(res.convertibleLegs.conversionPrice, 5);
  assert.equal(res.convertibleLegs.unconverted.cashAddedUsd, 78.4e6);
  assert.equal(res.convertibleLegs.unconverted.debtAddedUsd, 80e6);
  assert.equal(res.convertibleLegs.unconverted.newShares, 0);
  assert.equal(res.convertibleLegs.unconverted.postShares, 100e6);
  assert.equal(res.convertibleLegs.ifConverted.cashAddedUsd, 78.4e6);
  assert.equal(res.convertibleLegs.ifConverted.debtAddedUsd, 0);
  assert.equal(res.convertibleLegs.ifConverted.newShares, 16e6);
  assert.equal(res.convertibleLegs.ifConverted.postShares, 116e6);
  assert.match(res.convertibleLegs.simplificationNotice, /interest/i);

  // Verify equity values with pre-financing equity = $500M (e.g. marketed $500M, net cash $100M, existing debt $100M)
  const unconvBridge = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 500e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: 100e6 + res.convertibleLegs.unconverted.cashAddedUsd,
    debtUsd: 100e6 + res.convertibleLegs.unconverted.debtAddedUsd,
    debtProvenance: "verified",
    unallocatedHqUsd: 0,
    hqProvenance: "user_assumption",
    dilutedShares: res.convertibleLegs.unconverted.postShares,
    sharesKind: "DilutedWeightedAvg",
  });
  const ifConvBridge = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 500e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: 100e6 + res.convertibleLegs.ifConverted.cashAddedUsd,
    debtUsd: 100e6 + res.convertibleLegs.ifConverted.debtAddedUsd,
    debtProvenance: "verified",
    unallocatedHqUsd: 0,
    hqProvenance: "user_assumption",
    dilutedShares: res.convertibleLegs.ifConverted.postShares,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(unconvBridge.status, "ok");
  assert.equal(ifConvBridge.status, "ok");
  assert.ok(Math.abs(unconvBridge.perShareUsd - 4.984) < 1e-6);
  assert.ok(Math.abs(ifConvBridge.perShareUsd - 578.4 / 116) < 1e-6);

  // Equity zero-fee case: $80M @ $4 -> +20M shares, zero debt added
  const eq = finance.computeFinancingDilution({
    existingShares: 100e6,
    sharePrice: 4,
    raiseAmountUsd: 80e6,
    discountPct: 0,
    feePct: 0,
    instrument: "equity_follow_on",
  });
  assert.equal(eq.newShares, 20e6);
  assert.equal(eq.debtAddedUsd, 0);

  // Zero raise and invalid price
  const zero = finance.computeFinancingDilution({
    existingShares: 100e6,
    sharePrice: 4,
    raiseAmountUsd: 0,
    conversionPremiumPct: 25,
    feePct: 2,
    instrument: "convertible",
  });
  assert.equal(zero.valid, true);
  assert.equal(zero.feesUsd, 0);
  assert.equal(zero.netCashProceedsUsd, 0);
  assert.equal(zero.convertibleLegs.unconverted.debtAddedUsd, 0);
  assert.equal(zero.convertibleLegs.ifConverted.newShares, 0);

  const invalidPx = finance.computeFinancingDilution({
    existingShares: 100e6,
    sharePrice: 0,
    raiseAmountUsd: 80e6,
    instrument: "equity_follow_on",
  });
  assert.equal(invalidPx.valid, false);
});

test("R02: computePerShareBridge distinguishes unknown debt, verified zero, user assumption, and basic vs diluted shares", () => {
  // Normal preserved case: ($800M + $400M + $200M - $150M - $100M) / 100M = $11.50
  const normal = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    marketedProvenance: "model_estimate",
    riskAdjustedPipelineUsd: 400e6,
    pipelineProvenance: "model_estimate",
    netCashUsd: 200e6,
    cashProvenance: "verified",
    debtUsd: 150e6,
    debtProvenance: "verified",
    unallocatedHqUsd: 100e6,
    hqProvenance: "user_assumption",
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(normal.status, "ok");
  assert.equal(normal.perShareUsd, 11.5);
  assert.equal(normal.provenance.marketed, "model_estimate");
  assert.equal(normal.provenance.pipeline, "model_estimate");
  assert.equal(normal.provenance.cash, "verified");
  assert.equal(normal.provenance.debt, "verified");
  assert.equal(normal.provenance.hq, "user_assumption");

  // Unknown debt MUST suppress per-share valuation instead of coercing to $0
  const unknownDebt = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: null,
    debtProvenance: "unavailable",
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(unknownDebt.status, "suppressed");
  assert.equal(unknownDebt.perShareUsd, null);
  assert.equal(unknownDebt.provenance.debt, "unavailable");

  // Verified zero debt succeeds with verified_zero provenance
  const zeroDebt = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: 0,
    debtProvenance: "verified_zero",
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(zeroDebt.status, "ok");
  assert.equal(zeroDebt.provenance.debt, "verified_zero");

  // Basic CommonOutstanding shares cannot silently masquerade as diluted shares
  const basicNoProxy = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: 0,
    debtProvenance: "verified_zero",
    dilutedShares: 100e6,
    sharesKind: "CommonOutstanding",
  });
  assert.equal(basicNoProxy.status, "suppressed");
  assert.match(basicNoProxy.suppressionReasons.join(" "), /basic|diluted/i);

  const basicWithProxy = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: 0,
    debtProvenance: "verified_zero",
    dilutedShares: 100e6,
    sharesKind: "CommonOutstanding",
    allowBasicSharesAsProxy: true,
  });
  assert.equal(basicWithProxy.status, "ok");
  assert.equal(basicWithProxy.provenance.shares, "user_assumption");

  // Unavailable pipeline suppresses; no_active_programs (not_applicable) does not
  const unavailPipe = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: null,
    pipelineProvenance: "unavailable",
    netCashUsd: 200e6,
    debtUsd: 0,
    debtProvenance: "verified_zero",
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(unavailPipe.status, "suppressed");
});

test("R03: cost stress applies to future cost cash flows, never multiplying net NPV", () => {
  assert.equal(typeof valuation.stressFixedCashFlows, "function");
  const neg = valuation.stressFixedCashFlows({
    revenuePvUsd: 100e6,
    costPvUsd: 200e6,
    costIncreasePct: 20,
    delayMonths: 0,
    discountRate: 0.1,
  });
  assert.ok(Math.abs(neg.baseNpvUsd - (-100e6)) < 1e-4);
  assert.ok(Math.abs(neg.stressedNpvUsd - (-140e6)) < 1e-4); // NOT -80M!

  const pos = valuation.stressFixedCashFlows({
    revenuePvUsd: 300e6,
    costPvUsd: 100e6,
    costIncreasePct: 20,
    delayMonths: 0,
    discountRate: 0.1,
  });
  assert.ok(Math.abs(pos.stressedNpvUsd - 180e6) < 1e-4);

  const zeroCost = valuation.stressFixedCashFlows({
    revenuePvUsd: 100e6,
    costPvUsd: 0,
    costIncreasePct: 50,
    delayMonths: 0,
    discountRate: 0.1,
  });
  assert.ok(Math.abs(zeroCost.stressedNpvUsd - 100e6) < 1e-4);
});

test("R11: trial delay shifts cashflow PV and catalyst runway headroom without altering share count", () => {
  // Single $110 cashflow in 1Y @ 10% (PV=$100), delayed 12 months -> $90.91
  const delayed = valuation.stressFixedCashFlows({
    revenuePvUsd: 100,
    costPvUsd: 0,
    costIncreasePct: 0,
    delayMonths: 12,
    discountRate: 0.1,
  });
  assert.ok(Math.abs(delayed.stressedNpvUsd - 100 / 1.1) < 1e-4);

  // Runway 13.4 mo, catalyst 9 mo -> +4.4 mo; delay +6 mo -> -1.6 mo
  const baseRunway = finance.computeCashRunway({
    cashUsd: 125e6,
    ocfLatestQUsd: -28e6,
    nextWindowStartMonths: 9,
    nextWindowEndMonths: 11,
  });
  const delayedRunway = finance.computeCashRunway({
    cashUsd: 125e6,
    ocfLatestQUsd: -28e6,
    nextWindowStartMonths: 9 + 6,
    nextWindowEndMonths: 11 + 6,
  });
  assert.ok(Math.abs((baseRunway.headroomToStartMonths ?? 0) - 4.392857) < 0.05);
  assert.ok(Math.abs((delayedRunway.headroomToStartMonths ?? 0) - (-1.607143)) < 0.05);
});

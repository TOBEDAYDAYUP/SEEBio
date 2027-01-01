import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { computeCapitalStructure } = require("../lib/capital-structure.ts");

test("capital structure computes TSM options/warrants/RSUs and if-converted debt cleanly", () => {
  const res = computeCapitalStructure({
    basicSharesOutstanding: 100_000_000,
    gaapDilutedEpsShares: 102_000_000,
    sharePriceUsd: 20,
    cashUsd: 500_000_000,
    debtUsd: 200_000_000,
    enterpriseAssetsUsd: 2_000_000_000,
    instruments: [
      { type: "stock_options", units: 10_000_000, exercisePrice: 10 },
      { type: "rsu_unvested", units: 2_000_000 },
      { type: "warrants", units: 5_000_000, exercisePrice: 30 },
      { type: "convertible_debt", principalUsd: 100_000_000, conversionPrice: 10 },
    ],
  });
  // TSM: options = 10M - (10M*10/20) = 5M net; RSU = 2M; OOTM warrant = 0
  assert.equal(res.tsmIncrementalShares, 7_000_000);
  // If-converted: 100M / 10 = 10M shares, debt extinguished = 100M
  assert.equal(res.ifConvertedShares, 10_000_000);
  assert.equal(res.ifConvertedDebtExtinguishedUsd, 100_000_000);
  assert.equal(res.economicFullyDilutedShares, 117_000_000);
  assert.equal(res.postFinancingDebtUsd, 100_000_000);
  // Post cash = 500M + 100M option exercise proceeds
  assert.equal(res.postFinancingCashUsd, 600_000_000);
  assert.ok(res.postFinancingPerShareUsd !== null);
  assert.ok(Math.abs(res.postFinancingPerShareUsd - 2_500_000_000 / 117_000_000) < 1e-6);
});

test("capital structure applies post-financing proceeds, fees, and new shares", () => {
  const res = computeCapitalStructure({
    basicSharesOutstanding: 50_000_000,
    sharePriceUsd: 10,
    cashUsd: 100_000_000,
    debtUsd: 0,
    financingAmountUsd: 100_000_000,
    offeringDiscountPct: 10,
    feePct: 5,
  });
  // Net proceeds = 95M, offer price = 9, new shares = round(100M/9)
  assert.ok(Math.abs((res.postFinancingCashUsd ?? 0) - 195_000_000) < 1);
  assert.equal(res.newOfferingShares, Math.round(100_000_000 / 9));
});

test("capital structure refuses to coerce missing debt to zero in EV equity bridge", () => {
  const res = computeCapitalStructure({
    basicSharesOutstanding: 10_000_000,
    sharePriceUsd: 15,
    cashUsd: 50_000_000,
    debtUsd: null,
    enterpriseAssetsUsd: 300_000_000,
  });
  assert.equal(res.postFinancingDebtUsd, null);
  assert.equal(res.postFinancingEquityValueUsd, null);
  assert.equal(res.postFinancingPerShareUsd, null);
});

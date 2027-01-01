import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const {
  buildForwardCashBudget,
  evaluateCatalystFundingCoverage,
  buildFundingSensitivityMatrix,
} = req("../lib/cash-budget.ts") as typeof import("../lib/cash-budget");

test("12Q cash budget hits exact Q8 exhaustion independently and excludes unused ATM/shelf", () => {
  const input = {
    asOf: "2026-12-31",
    availableLiquidityUsd: 200e6,
    ocfLatestQUsd: -25e6,
    ocfMethod: "ytd_diff_9m_6m",
    minCashFloorUsd: 0,
    unusedAtmCapacityUsd: 500e6,
    unusedShelfCapacityUsd: 1000e6,
  };
  const base = buildForwardCashBudget(input, "base");
  assert.equal(base.status, "ok");
  assert.equal(base.schedule.length, 12);
  assert.equal(base.startingLiquidityUsd, 200e6);
  assert.equal(base.unusedAtmExcludedUsd, 500e6);
  assert.equal(base.unusedShelfExcludedUsd, 1000e6);
  // 200M - 8 * 25M = 0 exactly at Q+8
  assert.equal(base.exhaustionQuarterIndex, 8);
  assert.equal(base.schedule[7].closingCashUsd, 0);
  assert.equal(base.schedule[3].closingCashUsd, 100e6);

  const coverage = evaluateCatalystFundingCoverage(
    base,
    [
      { id: "c1", title: "Phase 2 readout", kind: "expected_readout", date: "2027-12-31" }, // ~12m -> $100M left (>=6m buffer = 12m > 6m)
      { id: "c2", title: "Phase 3 readout", kind: "expected_readout", date: "2029-06-30" }, // ~30m -> -$50M deficit
    ],
    "2026-12-31",
  );
  assert.equal(coverage[0].verdict, "Funded Through Next Catalyst");
  assert.equal(coverage[0].financingRequiredBeforeCatalyst, false);
  assert.equal(coverage[1].verdict, "Financing Likely Required");
  assert.equal(coverage[1].financingRequiredBeforeCatalyst, true);
  assert.ok((coverage[1].fundingGapUsd ?? 0) > 49e6);

  const bear = buildForwardCashBudget(input, "bear");
  assert.equal(bear.effectiveQuarterlyOcfUsd, -30e6); // +20% burn
  assert.ok((bear.exhaustionQuarterIndex ?? 99) < (base.exhaustionQuarterIndex ?? 99));

  const matrix = buildFundingSensitivityMatrix(input, 18, [0, 6], [0, 20]);
  assert.equal(matrix.length, 4);
  assert.equal(matrix[0].fundingGapUsd, 0);
  assert.ok((matrix[3].fundingGapUsd ?? 0) > 0);
});

test("cash budget rejects annual_div4_proxy, stale cash, stale OCF, and uncertain basis", () => {
  assert.equal(
    buildForwardCashBudget({
      asOf: "2026-12-31",
      availableLiquidityUsd: 100e6,
      ocfLatestQUsd: -10e6,
      ocfMethod: "annual_div4_proxy",
    }).status,
    "insufficient_data",
  );
  assert.equal(
    buildForwardCashBudget({
      asOf: "2026-12-31",
      availableLiquidityUsd: 100e6,
      ocfLatestQUsd: -10e6,
      ocfIsStale: true,
    }).status,
    "stale_ocf",
  );
  assert.equal(
    buildForwardCashBudget({
      asOf: "2026-12-31",
      availableLiquidityUsd: 100e6,
      cashStale: true,
      ocfLatestQUsd: -10e6,
    }).status,
    "stale_cash",
  );
  assert.equal(
    buildForwardCashBudget({
      asOf: "2026-12-31",
      availableLiquidityUsd: 100e6,
      cashBasisUncertain: true,
      ocfLatestQUsd: -10e6,
    }).status,
    "uncertain_cash_basis",
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const {
  simulateEconomicWaterfall,
  buildDrugRightsGraph,
} = req("../lib/economic-waterfall.ts") as typeof import("../lib/economic-waterfall");

test("co-commercialized 50/50 split never assigns 100% of global sales to one partner", () => {
  // Hand-check: $2B global sales, 80% GM = $1.6B gross profit, $400M commEx
  // 50% econ / 50% cost -> retained sales = $1B, net = $0.8B - $0.2B = $0.6B
  const out = simulateEconomicWaterfall({
    globalNetSalesUsd: 2e9,
    grossMarginPct: 80,
    commercializationExpenseUsd: 400e6,
    ownershipStructure: "co_commercialized_profit_split",
    economicShare: 0.5,
    costShare: 0.5,
  });
  assert.equal(out.disclosureStatus, "VERIFIED");
  assert.equal(out.retainedRevenueUsd, 1e9);
  assert.deepEqual(out.netEconomicBenefitRangeUsd, { low: 600e6, high: 600e6 });
});

test("out-licensed tiered royalty preserves bounds and undisclosed royalty remains UNKNOWN", () => {
  const tiered = simulateEconomicWaterfall({
    globalNetSalesUsd: 1e9,
    grossMarginPct: 80,
    commercializationExpenseUsd: 0,
    ownershipStructure: "out_licensed_royalty",
    economicShare: null,
    costShare: null,
    royaltyRateRangePct: { low: 10, high: 15 },
    milestoneIncomeUsd: 25e6,
  });
  assert.equal(tiered.disclosureStatus, "ESTIMATED_RANGE");
  assert.equal(tiered.retainedRevenueUsd, 0);
  assert.deepEqual(tiered.netEconomicBenefitRangeUsd, { low: 125e6, high: 175e6 });

  const undisclosed = simulateEconomicWaterfall({
    globalNetSalesUsd: 1e9,
    grossMarginPct: 80,
    commercializationExpenseUsd: 0,
    ownershipStructure: "out_licensed_royalty",
    economicShare: null,
    costShare: null,
    royaltyUndisclosed: true,
  });
  assert.equal(undisclosed.disclosureStatus, "UNKNOWN");
  assert.equal(undisclosed.netEconomicBenefitRangeUsd, null);

  const missingSole = simulateEconomicWaterfall({
    globalNetSalesUsd: 1e9,
    grossMarginPct: 80,
    commercializationExpenseUsd: 100e6,
    ownershipStructure: "sole_owner",
    economicShare: null,
    costShare: null,
  });
  assert.equal(missingSole.disclosureStatus, "UNKNOWN");
  assert.equal(missingSole.netEconomicBenefitRangeUsd, null);
});

test("buildDrugRightsGraph maps drug, issuer, partner, territory, and SEC provenance", () => {
  const g = buildDrugRightsGraph("jnj", [
    {
      ticker: "jnj",
      canonicalAsset: "cilta-cel",
      partner: "Legend Biotech (LEGN)",
      territory: "Worldwide ex-Greater China",
      economicShare: 0.5,
      costShare: 0.5,
      ownershipStatus: "co_developed_verified",
      evidenceStatus: "verified",
      sourceUrl: "https://www.sec.gov/Archives/edgar/data/1801198/000180119826000008/legn-20251231.htm",
      accessionNumber: "0001801198-26-000008",
    },
  ]);
  assert.equal(g.nodes.length, 3);
  assert.equal(g.edges.length, 2);
  assert.equal(g.edges[0].economicShare, 0.5);
});

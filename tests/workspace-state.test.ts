import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { valid, merge } = createRequire(import.meta.url)(
  "../lib/workspace-state.ts",
) as typeof import("../lib/workspace-state");

const local = {
  watchlist: ["LLY", "ABBV"],
  holdings: { LLY: 4 },
  screener_presets: { top: "{}" },
  chart_drawings: { LLY: [{ kind: "hline", id: "1", price: 12 }] },
  valuation_overrides: { "LLY:1": { price: "11" } },
  preferences: { chartStyle: "candles" },
};

test("workspace supports drawings, preferences and overrides", () => {
  assert.ok(valid(local));
  assert.ok(
    valid({
      ...local,
      preferences: {
        chartStyle: "candles",
        overviewMode: "custom",
        overviewTicker: "lly",
      },
      chart_drawings: {
        LLY: [
          {
            id: "1",
            kind: "range",
            a: { price: 4, index: 0 },
            b: { price: 8, index: 9 },
          },
        ],
      },
    }),
  );
});
test("reject identity injection and corrupted workspace fields", () => {
  for (const patch of [
    { clerk_user_id: "other" },
    { revision: 1 },
    { watchlist: [1] },
    { holdings: { LLY: -1 } },
    { preferences: { plan: "pro" } },
    { preferences: { overviewMode: "invalid" } },
    { preferences: { overviewTicker: "bad ticker!" } },
    { chart_drawings: { LLY: [{ kind: "range" }] } },
    { valuation_overrides: { LLY: { price: "oops" } } },
    { screener_presets: { test: "invalid" } },
  ]) {
    assert.equal(valid({ ...local, ...patch }), false);
  }
});
test("first import unions tickers without adding positions or overriding cloud choices", () => {
  const result = merge(local, {
    ...local,
    watchlist: ["LLY", "MRNA"],
    holdings: { LLY: 2 },
    preferences: { chartStyle: "line" },
  });
  assert.deepEqual(result.watchlist, ["LLY", "MRNA", "ABBV"]);
  assert.equal(result.holdings.LLY, 2);
  assert.equal(result.preferences.chartStyle, "line");
  assert.equal(local.holdings.LLY, 4);
});

test("only Pro enables premium research when billing is active", () => {
  const { researchAccess } = createRequire(import.meta.url)(
    "../lib/plan.ts",
  ) as typeof import("../lib/plan");
  assert.equal(researchAccess(false, undefined).deepSimulation, true);
  assert.equal(researchAccess(true, undefined).deepSimulation, false);
  assert.equal(researchAccess(true, "free").valuationSync, false);
  assert.equal(researchAccess(true, "pro").valuationSync, true);
});

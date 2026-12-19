import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { PublicCompany } from "../lib/public-types";
import type { ClosePoint, MomentumStat } from "../lib/coverage-types";

const {
  pickAutoFeaturedStock,
  resolveOverviewFeaturedStock,
} = createRequire(import.meta.url)(
  "../lib/overview-featured.ts",
) as typeof import("../lib/overview-featured");

function makeCompany(id: string, ticker: string, drugCount = 1): PublicCompany {
  return {
    id,
    ticker,
    name: `${ticker} Biopharma`,
    exchange: "NASDAQ",
    source: "https://example.com",
    drugs: Array.from({ length: drugCount }, (_, i) => ({
      name: `${ticker}-Drug-${i}`,
      applicant: ticker,
      application: `NDA000${i}`,
      source: "https://example.com",
    })),
    filings: [],
  };
}

function makePrice(close: number): ClosePoint[] {
  return [
    { date: "2026-12-03", close: close * 0.98, currency: "USD", source: "test" },
    { date: "2026-12-04", close, currency: "USD", source: "test" },
  ];
}

test("pickAutoFeaturedStock selects top 1M gainer that also has a positive 6M uptrend", () => {
  const companies = [
    makeCompany("lly", "LLY", 150),
    makeCompany("dip6m", "DIP", 5),
    makeCompany("short", "SHRT", 5),
    makeCompany("win", "WIN", 2),
  ];
  const prices: Record<string, ClosePoint[]> = {
    lly: makePrice(1400),
    dip6m: makePrice(25),
    short: makePrice(18),
    win: makePrice(42),
  };
  const momentum: Record<string, MomentumStat> = {
    lly: { return1m: 12.4, return6m: 26.5, bars6m: 128 },
    // Higher 1M return, but negative 6M trend -> must be excluded
    dip6m: { return1m: 95.0, return6m: -4.2, bars6m: 128 },
    // Higher 1M & positive 6M, but fewer than 60 bars -> excluded
    short: { return1m: 110.0, return6m: 40.0, bars6m: 32 },
    // Qualifies: highest 1M gain among positive 6M trend stocks
    win: { return1m: 68.5, return6m: 54.0, bars6m: 128 },
  };

  const pick = pickAutoFeaturedStock(companies, prices, momentum);
  assert.equal(pick.id, "win");
  assert.equal(pick.ticker, "WIN");
  assert.equal(pick.isFallback, false);
  assert.equal(pick.return1m, 68.5);
  assert.equal(pick.return6m, 54.0);
});

test("pickAutoFeaturedStock falls back cleanly to leader when no stock has both 1M > 0 and 6M > 0", () => {
  const companies = [makeCompany("lly", "LLY", 150), makeCompany("jnj", "JNJ", 140)];
  const prices = { lly: makePrice(1400), jnj: makePrice(250) };
  const momentum: Record<string, MomentumStat> = {
    lly: { return1m: -3.0, return6m: 12.0, bars6m: 128 },
    jnj: { return1m: 4.0, return6m: -2.0, bars6m: 128 },
  };

  const pick = pickAutoFeaturedStock(companies, prices, momentum);
  assert.equal(pick.id, "lly");
  assert.equal(pick.isFallback, true);
});

test("resolveOverviewFeaturedStock honors custom ticker and falls back to auto when custom is missing", () => {
  const companies = [makeCompany("lly", "LLY", 150), makeCompany("jnj", "JNJ", 140)];
  const prices = { lly: makePrice(1400), jnj: makePrice(250) };
  const momentum: Record<string, MomentumStat> = {
    lly: { return1m: 20.0, return6m: 35.0, bars6m: 128 },
    jnj: { return1m: 5.0, return6m: 10.0, bars6m: 128 },
  };

  const customResolved = resolveOverviewFeaturedStock(
    { mode: "custom", customTicker: "JNJ" },
    companies,
    prices,
    momentum,
  );
  assert.equal(customResolved.activeMode, "custom");
  assert.equal(customResolved.activeId, "jnj");
  assert.equal(customResolved.autoPick.id, "lly");

  const missingResolved = resolveOverviewFeaturedStock(
    { mode: "custom", customTicker: "NONEXISTENT" },
    companies,
    prices,
    momentum,
  );
  assert.equal(missingResolved.activeMode, "auto");
  assert.equal(missingResolved.activeId, "lly");
});

test("stale momentum cannot outrank a current observation", () => {
  const old = makePrice(20).slice(0,1);
  const current = makePrice(21);
  const result = pickAutoFeaturedStock(
    [makeCompany("old","OLD"),makeCompany("new","NEW")],
    {old, new: current},
    {old:{return1m:100,return6m:40,bars6m:110},new:{return1m:5,return6m:3,bars6m:110}},
  );
  assert.equal(result.id,"new");
});

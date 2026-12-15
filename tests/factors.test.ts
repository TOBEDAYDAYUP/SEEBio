import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { Observation, Report } from "../lib/factors";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";

const require = createRequire(import.meta.url);
const { companyAxes, ratioAxes, reportFor } = require("../lib/factors.ts") as typeof import("../lib/factors");

function makeCompany(id: string, ticker: string): PublicCompany {
  return {
    id, ticker, name: ticker + " Inc.", exchange: "NASDAQ",
    source: "https://www.nasdaq.com/", drugs: [], filings: [],
  };
}

function makeTrial(id: string, ticker: string, phase: string): RegistryTrial {
  return {
    id, ticker, sponsor: ticker, title: "Study " + id, date: "2026-10-01",
    status: "RECRUITING", phase, source: "https://clinicaltrials.gov/study/" + id,
    conditions: ["Oncology"], interventions: ["Drug A"], completion: "2028-01-01", certainty: "ESTIMATED",
  };
}

test("reportFor returns all-null Report when Coverage has no financials table", () => {
  const company = makeCompany("acme", "ACME");
  const data: Coverage = {
    asOf: "2026-12-01",
    companies: [company],
    trials: [
      makeTrial("NCT001", "ACME", "PHASE2"),
      makeTrial("NCT002", "ACME", "PHASE3"),
    ],
    prices: {},
  };
  const rpt = reportFor(data, company);
  assert.ok(Object.values(rpt).every((v) => v === null));
  const ratios = ratioAxes(rpt, [rpt]);
  assert.equal(ratios.length, 6);
  for (const ax of ratios) {
    assert.equal(ax.value, null);
    assert.equal(ax.position, null);
    assert.equal(ax.peers, 0);
  }
  const axes = companyAxes(ratios, data.trials);
  assert.equal(axes[0].value, null);
  assert.equal(axes[1].title, "Pipeline strength");
  assert.equal(axes[1].value?.raw, 50);
  assert.equal(axes[1].position, 50);
  for (let i = 2; i < 6; i++) {
    assert.equal(axes[i].value, null);
    assert.equal(axes[i].scale, "Unscored");
  }
});

test("reportFor extracts valid sourced observations and rejects invalid ones", () => {
  const company = makeCompany("bio", "BIO");
  const validObs: Observation = { value: 200, unit: "USD", date: "2025-12-31", source: "https://www.sec.gov/1" };
  const data = {
    asOf: "2026-12-01",
    companies: [company],
    trials: [],
    prices: {},
    financials: {
      bio: {
        currentAssets: validObs,
        currentLiabilities: { value: 100, unit: "USD", date: "2025-12-31", source: "https://www.sec.gov/1" },
        revenue: { value: Number.NaN, unit: "USD", date: "2025-12-31", source: "https://www.sec.gov/1" },
        netIncome: { value: 10, unit: "USD", date: "", source: "https://www.sec.gov/1" },
      },
    },
  } as unknown as Coverage;
  const rpt = reportFor(data, company);
  assert.deepEqual(rpt.currentAssets, validObs);
  assert.equal(rpt.revenue, null);
  assert.equal(rpt.netIncome, null);
  const axes = ratioAxes(rpt, [rpt]);
  const liq = axes.find((a) => a.title === "Liquidity")!;
  assert.equal(liq.value?.raw, 2);
  assert.equal(liq.position, null); // < 3 peers
});

test("ratioAxes computes peer percentiles and rejects mismatched dates/units or non-positive denominators", () => {
  const obs = (value: number, date = "2025-12-31", unit = "USD"): Observation => ({
    value, unit, date, source: "https://www.sec.gov/x",
  });
  const mk = (ca: Observation, cl: Observation): Report => ({
    revenue: null, netIncome: null, cash: null, rd: null, operatingIncome: null, operatingCash: null,
    assets: null, liabilities: null, currentAssets: ca, currentLiabilities: cl, equity: null,
  });
  const r1 = mk(obs(100), obs(100)); // 1x
  const r2 = mk(obs(200), obs(100)); // 2x
  const r3 = mk(obs(300), obs(100)); // 3x
  const badDate = mk(obs(100, "2025-09-30"), obs(100, "2025-12-31"));
  const zeroDenom = mk(obs(100), obs(0));
  const axes2 = ratioAxes(r2, [r1, r2, r3, badDate, zeroDenom]);
  const liq2 = axes2.find((a) => a.title === "Liquidity")!;
  assert.equal(liq2.peers, 3);
  assert.equal(liq2.value?.raw, 2);
  assert.equal(liq2.position, 50);
  assert.equal(ratioAxes(badDate, [r1, r2, r3]).find((a) => a.title === "Liquidity")!.value, null);
  assert.equal(ratioAxes(zeroDenom, [r1, r2, r3]).find((a) => a.title === "Liquidity")!.value, null);
});

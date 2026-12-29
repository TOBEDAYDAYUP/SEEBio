import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { Coverage } from "../lib/coverage-types";

const req = createRequire(import.meta.url);
const {
  getGreetingHeadline,
  summarizeWatchlistQuote,
  buildSparklinePath,
  formatCatalystDateShort,
  selectHomeCatalysts,
  selectHomeRecentUpdates,
} = req("../lib/home-helpers.ts") as typeof import("../lib/home-helpers");
const { searchWorkspace } = req(
  "../lib/global-search.ts",
) as typeof import("../lib/global-search");
const { buildCatalystTimeline } = req(
  "../lib/catalysts.ts",
) as typeof import("../lib/catalysts");

function makeSampleCoverage(): Coverage {
  return {
    asOf: "2026-12-22",
    companies: [
      {
        id: "jnj",
        ticker: "JNJ",
        name: "Johnson & Johnson",
        exchange: "NYSE",
        source: "https://example.com/jnj",
        drugs: [
          {
            name: "DARZALEX",
            applicant: "Janssen",
            application: "761036",
            ingredient: "DARATUMUMAB",
            status: "Prescription",
            approvalDate: "2026-08-12",
            regulatoryPathway: "BLA 351(a)",
            source: "https://www.accessdata.fda.gov/jnj-darzalex",
          },
        ],
        filings: [
          {
            date: "2026-12-20",
            title: "Form 8-K: FDA decision target Q1 2027 for oncology regimen",
            source: "https://www.sec.gov/Archives/edgar/data/200406/jnj-8k.htm",
          },
        ],
      },
      {
        id: "mrk",
        ticker: "MRK",
        name: "Merck & Co., Inc.",
        exchange: "NYSE",
        source: "https://example.com/mrk",
        drugs: [
          {
            name: "KEYTRUDA",
            applicant: "Merck Sharp & Dohme",
            application: "125514",
            ingredient: "PEMBROLIZUMAB",
            status: "Prescription",
            approvalDate: "2026-06-01",
            regulatoryPathway: "BLA 351(a)",
            source: "https://www.accessdata.fda.gov/mrk-keytruda",
          },
        ],
        filings: [
          {
            date: "2026-12-18",
            title: "Form 10-Q quarterly filing",
            source: "https://www.sec.gov/Archives/edgar/data/310158/mrk-10q.htm",
          },
        ],
      },
      {
        id: "bmy",
        ticker: "BMY",
        name: "Bristol-Myers Squibb Company",
        exchange: "NYSE",
        source: "https://example.com/bmy",
        drugs: [],
        filings: [],
      },
    ],
    trials: [
      {
        id: "NCT04181827",
        ticker: "jnj",
        sponsor: "Janssen",
        title: "Phase 3 study of Cilta-cel in Multiple Myeloma",
        date: "2026-12-19",
        status: "ACTIVE_NOT_RECRUITING",
        phase: "PHASE3",
        source: "https://clinicaltrials.gov/study/NCT04181827",
        conditions: ["Multiple Myeloma"],
        interventions: ["Placebo", "Cilta-cel"],
        completion: "2027-01-12",
        certainty: "ESTIMATED",
      },
      {
        id: "NCT09999999",
        ticker: "mrk",
        sponsor: "Merck",
        title: "Suspended Phase 3 trial",
        date: "2026-12-10",
        status: "SUSPENDED",
        phase: "PHASE3",
        source: "https://clinicaltrials.gov/study/NCT09999999",
        conditions: ["Melanoma"],
        interventions: ["Keytruda"],
        completion: "2027-01-15",
        certainty: "ESTIMATED",
      },
      {
        id: "NCT05555555",
        ticker: "bmy",
        sponsor: "BMS",
        title: "Phase 2 study of Pumitamig",
        date: "2026-12-15",
        status: "RECRUITING",
        phase: "PHASE2",
        source: "https://clinicaltrials.gov/study/NCT05555555",
        conditions: ["NSCLC"],
        interventions: ["Pumitamig"],
        completion: "2027-02-20",
        certainty: "ESTIMATED",
      },
    ],
    prices: {
      jnj: [
        { date: "2026-12-18", close: 155.1, currency: "USD", source: "nasdaq" },
        { date: "2026-12-21", close: 156.42, currency: "USD", source: "nasdaq" },
      ],
      bmy: [],
    },
  };
}

test("getGreetingHeadline adapts to local time, dynamic name, and guest fallback", () => {
  assert.equal(getGreetingHeadline(8, "Alex Rivera"), "Good morning, Alex.");
  assert.equal(getGreetingHeadline(14, "Maya"), "Good afternoon, Maya.");
  assert.equal(getGreetingHeadline(21, "Sam"), "Good evening, Sam.");
  assert.equal(getGreetingHeadline(9, null), "Good morning.");
  assert.equal(getGreetingHeadline(16, "   "), "Good afternoon.");
  assert.equal(getGreetingHeadline(2, ""), "Good evening.");
  assert.ok(!getGreetingHeadline(9, undefined).includes("Tommy"));
});

test("searchWorkspace prioritizes exact ticker matches, aliases, and drug/ingredient lookup", () => {
  const data = makeSampleCoverage();

  const exact = searchWorkspace(data, "jnj");
  assert.equal(exact.flat[0]?.group, "companies");
  assert.equal(exact.flat[0]?.ticker, "JNJ");
  assert.equal(exact.flat[0]?.href, "/workspace?view=companies&id=jnj&tab=overview");

  const alias = searchWorkspace(data, "BMS");
  assert.equal(alias.companies[0]?.ticker, "BMY");

  const jAndJ = searchWorkspace(data, "j&j");
  assert.equal(jAndJ.companies[0]?.ticker, "JNJ");

  const drug = searchWorkspace(data, "KEYTRUDA");
  assert.equal(drug.flat[0]?.group, "drugs");
  assert.equal(drug.flat[0]?.title, "KEYTRUDA");
  assert.equal(
    drug.flat[0]?.href,
    "/workspace?view=companies&id=mrk&tab=products&drug=KEYTRUDA",
  );

  const ingredient = searchWorkspace(data, "daratumumab");
  assert.equal(ingredient.drugs[0]?.title, "DARZALEX");

  const noMatch = searchWorkspace(data, "zzzz-nonexistent-drug");
  assert.equal(noMatch.flat.length, 0);
  assert.equal(noMatch.totalMatches, 0);
});

test("summarizeWatchlistQuote and buildSparklinePath avoid fabricated charts and zeros", () => {
  const missing = summarizeWatchlistQuote([], "2026-12-29");
  assert.equal(missing.latestPrice, null);
  assert.equal(missing.change1dPct, null);
  assert.equal(buildSparklinePath([]), null);

  // Only 2 bars -> no fabricated sparkline
  const twoBars = [
    { date: "2026-12-18", close: 100, currency: "USD", source: "nasdaq" },
    { date: "2026-12-21", close: 102, currency: "USD", source: "nasdaq" },
  ];
  const stale = summarizeWatchlistQuote(twoBars, "2026-12-29");
  assert.equal(stale.latestPrice, 102);
  assert.equal(stale.change1dPct?.toFixed(2), "2.00");
  assert.equal(stale.isStale, true);
  assert.equal(buildSparklinePath(twoBars), null);

  // 6 genuine points -> real sparkline path
  const sixBars = [100, 101, 99.5, 102, 103.5, 105].map((close, idx) => ({
    date: `2026-12-1${idx}`,
    close,
    currency: "USD",
    source: "nasdaq",
  }));
  const spark = buildSparklinePath(sixBars);
  assert.ok(spark);
  assert.equal(spark.direction, "up");
  assert.equal(spark.count, 6);
  assert.ok(spark.pathD.startsWith("M "));
});

test("formatCatalystDateShort strictly preserves original date precision", () => {
  assert.equal(formatCatalystDateShort("2027-01-12", 2026), "JAN 12");
  assert.equal(formatCatalystDateShort("2029-05-03", 2026), "MAY 3, 2029");
  assert.equal(formatCatalystDateShort("2027-03", 2026), "MAR 2027");
  assert.equal(formatCatalystDateShort("Q1 2027", 2026), "Q1 2027");
  assert.equal(formatCatalystDateShort("2H 2027", 2026), "2H 2027");
  assert.equal(
    formatCatalystDateShort("2027-03 – 2027-05 (Est. +2–4m)", 2026),
    "MAR–MAY 27",
  );
});

test("selectHomeCatalysts prioritizes watchlist and excludes suspended studies", () => {
  const data = makeSampleCoverage();
  const rows = selectHomeCatalysts(buildCatalystTimeline(data), ["jnj"], data.asOf, 5);
  assert.ok(rows.length >= 2);
  // Suspended MRK study must be excluded
  assert.ok(!rows.some((r) => r.id.includes("NCT09999999")));
  // Watchlist JNJ items come first
  assert.equal(rows[0].ticker, "JNJ");
  // Drug extraction skips Placebo
  const jnjTrial = rows.find((r) => r.id === "pcd:NCT04181827");
  assert.equal(jnjTrial?.drugName, "Cilta-cel");
  // Month/quarter precision preserved verbatim
  const jnjGuided = rows.find((r) => r.id.startsWith("sec:jnj:"));
  assert.equal(jnjGuided?.dateLabel, "Q1 2027");
});

test("selectHomeRecentUpdates returns deduplicated real items with watchlist first", () => {
  const data = makeSampleCoverage();
  const updates = selectHomeRecentUpdates(data, ["mrk"], 4);
  assert.ok(updates.length >= 3);
  assert.equal(updates[0].ticker, "MRK");
  const urls = updates.map((u) => u.sourceUrl);
  assert.equal(urls.length, new Set(urls).size);
});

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
  formatIsoDateReadable,
  formatWatchlistMarketMeta,
  formatCompanyDisplayName,
  selectHomeCatalysts,
  selectHomeRecentUpdates,
  shouldHandleRowKeyActivation,
} = req("../lib/home-helpers.ts") as typeof import("../lib/home-helpers");
const { isNonspecificIntervention, searchWorkspace, trialResearchUrl } = req(
  "../lib/global-search.ts",
) as typeof import("../lib/global-search");
const {
  classifyLiveQuoteFreshness,
  formatLiveQuoteStamp,
  shouldUseLiveQuote,
} = req("../lib/live-quotes.ts") as typeof import("../lib/live-quotes");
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

test("Codex P2 #5086873087: excludes comparators/background/nonspecific treatments and uses neutral labels", () => {
  const data = makeSampleCoverage();
  data.companies.push({
    id: "azn",
    ticker: "AZN",
    name: "AstraZeneca PLC",
    exchange: "NASDAQ",
    source: "https://example.com/azn",
    drugs: [],
    filings: [],
  });
  data.trials.push(
    {
      id: "NCT06989112",
      ticker: "azn",
      sponsor: "AstraZeneca",
      title: "Phase 3 T-DXd + Rilvegostomig vs Pembrolizumab + Chemotherapy",
      date: "2026-12-21",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT06989112",
      conditions: ["NSCLC"],
      interventions: [
        "Pembrolizumab",
        "Rilvegostomig",
        "Carboplatin",
        "Paclitaxel",
        "Rescue Medications",
      ],
      completion: "2028-06-01",
      certainty: "ESTIMATED",
      ownershipAudit: {
        eligibleForValuation: false,
        selected: null,
        trialRightsTier: "unknown_economic_rights",
        exclusionReason: "partnered_unverified_split",
        interventions: [
          {
            name: "Rilvegostomig",
            armRole: "experimental",
            canonicalAsset: "rilvegostomig",
            ownershipStatus: "partnered_unverified_split",
            rightsEvidenceTier: "unknown_economic_rights",
            economicShare: null,
            costShare: null,
            eligibleForValuation: false,
            basis: "External collaborator",
          },
          {
            name: "Pembrolizumab",
            otherNames: ["Keytruda"],
            armRole: "background_therapy",
            canonicalAsset: "pembrolizumab",
            ownershipStatus: "excluded_background_therapy",
            rightsEvidenceTier: "excluded_non_sponsor",
            economicShare: 0,
            costShare: 0,
            eligibleForValuation: false,
            basis: "background_therapy",
          },
          {
            name: "Carboplatin",
            armRole: "active_comparator",
            canonicalAsset: "carboplatin",
            ownershipStatus: "excluded_active_comparator",
            rightsEvidenceTier: "excluded_non_sponsor",
            economicShare: 0,
            costShare: 0,
            eligibleForValuation: false,
            basis: "active_comparator",
          },
          {
            name: "Rescue Medications",
            armRole: "experimental",
            canonicalAsset: "rescue medications",
            ownershipStatus: "unverified_ownership",
            rightsEvidenceTier: "unknown_economic_rights",
            economicShare: null,
            costShare: null,
            eligibleForValuation: false,
            basis: "Unverified",
          },
        ],
      },
    },
    {
      id: "NCT04181899",
      ticker: "jnj",
      sponsor: "Janssen",
      title: "Verified cilta-cel trial",
      date: "2026-12-20",
      status: "ACTIVE_NOT_RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT04181899",
      conditions: ["Multiple Myeloma"],
      interventions: ["Cilta-cel"],
      completion: "2027-06-01",
      certainty: "ESTIMATED",
      ownershipAudit: {
        eligibleForValuation: true,
        selected: {
          name: "Cilta-cel",
          armRole: "experimental",
          canonicalAsset: "cilta-cel",
          ownershipStatus: "co_developed_verified",
          rightsEvidenceTier: "verified_economic_rights",
          economicShare: 0.5,
          costShare: 0.5,
          eligibleForValuation: true,
          basis: "Verified 20-F",
        },
        trialRightsTier: "verified_economic_rights",
        exclusionReason: null,
        interventions: [
          {
            name: "Cilta-cel",
            armRole: "experimental",
            canonicalAsset: "cilta-cel",
            ownershipStatus: "co_developed_verified",
            rightsEvidenceTier: "verified_economic_rights",
            economicShare: 0.5,
            costShare: 0.5,
            eligibleForValuation: true,
            basis: "Verified 20-F",
          },
        ],
      },
    },
    {
      id: "NCT00001111",
      ticker: "bmy",
      sponsor: "BMS",
      title: "Unaudited trial with nonspecific entries",
      date: "2026-12-10",
      status: "RECRUITING",
      phase: "PHASE2",
      source: "https://clinicaltrials.gov/study/NCT00001111",
      conditions: ["Solid Tumor"],
      interventions: ["Rescue Medications", "Placebo matching X", "BMS-986001"],
      completion: "2027-09-01",
      certainty: "ESTIMATED",
    },
  );

  // Nonspecific filter unit checks
  assert.equal(isNonspecificIntervention("Rescue Medications"), true);
  assert.equal(isNonspecificIntervention("Placebo matching Dapagliflozin"), true);
  assert.equal(isNonspecificIntervention("Standard of Care (SOC)"), true);
  assert.equal(isNonspecificIntervention("FLOT Chemotherapy"), true);
  assert.equal(isNonspecificIntervention("Rilvegostomig"), false);

  // Background therapy Pembrolizumab must NOT appear under AZN in drugs
  const pembro = searchWorkspace(data, "Pembrolizumab");
  assert.ok(!pembro.drugs.some((d) => d.ticker === "AZN"));
  assert.ok(pembro.drugs.some((d) => d.ticker === "MRK" && d.title === "KEYTRUDA"));

  // Active comparator Carboplatin must NOT appear under drugs
  const carbo = searchWorkspace(data, "Carboplatin");
  assert.equal(carbo.drugs.length, 0);

  // Nonspecific Rescue Medications must NOT appear under drugs
  const rescue = searchWorkspace(data, "Rescue Medications");
  assert.equal(rescue.drugs.length, 0);

  // Unverified experimental intervention uses neutral label, never "Investigational"
  const rilve = searchWorkspace(data, "Rilvegostomig");
  assert.equal(rilve.drugs.length, 1);
  assert.equal(rilve.drugs[0].subtitle, "Trial intervention (AZN-sponsored · PHASE3)");
  assert.ok(!/investigational/i.test(rilve.drugs[0].subtitle));
  assert.equal(rilve.drugs[0].href, trialResearchUrl("azn", "NCT06989112"));

  // Verified economic-rights asset gets distinct verified label
  const cilta = searchWorkspace(data, "Cilta-cel");
  const verifiedHit = cilta.drugs.find((d) => d.href.includes("NCT04181899"));
  assert.ok(verifiedHit);
  assert.equal(verifiedHit?.subtitle, "JNJ · Verified trial asset (PHASE3)");

  // Unaudited trial filters nonspecific entries and labels remaining intervention neutrally
  const unaudited = searchWorkspace(data, "BMS-986001");
  assert.equal(unaudited.drugs.length, 1);
  assert.equal(unaudited.drugs[0].subtitle, "Trial intervention (BMY-sponsored · PHASE2)");
  assert.equal(unaudited.drugs[0].href, trialResearchUrl("bmy", "NCT00001111"));
});

test("Codex P2 #5086873094: preserves exact NCT identifiers in trial search destinations", () => {
  const data = makeSampleCoverage();
  data.trials.push(
    {
      id: "NCT06627647",
      ticker: "jnj",
      sponsor: "Janssen",
      title: "Study Alpha",
      date: "2026-12-20",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT06627647",
      conditions: ["Myeloma"],
      interventions: ["Asset Alpha"],
      completion: "2027-08-01",
      certainty: "ESTIMATED",
    },
    {
      id: "NCT06627648",
      ticker: "jnj",
      sponsor: "Janssen",
      title: "Study Beta",
      date: "2026-12-20",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT06627648",
      conditions: ["Myeloma"],
      interventions: ["Asset Beta"],
      completion: "2027-09-01",
      certainty: "ESTIMATED",
    },
  );

  const exact = searchWorkspace(data, "NCT06627647");
  assert.equal(exact.trials[0]?.href, "/workspace?view=companies&id=jnj&tab=pipeline&trial=NCT06627647");

  const multi = searchWorkspace(data, "Myeloma");
  const jnjHrefs = multi.trials.filter((t) => t.ticker === "JNJ").map((t) => t.href);
  assert.equal(jnjHrefs.length, new Set(jnjHrefs).size);
  assert.ok(jnjHrefs.includes("/workspace?view=companies&id=jnj&tab=pipeline&trial=NCT06627647"));
  assert.ok(jnjHrefs.includes("/workspace?view=companies&id=jnj&tab=pipeline&trial=NCT06627648"));
});

test("Codex P2 #5086873104: watchlist row keyboard handler ignores nested Remove button events", () => {
  const row = { id: "row" };
  const removeBtn = { id: "remove-btn" };

  assert.equal(shouldHandleRowKeyActivation({ key: "Enter", target: row, currentTarget: row }), true);
  assert.equal(shouldHandleRowKeyActivation({ key: " ", target: row, currentTarget: row }), true);
  assert.equal(shouldHandleRowKeyActivation({ key: "Enter", target: removeBtn, currentTarget: row }), false);
  assert.equal(shouldHandleRowKeyActivation({ key: " ", target: removeBtn, currentTarget: row }), false);
  assert.equal(shouldHandleRowKeyActivation({ key: "Tab", target: row, currentTarget: row }), false);
});

test("formatWatchlistMarketMeta formats dynamic dates, session counts, and freshness truthfully", () => {
  assert.equal(formatIsoDateReadable("2026-12-21"), "Dec 21, 2026");
  assert.equal(formatIsoDateReadable("2027-01-05"), "Jan 5, 2027");
  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: "2026-12-21",
      isStale: true,
      sparkSessions: 30,
    }),
    "30-session trend · 1D change · Close Dec 21, 2026 · Delayed",
  );
  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: "2026-12-29",
      isStale: false,
      sparkSessions: 30,
    }),
    "30-session trend · 1D change · Close Dec 29, 2026",
  );
  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: "2027-01-05",
      isStale: false,
      sparkSessions: 14,
    }),
    "14-session trend · 1D change · Close Jan 5, 2027",
  );
  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: "2026-12-21",
      isStale: true,
      sparkSessions: 30,
      hasSparklines: false,
    }),
    "1D change · Close Dec 21, 2026 · Delayed",
  );
  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: null,
      isStale: false,
    }),
    "Market closes unavailable",
  );
});

test("formatCompanyDisplayName applies generic corporate suffix normalization without hardcoded exceptions", () => {
  assert.equal(formatCompanyDisplayName("Johnson & Johnson"), "Johnson & Johnson");
  assert.equal(formatCompanyDisplayName("Bristol-Myers Squibb Company"), "Bristol-Myers Squibb");
  assert.equal(formatCompanyDisplayName("Merck & Company Inc."), "Merck & Co.");
  assert.equal(formatCompanyDisplayName("Merck & Co., Inc."), "Merck & Co.");
  assert.equal(formatCompanyDisplayName("Eli Lilly and Company"), "Eli Lilly");
  assert.equal(formatCompanyDisplayName("AbbVie Inc."), "AbbVie");
  assert.equal(formatCompanyDisplayName("AstraZeneca PLC"), "AstraZeneca");
  assert.equal(formatCompanyDisplayName("Novo Nordisk A/S"), "Novo Nordisk");
  assert.equal(formatCompanyDisplayName("BioNTech SE"), "BioNTech");
  assert.equal(formatCompanyDisplayName("HUTCHMED (China) Limited"), "HUTCHMED (China)");
  assert.equal(
    formatCompanyDisplayName("Teva Pharmaceutical Industries Ltd."),
    "Teva Pharmaceutical Industries",
  );
  assert.equal(
    formatCompanyDisplayName("Takeda Pharmaceutical Company Limited"),
    "Takeda Pharmaceutical",
  );
  assert.equal(formatCompanyDisplayName("Eisai Co., Ltd."), "Eisai");
  // Safety guards
  assert.equal(formatCompanyDisplayName("Company"), "Company");
  assert.equal(formatCompanyDisplayName("The Company Inc."), "The Company");
  assert.equal(formatCompanyDisplayName(""), "");
});

test("live quote helpers classify freshness, reject stale/invalid quotes, and format watchlist meta truthfully", () => {
  const now = Date.parse("2026-12-30T19:00:00Z"); // 2:00 PM EST
  assert.equal(classifyLiveQuoteFreshness("2026-12-30T18:59:15Z", now), "live");
  assert.equal(classifyLiveQuoteFreshness("2026-12-30T18:50:00Z", now), "recent");
  assert.equal(classifyLiveQuoteFreshness("2026-12-20T18:50:00Z", now), "stale");

  const liveStamp = formatLiveQuoteStamp({ time: "2026-12-30T18:59:15Z" }, now);
  assert.equal(liveStamp.isLive, true);
  assert.ok(liveStamp.label.startsWith("Live · IEX · "));

  const closedStamp = formatLiveQuoteStamp({ time: "2026-12-30T20:59:59Z" }, Date.parse("2026-12-31T03:00:00Z"));
  assert.equal(closedStamp.isLive, false);
  assert.equal(closedStamp.freshness, "recent");
  assert.ok(closedStamp.label.startsWith("IEX · "));

  const validLive = {
    symbol: "JNJ",
    price: 257.91,
    time: "2026-12-30T20:59:59Z",
    prevClose: 259.82,
    changePct: -0.735,
    changeUsd: -1.91,
    dailyOpen: 259,
    dailyHigh: 260,
    dailyLow: 257,
    dailyVolume: 1000,
    sessionDate: "2026-12-30",
    feed: "iex" as const,
  };
  assert.equal(shouldUseLiveQuote(validLive, "2026-12-21"), true);
  assert.equal(shouldUseLiveQuote(validLive, "2026-12-31"), false);
  assert.equal(shouldUseLiveQuote({ ...validLive, price: 0 }, "2026-12-21"), false);
  assert.equal(shouldUseLiveQuote(null, "2026-12-21"), false);

  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: "2026-12-21",
      isStale: true,
      sparkSessions: 30,
      liveStamp: {
        isLive: false,
        shortTime: "Dec 30, 3:59 PM EST",
        sessionDate: "2026-12-30",
        isStale: false,
      },
    }),
    "30-session trend (to Dec 21) · 1D change · IEX Dec 30, 3:59 PM EST",
  );

  assert.equal(
    formatWatchlistMarketMeta({
      latestDate: "2026-12-30",
      isStale: false,
      sparkSessions: 30,
      liveStamp: {
        isLive: true,
        shortTime: "1:59:15 PM EST",
        sessionDate: "2026-12-30",
      },
    }),
    "30-session trend · 1D change · Live IEX · 1:59:15 PM EST",
  );
});

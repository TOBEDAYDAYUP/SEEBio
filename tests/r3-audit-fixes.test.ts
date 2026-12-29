import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";

const req = createRequire(import.meta.url);
const valuation = req("../lib/valuation.ts") as typeof import("../lib/valuation");
const finance = req("../lib/biotech-finance.ts") as typeof import("../lib/biotech-finance");
const catalysts = req("../lib/catalysts.ts") as typeof import("../lib/catalysts");
const wm = req("../lib/watchlist-monitor.ts") as typeof import("../lib/watchlist-monitor");
const cal = req("../lib/calibration.ts") as typeof import("../lib/calibration");
const es = req("../lib/event-study.ts") as typeof import("../lib/event-study");

function makeTestCompany(cashUsd: number, cashDate = "2026-09-30"): PublicCompany {
  return {
    id: "ph1co",
    ticker: "PH1CO",
    name: "Phase 1 Bio Inc.",
    exchange: "NASDAQ",
    source: "https://example.com",
    financials: {
      cik: 999999,
      period: "CY2026",
      revenueUsd: 0,
      operatingIncomeUsd: -20e6,
      netIncomeUsd: -20e6,
      rdUsd: 20e6,
      cashUsd,
      cashDate,
      cashPeriod: "CY2026Q3",
      cashFiledDate: "2026-11-01",
      currency: "USD",
      fetchedAt: "2026-12-22T00:00:00Z",
      source: "https://data.sec.gov",
    },
    drugs: [],
    filings: [],
  };
}

function makePh1Trial(): RegistryTrial {
  const sel = {
    name: "PH-101",
    armRole: "experimental",
    canonicalAsset: "ph-101",
    ownershipStatus: "verified_wholly_owned",
    rightsEvidenceTier: "verified_economic_rights" as const,
    evidenceStatus: "verified",
    economicShare: 1,
    costShare: 1,
    territory: "Worldwide",
    eligibleForValuation: true,
    basis: "Synthetic verified SEC filing test fixture.",
    sourceUrl:
      "https://www.sec.gov/Archives/edgar/data/999999/000099999926000001/ph1co-20260930.htm",
    accessionNumber: "0000999999-26-000001",
    disclosureDate: "2026-11-01",
    relevantSection: "Note 3 (Collaborations)",
  };
  return {
    id: "NCT08880001",
    ticker: "ph1co",
    sponsor: "Phase 1 Bio Inc.",
    title: "Phase 1 study in rare orphan fibrosis",
    status: "RECRUITING",
    phase: "PHASE1",
    date: "2026-12-01",
    source: "https://clinicaltrials.gov/study/NCT08880001",
    completion: "2027-12-01",
    certainty: "ESTIMATED",
    conditions: ["Cystic Fibrosis"],
    interventions: ["PH-101"],
    ownershipAudit: {
      eligibleForValuation: true,
      selected: sel,
      trialRightsTier: "verified_economic_rights",
      exclusionReason: null,
      exclusionNote: null,
      interventions: [sel],
    },
  };
}

test("R3-T1 / Codex #2: delay applies ONCE per program (never stacks across Phase 1->2->3->Reg)", () => {
  // Deterministic 4-stage program starting at stage 0 (Ph1): durations [2, 2, 2, 2]
  // With delayAddQ = 2:
  // - Stage 0 (initialStage=0): 2 + 2 = 4Q (finishes at q=4)
  // - Stage 1: 2 + 0 = 2Q (finishes at q=6)
  // - Stage 2: 2 + 0 = 2Q (finishes at q=8)
  // - Stage 3: 2 + 0 = 2Q (approves at q=10, NOT q=16!)
  const programs = [
    {
      stageCostUsd: [10e6, 10e6, 10e6, 10e6] as [number, number, number, number],
      stageDurationQ: [2, 2, 2, 2] as [number, number, number, number],
      stagePos: [1, 1, 1, 1] as [number, number, number, number],
      payout: 1_000e6,
      initialStage: 0,
    },
  ];
  const df = Array.from({ length: 25 }, (_, q) => Math.pow(1.1, -q / 4));
  let state = { q: 0, cash: 500e6, jobs: [[0, 0]] as [number, number][], ruined: false };
  let approvedAtQ: number | null = null;
  for (let step = 0; step < 18; step++) {
    const [k, rem] = state.jobs[0];
    const act = k >= 0 && k < 4 && rem === 0 ? 0 : -1;
    const res = valuation.stepLedgerOnce(state, act, programs, () => true, {
      overhead: 1e6,
      costMult: 1,
      delayAddQ: 2,
      df,
      assetSalePct: 0,
    });
    if (res.valuationIncome > 0 && approvedAtQ === null) {
      approvedAtQ = res.nextState.q;
    }
    state = res.nextState;
  }
  assert.equal(approvedAtQ, 10);

  // Confirm runCompanyMcts records once_per_program_current_stage semantics and Rare/Orphan Ph1 completes in 21+2=23Q (not 21+8=29Q)
  const mBase = valuation.runCompanyMcts(makeTestCompany(1e9), [makePh1Trial()], [], {
    asOf: "2026-12-22",
    budget: 32,
    paths: 10,
    seed: 7,
    delayMonths: 0,
  });
  const mDelay12 = valuation.runCompanyMcts(makeTestCompany(1e9), [makePh1Trial()], [], {
    asOf: "2026-12-22",
    budget: 32,
    paths: 10,
    seed: 7,
    delayMonths: 12,
  });
  assert.equal(mDelay12.delaySemantics, "once_per_program_current_stage");
  assert.equal(mDelay12.delayQuartersRounded, 4);
  // Rare/Orphan stage durations sum to 4+5+8+4 = 21Q.
  // Adding 4Q once -> 25Q (<= 32 horizon, so cumulative PoS stays > 0!).
  // Old stacked bug added 4*4 = 16Q -> 37Q (> 32 horizon, zeroing PoS and crashing static rNPV!).
  assert.ok((mBase.pipelineStaticRnpvUsd ?? 0) > 0);
  assert.ok((mDelay12.pipelineStaticRnpvUsd ?? 0) > 0);
  assert.equal(mDelay12.programs[0].cumulativePosPct, mBase.programs[0].cumulativePosPct);

  // Catalyst date shift helper agrees with single +12m shift (365 days; 2028 is a leap year)
  assert.equal(catalysts.shiftIsoByMonths("2027-12-01", 12), "2028-11-30");
  assert.equal(catalysts.shiftIsoByMonths("2027-12-01", 0), "2027-12-01");
});

test("R3-T2 / Codex #3: independent OCF freshness blocks stale historical quarters even with allowStaleCash", () => {
  // NBP-style: 2025-12-31 cash (stale) + positive 2020-12-31 standalone Q OCF ($152.258M)
  const nbpStale = finance.computeCashRunway({
    cashUsd: 210_632_000,
    ocfLatestQUsd: 152_258_000,
    ocfQPeriod: "2020-12-31",
    asOf: "2026-12-22",
    cashDate: "2025-12-31",
    cashStale: true,
    allowStaleCash: true,
  });
  assert.equal(nbpStale.status, "stale_ocf");
  assert.equal(nbpStale.ocfStale, true);
  assert.equal(nbpStale.monthlyBurnLatestUsd, null);
  assert.equal(nbpStale.runwayMonthsLatest, null);

  // Explicit ocfIsStale flag also blocks runway even when ocfLatestQUsd is null or positive
  const explicitFlag = finance.computeCashRunway({
    cashUsd: 210_632_000,
    ocfLatestQUsd: null,
    ocfIsStale: true,
    ocfStaleQPeriod: "2020-12-31",
    allowStaleCash: true,
    cashStale: true,
  });
  assert.equal(explicitFlag.status, "stale_ocf");
  assert.equal(explicitFlag.ocfStale, true);

  // EOCN-style: OCF lags cashDate by >110 days
  const lagCheck = finance.assessOcfFreshness("2025-12-31", "2026-07-01", "2026-06-30");
  assert.equal(lagCheck.isStale, true);
  assert.equal(lagCheck.lagsCashFiling, true);

  // Fresh positive OCF (e.g. TEVA 2026-09-30) still reports net_inflow
  const tevaFresh = finance.computeCashRunway({
    cashUsd: 4_085e6,
    ocfLatestQUsd: 241e6,
    ocfQPeriod: "2026-09-30",
    asOf: "2026-12-22",
    cashDate: "2026-09-30",
  });
  assert.equal(tevaFresh.status, "net_inflow");
  assert.equal(tevaFresh.ocfStale, false);
});

test("R3-T3 / Codex #1: modeled valuations are never labeled verified", () => {
  const b = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 1_000e6,
    marketedProvenance: "verified", // Attempted misuse MUST coerce to model_estimate
    riskAdjustedPipelineUsd: 500e6,
    pipelineProvenance: "verified", // Attempted misuse MUST coerce to model_estimate
    netCashUsd: 200e6,
    cashProvenance: "verified",
    debtUsd: 100e6,
    debtProvenance: "verified",
    unallocatedHqUsd: 50e6,
    hqProvenance: "user_assumption",
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(b.status, "ok");
  assert.equal(b.provenance.marketed, "model_estimate");
  assert.equal(b.provenance.pipeline, "model_estimate");
  assert.equal(b.provenance.cash, "verified");
  assert.equal(b.provenance.debt, "verified");
  assert.equal(b.provenance.hq, "user_assumption");
  assert.equal(b.provenance.shares, "verified");
});

test("R3-T5: parseWatchBaseline strictly validates v2/legacy item schemas (no null crash)", () => {
  const badPayloads = [
    JSON.stringify({ version: 2, items: [null] }),
    JSON.stringify({ version: 2, items: [{}] }),
    JSON.stringify({ version: 2, items: [{ id: "trial:1", ticker: "TEVA" }] }),
    JSON.stringify({ version: 2, items: [], savedAt: "" }),
    JSON.stringify({ version: 2, items: [], scope: "cloud" }),
    JSON.stringify({ version: 2, items: [], companyIds: [123] }),
    JSON.stringify({ version: 2, items: [], itemCount: -1 }),
    JSON.stringify([null]),
    JSON.stringify([{ id: "x", ticker: "Y" }]),
  ];
  for (const raw of badPayloads) {
    const res = wm.parseWatchBaseline(raw);
    assert.equal(res.status, "corrupted", `Expected corrupted for payload: ${raw}`);
    assert.equal(res.snapshot, null);
  }
  // Defensive deduplicateAnnouncements handles malformed arrays without throwing
  assert.deepEqual(wm.deduplicateAnnouncements([null, undefined, {}] as any), []);
});

test("R3-T6: calibration enforces strict predictionDate < outcomeKnownDate when timestamps missing", () => {
  // Same-day date-only sample MUST be excluded
  const sameDay = cal.evaluateTimeSplitCalibration(
    [
      { id: "tr1", predictionDate: "2024-01-01", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.7, outcome: 1 },
      { id: "te-same", predictionDate: "2026-03-01", outcomeKnownDate: "2026-03-01", phase: "P3", predictedProb: 0.8, outcome: 1 },
    ],
    "2026-01-01",
  );
  assert.equal(sameDay.mode, "insufficient_test_split");
  assert.equal(sameDay.excludedCount, 1);

  // Same-day WITH strict earlier timezone-aware timestamps IS accepted
  const withTs = cal.evaluateTimeSplitCalibration(
    [
      { id: "tr1", predictionDate: "2024-01-01", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.7, outcome: 1 },
      {
        id: "te-ts",
        predictionDate: "2026-03-01",
        predictionTimestamp: "2026-03-01T12:00:00Z",
        outcomeKnownDate: "2026-03-01",
        outcomeKnownTimestamp: "2026-03-01T16:30:00Z",
        phase: "P3",
        predictedProb: 0.8,
        outcome: 1,
      },
    ],
    "2026-01-01",
  );
  assert.equal(withTs.mode, "evaluated");
  assert.equal(withTs.testCount, 1);
  assert.equal(withTs.excludedCount, 0);

  // Reversed timezone-aware timestamps on same day rejected
  const reversedTs = cal.evaluateTimeSplitCalibration(
    [
      { id: "tr1", predictionDate: "2024-01-01", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.7, outcome: 1 },
      {
        id: "te-bad-ts",
        predictionDate: "2026-03-01",
        predictionTimestamp: "2026-03-01T18:00:00Z",
        outcomeKnownDate: "2026-03-01",
        outcomeKnownTimestamp: "2026-03-01T16:30:00Z",
        phase: "P3",
        predictedProb: 0.8,
        outcome: 1,
      },
    ],
    "2026-01-01",
  );
  assert.equal(reversedTs.mode, "insufficient_test_split");
  assert.equal(reversedTs.excludedCount, 1);

  // Invalid calendar date rejected
  const badDate = cal.evaluateTimeSplitCalibration(
    [
      { id: "tr1", predictionDate: "2024-02-30", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.7, outcome: 1 },
    ],
    "2026-01-01",
  );
  assert.equal(badDate.mode, "baseline_only");
  assert.equal(badDate.excludedCount, 1);
});

test("R3-T7: event study detects single missing weekday bar, ignores US holidays, and discloses unverified calendar", () => {
  // Build weekdays from 2026-01-05 to 2026-03-20 excluding MLK Day (2026-01-19) and Presidents' Day (2026-02-16)
  const full: { date: string; close: number; adjClose: number; volume: number }[] = [];
  const d = new Date("2026-01-05T00:00:00Z");
  const end = new Date("2026-03-20T00:00:00Z");
  while (d <= end) {
    const dow = d.getUTCDay();
    const iso = d.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !es.isUsMarketHoliday(iso)) {
      full.push({ date: iso, close: 100, adjClose: 100, volume: 100_000 });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  const evDate = "2026-02-10"; // Tuesday

  // No missing bars, calendar NOT verified -> MUST disclose uncertainty!
  const unverified = es.computeEventWindowStudy(full, evDate, { eventId: "E-HOL" });
  assert.equal(unverified.missingBarsDetected, false);
  assert.deepEqual(unverified.missingTradeDates, []);
  assert.equal(unverified.calendarVerified, false);
  assert.ok(unverified.calendarUncertainty && /unverified/i.test(unverified.calendarUncertainty));
  assert.ok(unverified.overlapUncertainty && /unverified/i.test(unverified.overlapUncertainty));

  // Drop a SINGLE Wednesday bar (2026-02-11, calendar gap only 2 days!)
  const missingWed = full.filter((b) => b.date !== "2026-02-11");
  const resWed = es.computeEventWindowStudy(missingWed, evDate, { eventId: "E-WED" });
  assert.equal(resWed.missingBarsDetected, true);
  assert.deepEqual(resWed.missingTradeDates, ["2026-02-11"]);

  // Drop a SINGLE Friday bar (2026-02-13, calendar gap 4 days — previously missed by calGap > 5!)
  const missingFri = full.filter((b) => b.date !== "2026-02-13");
  const resFri = es.computeEventWindowStudy(missingFri, evDate, { eventId: "E-FRI" });
  assert.equal(resFri.missingBarsDetected, true);
  assert.deepEqual(resFri.missingTradeDates, ["2026-02-13"]);

  // Verified custom calendar with no missing bars clears calendarUncertainty
  const verified = es.computeEventWindowStudy(full, evDate, {
    eventId: "E-VER",
    tradingCalendarDates: full.map((b) => b.date),
    timingKnown: true,
  });
  assert.equal(verified.calendarVerified, true);
  assert.equal(verified.calendarUncertainty, null);
  assert.equal(verified.overlapUncertainty, null);
  assert.equal(verified.missingBarsDetected, false);
});

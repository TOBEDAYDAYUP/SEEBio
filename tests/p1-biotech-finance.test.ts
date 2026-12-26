import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const req = createRequire(import.meta.url);
const {
  computeCashRunway,
  computeFinancingDilution,
  computePerShareBridge,
} = req("../lib/biotech-finance.ts") as typeof import("../lib/biotech-finance");
const {
  computeWatchDiffs,
  deduplicateAnnouncements,
} = req("../lib/watchlist-monitor.ts") as typeof import("../lib/watchlist-monitor");

test("P1-07: computeCashRunway matches exact PDF example ($125M / $28M-Q = 13.4 mo, 9 mo event -> 4.4 mo)", () => {
  const res = computeCashRunway({
    cashUsd: 125e6,
    ocfLatestQUsd: -28e6,
    nextWindowStartMonths: 9,
    nextWindowEndMonths: 11,
  });
  assert.equal(res.status, "tight");
  assert.ok(Math.abs((res.runwayMonthsLatest ?? 0) - 13.392857) < 0.05);
  assert.ok(Math.abs((res.headroomToStartMonths ?? 0) - 4.392857) < 0.05);
  assert.ok(Math.abs((res.headroomToEndMonths ?? 0) - 2.392857) < 0.05);

  // Net cash inflow must NEVER produce negative months
  const inflow = computeCashRunway({ cashUsd: 100e6, ocfLatestQUsd: 25e6 });
  assert.equal(inflow.status, "net_inflow");
  assert.equal(inflow.runwayMonthsLatest, null);

  // Unknown OCF must NEVER produce Infinity
  const unknown = computeCashRunway({ cashUsd: 100e6, ocfLatestQUsd: null });
  assert.equal(unknown.status, "unknown");
  assert.equal(unknown.runwayMonthsLatest, null);
});

test("P1-08: computeFinancingDilution matches exact PDF example (100M + $80M @ $4)", () => {
  const res = computeFinancingDilution({
    existingShares: 100e6,
    sharePrice: 4,
    raiseAmountUsd: 80e6,
    discountPct: 0,
    feePct: 0,
    instrument: "equity_follow_on",
    shelfAvailableUsd: 50e6,
  });
  assert.equal(res.valid, true);
  assert.equal(res.newShares, 20e6);
  assert.equal(res.postShares, 120e6);
  assert.ok(Math.abs(res.dilutionPct - 20) < 0.001);
  assert.ok(Math.abs(res.ownershipChangePct - (-16.6667)) < 0.01);
  assert.equal(res.netCashProceedsUsd, 80e6);
  assert.ok(res.shelfWarning?.includes("30.0M"));
});

test("P1-09: computePerShareBridge matches exact PDF example ($11.50) and suppresses invalid cases", () => {
  const res = computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: 150e6,
    unallocatedHqUsd: 100e6,
    dilutedShares: 100e6,
  });
  assert.equal(res.status, "ok");
  assert.equal(res.label, "Scenario Valuation");
  assert.equal(res.equityValueUsd, 1_150e6);
  assert.equal(res.perShareUsd, 11.5);

  const missingShares = computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: 0,
    dilutedShares: null,
  });
  assert.equal(missingShares.status, "suppressed");
  assert.equal(missingShares.perShareUsd, null);

  const mismatch = computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 400e6,
    netCashUsd: 200e6,
    debtUsd: 0,
    dilutedShares: 100e6,
    currencyMismatch: true,
  });
  assert.equal(mismatch.status, "suppressed");
  assert.equal(mismatch.perShareUsd, null);
});

test("P1-10: watchlist deduplicates announcements and reports old -> new date diffs", () => {
  const duped = deduplicateAnnouncements([
    {
      id: "t1",
      ticker: "SRPT",
      title: "Phase 3 DMD Study",
      date: "2027-06-30",
      status: "RECRUITING",
      kind: "trial",
      sourceUrl: "https://clinicaltrials.gov/study/NCT1",
    },
    {
      id: "t1-dup",
      ticker: "SRPT",
      title: "Phase 3 DMD Study",
      date: "2027-06-30",
      status: "RECRUITING",
      kind: "trial",
      sourceUrl: "https://clinicaltrials.gov/study/NCT1",
    },
  ]);
  assert.equal(duped.length, 1);

  const diffs = computeWatchDiffs(
    [
      {
        id: "t1",
        ticker: "SRPT",
        title: "Phase 3 DMD Study",
        date: "2027-06-30",
        status: "RECRUITING",
        kind: "trial",
        sourceUrl: "https://clinicaltrials.gov/study/NCT1",
      },
    ],
    [
      {
        id: "t1",
        ticker: "SRPT",
        title: "Phase 3 DMD Study",
        date: "2027-09-30",
        status: "RECRUITING",
        kind: "trial",
        sourceUrl: "https://clinicaltrials.gov/study/NCT1",
      },
      {
        id: "f1",
        ticker: "SRPT",
        title: "Form 8-K: Regulatory update",
        date: "2026-12-20",
        kind: "filing",
        sourceUrl: "https://sec.gov/8k-1",
      },
    ],
  );
  assert.equal(diffs.length, 2);
  const dateDiff = diffs.find((d) => d.changeType === "date_changed")!;
  assert.equal(dateDiff.oldDate, "2027-06-30");
  assert.equal(dateDiff.newDate, "2027-09-30");
});

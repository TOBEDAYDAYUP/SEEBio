import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import type { PriceBar } from "../lib/event-study";

const req = createRequire(import.meta.url);
const finance = req("../lib/biotech-finance.ts") as typeof import("../lib/biotech-finance");
const es = req("../lib/event-study.ts") as typeof import("../lib/event-study");

function readDbFinancials(ticker: string) {
  const db = new DatabaseSync(path.join(process.cwd(), "database", "public.sqlite"), {
    readOnly: true,
  });
  try {
    const asOfRow = db.prepare("SELECT as_of FROM metadata").get() as { as_of: string };
    const stmt = db.prepare(
      `SELECT ticker, cash_usd, cash_date, total_debt_usd, debt_date, debt_lt_usd, debt_st_usd,
              debt_completeness, debt_method, debt_is_stale, shares_outstanding, shares_kind
       FROM company_financials WHERE UPPER(ticker) = ?`,
    ) as unknown as { get: (tk: string) => Record<string, any> };
    const row = stmt.get(ticker.toUpperCase());
    return { asOf: asOfRow.as_of, row };
  } finally {
    db.close();
  }
}

// ============================================================
// R4-01: Stale Debt Propagation (12 required scenarios)
// ============================================================

test("R4-01 [1/12]: Complete + Fresh debt enters default valuation as verified", () => {
  const res = finance.resolveDebtForValuation({
    totalDebtUsd: 250e6,
    debtDate: "2026-09-30",
    debtCompleteness: "complete",
    debtIsStale: false,
    asOf: "2026-12-22",
  });
  assert.equal(res.completeness, "complete");
  assert.equal(res.freshness, "fresh");
  assert.equal(res.valuationEligible, true);
  assert.equal(res.eligibility, "eligible");
  assert.equal(res.provenance, "verified");
  assert.equal(res.valuationDebtUsd, 250e6);
  assert.equal(res.historicalDebtUsd, 250e6);

  const bridge = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 800e6,
    riskAdjustedPipelineUsd: 200e6,
    netCashUsd: 300e6,
    debtUsd: res.valuationDebtUsd,
    debtProvenance: res.provenance,
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(bridge.status, "ok");
  assert.equal(bridge.perShareUsd, 10.5);
});

test("R4-01 [2/12]: Complete + Stale debt is excluded from default valuation while preserving historical reference", () => {
  const res = finance.resolveDebtForValuation({
    totalDebtUsd: 93_160_000,
    debtDate: "2025-12-31",
    debtCompleteness: "complete",
    debtIsStale: true,
    asOf: "2026-12-22",
  });
  assert.equal(res.completeness, "complete");
  assert.equal(res.freshness, "stale");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.eligibility, "stale_excluded");
  assert.equal(res.provenance, "stale");
  assert.equal(res.valuationDebtUsd, null);
  assert.equal(res.historicalDebtUsd, 93_160_000);
  assert.equal(res.historicalDebtDate, "2025-12-31");
  assert.equal(res.debtAgeDays, 356);

  const bridge = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 500e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: 100e6,
    debtUsd: res.valuationDebtUsd,
    debtProvenance: res.provenance,
    debtExclusionReason: res.exclusionReason,
    dilutedShares: 50e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(bridge.status, "suppressed");
  assert.equal(bridge.perShareUsd, null);
  assert.equal(bridge.components.debtUsd, null);
  assert.equal(bridge.provenance.debt, "stale");
  assert.match(bridge.suppressionReasons.join(" "), /stale/i);
});

test("R4-01 [3/12]: Partial LT debt is excluded and never coerced to zero", () => {
  const res = finance.resolveDebtForValuation({
    totalDebtUsd: null,
    debtDate: "2026-09-30",
    debtLtUsd: 487_880_000,
    debtStUsd: null,
    debtCompleteness: "partial_lt_only",
    debtIsStale: false,
    asOf: "2026-12-22",
  });
  assert.equal(res.completeness, "partial_lt_only");
  assert.equal(res.freshness, "fresh");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.eligibility, "partial_excluded");
  assert.equal(res.valuationDebtUsd, null);
  assert.equal(res.historicalLtUsd, 487_880_000);
  assert.equal(res.historicalStUsd, null);
});

test("R4-01 [4/12]: Partial ST debt is excluded and never coerced to zero", () => {
  const res = finance.resolveDebtForValuation({
    totalDebtUsd: null,
    debtDate: "2026-09-30",
    debtLtUsd: null,
    debtStUsd: 25_000_000,
    debtCompleteness: "partial_st_only",
    debtIsStale: false,
    asOf: "2026-12-22",
  });
  assert.equal(res.completeness, "partial_st_only");
  assert.equal(res.freshness, "fresh");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.eligibility, "partial_excluded");
  assert.equal(res.valuationDebtUsd, null);
  assert.equal(res.historicalStUsd, 25_000_000);
});

test("R4-01 [5/12]: Unavailable debt is excluded and suppresses bridge", () => {
  const res = finance.resolveDebtForValuation({
    totalDebtUsd: null,
    debtDate: "2026-09-30",
    debtCompleteness: "unavailable",
    debtIsStale: false,
    asOf: "2026-12-22",
  });
  assert.equal(res.completeness, "unavailable");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.eligibility, "unavailable_excluded");
  assert.equal(res.valuationDebtUsd, null);
});

test("R4-01 [6/12]: Legacy DB without freshness/completeness metadata is NOT assumed fresh", () => {
  // Missing completeness & freshness columns
  const legacyAll = finance.resolveDebtForValuation({
    totalDebtUsd: 100e6,
    debtDate: null,
    debtCompleteness: undefined,
    debtIsStale: undefined,
    asOf: "2026-12-22",
  });
  assert.equal(legacyAll.completeness, "unknown");
  assert.equal(legacyAll.freshness, "unknown");
  assert.equal(legacyAll.valuationEligible, false);
  assert.equal(legacyAll.eligibility, "unknown_freshness_excluded");
  assert.equal(legacyAll.valuationDebtUsd, null);
  assert.equal(legacyAll.historicalDebtUsd, 100e6);

  // Complete metadata present, but date & debtIsStale flag both missing -> freshness unknown -> excluded
  const unknownFresh = finance.resolveDebtForValuation({
    totalDebtUsd: 100e6,
    debtDate: null,
    debtCompleteness: "complete",
    debtIsStale: null,
    asOf: "2026-12-22",
  });
  assert.equal(unknownFresh.completeness, "complete");
  assert.equal(unknownFresh.freshness, "unknown");
  assert.equal(unknownFresh.valuationEligible, false);
  assert.equal(unknownFresh.eligibility, "unknown_freshness_excluded");
  assert.equal(unknownFresh.valuationDebtUsd, null);
});

test("R4-01 [7/12]: Verified fresh zero debt enters valuation as verified_zero", () => {
  const res = finance.resolveDebtForValuation({
    totalDebtUsd: 0,
    debtDate: "2026-09-30",
    debtCompleteness: "complete",
    debtIsStale: false,
    asOf: "2026-12-22",
  });
  assert.equal(res.valuationEligible, true);
  assert.equal(res.eligibility, "eligible");
  assert.equal(res.provenance, "verified_zero");
  assert.equal(res.valuationDebtUsd, 0);
  assert.equal(res.historicalDebtUsd, 0);
});

test("R4-01 [8/12]: Stale debt + manual override propagates user_assumption across Base, Post-Financing, and If-Converted", () => {
  const debtRes = finance.resolveDebtForValuation(
    {
      totalDebtUsd: 93_160_000,
      debtDate: "2025-12-31",
      debtCompleteness: "complete",
      debtIsStale: true,
      asOf: "2026-12-22",
    },
    "100",
  );
  assert.equal(debtRes.provenance, "user_assumption");
  assert.equal(debtRes.eligibility, "user_override");
  assert.equal(debtRes.valuationEligible, true);
  assert.equal(debtRes.valuationDebtUsd, 100e6);
  assert.equal(debtRes.historicalDebtUsd, 93_160_000);
  assert.equal(debtRes.freshness, "stale");

  const fin = finance.computeFinancingDilution({
    existingShares: 100e6,
    sharePrice: 4,
    raiseAmountUsd: 80e6,
    conversionPremiumPct: 25,
    feePct: 2,
    instrument: "convertible",
  });
  const base = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 500e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: 100e6,
    debtUsd: debtRes.valuationDebtUsd,
    debtProvenance: debtRes.provenance,
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  const postUnconv = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 500e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: 100e6 + fin.netCashProceedsUsd,
    debtUsd: debtRes.valuationDebtUsd! + fin.debtAddedUsd,
    debtProvenance: debtRes.provenance,
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  const postIfConv = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 500e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: 100e6 + fin.convertibleLegs!.ifConverted.cashAddedUsd,
    debtUsd: debtRes.valuationDebtUsd,
    debtProvenance: debtRes.provenance,
    dilutedShares: fin.convertibleLegs!.ifConverted.postShares,
    sharesKind: "DilutedWeightedAvg",
  });
  for (const b of [base, postUnconv, postIfConv]) {
    assert.equal(b.status, "ok");
    assert.equal(b.provenance.debt, "user_assumption");
  }
  assert.ok(Math.abs(base.perShareUsd! - 5.0) < 1e-6);
  assert.ok(Math.abs(postUnconv.perShareUsd! - 4.984) < 1e-6);
  assert.ok(Math.abs(postIfConv.perShareUsd! - 578.4 / 116) < 1e-6);
});

test("R4-01 [9/12]: Clearing manual override restores stale exclusion across Base, Post-Financing, and If-Converted", () => {
  const staleInput = {
    totalDebtUsd: 93_160_000,
    debtDate: "2025-12-31",
    debtCompleteness: "complete",
    debtIsStale: true,
    asOf: "2026-12-22",
  };
  const overridden = finance.resolveDebtForValuation(staleInput, "100");
  assert.equal(overridden.valuationEligible, true);

  const cleared = finance.resolveDebtForValuation(staleInput, "");
  assert.equal(cleared.valuationEligible, false);
  assert.equal(cleared.eligibility, "stale_excluded");
  assert.equal(cleared.provenance, "stale");
  assert.equal(cleared.valuationDebtUsd, null);

  for (const debtUsd of [
    cleared.valuationDebtUsd,
    cleared.valuationDebtUsd !== null ? cleared.valuationDebtUsd + 80e6 : null,
    cleared.valuationDebtUsd,
  ]) {
    const b = finance.computePerShareBridge({
      valuationDate: "2026-12-22",
      marketedPvUsd: 500e6,
      riskAdjustedPipelineUsd: 0,
      pipelineProvenance: "not_applicable",
      netCashUsd: 100e6,
      debtUsd,
      debtProvenance: cleared.provenance,
      debtExclusionReason: cleared.exclusionReason,
      dilutedShares: 100e6,
      sharesKind: "DilutedWeightedAvg",
    });
    assert.equal(b.status, "suppressed");
    assert.equal(b.perShareUsd, null);
    assert.equal(b.provenance.debt, "stale");
  }
});

test("R4-01 [10/12]: HCM real-DB regression ($93.16M @ 2025-12-31 stale complete debt excluded)", () => {
  const { asOf, row } = readDbFinancials("HCM");
  assert.equal(row.total_debt_usd, 93_160_000);
  assert.equal(row.debt_date, "2025-12-31");
  assert.equal(row.debt_completeness, "complete");
  assert.equal(row.debt_is_stale, 1);

  const res = finance.resolveDebtForValuation({
    totalDebtUsd: row.total_debt_usd,
    debtDate: row.debt_date,
    debtLtUsd: row.debt_lt_usd,
    debtStUsd: row.debt_st_usd,
    debtCompleteness: row.debt_completeness,
    debtIsStale: Boolean(row.debt_is_stale),
    asOf,
  });
  assert.equal(res.completeness, "complete");
  assert.equal(res.freshness, "stale");
  assert.equal(res.eligibility, "stale_excluded");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.valuationDebtUsd, null);
  assert.equal(res.historicalDebtUsd, 93_160_000);

  // Even if caller passes HCM's raw debtUsd directly with debtIsStale=true, bridge still suppresses
  const bridge = finance.computePerShareBridge({
    valuationDate: asOf,
    marketedPvUsd: 1_000e6,
    riskAdjustedPipelineUsd: 0,
    pipelineProvenance: "not_applicable",
    netCashUsd: row.cash_usd,
    debtUsd: row.total_debt_usd,
    debtDate: row.debt_date,
    debtIsStale: true,
    debtCompleteness: row.debt_completeness,
    dilutedShares: 100e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(bridge.status, "suppressed");
  assert.equal(bridge.provenance.debt, "stale");
  assert.equal(bridge.components.debtUsd, null);
});

test("R4-01 [11/12]: RVMD real-DB regression (partial_lt_only $487.88M excluded from default valuation)", () => {
  const { asOf, row } = readDbFinancials("RVMD");
  assert.equal(row.total_debt_usd, null);
  assert.equal(row.debt_completeness, "partial_lt_only");
  assert.equal(row.debt_lt_usd, 487_880_000);

  const res = finance.resolveDebtForValuation({
    totalDebtUsd: row.total_debt_usd,
    debtDate: row.debt_date,
    debtLtUsd: row.debt_lt_usd,
    debtStUsd: row.debt_st_usd,
    debtCompleteness: row.debt_completeness,
    debtIsStale: Boolean(row.debt_is_stale),
    asOf,
  });
  assert.equal(res.completeness, "partial_lt_only");
  assert.equal(res.freshness, "fresh");
  assert.equal(res.eligibility, "partial_excluded");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.valuationDebtUsd, null);
  assert.equal(res.historicalLtUsd, 487_880_000);
});

test("R4-01 [12/12]: TEVA real-DB regression ($16.718B @ 2026-09-30 fresh complete debt eligible)", () => {
  const { asOf, row } = readDbFinancials("TEVA");
  assert.equal(row.total_debt_usd, 16_718_000_000);
  assert.equal(row.debt_date, "2026-09-30");
  assert.equal(row.debt_completeness, "complete");
  assert.equal(row.debt_is_stale, 0);

  const res = finance.resolveDebtForValuation({
    totalDebtUsd: row.total_debt_usd,
    debtDate: row.debt_date,
    debtLtUsd: row.debt_lt_usd,
    debtStUsd: row.debt_st_usd,
    debtCompleteness: row.debt_completeness,
    debtIsStale: Boolean(row.debt_is_stale),
    asOf,
  });
  assert.equal(res.completeness, "complete");
  assert.equal(res.freshness, "fresh");
  assert.equal(res.eligibility, "eligible");
  assert.equal(res.valuationEligible, true);
  assert.equal(res.provenance, "verified");
  assert.equal(res.valuationDebtUsd, 16_718_000_000);
});

// ============================================================
// R4-02: Missing Trading Bars & Event Returns (12 required scenarios)
// ============================================================

function makeWeekdays(startIso: string, endIso: string, skipHolidays = true): string[] {
  const out: string[] = [];
  const d = new Date(startIso + "T00:00:00Z");
  const end = new Date(endIso + "T00:00:00Z");
  while (d <= end) {
    const dow = d.getUTCDay();
    const iso = d.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && (!skipHolidays || !es.isUsMarketHoliday(iso))) {
      out.push(iso);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function makeBars(dates: string[], priceFn: (d: string, i: number) => number): PriceBar[] {
  return dates.map((date, i) => {
    const px = priceFn(date, i);
    return { date, close: px, adjClose: px, volume: 100_000 };
  });
}

test("R4-02 [1/12]: Missing event-day bar (exact ChatGPT 2026-12-07..16 deleting 2026-12-09 repro)", () => {
  const cal = [
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-14",
    "2026-12-15",
    "2026-12-16",
  ];
  const prices: Record<string, number> = {
    "2026-12-07": 100,
    "2026-12-08": 101,
    "2026-12-09": 105, // dropped below!
    "2026-12-10": 102,
    "2026-12-11": 103,
    "2026-12-14": 104,
    "2026-12-15": 111.1, // +10% vs 2026-12-08 (101)
    "2026-12-16": 112,
  };
  const bars = makeBars(
    cal.filter((d) => d !== "2026-12-09"),
    (d) => prices[d],
  );
  const res = es.computeEventWindowStudy(bars, "2026-12-09", {
    eventId: "CHATGPT-REPRO",
    tradingCalendarDates: cal,
    timingKnown: true,
  });
  assert.equal(res.calendarVerified, true);
  assert.equal(res.alignedTradeDate, "2026-12-09"); // NEVER compressed to 2026-12-10!
  assert.equal(res.missingBarsDetected, true);
  assert.deepEqual(res.missingTradeDates, ["2026-12-09"]);
  assert.equal(res.ret1dPct, null); // NEVER 0.990099%!
  assert.equal(res.windowValidity.post1d.valid, false);
  assert.equal(res.windowValidity.post1d.reason, "missing_end_bar");
  // Unaffected pre1d ([2026-12-07, 2026-12-08]) still valid!
  assert.ok(Math.abs(res.pre1dRetPct! - 1.0) < 1e-6);
  assert.equal(res.windowValidity.pre1d.status, "valid");
  // Fixed-calendar post5d ([2026-12-08, 2026-12-15]) valid WITH internal gap disclosure!
  assert.ok(Math.abs(res.ret5dPct! - 10.0) < 1e-6);
  assert.equal(res.windowValidity.post5d.status, "valid_with_internal_gaps");
  assert.deepEqual(res.windowValidity.post5d.internalGapDates, ["2026-12-09"]);
  assert.equal(res.volumeSpikeRatio, null);
});

test("R4-02 [2/12]: Missing previous close (baseline) invalidates all baseline-anchored windows", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const evDate = cal[25];
  const prevCloseDate = cal[24];
  const bars = makeBars(cal.filter((d) => d !== prevCloseDate), () => 100);
  const res = es.computeEventWindowStudy(bars, evDate, { tradingCalendarDates: cal });
  for (const k of ["pre1d", "pre5d", "pre20d", "post1d", "post5d", "post20d"] as const) {
    assert.equal(res.windowValidity[k].valid, false);
    assert.equal(res.windowValidity[k].reason, "missing_baseline_bar");
  }
  assert.equal(res.ret1dPct, null);
  assert.equal(res.ret5dPct, null);
  assert.equal(res.ret20dPct, null);
});

test("R4-02 [3/12]: Missing 5D endpoint invalidates only post5d while keeping post1d and post20d valid", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const t0 = 25;
  const bars = makeBars(
    cal.filter((d) => d !== cal[t0 + 4]),
    (d) => (d === cal[t0] ? 110 : d === cal[t0 + 19] ? 125 : 100),
  );
  const res = es.computeEventWindowStudy(bars, cal[t0], { tradingCalendarDates: cal });
  assert.ok(Math.abs(res.ret1dPct! - 10) < 1e-6);
  assert.equal(res.windowValidity.post1d.status, "valid");
  assert.equal(res.ret5dPct, null);
  assert.equal(res.windowValidity.post5d.valid, false);
  assert.equal(res.windowValidity.post5d.reason, "missing_end_bar");
  assert.ok(Math.abs(res.ret20dPct! - 25) < 1e-6);
  assert.equal(res.windowValidity.post20d.status, "valid_with_internal_gaps");
  assert.deepEqual(res.windowValidity.post20d.internalGapDates, [cal[t0 + 4]]);
});

test("R4-02 [4/12]: Missing 20D endpoint invalidates only post20d while preserving post1d and post5d", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const t0 = 25;
  const bars = makeBars(
    cal.filter((d) => d !== cal[t0 + 19]),
    (d) => (d === cal[t0] ? 105 : d === cal[t0 + 4] ? 115 : 100),
  );
  const res = es.computeEventWindowStudy(bars, cal[t0], { tradingCalendarDates: cal });
  assert.ok(Math.abs(res.ret1dPct! - 5) < 1e-6);
  assert.ok(Math.abs(res.ret5dPct! - 15) < 1e-6);
  assert.equal(res.ret20dPct, null);
  assert.equal(res.windowValidity.post20d.valid, false);
  assert.equal(res.windowValidity.post20d.reason, "missing_end_bar");
});

test("R4-02 [5/12]: Missing internal bar retains exact fixed-calendar endpoint return and discloses gap", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const t0 = 25;
  const bars = makeBars(
    cal.filter((d) => d !== cal[t0 + 2]),
    (d) => (d === cal[t0 + 4] ? 120 : 100),
  );
  const res = es.computeEventWindowStudy(bars, cal[t0], { tradingCalendarDates: cal });
  assert.ok(Math.abs(res.ret5dPct! - 20) < 1e-6);
  assert.equal(res.windowValidity.post5d.valid, true);
  assert.equal(res.windowValidity.post5d.status, "valid_with_internal_gaps");
  assert.deepEqual(res.windowValidity.post5d.internalGapDates, [cal[t0 + 2]]);
  assert.equal(res.windowValidity.post1d.status, "valid");
});

test("R4-02 [6/12]: Missing benchmark bar nulls only affected excess return window", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const t0 = 25;
  const stockBars = makeBars(cal, (d) => (d === cal[t0] ? 110 : d === cal[t0 + 4] ? 120 : 100));
  const bmBars = makeBars(
    cal.filter((d) => d !== cal[t0 + 4]),
    (d) => (d === cal[t0] ? 102 : 100),
  );
  const res = es.computeEventWindowStudy(stockBars, cal[t0], {
    tradingCalendarDates: cal,
    benchmarkBars: bmBars,
  });
  assert.ok(Math.abs(res.ret5dPct! - 20) < 1e-6);
  assert.equal(res.windowValidity.post5d.status, "valid");
  assert.ok(Math.abs(res.excessReturns!.post1dPct! - 8) < 1e-6);
  assert.equal(res.excessReturns!.post5dPct, null);
  assert.equal(res.excessWindowValidity!.post5d.valid, false);
  assert.equal(res.excessWindowValidity!.post5d.reason, "benchmark_missing_end_bar");
});

test("R4-02 [7/12]: Legitimate weekend aligns cleanly to Monday with zero missing bars", () => {
  const cal = makeWeekdays("2026-11-23", "2026-12-31");
  const bars = makeBars(cal, (d) => (d === "2026-12-14" ? 108 : 100));
  const res = es.computeEventWindowStudy(bars, "2026-12-12", {
    // Saturday 2026-12-12 -> Monday 2026-12-14
    tradingCalendarDates: cal,
    afterHours: true, // must NOT double-shift since Saturday is not a trading day
    timingKnown: true,
  });
  assert.equal(res.alignedTradeDate, "2026-12-14");
  assert.equal(res.afterHoursAligned, false);
  assert.equal(res.missingBarsDetected, false);
  assert.ok(Math.abs(res.ret1dPct! - 8) < 1e-6);
});

test("R4-02 [8/12]: Legitimate market holiday (MLK Day) aligns cleanly to Tuesday with zero missing bars", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-06", true);
  assert.ok(!cal.includes("2026-01-19")); // MLK Jr. Day excluded
  const bars = makeBars(cal, (d) => (d === "2026-01-20" ? 106 : 100));
  const res = es.computeEventWindowStudy(bars, "2026-01-19", {
    tradingCalendarDates: cal,
    afterHours: true, // holiday is non-trading -> aligns to Tuesday 2026-01-20 without double shift
    timingKnown: true,
  });
  assert.equal(res.alignedTradeDate, "2026-01-20");
  assert.equal(res.missingBarsDetected, false);
  assert.ok(Math.abs(res.ret1dPct! - 6) < 1e-6);
});

test("R4-02 [9/12]: Verified trading halt at endpoint invalidates affected window and flags verifiedHalt", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const t0 = 25;
  const bars = makeBars(cal, (d) => (d === cal[t0 + 4] ? 112 : 100)).map((b) =>
    b.date === cal[t0] ? { ...b, halted: true } : b,
  );
  const res = es.computeEventWindowStudy(bars, cal[t0], { tradingCalendarDates: cal });
  assert.equal(res.verifiedHalt, true);
  assert.deepEqual(res.haltedTradeDates, [cal[t0]]);
  assert.equal(res.ret1dPct, null);
  assert.equal(res.windowValidity.post1d.reason, "verified_trading_halt");
  assert.ok(Math.abs(res.ret5dPct! - 12) < 1e-6);
  assert.equal(res.windowValidity.post5d.status, "valid_with_internal_gaps");
  assert.deepEqual(res.windowValidity.post5d.haltedDates, [cal[t0]]);
});

test("R4-02 [10/12]: Insufficient future observations marks sampleOngoing and nulls future windows", () => {
  const cal = makeWeekdays("2026-01-05", "2026-02-20");
  const t0 = cal.length - 3; // only 2 trading days after t0
  const bars = makeBars(cal, (d) => (d === cal[t0] ? 104 : 100));
  const res = es.computeEventWindowStudy(bars, cal[t0], { tradingCalendarDates: cal });
  assert.equal(res.sampleOngoing, true);
  assert.ok(Math.abs(res.ret1dPct! - 4) < 1e-6);
  assert.equal(res.ret5dPct, null);
  assert.equal(res.windowValidity.post5d.reason, "insufficient_future_observations");
  assert.equal(res.ret20dPct, null);
  assert.equal(res.windowValidity.post20d.reason, "insufficient_future_observations");
});

test("R4-02 [11/12]: Unverified calendar discloses uncertainty AND still refuses index compression", () => {
  const cal = [
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-14",
    "2026-12-15",
    "2026-12-16",
  ];
  const bars = makeBars(cal.filter((d) => d !== "2026-12-09"), (d) => (d === "2026-12-10" ? 102 : 100));
  const res = es.computeEventWindowStudy(bars, "2026-12-09", {
    // NO tradingCalendarDates, calendarVerified omitted!
    eventId: "UNVER",
  });
  assert.equal(res.calendarVerified, false);
  assert.ok(res.calendarUncertainty && /unverified/i.test(res.calendarUncertainty));
  assert.ok(res.overlapUncertainty && /unverified/i.test(res.overlapUncertainty));
  assert.equal(res.missingBarsDetected, true);
  assert.deepEqual(res.missingTradeDates, ["2026-12-09"]);
  assert.equal(res.ret1dPct, null);
});

test("R4-02 [12/12]: Independent window validity, distribution stats exclude null (never 0), and CSV/JSON serializer consistency", () => {
  const cal = makeWeekdays("2026-01-05", "2026-03-31");
  const t0 = 25;
  const s1 = es.computeEventWindowStudy(
    makeBars(cal, (d) => (d === cal[t0] ? 110 : d === cal[t0 + 4] ? 120 : 100)),
    cal[t0],
    { eventId: "S1", tradingCalendarDates: cal },
  );
  const s2 = es.computeEventWindowStudy(
    makeBars(cal.filter((d) => d !== cal[t0]), (d) => (d === cal[t0 + 4] ? 110 : 100)),
    cal[t0],
    { eventId: "S2", tradingCalendarDates: cal },
  );
  assert.equal(s2.ret1dPct, null);
  assert.ok(Math.abs(s2.ret5dPct! - 10) < 1e-6);

  const dist = es.summarizeEventStudyDistribution([s1, s2]);
  // post1d: only s1 (+10%) is valid; s2 (null) MUST be excluded (mean=10%, NOT 5%!)
  assert.equal(dist.raw.post1d.validCount, 1);
  assert.equal(dist.raw.post1d.excludedCount, 1);
  assert.ok(Math.abs(dist.raw.post1d.meanPct! - 10) < 1e-6);
  assert.ok(Math.abs(dist.raw.post1d.positiveRatePct! - 100) < 1e-6);
  // post5d: s1 (+20%) and s2 (+10%, internal gap) both valid -> mean=15%
  assert.equal(dist.raw.post5d.validCount, 2);
  assert.equal(dist.raw.post5d.validWithInternalGapsCount, 1);
  assert.ok(Math.abs(dist.raw.post5d.meanPct! - 15) < 1e-6);

  const row = es.serializeEventStudyRow(s2);
  assert.equal(row.ret1dPct, null);
  assert.equal(row.post1dStatus, "invalid");
  assert.equal(row.post1dReason, "missing_end_bar");
  assert.equal(row.post5dStatus, "valid_with_internal_gaps");
  assert.equal(row.missingTradeDates, cal[t0]);
});

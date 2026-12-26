import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const req = createRequire(import.meta.url);
const { computeEventWindowStudy } = req("../lib/event-study.ts") as typeof import("../lib/event-study");
const {
  computeBrierScore,
  evaluateTimeSplitCalibration,
} = req("../lib/calibration.ts") as typeof import("../lib/calibration");
const { computeCloseBasedMovers } = req("../lib/movers.ts") as typeof import("../lib/movers");
const {
  buildVersionedExportEnvelope,
  serializeCsv,
} = req("../lib/export-api.ts") as typeof import("../lib/export-api");

test("P2-12: computeEventWindowStudy aligns after-hours events and marks IV unavailable", () => {
  const bars = Array.from({ length: 30 }, (_, i) => ({
    date: `2026-10-${String(i + 1).padStart(2, "0")}`,
    close: i >= 11 ? 120 : 100,
    adjClose: i >= 11 ? 120 : 100,
    volume: i === 11 ? 500_000 : 100_000,
  }));
  const res = computeEventWindowStudy(bars, "2026-10-11", {
    eventId: "EV-1",
    afterHours: true,
    otherEvents: [{ id: "EV-2", date: "2026-10-15" }],
  });
  assert.equal(res.afterHoursAligned, true);
  assert.equal(res.alignedTradeDate, "2026-10-12");
  assert.ok(Math.abs((res.ret1dPct ?? 0) - 20) < 0.01);
  assert.equal(res.volumeSpikeRatio, 5);
  assert.equal(res.overlappingEvents, 1);
  assert.equal(res.impliedVolatility.status, "unavailable");
  assert.equal(res.impliedVolatility.value, null);
});

test("P2-13: evaluateTimeSplitCalibration handles baseline-only and evaluated time splits", () => {
  const baseOnly = evaluateTimeSplitCalibration([], "2026-01-01");
  assert.equal(baseOnly.mode, "baseline_only");
  assert.equal(baseOnly.brierScore, null);
  assert.equal(baseOnly.phaseBaselines.length, 4);

  const brier = computeBrierScore([
    { predictedProb: 0.8, outcome: 1 },
    { predictedProb: 0.2, outcome: 0 },
  ]);
  assert.ok(Math.abs((brier ?? 1) - 0.04) < 1e-9);

  const evaluated = evaluateTimeSplitCalibration(
    [
      { id: "1", predictionDate: "2024-06-01", outcomeKnownDate: "2025-05-01", phase: "P3", predictedProb: 0.7, outcome: 1 },
      { id: "2", predictionDate: "2026-01-15", outcomeKnownDate: "2026-06-01", phase: "P3", predictedProb: 0.8, outcome: 1 },
      { id: "3", predictionDate: "2026-02-01", outcomeKnownDate: "2026-08-01", phase: "P2", predictedProb: 0.3, outcome: 0 },
    ],
    "2026-01-01",
  );
  assert.equal(evaluated.mode, "evaluated");
  assert.equal(evaluated.trainCount, 1);
  assert.equal(evaluated.testCount, 2);
  assert.ok((evaluated.brierScore ?? 1) < 0.1);
});

test("P2-14: computeCloseBasedMovers ranks strictly on same timestamp and labels delay", () => {
  const barsCommon = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, "0")}`,
    close: i === 9 ? 110 : 100,
    volume: i === 9 ? 300_000 : 100_000,
  }));
  const barsStale = barsCommon.slice(0, 8);
  const res = computeCloseBasedMovers(
    { a: barsCommon, b: barsStale },
    { a: "AAA", b: "BBB" },
  );
  assert.equal(res.label, "Close-based Movers");
  assert.equal(res.timestamp, "2026-12-10");
  assert.equal(res.excludedMismatchedTimestamp, 1);
  assert.equal(res.topGainers.length, 1);
  assert.equal(res.topGainers[0].ticker, "AAA");
  assert.equal(res.unusualVolume[0].relativeVolume, 3);
});

test("P2-15: versioned export envelope and CSV match row count exactly", () => {
  const rows = [
    { ticker: "TEVA", title: 'Phase 3, "Topline"' },
    { ticker: "SRPT", title: "Phase 2 Study" },
  ];
  const env = buildVersionedExportEnvelope("catalysts", "2026-12-22", rows, {
    ticker: null,
  });
  assert.equal(env.schemaVersion, "1.0");
  assert.equal(env.rowCount, 2);
  const csv = serializeCsv(["ticker", "title"], rows);
  const lines = csv.trim().split("\n");
  assert.equal(lines.length, 3); // header + 2 rows
  assert.ok(lines[1].includes('"Phase 3, ""Topline"""'));
});

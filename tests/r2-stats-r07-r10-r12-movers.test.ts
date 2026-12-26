import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const req = createRequire(import.meta.url);
const cal = req("../lib/calibration.ts") as Record<string, any>;
const es = req("../lib/event-study.ts") as Record<string, any>;
const mov = req("../lib/movers.ts") as Record<string, any>;

test("R10: strict time-split calibration never falls back to train or fits baseline from test", () => {
  // Normal example: 0.8->1, 0.3->0 => Brier = (0.04 + 0.09)/2 = 0.065
  const brier = cal.computeBrierScore([
    { predictedProb: 0.8, outcome: 1 },
    { predictedProb: 0.3, outcome: 0 },
  ]);
  assert.ok(Math.abs(brier - 0.065) < 1e-9);

  // All-train (empty test) MUST NOT return evaluated!
  const allTrain = cal.evaluateTimeSplitCalibration(
    [
      { id: "1", predictionDate: "2024-01-01", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.7, outcome: 1 },
    ],
    "2026-01-01",
  );
  assert.equal(allTrain.mode, "insufficient_test_split");
  assert.equal(allTrain.brierScore, null);

  // All-test (empty train, no frozen baseline) MUST NOT fit baseline from test outcomes!
  const allTest = cal.evaluateTimeSplitCalibration(
    [
      { id: "1", predictionDate: "2026-02-01", outcomeKnownDate: "2026-06-01", phase: "P3", predictedProb: 0.8, outcome: 1 },
    ],
    "2026-01-01",
  );
  assert.equal(allTest.mode, "insufficient_train_split");
  assert.equal(allTest.brierScore, null);

  // Delayed outcome (predicted before split, known AFTER split) must NOT leak into train!
  const delayedTrain = cal.evaluateTimeSplitCalibration(
    [
      { id: "d1", predictionDate: "2025-06-01", outcomeKnownDate: "2026-03-01", phase: "P3", predictedProb: 0.5, outcome: 1 },
      { id: "t1", predictionDate: "2026-02-01", outcomeKnownDate: "2026-07-01", phase: "P3", predictedProb: 0.8, outcome: 1 },
      { id: "t2", predictionDate: "2026-02-10", outcomeKnownDate: "2026-08-01", phase: "P3", predictedProb: 0.3, outcome: 0 },
    ],
    "2026-01-01",
  );
  assert.equal(delayedTrain.mode, "insufficient_train_split");

  // Changing test labels MUST NOT change trainBaseRate!
  const baseA = cal.evaluateTimeSplitCalibration(
    [
      { id: "tr1", predictionDate: "2024-01-01", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.6, outcome: 1 },
      { id: "tr2", predictionDate: "2024-02-01", outcomeKnownDate: "2025-02-01", phase: "P3", predictedProb: 0.4, outcome: 0 },
      { id: "te1", predictionDate: "2026-02-01", outcomeKnownDate: "2026-06-01", phase: "P3", predictedProb: 0.8, outcome: 1 },
      { id: "te2", predictionDate: "2026-03-01", outcomeKnownDate: "2026-07-01", phase: "P3", predictedProb: 0.3, outcome: 0 },
    ],
    "2026-01-01",
  );
  const baseB = cal.evaluateTimeSplitCalibration(
    [
      { id: "tr1", predictionDate: "2024-01-01", outcomeKnownDate: "2025-01-01", phase: "P3", predictedProb: 0.6, outcome: 1 },
      { id: "tr2", predictionDate: "2024-02-01", outcomeKnownDate: "2025-02-01", phase: "P3", predictedProb: 0.4, outcome: 0 },
      { id: "te1", predictionDate: "2026-02-01", outcomeKnownDate: "2026-06-01", phase: "P3", predictedProb: 0.8, outcome: 0 },
      { id: "te2", predictionDate: "2026-03-01", outcomeKnownDate: "2026-07-01", phase: "P3", predictedProb: 0.3, outcome: 0 },
    ],
    "2026-01-01",
  );
  assert.equal(baseA.mode, "evaluated");
  assert.ok(Math.abs(baseA.brierScore - 0.065) < 1e-9);
  assert.equal(baseA.trainBaseRate, baseB.trainBaseRate);
  assert.equal(baseA.trainBaseRate, 0.5);
});

test("R07: overlappingEvents uses trading days, excludes only self ID, keeps same-day distinct events", () => {
  // Construct 60 consecutive weekdays starting 2026-01-05
  const bars: { date: string; close: number; adjClose: number; volume: number }[] = [];
  const d = new Date("2026-01-05T00:00:00Z");
  while (bars.length < 60) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      bars.push({
        date: d.toISOString().slice(0, 10),
        close: 100,
        adjClose: 100,
        volume: 100_000,
      });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  const evDate = bars[25].date;
  const day20Later = bars[45].date; // exactly 20 trading days (>20 calendar days!)
  const day21Later = bars[46].date; // 21 trading days -> NOT overlapping

  const res = es.computeEventWindowStudy(bars, evDate, {
    eventId: "EV-SELF",
    calendarVerified: true,
    timingKnown: true,
    otherEvents: [
      { id: "EV-SELF", date: evDate }, // excluded (self)
      { id: "EV-SAME-DAY", date: evDate }, // MUST be counted!
      { id: "EV-SAME-DAY", date: evDate }, // duplicate ID -> deduped
      { id: "EV-DAY20", date: day20Later }, // counted (20 trading days)
      { id: "EV-DAY21", date: day21Later }, // NOT counted (21 trading days)
    ],
  });
  assert.equal(res.overlappingEvents, 2); // EV-SAME-DAY + EV-DAY20
});

test("R12: event study exposes all 6 windows (+/-1, 5, 20), rejects mixed adj/raw close, keeps IV unavailable", () => {
  // 50 trading days with known jump at index 25
  const bars = Array.from({ length: 50 }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 0, 1 + i));
    const px = i < 5 ? 80 : i < 20 ? 90 : i < 24 ? 95 : i === 24 ? 100 : i === 25 ? 110 : i === 29 ? 120 : i === 44 ? 130 : 100;
    return {
      date: dt.toISOString().slice(0, 10),
      close: px,
      adjClose: px,
      volume: 100_000,
    };
  });
  const t0Date = bars[25].date; // base = bars[24] = 100
  const res = es.computeEventWindowStudy(bars, t0Date, { eventId: "E1" });
  assert.equal(res.priceBasis, "adjusted_close");
  assert.ok(Math.abs(res.pre1dRetPct - (100 - 95) / 95 * 100) < 1e-6);
  assert.ok(Math.abs(res.pre5dRetPct - (100 - 90) / 90 * 100) < 1e-6);
  assert.ok(Math.abs(res.pre20dRetPct - (100 - 80) / 80 * 100) < 1e-6);
  assert.ok(Math.abs(res.ret1dPct - 10) < 1e-6);
  assert.ok(Math.abs(res.ret5dPct - 20) < 1e-6);
  assert.ok(Math.abs(res.ret20dPct - 30) < 1e-6);
  assert.equal(res.impliedVolatility.status, "unavailable");

  // Mixed adjClose and raw close MUST be rejected
  const mixed = bars.map((b, i) => (i === 24 ? { date: b.date, close: b.close } : b));
  const mixedRes = es.computeEventWindowStudy(mixed, t0Date, { eventId: "E2" });
  assert.equal(mixedRes.priceBasis, "mixed_rejected");
  assert.equal(mixedRes.ret1dPct, null);
});

test("P2-14: movers explicitly label partial volume windows (<20 observations)", () => {
  const partialBars = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, "0")}`,
    close: i === 9 ? 110 : 100,
    volume: i === 9 ? 300_000 : 100_000,
  }));
  const res = mov.computeCloseBasedMovers({ a: partialBars }, { a: "AAA" });
  const row = res.unusualVolume[0];
  assert.equal(row.avgVolumeDays, 9);
  assert.equal(row.isPartialVolumeWindow, true);
  assert.match(row.avgVolumeLabel, /9D partial/i);
});

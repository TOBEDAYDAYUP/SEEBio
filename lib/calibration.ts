export type LabeledOutcome = {
  id: string;
  /** Date the model prediction was issued (ISO YYYY-MM-DD). */
  predictionDate?: string;
  /** Optional timezone-aware ISO-8601 timestamp when prediction was issued. */
  predictionTimestamp?: string;
  /** Date the true outcome became publicly known (ISO YYYY-MM-DD). */
  outcomeKnownDate?: string;
  /** Optional timezone-aware ISO-8601 timestamp when outcome became publicly known. */
  outcomeKnownTimestamp?: string;
  /** Legacy alias — accepted ONLY when both predictionDate and outcomeKnownDate are absent? No: rejected for strict temporal safety unless caller supplies explicit dates. */
  date?: string;
  phase: string;
  predictedProb: number; // 0..1
  outcome: 0 | 1;
};

function isValidIsoDate(s: string | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(s + "T00:00:00Z");
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === s;
}

function isValidIsoTimestamp(s: string | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) {
    return false;
  }
  return Number.isFinite(Date.parse(s));
}

export type CalibrationBin = {
  label: string;
  low: number;
  high: number;
  count: number;
  avgPredicted: number | null;
  empiricalRate: number | null;
};

export type CalibrationMode =
  | "evaluated"
  | "baseline_only"
  | "insufficient_test_split"
  | "insufficient_train_split";

export type CalibrationReport = {
  mode: CalibrationMode;
  sampleSize: number;
  trainCount: number;
  testCount: number;
  excludedCount: number;
  trainBaseRate: number | null;
  brierScore: number | null;
  baselineBrier: number | null;
  bins: CalibrationBin[];
  phaseBaselines: { phase: string; historicalPosPct: number; source: string }[];
  note: string;
};

export const HISTORICAL_PHASE_BASELINES = [
  { phase: "Phase 1 → Phase 2", historicalPosPct: 52, source: "Published industry phase-transition benchmark" },
  { phase: "Phase 2 → Phase 3", historicalPosPct: 29, source: "Published industry phase-transition benchmark" },
  { phase: "Phase 3 → NDA/BLA", historicalPosPct: 58, source: "Published industry phase-transition benchmark" },
  { phase: "NDA/BLA → Approval", historicalPosPct: 86, source: "Published industry phase-transition benchmark" },
];

export function computeBrierScore(
  items: { predictedProb: number; outcome: 0 | 1 }[],
): number | null {
  if (!items.length) return null;
  const sum = items.reduce((s, it) => {
    const p = Math.max(0, Math.min(1, it.predictedProb));
    return s + (p - it.outcome) ** 2;
  }, 0);
  return sum / items.length;
}

export function buildCalibrationBins(
  items: { predictedProb: number; outcome: 0 | 1 }[],
  numBins = 5,
): CalibrationBin[] {
  const step = 1 / numBins;
  const bins: CalibrationBin[] = [];
  for (let i = 0; i < numBins; i++) {
    const low = i * step;
    const high = (i + 1) * step;
    const subset = items.filter((it) => {
      const p = Math.max(0, Math.min(1, it.predictedProb));
      return i === numBins - 1 ? p >= low && p <= high : p >= low && p < high;
    });
    bins.push({
      label: `${Math.round(low * 100)}–${Math.round(high * 100)}%`,
      low,
      high,
      count: subset.length,
      avgPredicted: subset.length
        ? subset.reduce((s, x) => s + x.predictedProb, 0) / subset.length
        : null,
      empiricalRate: subset.length
        ? subset.reduce((s, x) => s + x.outcome, 0) / subset.length
        : null,
    });
  }
  return bins;
}

/**
 * Strict time-split calibration evaluator (R10 & Round 3 Task 6):
 * - Deduplicates by stable `id`.
 * - Rejects invalid probabilities (<0, >1, NaN), non-binary outcomes, missing/invalid ISO dates,
 *   lookahead, and outcomes unknown as of `asOfDate`.
 * - When reliable timezone-aware timestamps are both present: requires `predictionTimestamp < outcomeKnownTimestamp`.
 * - When timestamps are missing/date-only: STRICTLY requires `predictionDate < outcomeKnownDate` (same-day excluded).
 * - Train set: `outcomeKnownDate < splitDateIso` (delayed outcomes never leak into train).
 * - Test set: `predictionDate >= splitDateIso` (predictions made strictly at/after split).
 * - NEVER falls back to training/full samples when test is empty.
 * - NEVER estimates baseline rate from test outcomes when train is empty (unless frozen external baseline provided).
 */
export function evaluateTimeSplitCalibration(
  outcomes: LabeledOutcome[],
  splitDateIso: string,
  opts: {
    asOfDate?: string;
    frozenExternalBaselineProb?: number;
  } = {},
): CalibrationReport {
  if (!isValidIsoDate(splitDateIso) || (opts.asOfDate !== undefined && !isValidIsoDate(opts.asOfDate))) {
    return {
      mode: "baseline_only",
      sampleSize: 0,
      trainCount: 0,
      testCount: 0,
      excludedCount: outcomes.length,
      trainBaseRate: null,
      brierScore: null,
      baselineBrier: null,
      bins: buildCalibrationBins([], 5),
      phaseBaselines: HISTORICAL_PHASE_BASELINES,
      note: "Invalid splitDateIso or asOfDate supplied; refusing to evaluate calibration.",
    };
  }
  const seenIds = new Set<string>();
  const valid: (LabeledOutcome & {
    predictionDate: string;
    outcomeKnownDate: string;
  })[] = [];
  let excludedCount = 0;

  for (const o of outcomes) {
    if (!o.id || seenIds.has(o.id)) {
      excludedCount++;
      continue;
    }
    if (
      !Number.isFinite(o.predictedProb) ||
      o.predictedProb < 0 ||
      o.predictedProb > 1 ||
      (o.outcome !== 0 && o.outcome !== 1)
    ) {
      excludedCount++;
      continue;
    }
    const pred = o.predictionDate;
    const known = o.outcomeKnownDate;
    if (!isValidIsoDate(pred) || !isValidIsoDate(known)) {
      excludedCount++;
      continue;
    }
    const hasBothTimestamps =
      isValidIsoTimestamp(o.predictionTimestamp) &&
      isValidIsoTimestamp(o.outcomeKnownTimestamp);
    if (hasBothTimestamps) {
      if (
        pred > known ||
        Date.parse(o.predictionTimestamp!) >= Date.parse(o.outcomeKnownTimestamp!)
      ) {
        excludedCount++;
        continue;
      }
    } else {
      // Without reliable timezone-aware timestamps, strictly require predictionDate < outcomeKnownDate
      if (pred >= known) {
        excludedCount++;
        continue;
      }
    }
    if (opts.asOfDate && known > opts.asOfDate) {
      excludedCount++;
      continue;
    }
    seenIds.add(o.id);
    valid.push({ ...o, predictionDate: pred, outcomeKnownDate: known });
  }

  if (valid.length === 0) {
    return {
      mode: "baseline_only",
      sampleSize: 0,
      trainCount: 0,
      testCount: 0,
      excludedCount,
      trainBaseRate: null,
      brierScore: null,
      baselineBrier: null,
      bins: buildCalibrationBins([], 5),
      phaseBaselines: HISTORICAL_PHASE_BASELINES,
      note:
        excludedCount > 0
          ? `All ${excludedCount} samples excluded (missing predictionDate/outcomeKnownDate, invalid probability, duplicate, or future outcome). Showing published historical phase baselines only.`
          : "No audited company-level labeled outcome dataset loaded yet; displaying published historical phase baselines only.",
    };
  }

  const train = valid.filter((o) => o.outcomeKnownDate < splitDateIso);
  const test = valid.filter((o) => o.predictionDate >= splitDateIso);

  if (test.length === 0) {
    return {
      mode: "insufficient_test_split",
      sampleSize: 0,
      trainCount: train.length,
      testCount: 0,
      excludedCount,
      trainBaseRate: train.length
        ? train.reduce((s, x) => s + x.outcome, 0) / train.length
        : null,
      brierScore: null,
      baselineBrier: null,
      bins: buildCalibrationBins([], 5),
      phaseBaselines: HISTORICAL_PHASE_BASELINES,
      note: `No out-of-sample test predictions on/after ${splitDateIso}; refusing to fall back to training data.`,
    };
  }

  const hasFrozen =
    opts.frozenExternalBaselineProb !== undefined &&
    Number.isFinite(opts.frozenExternalBaselineProb) &&
    opts.frozenExternalBaselineProb >= 0 &&
    opts.frozenExternalBaselineProb <= 1;

  if (train.length === 0 && !hasFrozen) {
    return {
      mode: "insufficient_train_split",
      sampleSize: 0,
      trainCount: 0,
      testCount: test.length,
      excludedCount,
      trainBaseRate: null,
      brierScore: null,
      baselineBrier: null,
      bins: buildCalibrationBins([], 5),
      phaseBaselines: HISTORICAL_PHASE_BASELINES,
      note: `No training outcomes known before ${splitDateIso} and no frozen external baseline provided; refusing to fit baseline from test outcomes.`,
    };
  }

  const trainBaseRate = hasFrozen
    ? opts.frozenExternalBaselineProb!
    : train.reduce((s, x) => s + x.outcome, 0) / train.length;

  return {
    mode: "evaluated",
    sampleSize: test.length,
    trainCount: train.length,
    testCount: test.length,
    excludedCount,
    trainBaseRate,
    brierScore: computeBrierScore(test),
    baselineBrier: computeBrierScore(
      test.map((x) => ({ predictedProb: trainBaseRate, outcome: x.outcome })),
    ),
    bins: buildCalibrationBins(test, 5),
    phaseBaselines: HISTORICAL_PHASE_BASELINES,
    note: `Strict time-split evaluation (train outcomeKnownDate < ${splitDateIso}, test predictionDate >= ${splitDateIso}).`,
  };
}

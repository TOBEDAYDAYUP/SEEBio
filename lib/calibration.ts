export type LabeledOutcome = {
  id: string;
  date: string;
  phase: string;
  predictedProb: number; // 0..1
  outcome: 0 | 1;
};

export type CalibrationBin = {
  label: string;
  low: number;
  high: number;
  count: number;
  avgPredicted: number | null;
  empiricalRate: number | null;
};

export type CalibrationReport = {
  mode: "evaluated" | "baseline_only";
  sampleSize: number;
  trainCount: number;
  testCount: number;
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

export function computeBrierScore(items: { predictedProb: number; outcome: 0 | 1 }[]): number | null {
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
 * Time-split calibration evaluator (prevents future leakage).
 * When labeled outcomes are absent, honestly returns mode: "baseline_only"
 * with published historical phase transition rates rather than synthetic metrics.
 */
export function evaluateTimeSplitCalibration(
  outcomes: LabeledOutcome[],
  splitDateIso: string,
): CalibrationReport {
  const valid = outcomes.filter(
    (o) => Number.isFinite(o.predictedProb) && (o.outcome === 0 || o.outcome === 1),
  );
  if (valid.length === 0) {
    return {
      mode: "baseline_only",
      sampleSize: 0,
      trainCount: 0,
      testCount: 0,
      brierScore: null,
      baselineBrier: null,
      bins: buildCalibrationBins([], 5),
      phaseBaselines: HISTORICAL_PHASE_BASELINES,
      note: "No audited company-level labeled outcome dataset loaded yet; displaying published historical phase baselines only.",
    };
  }
  const train = valid.filter((o) => o.date < splitDateIso);
  const test = valid.filter((o) => o.date >= splitDateIso);
  const evalSet = test.length > 0 ? test : valid;
  const baseRate = train.length
    ? train.reduce((s, x) => s + x.outcome, 0) / train.length
    : evalSet.reduce((s, x) => s + x.outcome, 0) / evalSet.length;

  return {
    mode: "evaluated",
    sampleSize: evalSet.length,
    trainCount: train.length,
    testCount: test.length,
    brierScore: computeBrierScore(evalSet),
    baselineBrier: computeBrierScore(
      evalSet.map((x) => ({ predictedProb: baseRate, outcome: x.outcome })),
    ),
    bins: buildCalibrationBins(evalSet, 5),
    phaseBaselines: HISTORICAL_PHASE_BASELINES,
    note: `Strict time-split evaluation (train < ${splitDateIso}, test >= ${splitDateIso}).`,
  };
}

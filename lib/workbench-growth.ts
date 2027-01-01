/**
 * Pure growth-rate state helpers for InstitutionalValuationWorkbench (R8-02).
 * NEVER flattens original per-year revenue growth rates to an average unless
 * the user explicitly selects UNIFORM_OVERRIDE.
 */

export type GrowthEditMode =
  | "ORIGINAL_FORECAST"
  | "PARALLEL_ADJUSTMENT"
  | "INDIVIDUAL_YEAR"
  | "UNIFORM_OVERRIDE";

export type GrowthEditorState = {
  mode: GrowthEditMode;
  originalRates: number[]; // decimals, e.g. [-0.0289, -0.0257, -0.094, -0.0598, -0.0421]
  parallelDeltaPp: number; // percentage points, e.g. -2.0 means subtract 0.02 each year
  individualRatesPct: number[]; // percentage values matching originalRates.length
  uniformRatePct: number; // percentage value used ONLY in UNIFORM_OVERRIDE
};

function sanitizeRates(rates: number[]): number[] {
  if (!Array.isArray(rates) || rates.length === 0) return [0];
  return rates.map((r) => (typeof r === "number" && Number.isFinite(r) ? r : 0));
}

export function createInitialGrowthState(originalRates: number[]): GrowthEditorState {
  const clean = sanitizeRates(originalRates);
  const avgPct = (clean.reduce((a, b) => a + b, 0) / clean.length) * 100;
  return {
    mode: "ORIGINAL_FORECAST",
    originalRates: clean,
    parallelDeltaPp: 0,
    individualRatesPct: clean.map((r) => Number((r * 100).toFixed(4))),
    uniformRatePct: Number(avgPct.toFixed(2)),
  };
}

export function resetGrowthState(originalRates: number[]): GrowthEditorState {
  return createInitialGrowthState(originalRates);
}

export function resolveEffectiveGrowthRates(state: GrowthEditorState): number[] {
  const orig = sanitizeRates(state.originalRates);
  switch (state.mode) {
    case "ORIGINAL_FORECAST":
      // Exact untouched forecast array — zero averaging or rounding drift!
      return [...orig];
    case "PARALLEL_ADJUSTMENT": {
      const delta = Number.isFinite(state.parallelDeltaPp) ? state.parallelDeltaPp / 100 : 0;
      return orig.map((r) => r + delta);
    }
    case "INDIVIDUAL_YEAR":
      return orig.map((origR, idx) => {
        const rawPct = state.individualRatesPct[idx];
        return typeof rawPct === "number" && Number.isFinite(rawPct) ? rawPct / 100 : origR;
      });
    case "UNIFORM_OVERRIDE": {
      const u = Number.isFinite(state.uniformRatePct) ? state.uniformRatePct / 100 : 0;
      return Array(orig.length).fill(u);
    }
  }
}

export function deriveScenarioGrowthRates(baseRates: number[], deltaDecimal: number): number[] {
  return sanitizeRates(baseRates).map((r) => r + deltaDecimal);
}

export function avgGrowthPct(rates: number[]): number {
  const clean = sanitizeRates(rates);
  return (clean.reduce((a, b) => a + b, 0) / clean.length) * 100;
}

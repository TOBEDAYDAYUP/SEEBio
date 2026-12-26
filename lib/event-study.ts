export type PriceBar = {
  date: string;
  close: number;
  adjClose?: number;
  volume?: number;
  halted?: boolean;
};

export type OtherEventRef = {
  id: string;
  date: string;
  afterHours?: boolean;
  timingKnown?: boolean;
};

export type ReturnBasis = "adjusted_close" | "unadjusted_close" | "mixed_rejected";

export type EventWindowStudy = {
  eventId: string | null;
  eventDate: string;
  alignedTradeDate: string | null;
  afterHoursAligned: boolean;
  priceBasis: ReturnBasis;
  overlappingEvents: number;
  overlappingEventIds: string[];
  overlapUncertainty: string | null;
  sampleOngoing: boolean;
  missingBarsDetected: boolean;
  verifiedHalt: boolean;
  haltedOrMissingBars: boolean;
  /** Pre-event raw returns: P[t0-1] / P[t0-1-k] - 1 */
  pre1dRetPct: number | null;
  pre5dRetPct: number | null;
  pre20dRetPct: number | null;
  /** Reaction window raw returns: P[t0+k-1] / P[t0-1] - 1 */
  ret1dPct: number | null;
  ret5dPct: number | null;
  ret20dPct: number | null;
  /** Optional benchmark-adjusted excess returns (only when benchmarkBars supplied). */
  excessReturns: {
    pre1dPct: number | null;
    pre5dPct: number | null;
    pre20dPct: number | null;
    post1dPct: number | null;
    post5dPct: number | null;
    post20dPct: number | null;
  } | null;
  endpoints: {
    pre1d: string;
    pre5d: string;
    pre20d: string;
    post1d: string;
    post5d: string;
    post20d: string;
  };
  volumeSpikeRatio: number | null;
  impliedVolatility: {
    status: "unavailable";
    value: null;
    reason: string;
  };
  note: string;
};

function alignEventIndex(
  ordered: PriceBar[],
  eventDate: string,
  afterHours?: boolean,
): { idx: number; afterHoursAligned: boolean } {
  let idx = ordered.findIndex((b) => b.date >= eventDate);
  if (idx < 0) return { idx: -1, afterHoursAligned: Boolean(afterHours) };
  const exactMatch = ordered[idx].date === eventDate;
  const afterHoursAligned = Boolean(afterHours && exactMatch);
  if (afterHoursAligned) idx += 1;
  return { idx, afterHoursAligned };
}

function detectGap(bars: PriceBar[], startIdx: number, endIdx: number): boolean {
  for (let i = Math.max(1, startIdx + 1); i <= Math.min(bars.length - 1, endIdx); i++) {
    const prev = Date.parse(bars[i - 1].date + "T00:00:00Z");
    const curr = Date.parse(bars[i].date + "T00:00:00Z");
    if (Number.isFinite(prev) && Number.isFinite(curr)) {
      const calGap = (curr - prev) / 86_400_000;
      if (calGap > 5) return true; // longer than standard long holiday weekend
    }
  }
  return false;
}

/**
 * Full ±1 / ±5 / ±20 trading-day event window study (R07 & R12).
 * - Aligns t0 to first affected trading day (after-hours on a trading day shifts t0 + 1).
 * - Rejects mixed adjClose / raw close series instead of silently blending.
 * - Counts overlapping events strictly in TRADING DAYS (<= 20 trading days), excluding only self ID
 *   while retaining distinct same-day events.
 * - Distinguishes ongoing sample period, missing bars, and verified halts (`halted: true`).
 * - Raw returns are NEVER called excess returns unless `benchmarkBars` is explicitly supplied.
 * - IV remains strictly `unavailable`.
 */
export function computeEventWindowStudy(
  bars: PriceBar[],
  eventDate: string,
  opts: {
    eventId?: string;
    afterHours?: boolean;
    timingKnown?: boolean;
    calendarVerified?: boolean;
    otherEvents?: OtherEventRef[];
    benchmarkBars?: PriceBar[];
  } = {},
): EventWindowStudy {
  const ivUnavailable = {
    status: "unavailable" as const,
    value: null,
    reason: "Licensed options chain / implied volatility feed is not configured.",
  };
  const endpoints = {
    pre1d: "P[t0-1] / P[t0-2] - 1",
    pre5d: "P[t0-1] / P[t0-6] - 1",
    pre20d: "P[t0-1] / P[t0-21] - 1",
    post1d: "P[t0] / P[t0-1] - 1",
    post5d: "P[t0+4] / P[t0-1] - 1",
    post20d: "P[t0+19] / P[t0-1] - 1",
  };
  const eventId = opts.eventId ?? null;

  const ordered = bars
    .slice()
    .filter((b) => Number.isFinite(b.adjClose ?? b.close) && (b.adjClose ?? b.close) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const adjCount = ordered.filter((b) => Number.isFinite(b.adjClose)).length;
  const priceBasis: ReturnBasis =
    adjCount === ordered.length && ordered.length > 0
      ? "adjusted_close"
      : adjCount === 0
        ? "unadjusted_close"
        : "mixed_rejected";

  const makeEmpty = (
    note: string,
    basis: ReturnBasis = priceBasis,
    missing = true,
  ): EventWindowStudy => ({
    eventId,
    eventDate,
    alignedTradeDate: null,
    afterHoursAligned: Boolean(opts.afterHours),
    priceBasis: basis,
    overlappingEvents: 0,
    overlappingEventIds: [],
    overlapUncertainty:
      opts.calendarVerified === false || opts.timingKnown === false
        ? "Exchange calendar or announcement timestamp unverified."
        : null,
    sampleOngoing: false,
    missingBarsDetected: missing,
    verifiedHalt: false,
    haltedOrMissingBars: missing,
    pre1dRetPct: null,
    pre5dRetPct: null,
    pre20dRetPct: null,
    ret1dPct: null,
    ret5dPct: null,
    ret20dPct: null,
    excessReturns: null,
    endpoints,
    volumeSpikeRatio: null,
    impliedVolatility: ivUnavailable,
    note,
  });

  if (priceBasis === "mixed_rejected") {
    return makeEmpty(
      "Mixed adjusted and unadjusted close prices detected; refusing to compute biased returns.",
      "mixed_rejected",
      true,
    );
  }
  if (ordered.length < 2) {
    return makeEmpty("Insufficient price history for event study.");
  }

  const { idx: t0Idx, afterHoursAligned } = alignEventIndex(
    ordered,
    eventDate,
    opts.afterHours,
  );
  if (t0Idx < 0 || t0Idx <= 0 || t0Idx >= ordered.length) {
    return makeEmpty(
      "Missing adjacent trading bar for baseline or after-hours alignment.",
    );
  }

  const px = (b: PriceBar) =>
    priceBasis === "adjusted_close" ? b.adjClose! : b.close;
  const base = px(ordered[t0Idx - 1]);
  const postPct = (idx: number) =>
    idx >= 0 && idx < ordered.length ? ((px(ordered[idx]) - base) / base) * 100 : null;
  const prePct = (k: number) => {
    const startIdx = t0Idx - 1 - k;
    return startIdx >= 0 ? ((base - px(ordered[startIdx])) / px(ordered[startIdx])) * 100 : null;
  };

  const pre1dRetPct = prePct(1);
  const pre5dRetPct = prePct(5);
  const pre20dRetPct = prePct(20);
  const ret1dPct = postPct(t0Idx);
  const ret5dPct = postPct(t0Idx + 4);
  const ret20dPct = postPct(t0Idx + 19);

  const sampleOngoing = t0Idx + 19 >= ordered.length;
  const missingBarsDetected = detectGap(
    ordered,
    Math.max(0, t0Idx - 21),
    Math.min(ordered.length - 1, t0Idx + 19),
  );
  const verifiedHalt = ordered
    .slice(Math.max(0, t0Idx - 1), Math.min(ordered.length, t0Idx + 20))
    .some((b) => b.halted === true);

  let excessReturns: EventWindowStudy["excessReturns"] = null;
  if (opts.benchmarkBars && opts.benchmarkBars.length > 0) {
    const bmMap = new Map(
      opts.benchmarkBars.map((b) => [
        b.date,
        priceBasis === "adjusted_close" ? b.adjClose : b.close,
      ]),
    );
    const bmBase = bmMap.get(ordered[t0Idx - 1].date);
    const diffPost = (raw: number | null, idx: number) => {
      if (raw === null || !bmBase || idx < 0 || idx >= ordered.length) return null;
      const bmPx = bmMap.get(ordered[idx].date);
      if (!bmPx || !Number.isFinite(bmPx)) return null;
      return raw - ((bmPx - bmBase) / bmBase) * 100;
    };
    const diffPre = (raw: number | null, k: number) => {
      const startIdx = t0Idx - 1 - k;
      if (raw === null || !bmBase || startIdx < 0) return null;
      const bmPx = bmMap.get(ordered[startIdx].date);
      if (!bmPx || !Number.isFinite(bmPx)) return null;
      return raw - ((bmBase - bmPx) / bmPx) * 100;
    };
    excessReturns = {
      pre1dPct: diffPre(pre1dRetPct, 1),
      pre5dPct: diffPre(pre5dRetPct, 5),
      pre20dPct: diffPre(pre20dRetPct, 20),
      post1dPct: diffPost(ret1dPct, t0Idx),
      post5dPct: diffPost(ret5dPct, t0Idx + 4),
      post20dPct: diffPost(ret20dPct, t0Idx + 19),
    };
  }

  const prev20Vols = ordered
    .slice(Math.max(0, t0Idx - 20), t0Idx)
    .map((b) => b.volume ?? 0)
    .filter((v) => v > 0);
  const avgVol =
    prev20Vols.length >= 5
      ? prev20Vols.reduce((s, v) => s + v, 0) / prev20Vols.length
      : null;
  const t0Vol = ordered[t0Idx].volume ?? 0;
  const volumeSpikeRatio = avgVol && avgVol > 0 && t0Vol > 0 ? t0Vol / avgVol : null;

  // R07: Deduplicate by stable ID, exclude ONLY self, measure overlap strictly in TRADING DAYS (<= 20)
  const seenOtherIds = new Set<string>();
  const overlappingEventIds: string[] = [];
  let hasUncertainTiming = opts.timingKnown === false;
  for (const oe of opts.otherEvents || []) {
    if (!oe.id || oe.id === eventId || seenOtherIds.has(oe.id)) continue;
    seenOtherIds.add(oe.id);
    if (oe.timingKnown === false) hasUncertainTiming = true;
    const { idx: otherT0 } = alignEventIndex(ordered, oe.date, oe.afterHours);
    if (otherT0 >= 0 && Math.abs(otherT0 - t0Idx) <= 20) {
      overlappingEventIds.push(oe.id);
    }
  }
  const overlapUncertainty =
    opts.calendarVerified === false
      ? "Exchange trading calendar unverified; overlap measured on available price bar indices."
      : hasUncertainTiming
        ? "One or more event announcement timestamps are unknown (intraday vs after-hours)."
        : null;

  return {
    eventId,
    eventDate,
    alignedTradeDate: ordered[t0Idx].date,
    afterHoursAligned,
    priceBasis,
    overlappingEvents: overlappingEventIds.length,
    overlappingEventIds,
    overlapUncertainty,
    sampleOngoing,
    missingBarsDetected,
    verifiedHalt,
    haltedOrMissingBars: missingBarsDetected || verifiedHalt,
    pre1dRetPct,
    pre5dRetPct,
    pre20dRetPct,
    ret1dPct,
    ret5dPct,
    ret20dPct,
    excessReturns,
    endpoints,
    volumeSpikeRatio,
    impliedVolatility: ivUnavailable,
    note:
      priceBasis === "unadjusted_close"
        ? "Raw unadjusted close returns (splits/dividends NOT adjusted). Historical magnitude never implies future direction."
        : "Raw returns unless benchmarkBars supplied (see excessReturns). Historical magnitude never implies future direction.",
  };
}

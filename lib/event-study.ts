export type PriceBar = {
  date: string;
  close: number;
  adjClose?: number;
  volume?: number;
};

export type EventWindowStudy = {
  eventDate: string;
  alignedTradeDate: string | null;
  afterHoursAligned: boolean;
  overlappingEvents: number;
  haltedOrMissingBars: boolean;
  ret1dPct: number | null;
  ret5dPct: number | null;
  ret20dPct: number | null;
  pre5dRetPct: number | null;
  volumeSpikeRatio: number | null;
  impliedVolatility: {
    status: "unavailable";
    value: null;
    reason: string;
  };
  note: string;
};

/**
 * Compute post-announcement adjusted return windows (+/-1, 5, 20 trading days).
 * - Uses adjClose when available (handles splits/dividends).
 * - Shifts after-hours announcements to the NEXT trading day.
 * - Flags missing bars/halts and overlapping events honestly.
 * - IV is strictly unavailable without a licensed options feed.
 * - Historical magnitude never implies future direction.
 */
export function computeEventWindowStudy(
  bars: PriceBar[],
  eventDate: string,
  opts: {
    afterHours?: boolean;
    otherEventDates?: string[];
  } = {},
): EventWindowStudy {
  const ordered = bars
    .slice()
    .filter((b) => Number.isFinite(b.adjClose ?? b.close) && (b.adjClose ?? b.close) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const px = (b: PriceBar) => b.adjClose ?? b.close;
  const ivUnavailable = {
    status: "unavailable" as const,
    value: null,
    reason: "Licensed options chain / implied volatility feed is not configured.",
  };

  if (ordered.length < 3) {
    return {
      eventDate,
      alignedTradeDate: null,
      afterHoursAligned: Boolean(opts.afterHours),
      overlappingEvents: 0,
      haltedOrMissingBars: true,
      ret1dPct: null,
      ret5dPct: null,
      ret20dPct: null,
      pre5dRetPct: null,
      volumeSpikeRatio: null,
      impliedVolatility: ivUnavailable,
      note: "Insufficient price history for event study.",
    };
  }

  let t0Idx = ordered.findIndex((b) => b.date >= eventDate);
  if (t0Idx < 0) {
    return {
      eventDate,
      alignedTradeDate: null,
      afterHoursAligned: Boolean(opts.afterHours),
      overlappingEvents: 0,
      haltedOrMissingBars: true,
      ret1dPct: null,
      ret5dPct: null,
      ret20dPct: null,
      pre5dRetPct: null,
      volumeSpikeRatio: null,
      impliedVolatility: ivUnavailable,
      note: "Event date falls after latest available close bar.",
    };
  }
  const exactMatch = ordered[t0Idx].date === eventDate;
  const afterHoursAligned = Boolean(opts.afterHours && exactMatch);
  if (afterHoursAligned) {
    t0Idx += 1;
  }
  if (t0Idx <= 0 || t0Idx >= ordered.length) {
    return {
      eventDate,
      alignedTradeDate: null,
      afterHoursAligned,
      overlappingEvents: 0,
      haltedOrMissingBars: true,
      ret1dPct: null,
      ret5dPct: null,
      ret20dPct: null,
      pre5dRetPct: null,
      volumeSpikeRatio: null,
      impliedVolatility: ivUnavailable,
      note: "Missing adjacent trading bar for after-hours or baseline alignment.",
    };
  }

  const base = px(ordered[t0Idx - 1]);
  const pct = (idx: number) =>
    idx >= 0 && idx < ordered.length ? ((px(ordered[idx]) - base) / base) * 100 : null;
  const ret1dPct = pct(t0Idx);
  const ret5dPct = pct(t0Idx + 4);
  const ret20dPct = pct(t0Idx + 19);
  const pre5dRetPct =
    t0Idx - 6 >= 0 ? ((base - px(ordered[t0Idx - 6])) / px(ordered[t0Idx - 6])) * 100 : null;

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

  const evMs = Date.parse(eventDate + "T00:00:00Z");
  const overlappingEvents = (opts.otherEventDates || []).filter((d) => {
    if (d === eventDate) return false;
    const ms = Date.parse(d + "T00:00:00Z");
    return Number.isFinite(ms) && Math.abs(ms - evMs) <= 20 * 86_400_000;
  }).length;

  return {
    eventDate,
    alignedTradeDate: ordered[t0Idx].date,
    afterHoursAligned,
    overlappingEvents,
    haltedOrMissingBars: ret20dPct === null,
    ret1dPct,
    ret5dPct,
    ret20dPct,
    pre5dRetPct,
    volumeSpikeRatio,
    impliedVolatility: ivUnavailable,
    note: "Historical move magnitude does not imply future event direction.",
  };
}

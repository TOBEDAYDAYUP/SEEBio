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

export type WindowKey =
  | "pre1d"
  | "pre5d"
  | "pre20d"
  | "post1d"
  | "post5d"
  | "post20d";

export type WindowValidityStatus =
  | "valid"
  | "valid_with_internal_gaps"
  | "invalid";

export type WindowValidity = {
  valid: boolean;
  status: WindowValidityStatus;
  reason: string | null;
  expectedStartDate: string | null;
  expectedEndDate: string | null;
  missingDates: string[];
  internalGapDates: string[];
  haltedDates: string[];
};

export type WindowDistributionStats = {
  validCount: number;
  excludedCount: number;
  validWithInternalGapsCount: number;
  meanPct: number | null;
  medianPct: number | null;
  positiveRatePct: number | null;
  minPct: number | null;
  maxPct: number | null;
};

export type OverlapCalendarCoverage =
  | "full_verified"
  | "extended_unverified_boundary"
  | "unverified_calendar";

export type EventWindowStudy = {
  eventId: string | null;
  eventDate: string;
  alignedTradeDate: string | null;
  afterHoursAligned: boolean;
  priceBasis: ReturnBasis;
  overlappingEvents: number;
  overlappingEventIds: string[];
  overlapCalendarCoverage: OverlapCalendarCoverage;
  calendarVerified: boolean;
  calendarUncertainty: string | null;
  overlapUncertainty: string | null;
  sampleOngoing: boolean;
  missingBarsDetected: boolean;
  missingTradeDates: string[];
  haltedTradeDates: string[];
  verifiedHalt: boolean;
  haltedOrMissingBars: boolean;
  /** Pre-event raw returns: P[t0-1] / P[t0-1-k] - 1 (null if endpoint missing/halted) */
  pre1dRetPct: number | null;
  pre5dRetPct: number | null;
  pre20dRetPct: number | null;
  /** Reaction window raw returns: P[t0+k-1] / P[t0-1] - 1 (null if endpoint missing/halted) */
  ret1dPct: number | null;
  ret5dPct: number | null;
  ret20dPct: number | null;
  /** Per-window independent validity metadata & reasons (R4-02). */
  windowValidity: Record<WindowKey, WindowValidity>;
  /** Optional benchmark-adjusted excess returns (only when benchmarkBars supplied). */
  excessReturns: {
    pre1dPct: number | null;
    pre5dPct: number | null;
    pre20dPct: number | null;
    post1dPct: number | null;
    post5dPct: number | null;
    post20dPct: number | null;
  } | null;
  excessWindowValidity: Record<WindowKey, WindowValidity> | null;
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

const WINDOW_KEYS: WindowKey[] = [
  "pre1d",
  "pre5d",
  "pre20d",
  "post1d",
  "post5d",
  "post20d",
];

function easterSundayUtc(year: number): Date {
  // Anonymous Gregorian algorithm for Good Friday computation
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function nthWeekdayOfMonth(year: number, monthIdx: number, dow: number, n: number): string {
  const d = new Date(Date.UTC(year, monthIdx, 1));
  let count = 0;
  while (d.getUTCMonth() === monthIdx) {
    if (d.getUTCDay() === dow) {
      count++;
      if (count === n) return d.toISOString().slice(0, 10);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return "";
}

function lastWeekdayOfMonth(year: number, monthIdx: number, dow: number): string {
  const d = new Date(Date.UTC(year, monthIdx + 1, 0));
  while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function observeFixedHoliday(year: number, monthIdx: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIdx, day));
  const dow = d.getUTCDay();
  if (dow === 6) d.setUTCDate(d.getUTCDate() - 1);
  else if (dow === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const holidayCache = new Map<number, Set<string>>();

/**
 * Standard NYSE/Nasdaq full-day market holidays (used as fallback when no
 * verified exchange calendar array is provided; never guarantees special closures).
 */
export function isUsMarketHoliday(isoDate: string): boolean {
  const yr = Number(isoDate.slice(0, 4));
  if (!Number.isInteger(yr)) return false;
  let set = holidayCache.get(yr);
  if (!set) {
    const easter = easterSundayUtc(yr);
    const goodFriday = new Date(easter.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
    set = new Set<string>([
      observeFixedHoliday(yr, 0, 1), // New Year's Day
      nthWeekdayOfMonth(yr, 0, 1, 3), // MLK Jr. Day
      nthWeekdayOfMonth(yr, 1, 1, 3), // Presidents' Day
      goodFriday, // Good Friday
      lastWeekdayOfMonth(yr, 4, 1), // Memorial Day
      observeFixedHoliday(yr, 6, 4), // Independence Day
      nthWeekdayOfMonth(yr, 8, 1, 1), // Labor Day
      nthWeekdayOfMonth(yr, 10, 4, 4), // Thanksgiving
      observeFixedHoliday(yr, 11, 25), // Christmas
    ]);
    if (yr >= 2022) set.add(observeFixedHoliday(yr, 5, 19)); // Juneteenth
    if (observeFixedHoliday(yr + 1, 0, 1).startsWith(String(yr))) {
      set.add(observeFixedHoliday(yr + 1, 0, 1));
    }
    holidayCache.set(yr, set);
  }
  return set.has(isoDate.slice(0, 10));
}

function buildExpectedTradingCalendar(
  ordered: PriceBar[],
  eventDate: string,
  tradingCalendarDates?: string[],
  benchmarkBars?: PriceBar[],
): string[] {
  if (Array.isArray(tradingCalendarDates) && tradingCalendarDates.length > 0) {
    return [...new Set(tradingCalendarDates.map((d) => d.slice(0, 10)))].sort();
  }
  const calSet = new Set<string>();
  for (const b of ordered) calSet.add(b.date.slice(0, 10));
  if (Array.isArray(benchmarkBars)) {
    for (const bm of benchmarkBars) calSet.add(bm.date.slice(0, 10));
  }
  const evClean = eventDate.slice(0, 10);
  const bounds = [...calSet, evClean].sort();
  if (bounds.length > 0) {
    const cur = new Date(Date.parse(bounds[0] + "T00:00:00Z"));
    const endMs = Date.parse(bounds[bounds.length - 1] + "T00:00:00Z");
    if (Number.isFinite(cur.getTime()) && Number.isFinite(endMs)) {
      while (cur.getTime() <= endMs) {
        const dow = cur.getUTCDay();
        const iso = cur.toISOString().slice(0, 10);
        if (dow !== 0 && dow !== 6 && !isUsMarketHoliday(iso)) {
          calSet.add(iso);
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
  }
  return [...calSet].sort();
}

function isStrictIsoDate(raw: string): boolean {
  const s = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
}

function stepTradingDays(startIso: string, delta: number): string[] {
  const out: string[] = [];
  const dir = delta >= 0 ? 1 : -1;
  const count = Math.abs(delta);
  const cur = new Date(Date.parse(startIso + "T00:00:00Z"));
  while (out.length < count) {
    cur.setUTCDate(cur.getUTCDate() + dir);
    const dow = cur.getUTCDay();
    const iso = cur.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !isUsMarketHoliday(iso)) {
      out.push(iso);
    }
  }
  return dir < 0 ? out.reverse() : out;
}

function extendTradingCalendarForOverlap(
  baseDates: string[],
  t0Idx: number,
  radius = 20,
): { overlapDates: string[]; t0OverlapIdx: number; extended: boolean } {
  // Coverage check strictly tests whether the verified calendar spans [t0 - radius, t0 + radius]
  const extended = t0Idx < radius || t0Idx + radius > baseDates.length - 1;
  // Pad by radius + 2 sessions so weekends/holidays right before t0 - 20 and after-hours events
  // on t0 - 21 (which align forward to t0 - 20) are never falsely rejected as before_window.
  const padRadius = radius + 2;
  const needBeforePad = Math.max(0, padRadius - t0Idx);
  const needAfterPad = Math.max(0, t0Idx + padRadius - (baseDates.length - 1));
  if (needBeforePad === 0 && needAfterPad === 0) {
    return { overlapDates: baseDates, t0OverlapIdx: t0Idx, extended };
  }
  const before = needBeforePad > 0 ? stepTradingDays(baseDates[0], -needBeforePad) : [];
  const after =
    needAfterPad > 0 ? stepTradingDays(baseDates[baseDates.length - 1], needAfterPad) : [];
  return {
    overlapDates: [...before, ...baseDates, ...after],
    t0OverlapIdx: t0Idx + before.length,
    extended,
  };
}

function alignOtherEventToOverlapCalendar(
  overlapDates: string[],
  rawDate: string,
  afterHours?: boolean,
): { idx: number; status: "in_calendar" | "before_window" | "after_window" | "invalid_date" } {
  if (!rawDate || !isStrictIsoDate(rawDate) || overlapDates.length === 0) {
    return { idx: -1, status: "invalid_date" };
  }
  const ev = rawDate.slice(0, 10);
  // NEVER clip earlier events to index 0; NEVER silently pretend distant events overlap!
  if (ev < overlapDates[0]) {
    return { idx: -1, status: "before_window" };
  }
  if (ev > overlapDates[overlapDates.length - 1]) {
    return { idx: -1, status: "after_window" };
  }
  let idx = overlapDates.findIndex((d) => d >= ev);
  if (idx < 0) return { idx: -1, status: "after_window" };
  const exactMatch = overlapDates[idx] === ev;
  if (afterHours && exactMatch) {
    idx += 1;
    if (idx >= overlapDates.length) {
      return { idx: -1, status: "after_window" };
    }
  }
  return { idx, status: "in_calendar" };
}

function alignCalendarIndex(
  expectedDates: string[],
  eventDate: string,
  afterHours?: boolean,
): { calIdx: number; afterHoursAligned: boolean } {
  const ev = eventDate.slice(0, 10);
  let calIdx = expectedDates.findIndex((d) => d >= ev);
  if (calIdx < 0) return { calIdx: -1, afterHoursAligned: Boolean(afterHours) };
  // Legitimate weekend/holiday (not in expectedDates) advances to next trading day without double-shifting
  const exactMatch = expectedDates[calIdx] === ev;
  const afterHoursAligned = Boolean(afterHours && exactMatch);
  if (afterHoursAligned) calIdx += 1;
  return { calIdx, afterHoursAligned };
}

function invalidWindow(
  reason: string,
  expectedStartDate: string | null = null,
  expectedEndDate: string | null = null,
  missingDates: string[] = [],
  haltedDates: string[] = [],
): WindowValidity {
  return {
    valid: false,
    status: "invalid",
    reason,
    expectedStartDate,
    expectedEndDate,
    missingDates,
    internalGapDates: [],
    haltedDates,
  };
}

function allInvalidWindows(reason: string): Record<WindowKey, WindowValidity> {
  return {
    pre1d: invalidWindow(reason),
    pre5d: invalidWindow(reason),
    pre20d: invalidWindow(reason),
    post1d: invalidWindow(reason),
    post5d: invalidWindow(reason),
    post20d: invalidWindow(reason),
  };
}

function evaluatePriceBasis(bars: PriceBar[]): ReturnBasis {
  const adjCount = bars.filter((b) => Number.isFinite(b.adjClose)).length;
  return adjCount === bars.length && bars.length > 0
    ? "adjusted_close"
    : adjCount === 0
      ? "unadjusted_close"
      : "mixed_rejected";
}

function evalFixedCalendarWindow(params: {
  expectedDates: string[];
  barByDate: Map<string, PriceBar>;
  px: (b: PriceBar) => number;
  sIdx: number;
  eIdx: number;
  firstBarCalIdx: number;
  lastBarCalIdx: number;
  baselineCalIdx: number;
  prefix?: string;
}): { value: number | null; validity: WindowValidity } {
  const {
    expectedDates,
    barByDate,
    px,
    sIdx,
    eIdx,
    firstBarCalIdx,
    lastBarCalIdx,
    baselineCalIdx,
    prefix = "",
  } = params;
  const pfx = (r: string) => (prefix ? `${prefix}_${r}` : r);

  if (sIdx < 0 || sIdx < firstBarCalIdx) {
    return {
      value: null,
      validity: invalidWindow(
        pfx("insufficient_history"),
        sIdx >= 0 && sIdx < expectedDates.length ? expectedDates[sIdx] : null,
        eIdx >= 0 && eIdx < expectedDates.length ? expectedDates[eIdx] : null,
      ),
    };
  }
  if (eIdx >= expectedDates.length || eIdx > lastBarCalIdx) {
    return {
      value: null,
      validity: invalidWindow(
        pfx("insufficient_future_observations"),
        expectedDates[sIdx] ?? null,
        eIdx < expectedDates.length ? expectedDates[eIdx] : null,
      ),
    };
  }

  const startDate = expectedDates[sIdx];
  const endDate = expectedDates[eIdx];
  const baselineDate = expectedDates[baselineCalIdx] ?? null;
  const startBar = barByDate.get(startDate);
  const endBar = barByDate.get(endDate);
  const baselineBar = baselineDate ? barByDate.get(baselineDate) : undefined;

  if (!baselineBar) {
    return {
      value: null,
      validity: invalidWindow(
        pfx("missing_baseline_bar"),
        startDate,
        endDate,
        baselineDate ? [baselineDate] : [],
      ),
    };
  }
  if (!startBar) {
    return {
      value: null,
      validity: invalidWindow(pfx("missing_start_bar"), startDate, endDate, [startDate]),
    };
  }
  if (!endBar) {
    return {
      value: null,
      validity: invalidWindow(pfx("missing_end_bar"), startDate, endDate, [endDate]),
    };
  }

  const endpointHalts: string[] = [];
  if (baselineBar.halted === true && baselineDate) endpointHalts.push(baselineDate);
  if (startBar.halted === true && startDate !== baselineDate) endpointHalts.push(startDate);
  if (endBar.halted === true && endDate !== baselineDate && endDate !== startDate) {
    endpointHalts.push(endDate);
  }
  if (endpointHalts.length > 0) {
    return {
      value: null,
      validity: invalidWindow(
        pfx("verified_trading_halt"),
        startDate,
        endDate,
        [],
        endpointHalts,
      ),
    };
  }

  const internalGapDates: string[] = [];
  const internalHalts: string[] = [];
  for (let i = sIdx + 1; i < eIdx; i++) {
    const d = expectedDates[i];
    const b = barByDate.get(d);
    if (!b) internalGapDates.push(d);
    else if (b.halted === true) internalHalts.push(d);
  }

  const startPx = px(startBar);
  const endPx = px(endBar);
  const value = ((endPx - startPx) / startPx) * 100;
  const hasInternalIssue = internalGapDates.length > 0 || internalHalts.length > 0;
  return {
    value,
    validity: {
      valid: true,
      status: hasInternalIssue ? "valid_with_internal_gaps" : "valid",
      reason:
        internalGapDates.length > 0
          ? pfx("internal_missing_bars")
          : internalHalts.length > 0
            ? pfx("internal_verified_halt")
            : null,
      expectedStartDate: startDate,
      expectedEndDate: endDate,
      missingDates: internalGapDates,
      internalGapDates,
      haltedDates: internalHalts,
    },
  };
}

/**
 * Full ±1 / ±5 / ±20 expected-trading-day event window study (R07, R12, R3-T7 & R4-02).
 * - Indexes strictly on the expected trading calendar (never compresses indices across missing bars).
 * - Legitimate weekends / holidays advance to the next expected trading day.
 * - Missing expected trading days leave exact dates intact; affected endpoint windows return `null`.
 * - Windows with complete valid endpoints and internal gaps still return exact fixed-endpoint returns
 *   flagged `status: "valid_with_internal_gaps"`.
 * - Benchmark-adjusted returns enforce identical calendar & halt integrity checks.
 * - Always discloses uncertainty when exchange trading calendar is unverified.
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
    tradingCalendarDates?: string[];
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

  const priceBasis = evaluatePriceBasis(ordered);
  const calendarVerified =
    opts.calendarVerified === true ||
    (Array.isArray(opts.tradingCalendarDates) && opts.tradingCalendarDates.length > 0);
  const unverifiedCalendarNote =
    "Exchange trading calendar unverified; missing-bar detection and overlap counts rely on available price bars and standard US market holidays.";

  const makeEmpty = (
    note: string,
    reasonCode: string,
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
    overlapCalendarCoverage: calendarVerified
      ? "full_verified"
      : "unverified_calendar",
    calendarVerified,
    calendarUncertainty: !calendarVerified ? unverifiedCalendarNote : null,
    overlapUncertainty:
      !calendarVerified || opts.timingKnown === false
        ? [
            !calendarVerified ? unverifiedCalendarNote : null,
            opts.timingKnown === false
              ? "Event announcement timestamp unknown (intraday vs after-hours)."
              : null,
          ]
            .filter(Boolean)
            .join(" ")
        : null,
    sampleOngoing: false,
    missingBarsDetected: missing,
    missingTradeDates: [],
    haltedTradeDates: [],
    verifiedHalt: false,
    haltedOrMissingBars: missing,
    pre1dRetPct: null,
    pre5dRetPct: null,
    pre20dRetPct: null,
    ret1dPct: null,
    ret5dPct: null,
    ret20dPct: null,
    windowValidity: allInvalidWindows(reasonCode),
    excessReturns: null,
    excessWindowValidity: null,
    endpoints,
    volumeSpikeRatio: null,
    impliedVolatility: ivUnavailable,
    note,
  });

  if (priceBasis === "mixed_rejected") {
    return makeEmpty(
      "Mixed adjusted and unadjusted close prices detected; refusing to compute biased returns.",
      "mixed_price_basis_rejected",
      "mixed_rejected",
      true,
    );
  }
  if (ordered.length < 2) {
    return makeEmpty(
      "Insufficient price history for event study.",
      "insufficient_history",
    );
  }

  const orderedBenchmark = (opts.benchmarkBars || [])
    .slice()
    .filter((b) => Number.isFinite(b.adjClose ?? b.close) && (b.adjClose ?? b.close) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const expectedDates = buildExpectedTradingCalendar(
    ordered,
    eventDate,
    opts.tradingCalendarDates,
    orderedBenchmark,
  );
  const { calIdx: t0CalIdx, afterHoursAligned } = alignCalendarIndex(
    expectedDates,
    eventDate,
    opts.afterHours,
  );
  if (t0CalIdx < 0 || t0CalIdx >= expectedDates.length) {
    return makeEmpty(
      "Event date falls outside the expected trading calendar.",
      "insufficient_future_observations",
    );
  }
  if (t0CalIdx === 0) {
    return makeEmpty(
      "Missing adjacent prior trading day for baseline close.",
      "insufficient_history",
    );
  }

  const barByDate = new Map(ordered.map((b) => [b.date.slice(0, 10), b]));
  const calIdxByDate = new Map(expectedDates.map((d, i) => [d, i]));
  const firstBarCalIdx =
    expectedDates.findIndex((d) => d >= ordered[0].date.slice(0, 10));
  let lastBarCalIdx = -1;
  const lastBarDate = ordered[ordered.length - 1].date.slice(0, 10);
  for (let i = expectedDates.length - 1; i >= 0; i--) {
    if (expectedDates[i] <= lastBarDate) {
      lastBarCalIdx = i;
      break;
    }
  }
  const safeFirstCal = firstBarCalIdx >= 0 ? firstBarCalIdx : 0;
  const safeLastCal = lastBarCalIdx >= 0 ? lastBarCalIdx : -1;

  const px = (b: PriceBar) =>
    priceBasis === "adjusted_close" ? b.adjClose! : b.close;

  const windowSpecs: Record<WindowKey, [number, number]> = {
    pre1d: [t0CalIdx - 2, t0CalIdx - 1],
    pre5d: [t0CalIdx - 6, t0CalIdx - 1],
    pre20d: [t0CalIdx - 21, t0CalIdx - 1],
    post1d: [t0CalIdx - 1, t0CalIdx],
    post5d: [t0CalIdx - 1, t0CalIdx + 4],
    post20d: [t0CalIdx - 1, t0CalIdx + 19],
  };

  const baselineCalIdx = t0CalIdx - 1;
  const rawResults = {} as Record<WindowKey, { value: number | null; validity: WindowValidity }>;
  const windowValidity = {} as Record<WindowKey, WindowValidity>;
  for (const key of WINDOW_KEYS) {
    const [sIdx, eIdx] = windowSpecs[key];
    const r = evalFixedCalendarWindow({
      expectedDates,
      barByDate,
      px,
      sIdx,
      eIdx,
      firstBarCalIdx: safeFirstCal,
      lastBarCalIdx: safeLastCal,
      baselineCalIdx,
    });
    rawResults[key] = r;
    windowValidity[key] = r.validity;
  }

  const scanStart = Math.max(safeFirstCal, t0CalIdx - 21);
  const scanEnd = Math.min(safeLastCal, t0CalIdx + 19);
  const missingTradeDates: string[] = [];
  const haltedTradeDates: string[] = [];
  for (let i = scanStart; i <= scanEnd; i++) {
    const d = expectedDates[i];
    if (!d) continue;
    const b = barByDate.get(d);
    if (!b) missingTradeDates.push(d);
    else if (b.halted === true && i >= Math.max(0, t0CalIdx - 1)) haltedTradeDates.push(d);
  }
  const sampleOngoing = t0CalIdx + 19 > safeLastCal;
  const missingBarsDetected = missingTradeDates.length > 0;
  const verifiedHalt = haltedTradeDates.length > 0;

  let excessReturns: EventWindowStudy["excessReturns"] = null;
  let excessWindowValidity: Record<WindowKey, WindowValidity> | null = null;
  if (orderedBenchmark.length > 0) {
    const bmBasis = evaluatePriceBasis(orderedBenchmark);
    const bmByDate = new Map(orderedBenchmark.map((b) => [b.date.slice(0, 10), b]));
    const bmPx = (b: PriceBar) =>
      priceBasis === "adjusted_close" ? b.adjClose! : b.close;
    const bmFirstIdx = expectedDates.findIndex((d) => d >= orderedBenchmark[0].date.slice(0, 10));
    let bmLastIdx = -1;
    const bmLastDate = orderedBenchmark[orderedBenchmark.length - 1].date.slice(0, 10);
    for (let i = expectedDates.length - 1; i >= 0; i--) {
      if (expectedDates[i] <= bmLastDate) {
        bmLastIdx = i;
        break;
      }
    }

    if (bmBasis === "mixed_rejected" || (priceBasis === "adjusted_close" && bmBasis !== "adjusted_close")) {
      const reason =
        bmBasis === "mixed_rejected"
          ? "benchmark_mixed_price_basis_rejected"
          : "benchmark_price_basis_mismatch";
      excessReturns = {
        pre1dPct: null,
        pre5dPct: null,
        pre20dPct: null,
        post1dPct: null,
        post5dPct: null,
        post20dPct: null,
      };
      excessWindowValidity = allInvalidWindows(reason);
    } else {
      const exVal = {} as Record<WindowKey, number | null>;
      excessWindowValidity = {} as Record<WindowKey, WindowValidity>;
      for (const key of WINDOW_KEYS) {
        const stockRes = rawResults[key];
        const [sIdx, eIdx] = windowSpecs[key];
        if (!stockRes.validity.valid || stockRes.value === null) {
          exVal[key] = null;
          excessWindowValidity[key] = invalidWindow(
            `stock_window_invalid:${stockRes.validity.reason || "invalid"}`,
            stockRes.validity.expectedStartDate,
            stockRes.validity.expectedEndDate,
            stockRes.validity.missingDates,
            stockRes.validity.haltedDates,
          );
          continue;
        }
        const bmRes = evalFixedCalendarWindow({
          expectedDates,
          barByDate: bmByDate,
          px: bmPx,
          sIdx,
          eIdx,
          firstBarCalIdx: bmFirstIdx >= 0 ? bmFirstIdx : 0,
          lastBarCalIdx: bmLastIdx,
          baselineCalIdx,
          prefix: "benchmark",
        });
        if (!bmRes.validity.valid || bmRes.value === null) {
          exVal[key] = null;
          excessWindowValidity[key] = bmRes.validity;
          continue;
        }
        exVal[key] = stockRes.value - bmRes.value;
        const unionGaps = [
          ...new Set([
            ...stockRes.validity.internalGapDates,
            ...bmRes.validity.internalGapDates,
          ]),
        ].sort();
        const unionHalts = [
          ...new Set([
            ...stockRes.validity.haltedDates,
            ...bmRes.validity.haltedDates,
          ]),
        ].sort();
        const hasGaps = unionGaps.length > 0 || unionHalts.length > 0;
        excessWindowValidity[key] = {
          valid: true,
          status: hasGaps ? "valid_with_internal_gaps" : "valid",
          reason:
            unionGaps.length > 0
              ? stockRes.validity.internalGapDates.length > 0 && bmRes.validity.internalGapDates.length > 0
                ? "internal_missing_bars_stock_and_benchmark"
                : stockRes.validity.internalGapDates.length > 0
                  ? "internal_missing_bars"
                  : "benchmark_internal_missing_bars"
              : unionHalts.length > 0
                ? "internal_verified_halt"
                : null,
          expectedStartDate: stockRes.validity.expectedStartDate,
          expectedEndDate: stockRes.validity.expectedEndDate,
          missingDates: unionGaps,
          internalGapDates: unionGaps,
          haltedDates: unionHalts,
        };
      }
      excessReturns = {
        pre1dPct: exVal.pre1d,
        pre5dPct: exVal.pre5d,
        pre20dPct: exVal.pre20d,
        post1dPct: exVal.post1d,
        post5dPct: exVal.post5d,
        post20dPct: exVal.post20d,
      };
    }
  }

  // Volume spike strictly requires a present non-halted bar at expected t0 and >=5 non-halted prior bars
  const t0Bar = barByDate.get(expectedDates[t0CalIdx]);
  const prev20Vols: number[] = [];
  for (let i = Math.max(0, t0CalIdx - 20); i < t0CalIdx; i++) {
    const b = barByDate.get(expectedDates[i]);
    if (b && b.halted !== true && b.volume !== undefined && b.volume > 0) {
      prev20Vols.push(b.volume);
    }
  }
  const avgVol =
    prev20Vols.length >= 5
      ? prev20Vols.reduce((s, v) => s + v, 0) / prev20Vols.length
      : null;
  const t0Vol = t0Bar && t0Bar.halted !== true ? (t0Bar.volume ?? 0) : 0;
  const volumeSpikeRatio = avgVol && avgVol > 0 && t0Vol > 0 ? t0Vol / avgVol : null;

  // R07 / R4-02 / Round 4.1 P1: Overlap measured strictly on an unclipped trading calendar
  // extended across [t0-20, t0+20]. Out-of-calendar earlier events NEVER clip to index 0,
  // and post-calendar events inside 20 trading days are NOT silently dropped.
  const { overlapDates, t0OverlapIdx, extended: overlapBoundaryExtended } =
    extendTradingCalendarForOverlap(expectedDates, t0CalIdx, 20);
  const overlapCalendarCoverage: OverlapCalendarCoverage = !calendarVerified
    ? "unverified_calendar"
    : overlapBoundaryExtended
      ? "extended_unverified_boundary"
      : "full_verified";

  const seenOtherIds = new Set<string>();
  const overlappingEventIds: string[] = [];
  let hasUncertainTiming = opts.timingKnown === false;
  let hasOutOfVerifiedRangeEvent = false;
  const verStart = expectedDates[0];
  const verEnd = expectedDates[expectedDates.length - 1];
  for (const oe of opts.otherEvents || []) {
    if (!oe.id || oe.id === eventId || seenOtherIds.has(oe.id)) continue;
    seenOtherIds.add(oe.id);
    if (oe.timingKnown === false) hasUncertainTiming = true;
    const evIso = (oe.date || "").slice(0, 10);
    const alignedOther = alignOtherEventToOverlapCalendar(
      overlapDates,
      oe.date,
      oe.afterHours,
    );
    if (
      alignedOther.status === "in_calendar" &&
      Math.abs(alignedOther.idx - t0OverlapIdx) <= 20
    ) {
      overlappingEventIds.push(oe.id);
      if (calendarVerified && (evIso < verStart || evIso > verEnd)) {
        hasOutOfVerifiedRangeEvent = true;
      }
    }
  }
  void calIdxByDate;

  const uncertaintyParts: string[] = [];
  if (!calendarVerified) uncertaintyParts.push(unverifiedCalendarNote);
  if (calendarVerified && overlapBoundaryExtended) {
    uncertaintyParts.push(
      hasOutOfVerifiedRangeEvent
        ? `Verified calendar (${verStart} to ${verEnd}) does not span the full ±20 trading-day overlap window; one or more comparison events outside verified bounds were aligned using standard US market-holiday extensions.`
        : `Verified calendar (${verStart} to ${verEnd}) does not span the full ±20 trading-day overlap window; boundary sessions outside verified bounds assume standard US market holidays.`,
    );
  }
  if (hasUncertainTiming) {
    uncertaintyParts.push(
      "One or more event announcement timestamps are unknown (intraday vs after-hours).",
    );
  }
  const calendarUncertainty = !calendarVerified ? unverifiedCalendarNote : null;
  const overlapUncertainty =
    uncertaintyParts.length > 0 ? uncertaintyParts.join(" ") : null;

  return {
    eventId,
    eventDate,
    alignedTradeDate: expectedDates[t0CalIdx],
    afterHoursAligned,
    priceBasis,
    overlappingEvents: overlappingEventIds.length,
    overlappingEventIds,
    overlapCalendarCoverage,
    calendarVerified,
    calendarUncertainty,
    overlapUncertainty,
    sampleOngoing,
    missingBarsDetected,
    missingTradeDates,
    haltedTradeDates,
    verifiedHalt,
    haltedOrMissingBars: missingBarsDetected || verifiedHalt,
    pre1dRetPct: rawResults.pre1d.value,
    pre5dRetPct: rawResults.pre5d.value,
    pre20dRetPct: rawResults.pre20d.value,
    ret1dPct: rawResults.post1d.value,
    ret5dPct: rawResults.post5d.value,
    ret20dPct: rawResults.post20d.value,
    windowValidity,
    excessReturns,
    excessWindowValidity,
    endpoints,
    volumeSpikeRatio,
    impliedVolatility: ivUnavailable,
    note:
      priceBasis === "unadjusted_close"
        ? "Raw unadjusted close returns (splits/dividends NOT adjusted). Missing or halted endpoint windows return null (never 0). Historical magnitude never implies future direction."
        : "Raw returns unless benchmarkBars supplied (see excessReturns). Missing or halted endpoint windows return null (never 0). Historical magnitude never implies future direction.",
  };
}

function computeStatsFromValues(
  values: (number | null)[],
  validWithInternalGapsCount: number,
): WindowDistributionStats {
  const valid = values
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);
  const validCount = valid.length;
  const excludedCount = values.length - validCount;
  if (validCount === 0) {
    return {
      validCount: 0,
      excludedCount,
      validWithInternalGapsCount,
      meanPct: null,
      medianPct: null,
      positiveRatePct: null,
      minPct: null,
      maxPct: null,
    };
  }
  const meanPct = valid.reduce((s, x) => s + x, 0) / validCount;
  const mid = Math.floor(validCount / 2);
  const medianPct =
    validCount % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
  const positiveCount = valid.filter((x) => x > 0).length;
  return {
    validCount,
    excludedCount,
    validWithInternalGapsCount,
    meanPct,
    medianPct,
    positiveRatePct: (positiveCount / validCount) * 100,
    minPct: valid[0],
    maxPct: valid[validCount - 1],
  };
}

/**
 * Aggregate distribution statistics across event studies (R4-02).
 * Missing/invalid windows (`null`) are STRICTLY excluded from means, medians, and win rates — NEVER treated as 0.
 */
export function summarizeEventStudyDistribution(
  studies: EventWindowStudy[],
): {
  totalEvents: number;
  raw: Record<WindowKey, WindowDistributionStats>;
  excess: Record<WindowKey, WindowDistributionStats>;
} {
  const getRaw = (s: EventWindowStudy, k: WindowKey): number | null => {
    if (!s.windowValidity[k].valid) return null;
    if (k === "pre1d") return s.pre1dRetPct;
    if (k === "pre5d") return s.pre5dRetPct;
    if (k === "pre20d") return s.pre20dRetPct;
    if (k === "post1d") return s.ret1dPct;
    if (k === "post5d") return s.ret5dPct;
    return s.ret20dPct;
  };
  const getExcess = (s: EventWindowStudy, k: WindowKey): number | null => {
    if (!s.excessReturns || !s.excessWindowValidity?.[k].valid) return null;
    if (k === "pre1d") return s.excessReturns.pre1dPct;
    if (k === "pre5d") return s.excessReturns.pre5dPct;
    if (k === "pre20d") return s.excessReturns.pre20dPct;
    if (k === "post1d") return s.excessReturns.post1dPct;
    if (k === "post5d") return s.excessReturns.post5dPct;
    return s.excessReturns.post20dPct;
  };
  const raw = {} as Record<WindowKey, WindowDistributionStats>;
  const excess = {} as Record<WindowKey, WindowDistributionStats>;
  for (const k of WINDOW_KEYS) {
    raw[k] = computeStatsFromValues(
      studies.map((s) => getRaw(s, k)),
      studies.filter((s) => s.windowValidity[k].status === "valid_with_internal_gaps").length,
    );
    excess[k] = computeStatsFromValues(
      studies.map((s) => getExcess(s, k)),
      studies.filter((s) => s.excessWindowValidity?.[k].status === "valid_with_internal_gaps").length,
    );
  }
  return { totalEvents: studies.length, raw, excess };
}

/**
 * Flat JSON/CSV-ready serialization preserving `null` returns (never `0`),
 * per-window validity status/reason, missing/halted dates, and calendar verification state.
 */
export function serializeEventStudyRow(study: EventWindowStudy): Record<string, string | number | boolean | null> {
  return {
    eventId: study.eventId,
    eventDate: study.eventDate,
    alignedTradeDate: study.alignedTradeDate,
    afterHoursAligned: study.afterHoursAligned,
    priceBasis: study.priceBasis,
    calendarVerified: study.calendarVerified,
    calendarUncertainty: study.calendarUncertainty,
    missingBarsDetected: study.missingBarsDetected,
    missingTradeDates: study.missingTradeDates.join(";"),
    haltedTradeDates: study.haltedTradeDates.join(";"),
    verifiedHalt: study.verifiedHalt,
    sampleOngoing: study.sampleOngoing,
    overlappingEvents: study.overlappingEvents,
    overlapCalendarCoverage: study.overlapCalendarCoverage,
    overlapUncertainty: study.overlapUncertainty,
    pre1dRetPct: study.pre1dRetPct,
    pre1dStatus: study.windowValidity.pre1d.status,
    pre1dReason: study.windowValidity.pre1d.reason,
    pre5dRetPct: study.pre5dRetPct,
    pre5dStatus: study.windowValidity.pre5d.status,
    pre5dReason: study.windowValidity.pre5d.reason,
    pre20dRetPct: study.pre20dRetPct,
    pre20dStatus: study.windowValidity.pre20d.status,
    pre20dReason: study.windowValidity.pre20d.reason,
    ret1dPct: study.ret1dPct,
    post1dStatus: study.windowValidity.post1d.status,
    post1dReason: study.windowValidity.post1d.reason,
    ret5dPct: study.ret5dPct,
    post5dStatus: study.windowValidity.post5d.status,
    post5dReason: study.windowValidity.post5d.reason,
    ret20dPct: study.ret20dPct,
    post20dStatus: study.windowValidity.post20d.status,
    post20dReason: study.windowValidity.post20d.reason,
    volumeSpikeRatio: study.volumeSpikeRatio,
    impliedVolatilityStatus: study.impliedVolatility.status,
  };
}

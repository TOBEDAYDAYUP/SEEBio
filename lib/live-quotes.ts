export type LiveQuote = {
  symbol: string;
  price: number;
  time: string;
  prevClose: number | null;
  changePct: number | null;
  changeUsd: number | null;
  dailyOpen: number | null;
  dailyHigh: number | null;
  dailyLow: number | null;
  dailyVolume: number | null;
  sessionDate: string | null;
  feed: "iex";
};

export type LiveQuoteFreshness = "live" | "recent" | "stale";

export const LIVE_FRESH_WINDOW_MS = 120_000;

const easternIsoFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const easternTimeWithSecondsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZoneName: "short",
});

const easternDateTimeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

/**
 * Converts an ISO timestamp to YYYY-MM-DD in US Eastern time.
 */
export function toEasternIsoDate(timeIso: string): string | null {
  const ms = Date.parse(timeIso);
  if (!Number.isFinite(ms)) return null;
  return easternIsoFmt.format(new Date(ms));
}

/**
 * Classifies trade timestamp freshness honestly so closed/after-hours prints
 * are never presented with a pulsing "Live" indicator.
 */
export function classifyLiveQuoteFreshness(
  timeIso: string,
  nowMs = Date.now(),
): LiveQuoteFreshness {
  const ms = Date.parse(timeIso);
  const ageMs = nowMs - ms;
  if (!Number.isFinite(ageMs)) return "stale";
  if (ageMs >= -60_000 && ageMs < LIVE_FRESH_WINDOW_MS) return "live";
  if (ageMs < 4 * 86_400_000) return "recent";
  return "stale";
}

export function formatEasternTimeShort(
  timeIso: string,
  includeSeconds = false,
): string {
  const ms = Date.parse(timeIso);
  if (!Number.isFinite(ms)) return "";
  return (includeSeconds ? easternTimeWithSecondsFmt : easternDateTimeFmt).format(
    new Date(ms),
  );
}

export function formatLiveQuoteStamp(
  quote: Pick<LiveQuote, "time">,
  nowMs = Date.now(),
): {
  freshness: LiveQuoteFreshness;
  isLive: boolean;
  shortTime: string;
  label: string;
} {
  const freshness = classifyLiveQuoteFreshness(quote.time, nowMs);
  if (freshness === "live") {
    const shortTime = formatEasternTimeShort(quote.time, true);
    return {
      freshness,
      isLive: true,
      shortTime,
      label: `Live · IEX · ${shortTime}`,
    };
  }
  const shortTime = formatEasternTimeShort(quote.time, false);
  if (freshness === "recent") {
    return {
      freshness,
      isLive: false,
      shortTime,
      label: `IEX · ${shortTime}`,
    };
  }
  return {
    freshness,
    isLive: false,
    shortTime,
    label: `IEX · ${shortTime} (delayed)`,
  };
}

/**
 * Returns true only when the live quote has a valid positive price/timestamp
 * and is at least as recent as the historical close session date.
 */
export function shouldUseLiveQuote(
  live: LiveQuote | undefined | null,
  historicalDate: string | null,
): live is LiveQuote {
  if (!live) return false;
  if (!Number.isFinite(live.price) || live.price <= 0) return false;
  if (!Number.isFinite(Date.parse(live.time))) return false;
  if (historicalDate && live.sessionDate && live.sessionDate < historicalDate) {
    return false;
  }
  return true;
}

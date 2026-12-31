import type { NextApiRequest, NextApiResponse } from "next";
import type { LiveQuote } from "../../lib/live-quotes";

const easternIsoFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toEasternIsoDate(timeIso: string): string | null {
  const ms = Date.parse(timeIso);
  if (!Number.isFinite(ms)) return null;
  return easternIsoFmt.format(new Date(ms));
}

const SYMBOL_RE = /^[A-Z][A-Z0-9.-]{0,11}$/;
const MAX_BATCH = 25;
const CACHE_TTL_MS = 5_000;

const cache = new Map<
  string,
  { until: number; request: Promise<LiveQuote | null> }
>();

type RawBar = {
  t?: unknown;
  o?: unknown;
  h?: unknown;
  l?: unknown;
  c?: unknown;
  v?: unknown;
};

type RawTrade = {
  p?: unknown;
  t?: unknown;
};

type RawSnapshot = {
  latestTrade?: RawTrade | null;
  dailyBar?: RawBar | null;
  prevDailyBar?: RawBar | null;
};

function finitePos(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

function finiteNonNeg(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

function validIso(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function parseSnapshot(symbol: string, snap: RawSnapshot | undefined): LiveQuote | null {
  if (!snap || typeof snap !== "object") return null;
  const tradePrice = finitePos(snap.latestTrade?.p);
  const tradeTime = validIso(snap.latestTrade?.t);
  const barClose = finitePos(snap.dailyBar?.c);
  const barTime = validIso(snap.dailyBar?.t);

  const price = tradePrice !== null && tradeTime !== null ? tradePrice : barClose;
  const time = tradePrice !== null && tradeTime !== null ? tradeTime : barTime;
  if (price === null || time === null) return null;

  const prevClose = finitePos(snap.prevDailyBar?.c);
  const changeUsd = prevClose !== null ? price - prevClose : null;
  const changePct = prevClose !== null ? (price / prevClose - 1) * 100 : null;
  const sessionDate = toEasternIsoDate(barTime || time);

  return {
    symbol,
    price,
    time,
    prevClose,
    changePct: changePct !== null && Number.isFinite(changePct) ? changePct : null,
    changeUsd: changeUsd !== null && Number.isFinite(changeUsd) ? changeUsd : null,
    dailyOpen: finitePos(snap.dailyBar?.o),
    dailyHigh: finitePos(snap.dailyBar?.h),
    dailyLow: finitePos(snap.dailyBar?.l),
    dailyVolume: finiteNonNeg(snap.dailyBar?.v),
    sessionDate,
    feed: "iex",
  };
}

function parseLegacyTrade(symbol: string, trade: RawTrade | undefined): LiveQuote | null {
  const price = finitePos(trade?.p);
  const time = validIso(trade?.t);
  if (price === null || time === null) return null;
  return {
    symbol,
    price,
    time,
    prevClose: null,
    changePct: null,
    changeUsd: null,
    dailyOpen: null,
    dailyHigh: null,
    dailyLow: null,
    dailyVolume: null,
    sessionDate: toEasternIsoDate(time),
    feed: "iex",
  };
}

async function fetchSnapshots(
  symbols: string[],
  key: string,
  secret: string,
): Promise<Record<string, LiveQuote | null>> {
  const url = new URL("https://data.alpaca.markets/v2/stocks/snapshots");
  url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("feed", "iex");
  const response = await fetch(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret },
    signal: AbortSignal.timeout(4500),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  const payload = (await response.json()) as Record<string, unknown>;
  const out: Record<string, LiveQuote | null> = {};
  const legacyTrades =
    payload && typeof payload.trades === "object" && payload.trades !== null
      ? (payload.trades as Record<string, RawTrade | undefined>)
      : null;

  for (const sym of symbols) {
    const raw = payload?.[sym];
    if (raw && typeof raw === "object") {
      out[sym] = parseSnapshot(sym, raw as RawSnapshot);
    } else if (legacyTrades && sym in legacyTrades) {
      out[sym] = parseLegacyTrade(sym, legacyTrades[sym]);
    } else {
      out[sym] = null;
    }
  }
  return out;
}

function parseRequestedSymbols(
  query: NextApiRequest["query"],
): { mode: "single"; symbols: [string] } | { mode: "batch"; symbols: string[] } | null {
  const rawBatch = query.symbols;
  const rawSingle = query.symbol;

  if (rawBatch !== undefined) {
    if (typeof rawBatch !== "string") return null;
    const parts = rawBatch
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (parts.length === 0 || parts.length > MAX_BATCH) return null;
    const dedup: string[] = [];
    const seen = new Set<string>();
    for (const sym of parts) {
      if (!SYMBOL_RE.test(sym)) return null;
      if (!seen.has(sym)) {
        seen.add(sym);
        dedup.push(sym);
      }
    }
    return { mode: "batch", symbols: dedup };
  }

  if (typeof rawSingle === "string" && SYMBOL_RE.test(rawSingle)) {
    return { mode: "single", symbols: [rawSingle] };
  }

  return null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader(
    "Cache-Control",
    "public, max-age=5, s-maxage=5, stale-while-revalidate=5",
  );
  if (req.method !== "GET") return res.status(405).end();
  const host = req.headers.host || "";
  if (
    req.headers.origin &&
    host &&
    req.headers.origin !== "https://" + host &&
    req.headers.origin !== "http://" + host
  ) {
    return res.status(403).end();
  }

  const parsed = parseRequestedSymbols(req.query);
  if (!parsed) return res.status(400).end();

  const key = process.env.APCA_API_KEY_ID;
  const secret = process.env.APCA_API_SECRET_KEY;
  if (!key || !secret) return res.status(204).end();
  if (!key.startsWith("PK")) return res.status(403).end();

  const now = Date.now();
  for (const [ticker, entry] of cache) {
    if (entry.until <= now) cache.delete(ticker);
  }

  const missing = parsed.symbols.filter((sym) => !cache.has(sym));
  if (missing.length > 0) {
    const batchPromise = fetchSnapshots(missing, key, secret);
    const until = now + CACHE_TTL_MS;
    for (const sym of missing) {
      const symPromise = batchPromise
        .then((map) => map[sym] ?? null)
        .catch((err) => {
          cache.delete(sym);
          throw err;
        });
      cache.set(sym, { until, request: symPromise });
    }
  }

  try {
    const results = await Promise.all(
      parsed.symbols.map(async (sym) => [sym, await cache.get(sym)!.request] as const),
    );
    if (parsed.mode === "single") {
      return res.status(200).json({ quote: results[0][1] });
    }
    const quotes: Record<string, LiveQuote> = {};
    for (const [sym, quote] of results) {
      if (quote) quotes[sym] = quote;
    }
    return res.status(200).json({ quotes });
  } catch (err) {
    const status = Number((err as Error).message);
    return res.status([401, 403, 429].includes(status) ? status : 502).end();
  }
}

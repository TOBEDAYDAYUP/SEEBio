import { BoundedVersionedCache } from "./cache.ts";
import { getDatabaseFileSignature, getPooledResearchDatabase } from "./sqlite.ts";
import { readPrices } from "./prices.ts";
import type { ClosePoint, MomentumStat } from "./coverage-types.ts";

const _marketCache = new BoundedVersionedCache<{
  prices: Record<string, ClosePoint[]>;
  momentum: Record<string, MomentumStat>;
}>("market_recent_momentum", { maxEntries: 8, ttlMs: 120_000 });

function optionalNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function point(row: Record<string, unknown>): ClosePoint {
  return {
    date: String(row.date),
    close: Number(row.close),
    open: optionalNumber(row.open),
    high: optionalNumber(row.high),
    low: optionalNumber(row.low),
    volume: optionalNumber(row.volume),
    source: String(row.source),
    currency: "USD",
  };
}

function subtractMonthsIso(isoDate: string, months: number): string {
  const day = new Date(isoDate + "T12:00:00Z");
  const lastDay = day.getUTCDate();
  day.setUTCDate(1);
  day.setUTCMonth(day.getUTCMonth() - months + 1, 0);
  day.setUTCDate(Math.min(lastDay, day.getUTCDate()));
  return day.toISOString().slice(0, 10);
}

export async function loadHistory(ticker: string): Promise<ClosePoint[]> {
  const pool = getPooledResearchDatabase("market.sqlite");
  if (pool) {
    const rows = pool.db
      .prepare("SELECT date, close, open, high, low, volume, source FROM daily WHERE ticker=? ORDER BY date")
      .all(ticker.toUpperCase()) as Record<string, unknown>[];
    if (rows.length) return rows.map(point);
  }
  return (await readPrices([ticker]))[ticker.toLowerCase()] || [];
}

export async function recentPricesAndMomentum(tickers: string[]): Promise<{
  prices: Record<string, ClosePoint[]>;
  momentum: Record<string, MomentumStat>;
}> {
  const uniqueUpper = [...new Set(tickers.map((t) => t.toUpperCase()))].sort();
  const sig = `${getDatabaseFileSignature("market.sqlite")}|${getDatabaseFileSignature("prices.sqlite")}`;
  const cacheKey = uniqueUpper.length > 50 ? `bulk:${uniqueUpper.length}:${uniqueUpper[0]}:${uniqueUpper.at(-1)}` : uniqueUpper.join(",");
  const hit = _marketCache.get(cacheKey, sig);
  if (hit) return hit;

  const prices: Record<string, ClosePoint[]> = {};
  const momentum: Record<string, MomentumStat> = {};
  const pool = getPooledResearchDatabase("market.sqlite");
  const missing: string[] = [];

  if (pool) {
    const latestQuery = pool.db.prepare(
      "SELECT date, close, open, high, low, volume, source FROM daily WHERE ticker=? ORDER BY date DESC LIMIT 2",
    );
    const closeSinceQuery = pool.db.prepare(
      "SELECT close FROM daily WHERE ticker=? AND date >= ? ORDER BY date ASC LIMIT 1",
    );
    const countSinceQuery = pool.db.prepare(
      "SELECT count(*) as n FROM daily WHERE ticker=? AND date >= ?",
    );
    for (const symbol of uniqueUpper) {
      const key = symbol.toLowerCase();
      const rows = latestQuery.all(symbol) as Record<string, unknown>[];
      if (rows.length) {
        const pts = rows.reverse().map(point);
        prices[key] = pts;
        const latest = pts.at(-1)!;
        if (latest.close > 0) {
          const begin1m = subtractMonthsIso(latest.date, 1);
          const begin6m = subtractMonthsIso(latest.date, 6);
          const row1m = closeSinceQuery.get(symbol, begin1m) as { close?: unknown } | undefined;
          const row6m = closeSinceQuery.get(symbol, begin6m) as { close?: unknown } | undefined;
          const cnt6m = countSinceQuery.get(symbol, begin6m) as { n?: unknown } | undefined;
          const c1m = optionalNumber(row1m?.close);
          const c6m = optionalNumber(row6m?.close);
          const bars6m = Number(cnt6m?.n ?? 0);
          momentum[key] = {
            return1m: c1m && c1m > 0 ? (latest.close / c1m - 1) * 100 : null,
            return6m: c6m && c6m > 0 && bars6m >= 60 ? (latest.close / c6m - 1) * 100 : null,
            bars6m,
          };
        }
      } else {
        missing.push(symbol);
      }
    }
  } else {
    missing.push(...uniqueUpper);
  }

  if (missing.length > 0) {
    const fallback = await readPrices(missing);
    for (const [k, rows] of Object.entries(fallback)) {
      prices[k] = rows.slice(-2);
      const latest = rows.at(-1);
      if (latest && latest.close > 0) {
        const begin1m = subtractMonthsIso(latest.date, 1);
        const begin6m = subtractMonthsIso(latest.date, 6);
        const p1m = rows.find((r) => r.date >= begin1m);
        const idx6m = rows.findIndex((r) => r.date >= begin6m);
        const bars6m = idx6m >= 0 ? rows.length - idx6m : 0;
        const p6m = idx6m >= 0 ? rows[idx6m] : undefined;
        momentum[k] = {
          return1m: p1m && p1m.close > 0 ? (latest.close / p1m.close - 1) * 100 : null,
          return6m: p6m && p6m.close > 0 && bars6m >= 60 ? (latest.close / p6m.close - 1) * 100 : null,
          bars6m,
        };
      }
    }
  }

  const out = { prices, momentum };
  _marketCache.set(cacheKey, out, sig);
  return out;
}

export async function recentPrices(tickers: string[]): Promise<Record<string, ClosePoint[]>> {
  return (await recentPricesAndMomentum(tickers)).prices;
}

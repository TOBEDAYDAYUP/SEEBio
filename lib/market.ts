import { openResearchDatabase } from "./sqlite";
import { readPrices } from "./prices";
import type { ClosePoint, MomentumStat } from "./coverage-types";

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
  const db = openResearchDatabase("market.sqlite");
  try {
    const rows = db.prepare("select * from daily where ticker=? order by date").all(ticker.toUpperCase());
    if (rows.length) return rows.map(point);
    return (await readPrices([ticker]))[ticker.toLowerCase()] || [];
  } finally {
    db.close();
  }
}

export async function recentPricesAndMomentum(tickers: string[]): Promise<{
  prices: Record<string, ClosePoint[]>;
  momentum: Record<string, MomentumStat>;
}> {
  const prices: Record<string, ClosePoint[]> = {};
  const momentum: Record<string, MomentumStat> = {};
  const db = openResearchDatabase("market.sqlite");
  try {
    const latestQuery = db.prepare(
      "select * from daily where ticker=? order by date desc limit 2",
    );
    const closeSinceQuery = db.prepare(
      "select close from daily where ticker=? and date >= ? order by date asc limit 1",
    );
    const countSinceQuery = db.prepare(
      "select count(*) as n from daily where ticker=? and date >= ?",
    );
    const missing: string[] = [];
    for (const ticker of new Set(tickers)) {
      const symbol = ticker.toUpperCase();
      const key = ticker.toLowerCase();
      const rows = latestQuery.all(symbol) as Record<string, unknown>[];
      if (rows.length) {
        const pts = rows.reverse().map(point);
        prices[key] = pts;
        const latest = pts.at(-1)!;
        if (latest.close > 0) {
          const begin1m = subtractMonthsIso(latest.date, 1);
          const begin6m = subtractMonthsIso(latest.date, 6);
          const row1m = closeSinceQuery.all(symbol, begin1m)[0] as
            | { close?: unknown }
            | undefined;
          const row6m = closeSinceQuery.all(symbol, begin6m)[0] as
            | { close?: unknown }
            | undefined;
          const cnt6m = countSinceQuery.all(symbol, begin6m)[0] as
            | { n?: unknown }
            | undefined;
          const c1m = optionalNumber(row1m?.close);
          const c6m = optionalNumber(row6m?.close);
          const bars6m = Number(cnt6m?.n ?? 0);
          momentum[key] = {
            return1m: c1m && c1m > 0 ? (latest.close / c1m - 1) * 100 : null,
            return6m:
              c6m && c6m > 0 && bars6m >= 60
                ? (latest.close / c6m - 1) * 100
                : null,
            bars6m,
          };
        }
      } else {
        missing.push(ticker);
      }
    }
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
          return1m:
            p1m && p1m.close > 0 ? (latest.close / p1m.close - 1) * 100 : null,
          return6m:
            p6m && p6m.close > 0 && bars6m >= 60
              ? (latest.close / p6m.close - 1) * 100
              : null,
          bars6m,
        };
      }
    }
    return { prices, momentum };
  } finally {
    db.close();
  }
}

export async function recentPrices(tickers: string[]): Promise<Record<string, ClosePoint[]>> {
  return (await recentPricesAndMomentum(tickers)).prices;
}

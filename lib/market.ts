import { openResearchDatabase } from "./sqlite";
import { readPrices } from "./prices";
import type { ClosePoint } from "./coverage-types";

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

export async function recentPrices(tickers: string[]): Promise<Record<string, ClosePoint[]>> {
  const result: Record<string, ClosePoint[]> = {};
  const db = openResearchDatabase("market.sqlite");
  try {
    const query = db.prepare("select * from daily where ticker=? order by date desc limit 2");
    const missing: string[] = [];
    for (const ticker of new Set(tickers)) {
      const rows = query.all(ticker.toUpperCase());
      if (rows.length) result[ticker.toLowerCase()] = rows.reverse().map(point);
      else missing.push(ticker);
    }
    const fallback = await readPrices(missing);
    for (const [k, rows] of Object.entries(fallback)) result[k] = rows.slice(-2);
    return result;
  } finally {
    db.close();
  }
}

import { openResearchDatabase } from "./sqlite";
import { readPrices } from "./prices";
import type { ClosePoint } from "./coverage-types";
export async function loadHistory(ticker: string): Promise<ClosePoint[]> {
  const db = openResearchDatabase("market.sqlite");
  try {
    const rows = db
      .prepare(
        "select date,close,source from daily where ticker=? order by date desc limit 252",
      )
      .all(ticker.toUpperCase());
    if (rows.length > 1)
      return rows
        .reverse()
        .map((r) => ({
          date: String(r.date),
          close: Number(r.close),
          source: String(r.source),
          currency: "USD",
        }));
    return (await readPrices([ticker]))[ticker.toLowerCase()] || [];
  } finally {
    db.close();
  }
}
export async function recentPrices(tickers: string[]) {
  const fallback = await readPrices(tickers);
  const result: Record<string, ClosePoint[]> = Object.fromEntries(
    Object.entries(fallback).map(([k, p]) => [k, p.slice(-2)]),
  );
  const db = openResearchDatabase("market.sqlite");
  try {
    const current = new Map<string, ClosePoint[]>();
    for (const r of db
      .prepare(
        "select * from (select ticker,date,close,source,row_number() over(partition by ticker order by date desc) as position from daily) where position<=2 order by ticker,date",
      )
      .all()) {
      const k = String(r.ticker).toLowerCase();
      const rows = current.get(k) || [];
      rows.push({
        date: String(r.date),
        close: Number(r.close),
        source: String(r.source),
        currency: "USD",
      });
      current.set(k, rows);
    }
    for (const [k, rows] of current) if (rows.length > 1) result[k] = rows;
    return result;
  } finally {
    db.close();
  }
}

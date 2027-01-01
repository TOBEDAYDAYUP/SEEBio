import { openResearchDatabase } from "./sqlite.ts";
export type PricePoint = {
  date: string;
  close: number;
  source: string;
  currency: string;
};

type PriceRow = PricePoint & { symbol: string };
/** Read the last 252 available daily closes per symbol in ascending observation order. */
export async function readPrices(
  tickers?: readonly string[],
): Promise<Record<string, PricePoint[]>> {
  const selected = tickers && [
    ...new Set(tickers.map((ticker) => ticker.trim().toUpperCase())),
  ];
  if (selected?.length === 0) return {};
  const db = openResearchDatabase("prices.sqlite");
  try {
    const where = selected
      ? "WHERE symbol IN (" + selected.map(() => "?").join(",") + ")"
      : "";
    const rows = db
      .prepare(
        `SELECT symbol, day AS date, close, currency, source FROM closes
      JOIN releases USING(version) ${where} ORDER BY symbol, day`,
      )
      .all(...(selected ?? []));
    const prices: Record<string, PricePoint[]> = {};
    for (const { symbol, ...point } of rows as PriceRow[])
      (prices[symbol.toLowerCase()] ??= []).push(point);
    return prices;
  } finally {
    db.close();
  }
}

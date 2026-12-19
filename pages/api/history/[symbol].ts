import type { NextApiRequest, NextApiResponse } from "next";
import { loadHistory } from "../../../lib/market";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const ticker = req.query.symbol;
  if (typeof ticker !== "string" || !/^[a-z0-9.-]{1,12}$/i.test(ticker)) return res.status(400).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  const rows = await loadHistory(ticker);
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.json({
    source: rows.at(-1)?.source || "",
    currency: "USD",
    closes: rows.map((p) => [p.date, p.close]),
    bars: rows.map((p) => [p.date, p.open ?? null, p.high ?? null, p.low ?? null, p.close, p.volume ?? null]),
  });
}

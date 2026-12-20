import type { NextApiRequest, NextApiResponse } from "next";

type Quote = { symbol: string; price: number; time: string };
const cache = new Map<string, { until: number; request: Promise<Quote | null> }>();

async function latest(symbol: string, key: string, secret: string) {
  const url = new URL("https://data.alpaca.markets/v2/stocks/trades/latest");
  url.searchParams.set("symbols", symbol);
  url.searchParams.set("feed", "iex");
  const response = await fetch(url, {
    headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret },
    signal: AbortSignal.timeout(4500),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  const trade = (await response.json()).trades?.[symbol];
  if (
    !trade ||
    !Number.isFinite(trade.p) ||
    trade.p <= 0 ||
    typeof trade.t !== "string" ||
    !Number.isFinite(Date.parse(trade.t))
  ) {
    return null;
  }
  return { symbol, price: Number(trade.p), time: new Date(trade.t).toISOString() };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "public, max-age=5, s-maxage=5, stale-while-revalidate=5");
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
  const symbol = req.query.symbol;
  if (typeof symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,11}$/.test(symbol)) {
    return res.status(400).end();
  }
  const key = process.env.APCA_API_KEY_ID;
  const secret = process.env.APCA_API_SECRET_KEY;
  if (!key || !secret) return res.status(204).end();
  if (!key.startsWith("PK")) return res.status(403).end();
  try {
    const now = Date.now();
    for (const [ticker, entry] of cache) {
      if (entry.until <= now) cache.delete(ticker);
    }
    if (!cache.has(symbol)) {
      cache.set(symbol, { until: now + 5000, request: latest(symbol, key, secret) });
    }
    const quote = await cache.get(symbol)!.request;
    return res.status(200).json({ quote });
  } catch (err) {
    cache.delete(symbol);
    const status = Number((err as Error).message);
    return res.status([401, 403, 429].includes(status) ? status : 502).end();
  }
}

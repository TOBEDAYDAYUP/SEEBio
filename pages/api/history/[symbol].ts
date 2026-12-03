import type { NextApiRequest, NextApiResponse } from "next";
import { loadHistory } from "../../../lib/market";
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const t = req.query.symbol;
  if (typeof t !== "string" || !/^[a-z0-9.-]{1,12}$/i.test(t))
    return res.status(400).end();
  if (req.method !== "GET") return res.status(405).end();
  const rows = await loadHistory(t);
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json({
    source: rows[0]?.source || "",
    closes: rows.map((p) => [p.date, p.close]),
  });
}

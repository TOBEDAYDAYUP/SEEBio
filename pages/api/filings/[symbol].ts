import type { NextApiRequest, NextApiResponse } from "next";
import { listingUpdates } from "../../../lib/filing-feed";
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const t = req.query.symbol;
  if (req.method !== "GET") return res.status(405).end();
  if (typeof t !== "string" || !/^[a-z0-9.-]{1,12}$/i.test(t))
    return res.status(400).end();
  try {
    const records = await listingUpdates(
      t.toLowerCase(),
      AbortSignal.timeout(8000),
    );
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.json(records);
  } catch {
    return res.status(503).json({ error: "Filing index unavailable" });
  }
}

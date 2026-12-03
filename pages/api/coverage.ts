import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../lib/coverage";
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  try {
    res.setHeader("Cache-Control", "private, max-age=60");
    return res.json(await readCoverage());
  } catch {
    return res.status(503).json({ error: "Research database unavailable." });
  }
}

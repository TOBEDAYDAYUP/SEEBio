import type { NextApiRequest, NextApiResponse } from "next";
import { getSourceRegistryAndQuality } from "../../../lib/pit-db";
import { buildVersionedExportEnvelope } from "../../../lib/export-api";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const reg = getSourceRegistryAndQuality();
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "sources_and_quality",
      new Date().toISOString().slice(0, 10),
      reg.sources,
      {
        pitAvailable: reg.available,
        pitCounts: reg.pitCounts,
        openQuarantineCount: reg.openQuarantineCount,
        quarantineBySeverity: reg.quarantineBySeverity,
        quarantineByRule: reg.quarantineByRule,
        sampleQuarantine: reg.sampleQuarantine,
      },
    ),
  );
}

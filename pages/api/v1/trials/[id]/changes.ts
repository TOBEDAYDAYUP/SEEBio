import type { NextApiRequest, NextApiResponse } from "next";
import { getTrialChanges } from "../../../../../lib/pit-db";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const idRaw = typeof req.query.id === "string" ? req.query.id.trim().toUpperCase() : "";
  if (!/^NCT\d{6,10}$/.test(idRaw)) {
    return res.status(400).json({ error: "Invalid NCT identifier (expected NCT########)." });
  }
  const result = getTrialChanges(idRaw);
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "trial_changes",
      new Date().toISOString().slice(0, 10),
      result.diffs,
      {
        nctId: idRaw,
        pitAvailable: result.available,
        versionCount: result.versions.length,
        versions: result.versions,
        nonCausalNotice:
          "Registry diffs capture factual record changes only; delays or enrollment updates do not establish efficacy failure or success.",
      },
    ),
  );
}

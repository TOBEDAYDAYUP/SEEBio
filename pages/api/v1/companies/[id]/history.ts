import type { NextApiRequest, NextApiResponse } from "next";
import { getEntityByTicker, getPitFactsAsOf, type BacktestMode } from "../../../../../lib/pit-db";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const idRaw = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^[a-z0-9.-]{1,16}$/i.test(idRaw)) {
    return res.status(400).json({ error: "Invalid company identifier." });
  }
  const asOfRaw = typeof req.query.as_of === "string" ? req.query.as_of.trim() : null;
  if (asOfRaw && !/^\d{4}-\d{2}-\d{2}$/.test(asOfRaw)) {
    return res.status(400).json({ error: "as_of must be YYYY-MM-DD." });
  }
  const modeRaw = typeof req.query.mode === "string" ? req.query.mode.trim() : "PUBLIC_INFORMATION_AS_OF";
  const backtestMode: BacktestMode =
    modeRaw === "SYSTEM_KNOWLEDGE_AS_OF" ? "SYSTEM_KNOWLEDGE_AS_OF" : "PUBLIC_INFORMATION_AS_OF";

  const ticker = idRaw.toUpperCase();
  const ent = getEntityByTicker(ticker);
  if (ent.available && !ent.entity) {
    return res.status(404).json({ error: `Entity '${ticker}' not found in PIT store.` });
  }

  const pit = getPitFactsAsOf(ticker, asOfRaw, undefined, backtestMode);
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "company_pit_history",
      asOfRaw || new Date().toISOString().slice(0, 10),
      pit.facts,
      {
        ticker,
        asOf: asOfRaw,
        backtestMode,
        pitAvailable: pit.available,
        historicalCoverageGap: pit.historicalCoverageGap,
        snapshotCaptureGap: pit.snapshotCaptureGap,
        earliestEffectiveDate: pit.earliestEffectiveDate,
        earliestDiscoveredDate: pit.earliestDiscoveredDate,
        coverageNote:
          backtestMode === "SYSTEM_KNOWLEDGE_AS_OF"
            ? "Strict system-knowledge mode: returns only facts captured by SEE BIO on or before as_of (excludes historical backfill retrieved later)."
            : pit.historicalCoverageGap
              ? "Historical coverage gap: no PIT facts exist at or before the requested as_of date. Future data is never leaked backward."
              : pit.snapshotCaptureGap
                ? "Public-information mode: includes HISTORICAL_BACKFILL facts filtered strictly by actual SEC filed date (sourcePublishedAt <= as_of)."
                : "Bitemporal facts available for requested as_of date.",
      },
    ),
  );
}

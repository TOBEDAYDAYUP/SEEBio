import type { NextApiRequest, NextApiResponse } from "next";
import { buildCatalystTimeline } from "../../../lib/catalysts";
import {
  getCatalogAsOf,
  getCompanyByTicker,
  getCompanyTrials,
} from "../../../lib/company-repository";
import { readCoverage } from "../../../lib/coverage";
import {
  buildVersionedExportEnvelope,
  serializeCsv,
} from "../../../lib/export-api";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const ticker =
    typeof req.query.ticker === "string"
      ? req.query.ticker.trim().toUpperCase()
      : "";
  const kind = typeof req.query.kind === "string" ? req.query.kind.trim() : "";
  const hideInferred = req.query.hideInferred === "1";
  const format = req.query.format === "csv" ? "csv" : "json";
  const limitRaw = Number(req.query.limit ?? 200);
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(2000, Math.floor(limitRaw)))
    : 200;

  let asOf: string;
  let timeline;
  if (ticker) {
    asOf = getCatalogAsOf();
    const company = getCompanyByTicker(ticker, { includeProducts: true, includeFilings: true });
    const trials = company ? getCompanyTrials(ticker) : [];
    timeline = company
      ? buildCatalystTimeline({ asOf, companies: [company], trials, prices: {} })
      : [];
  } else {
    const coverage = await readCoverage();
    asOf = coverage.asOf;
    timeline = buildCatalystTimeline(coverage);
  }
  const coverage = { asOf };
  const filtered = timeline
    .filter((ev) => {
      if (hideInferred && ev.kind === "expected_readout") return false;
      if (ticker && ev.ticker.toUpperCase() !== ticker) return false;
      if (kind && ev.kind !== kind) return false;
      return true;
    })
    .slice(0, limit)
    .map((ev) => ({
      id: ev.id,
      ticker: ev.ticker,
      kind: ev.kind,
      provenance: ev.provenance,
      date: ev.date,
      disclosureDate: ev.disclosureDate,
      targetDate: ev.targetDate,
      primaryCompletionDate: ev.primaryCompletionDate,
      readoutWindowLabel: ev.readoutWindowLabel,
      title: ev.title,
      sourceUrl: ev.sourceUrl,
    }));

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  res.setHeader("X-RateLimit-Policy", "advisory only (not enforced server-side); 60 req/min recommended per IP");
  res.setHeader(
    "X-Redistribution-Policy",
    "Public government filings & CT.gov references; PDUFA dates require independent verification",
  );

  if (format === "csv") {
    const headers = [
      "id",
      "ticker",
      "kind",
      "provenance",
      "date",
      "disclosureDate",
      "targetDate",
      "primaryCompletionDate",
      "readoutWindowLabel",
      "title",
      "sourceUrl",
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="seebio-catalysts-${coverage.asOf}.csv"`,
    );
    return res.status(200).send(serializeCsv(headers, filtered));
  }

  return res.status(200).json(
    buildVersionedExportEnvelope("catalysts", coverage.asOf, filtered, {
      ticker: ticker || null,
      kind: kind || null,
      hideInferred,
      limit,
    }),
  );
}

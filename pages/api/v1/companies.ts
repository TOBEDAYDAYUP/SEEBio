import type { NextApiRequest, NextApiResponse } from "next";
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
  const format = req.query.format === "csv" ? "csv" : "json";
  const limitRaw = Number(req.query.limit ?? 100);
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(1000, Math.floor(limitRaw)))
    : 100;

  const coverage = await readCoverage();
  const filtered = coverage.companies
    .filter((c) => !ticker || c.ticker.toUpperCase() === ticker)
    .slice(0, limit)
    .map((c) => ({
      ticker: c.ticker,
      name: c.name,
      exchange: c.exchange,
      drugCount: c.drugs.length,
      cashUsd: c.financials?.cashUsd ?? null,
      cashDate: c.financials?.cashDate ?? null,
      cashFiledDate: c.financials?.cashFiledDate ?? null,
      ocfQUsd: c.financials?.ocfQUsd ?? null,
      ocfMethod: c.financials?.ocfMethod ?? null,
      sharesOutstanding: c.financials?.sharesOutstanding ?? null,
      source: c.source,
    }));

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  res.setHeader("X-RateLimit-Policy", "read-only; 60 req/min recommended per IP");
  res.setHeader(
    "X-Redistribution-Policy",
    "Public government filings only; commercial redistribution requires source verification",
  );

  if (format === "csv") {
    const headers = [
      "ticker",
      "name",
      "exchange",
      "drugCount",
      "cashUsd",
      "cashDate",
      "cashFiledDate",
      "ocfQUsd",
      "ocfMethod",
      "sharesOutstanding",
      "source",
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="seebio-companies-${coverage.asOf}.csv"`,
    );
    return res.status(200).send(serializeCsv(headers, filtered));
  }

  return res.status(200).json(
    buildVersionedExportEnvelope("companies", coverage.asOf, filtered, {
      ticker: ticker || null,
      limit,
    }),
  );
}

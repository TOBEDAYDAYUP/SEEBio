import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../../../../lib/coverage";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";
import { getProductRevenueIntelligence } from "../../../../../lib/pit-db";

let cachedForecasts: Record<string, unknown> | null = null;
let cachedCliffs: Record<string, unknown> | null = null;
let cachedGaps: Record<string, unknown> | null = null;

function readJsonMap(relPath: string, key: string): Record<string, unknown> {
  const fp = path.join(process.cwd(), relPath);
  if (!existsSync(fp)) return {};
  try {
    const raw = JSON.parse(readFileSync(fp, "utf-8"));
    return raw?.[key] ?? {};
  } catch {
    return {};
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const idRaw = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^[a-z0-9.-]{1,16}$/i.test(idRaw)) {
    return res.status(400).json({ error: "Invalid company identifier." });
  }
  const key = idRaw.toUpperCase();
  const coverage = await readCoverage();
  const company = coverage.companies.find(
    (c) => c.ticker.toUpperCase() === key || c.id.toUpperCase() === key,
  );
  if (!company) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }

  const tk = company.ticker.toUpperCase();
  const intel = getProductRevenueIntelligence(tk);

  if (!cachedForecasts) cachedForecasts = readJsonMap("reports/strategic-upgrade-round7/PRODUCT_LEVEL_FORECASTS.json", "forecasts");
  if (!cachedCliffs) cachedCliffs = readJsonMap("reports/strategic-upgrade-round7/PATENT_CLIFF_COVERAGE.json", "byCompany");
  if (!cachedGaps) {
    const fp = path.join(process.cwd(), "reports/strategic-upgrade-round7/VALUATION_GAP_ATTRIBUTION.json");
    if (existsSync(fp)) {
      try {
        const arr = JSON.parse(readFileSync(fp, "utf-8"))?.cases ?? [];
        cachedGaps = Object.fromEntries(arr.map((x: { ticker: string }) => [x.ticker.toUpperCase(), x]));
      } catch {
        cachedGaps = {};
      }
    } else {
      cachedGaps = {};
    }
  }

  res.setHeader("Cache-Control", "public, max-age=180");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "product_revenue_intelligence",
      coverage.asOf,
      [
        {
          ticker: tk,
          name: company.name,
          available: intel.available,
          commercialProducts: intel.commercialProducts,
          observations: intel.observations,
          regions: intel.regions,
          categories: intel.categories,
          restatements: intel.restatements,
          reconciliations: intel.reconciliations,
          lifecycleRecords: intel.lifecycleRecords,
          regulatoryMappings: intel.regulatoryMappings,
          patentCliff: cachedCliffs[tk] ?? null,
          revenueForecast: cachedForecasts[tk] ?? null,
          gapAttribution: cachedGaps[tk] ?? null,
        },
      ],
      { id: tk, asOf: coverage.asOf },
    ),
  );
}

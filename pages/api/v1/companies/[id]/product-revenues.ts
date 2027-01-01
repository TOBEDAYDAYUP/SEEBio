import type { NextApiRequest, NextApiResponse } from "next";
import { getCatalogAsOf, getCompanyByTicker, getCompanyRevenue } from "../../../../../lib/company-repository";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";
import { loadJsonArtifact, loadProductionManifest } from "../../../../../lib/production-artifacts";

type ForecastSnapshot = { forecasts: Record<string, unknown> };
type CliffSnapshot = { byCompany: Record<string, unknown> };
type GapSnapshot = { byTicker: Record<string, unknown> };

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
  const company = getCompanyByTicker(key);
  if (!company) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }

  const tk = company.ticker.toUpperCase();
  const asOf = getCatalogAsOf();
  const intel = getCompanyRevenue(tk);
  const manifest = loadProductionManifest();
  const fcArt = loadJsonArtifact<ForecastSnapshot>("productForecasts");
  const cliffArt = loadJsonArtifact<CliffSnapshot>("patentCliffs");
  const gapArt = loadJsonArtifact<GapSnapshot>("valuationGaps");

  res.setHeader("Cache-Control", "public, max-age=180");
  res.setHeader("X-API-Version", "1.0");
  if (manifest.dataVersion) res.setHeader("X-Data-Version", manifest.dataVersion);
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "product_revenue_intelligence",
      asOf,
      [
        {
          ticker: tk,
          name: company.name,
          available: intel.available,
          dataVersion: manifest.dataVersion ?? "UNAVAILABLE",
          artifactStatus: {
            forecasts: fcArt.status,
            cliffs: cliffArt.status,
            gaps: gapArt.status,
          },
          commercialProducts: intel.commercialProducts,
          observations: intel.observations,
          regions: intel.regions,
          categories: intel.categories,
          restatements: intel.restatements,
          reconciliations: intel.reconciliations,
          lifecycleRecords: intel.lifecycleRecords,
          regulatoryMappings: intel.regulatoryMappings,
          patentCliff: cliffArt.status === "READY" ? (cliffArt.data?.byCompany?.[tk] ?? null) : null,
          revenueForecast: fcArt.status === "READY" ? (fcArt.data?.forecasts?.[tk] ?? null) : null,
          gapAttribution: gapArt.status === "READY" ? (gapArt.data?.byTicker?.[tk] ?? null) : null,
        },
      ],
      { id: tk, asOf },
    ),
  );
}

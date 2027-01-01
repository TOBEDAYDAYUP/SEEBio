import type { NextApiRequest, NextApiResponse } from "next";
import {
  getCatalogAsOf,
  getCompanyByTicker,
  getCompanyOwnership,
} from "../../../../../lib/company-repository";
import { buildDrugRightsGraph } from "../../../../../lib/economic-waterfall";
import { getEconomicRightsEvidence, getEntityRelationshipsByTicker } from "../../../../../lib/pit-db";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";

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
  const asOf = getCatalogAsOf();
  const { rightsEntries, trials: companyTrials } = getCompanyOwnership(company.ticker);

  const graph = buildDrugRightsGraph(
    company.ticker,
    rightsEntries.map((r) => ({
      ticker: String(r.ticker ?? ""),
      canonicalAsset: String(r.canonicalAsset ?? ""),
      partner: r.partner ? String(r.partner) : null,
      territory: r.territory ? String(r.territory) : null,
      economicShare: typeof r.economicShare === "number" ? r.economicShare : null,
      costShare: typeof r.costShare === "number" ? r.costShare : null,
      ownershipStatus: r.ownershipStatus ? String(r.ownershipStatus) : null,
      evidenceStatus: r.evidenceStatus ? String(r.evidenceStatus) : null,
      sourceUrl: r.sourceUrl ? String(r.sourceUrl) : null,
      accessionNumber: r.accessionNumber ? String(r.accessionNumber) : null,
    })),
  );

  const trialTierCounts: Record<string, number> = {};
  let eligibleTrials = 0;
  for (const t of companyTrials) {
    const audit = (t as unknown as { ownershipAudit?: { trialRightsTier?: string; eligibleForValuation?: boolean } }).ownershipAudit;
    const tier = audit?.trialRightsTier || "unverified";
    trialTierCounts[tier] = (trialTierCounts[tier] ?? 0) + 1;
    if (audit?.eligibleForValuation) eligibleTrials += 1;
  }

  const pitRels = getEntityRelationshipsByTicker(company.ticker);
  const pitEv = getEconomicRightsEvidence(company.ticker);

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "company_ownership",
      asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          verifiedRightsEntries: rightsEntries,
          rightsGraph: graph,
          trialRightsSummary: {
            totalIndexedTrials: companyTrials.length,
            eligibleForDefaultValuation: eligibleTrials,
            tierCounts: trialTierCounts,
          },
          pitRelationshipsAvailable: pitRels.available,
          pitRelationshipCount: pitRels.relationships.length,
          pitEvidenceRows: pitEv.evidence,
          nonZeroValueDisclosure:
            "Exclusion of an asset due to unverified economic rights does NOT imply zero asset value.",
        },
      ],
      { id: company.ticker },
    ),
  );
}

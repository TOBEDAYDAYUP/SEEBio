import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../../../../lib/coverage";
import { getRegionalEconomicsByTicker } from "../../../../../lib/pit-db";
import {
  isScalarCompatibilityAllowed,
  resolveTerritories,
  type RegionalRightSpec,
} from "../../../../../lib/regional-economics";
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
  const coverage = await readCoverage();
  const company = coverage.companies.find(
    (c) => c.ticker.toUpperCase() === key || c.id.toUpperCase() === key,
  );
  if (!company) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }

  const reg = getRegionalEconomicsByTicker(company.ticker);
  const asOf = typeof req.query.as_of === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.as_of)
    ? req.query.as_of
    : coverage.asOf;

  // Group by drugId & run Territory Resolution Engine per drug
  const byDrug = new Map<string, RegionalRightSpec[]>();
  const resolveDisclosure = (r: (typeof reg.rights)[number]): RegionalRightSpec["disclosureStatus"] => {
    const raw = (r.profitDisclosure || r.royaltyTiers[0]?.disclosureStatus || r.costDisclosure || "").toUpperCase();
    if (
      raw === "CONTRACT_DISCLOSED" ||
      raw === "COMPANY_REPORTED" ||
      raw === "HISTORICAL" ||
      raw === "ESTIMATED_RANGE" ||
      raw === "UNKNOWN"
    ) {
      return raw;
    }
    if (r.interestType === "unknown") return "UNKNOWN";
    return r.verificationStatus === "VERIFIED" ? "CONTRACT_DISCLOSED" : "UNKNOWN";
  };
  for (const r of reg.rights) {
    const spec: RegionalRightSpec = {
      rightId: r.rightId,
      agreementId: r.agreementId,
      drugId: r.drugId,
      canonicalDrugId: r.canonicalDrugId,
      drugAliases: r.drugAliases,
      activeIngredients: r.activeIngredients,
      indicationId: r.indicationId,
      territoryCode: r.territoryCode,
      rightsHolder: r.rightsHolder,
      counterparty: r.counterparty,
      interestType: (r.interestType as RegionalRightSpec["interestType"]) || "unknown",
      profitSharePct: r.profitSharePct,
      profitBasis: r.revenueBasis,
      costSharePct: r.costSharePct,
      costCategory: r.costBasis,
      royaltyTiers: r.royaltyTiers.map((t) => ({
        salesFloorUsd: t.salesFloorUsd,
        salesCeilingUsd: t.salesCeilingUsd,
        rateLowPct: t.rateLowPct,
        rateHighPct: t.rateHighPct,
        rateLabel: t.rateLabel,
        disclosureStatus: (t.disclosureStatus as RegionalRightSpec["disclosureStatus"]) || "UNKNOWN",
      })),
      effectiveDate: r.effectiveDate,
      terminationDate: r.terminationDate,
      precedenceRank: r.precedenceRank,
      exclusivity: r.exclusivity,
      reportingCurrency: r.reportingCurrency,
      sourceUrl: r.sourceUrl,
      sourceSection: r.sourceSection,
      verificationStatus:
        r.verificationStatus === "VERIFIED" || r.verificationStatus === "PARTIAL" || r.verificationStatus === "TERMINATED"
          ? r.verificationStatus
          : "UNVERIFIED",
      disclosureStatus: resolveDisclosure(r),
    };
    const list = byDrug.get(r.drugId) ?? [];
    list.push(spec);
    byDrug.set(r.drugId, list);
  }

  const resolutions = [...byDrug.entries()].map(([drugId, specs]) => ({
    drugId,
    scalarCompatibilityAllowed: isScalarCompatibilityAllowed(specs, asOf),
    resolution: resolveTerritories({ drugId, asOf, rights: specs }),
  }));

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "company_regional_economics",
      asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          available: reg.available,
          rightsCount: reg.rights.length,
          rights: reg.rights,
          resolutions,
          disclosure:
            "50% Profit Sharing != 50% Net Sales. Uncovered regions are preserved as UNKNOWN (never defaulted to 100%).",
        },
      ],
      { id: company.ticker, asOf },
    ),
  );
}

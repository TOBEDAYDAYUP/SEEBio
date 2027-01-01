import type { NextApiRequest, NextApiResponse } from "next";
import {
  getCatalogAsOf,
  getCompanyByTicker,
  getCompanyFinancials,
  getCompanyLatestPrice,
} from "../../../../../lib/company-repository";
import {
  computeCapitalStructure,
  type DilutiveInstrument,
} from "../../../../../lib/capital-structure";
import { resolveCashField, resolveDebtField } from "../../../../../lib/financial-status";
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
  const finBundle = getCompanyFinancials(company.ticker);
  const fin = finBundle.financials;
  const actualShares = finBundle.actualSharesOutstanding ?? fin?.sharesOutstanding ?? null;
  const gaapDiluted = finBundle.dilutedWeightedShares ?? null;
  let allInstruments: DilutiveInstrument[] = [];

  if (finBundle.rawInstrumentsJson) {
    try {
      const parsed = JSON.parse(finBundle.rawInstrumentsJson) as Array<Record<string, unknown>>;
      allInstruments = parsed.map((p) => ({
        type: p.type as DilutiveInstrument["type"],
        units: typeof p.units === "number" ? p.units : null,
        exercisePrice: typeof p.exercise_price === "number" ? p.exercise_price : null,
        principalUsd: typeof p.principal_usd === "number" ? p.principal_usd : null,
        effectiveDate: p.effective_date ? String(p.effective_date) : null,
        accn: p.accn ? String(p.accn) : null,
      }));
    } catch {
      allInstruments = [];
    }
  }

  const FRESH_CUTOFF = "2024-06-30";
  const instruments = allInstruments.filter(
    (ins) => Boolean(ins.effectiveDate && ins.effectiveDate.slice(0, 10) >= FRESH_CUTOFF),
  );
  const historicalInstruments = allInstruments.filter(
    (ins) => !ins.effectiveDate || ins.effectiveDate.slice(0, 10) < FRESH_CUTOFF,
  );

  const priceRow = getCompanyLatestPrice(company.ticker);
  const priceUsd = priceRow ? priceRow.close : null;
  const cashField = resolveCashField(fin, asOf);
  const debtField = resolveDebtField(fin, asOf);

  const calc = computeCapitalStructure({
    basicSharesOutstanding: actualShares,
    gaapDilutedEpsShares: gaapDiluted,
    sharePriceUsd: priceUsd,
    instruments,
    cashUsd: cashField.eligibleForValuation ? cashField.valuationValue : null,
    debtUsd: debtField.eligibleForValuation ? debtField.valuationValue : null,
  });

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "company_capital_structure",
      asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          sharePriceUsd: priceUsd,
          sharePriceDate: priceRow?.date ?? null,
          freshnessCutoffDate: FRESH_CUTOFF,
          cashStatus: cashField.status,
          debtStatus: debtField.status,
          instruments,
          historicalInstruments,
          summary: calc,
        },
      ],
      { id: company.ticker },
    ),
  );
}

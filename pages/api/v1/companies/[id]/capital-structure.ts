import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../../../../lib/coverage";
import { openResearchDatabase } from "../../../../../lib/sqlite";
import {
  computeCapitalStructure,
  type DilutiveInstrument,
} from "../../../../../lib/capital-structure";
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

  let actualShares: number | null = company.financials?.sharesOutstanding ?? null;
  let gaapDiluted: number | null = null;
  let allInstruments: DilutiveInstrument[] = [];

  try {
    const db = openResearchDatabase("public.sqlite");
    try {
      const cols = new Set(
        (db.prepare("PRAGMA table_info(company_financials)").all() as Array<{ name: string }>).map(
          (c) => c.name,
        ),
      );
      if (cols.has("actual_shares_outstanding")) {
        const row = db
          .prepare(
            "SELECT actual_shares_outstanding, diluted_weighted_shares, sec_instruments_json FROM company_financials WHERE upper(ticker) = ?",
          )
          .get(company.ticker.toUpperCase()) as Record<string, string | number | null> | undefined;
        if (row) {
          if (row.actual_shares_outstanding !== null && Number(row.actual_shares_outstanding) > 0) {
            actualShares = Number(row.actual_shares_outstanding);
          }
          if (row.diluted_weighted_shares !== null && Number(row.diluted_weighted_shares) > 0) {
            gaapDiluted = Number(row.diluted_weighted_shares);
          }
          if (typeof row.sec_instruments_json === "string" && row.sec_instruments_json) {
            const parsed = JSON.parse(row.sec_instruments_json) as Array<Record<string, unknown>>;
            allInstruments = parsed.map((p) => ({
              type: p.type as DilutiveInstrument["type"],
              units: typeof p.units === "number" ? p.units : null,
              exercisePrice: typeof p.exercise_price === "number" ? p.exercise_price : null,
              principalUsd: typeof p.principal_usd === "number" ? p.principal_usd : null,
              effectiveDate: p.effective_date ? String(p.effective_date) : null,
              accn: p.accn ? String(p.accn) : null,
            }));
          }
        }
      }
    } finally {
      db.close();
    }
  } catch {
    // Gracefully fall back to coverage fields
  }

  const FRESH_CUTOFF = "2024-06-30";
  const instruments = allInstruments.filter(
    (ins) => Boolean(ins.effectiveDate && ins.effectiveDate.slice(0, 10) >= FRESH_CUTOFF),
  );
  const historicalInstruments = allInstruments.filter(
    (ins) => !ins.effectiveDate || ins.effectiveDate.slice(0, 10) < FRESH_CUTOFF,
  );

  const priceRow = coverage.prices[company.id]?.at(-1);
  const priceUsd = priceRow ? priceRow.close : null;
  const fin = company.financials;
  const calc = computeCapitalStructure({
    basicSharesOutstanding: actualShares,
    gaapDilutedEpsShares: gaapDiluted,
    sharePriceUsd: priceUsd,
    instruments,
    cashUsd: fin?.cashAvailableUsd ?? fin?.cashUsd ?? null,
    debtUsd: fin?.debtCompleteness === "complete" && !fin?.debtIsStale ? (fin.totalDebtUsd ?? null) : null,
  });

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "company_capital_structure",
      coverage.asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          sharePriceUsd: priceUsd,
          sharePriceDate: priceRow?.date ?? null,
          freshnessCutoffDate: FRESH_CUTOFF,
          instruments,
          historicalInstruments,
          summary: calc,
        },
      ],
      { id: company.ticker },
    ),
  );
}

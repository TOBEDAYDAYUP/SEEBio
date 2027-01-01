import type { NextApiRequest, NextApiResponse } from "next";
import { listCompaniesWithFinancials } from "../../../lib/company-repository";
import { resolveDebtForValuation } from "../../../lib/biotech-finance";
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

  const { asOf, rows } = listCompaniesWithFinancials({
    ticker: ticker || undefined,
    limit,
  });
  const coverage = { asOf };
  const filtered = rows.map(({ company: c, drugCount }) => {
      const debtEval = resolveDebtForValuation({
        totalDebtUsd: c.financials?.totalDebtUsd ?? null,
        debtDate: c.financials?.debtDate ?? null,
        debtLtUsd: c.financials?.debtLtUsd ?? null,
        debtStUsd: c.financials?.debtStUsd ?? null,
        debtCompleteness: c.financials?.debtCompleteness ?? null,
        debtIsStale: c.financials?.debtIsStale ?? null,
        debtMethod: c.financials?.debtMethod ?? null,
        asOf: coverage.asOf,
      });
      return {
        ticker: c.ticker,
        name: c.name,
        exchange: c.exchange,
        drugCount,
        cashUsd: c.financials?.cashUsd ?? null,
        cashDate: c.financials?.cashDate ?? null,
        cashFiledDate: c.financials?.cashFiledDate ?? null,
        cashBasis: c.financials?.cashBasis ?? null,
        cashAvailableUsd: c.financials?.cashAvailableUsd ?? null,
        cashBasisUncertain: c.financials?.cashBasisUncertain ?? null,
        cashFilingAccn: c.financials?.cashFilingAccn ?? null,
        totalDebtUsd: c.financials?.totalDebtUsd ?? null,
        debtDate: c.financials?.debtDate ?? null,
        debtLtUsd: c.financials?.debtLtUsd ?? null,
        debtStUsd: c.financials?.debtStUsd ?? null,
        debtCompleteness: c.financials?.debtCompleteness ?? null,
        debtMethod: c.financials?.debtMethod ?? null,
        debtIsStale: c.financials?.debtIsStale ?? null,
        debtFilingAccn: c.financials?.debtFilingAccn ?? null,
        debtFreshness: debtEval.freshness,
        debtValuationEligible: debtEval.valuationEligible,
        debtValuationStatus: debtEval.eligibility,
        valuationDebtUsd: debtEval.valuationDebtUsd,
        restrictedCashUsd: c.financials?.restrictedCashUsd ?? null,
        restrictedCashDate: c.financials?.restrictedCashDate ?? null,
        restrictedCashDeducted: c.financials?.restrictedCashDeducted ?? null,
        ocfQUsd: c.financials?.ocfQUsd ?? null,
        ocfQPeriod: c.financials?.ocfQPeriod ?? null,
        ocf4qAvgUsd: c.financials?.ocf4qAvgUsd ?? null,
        ocf4qCount: c.financials?.ocf4qCount ?? null,
        ocfAnnualProxyUsd: c.financials?.ocfAnnualProxyUsd ?? null,
        ocfAnnualProxyPeriod: c.financials?.ocfAnnualProxyPeriod ?? null,
        ocfAgeDays: c.financials?.ocfAgeDays ?? null,
        ocfIsStale: c.financials?.ocfIsStale ?? null,
        ocfStaleQUsd: c.financials?.ocfStaleQUsd ?? null,
        ocfStaleQPeriod: c.financials?.ocfStaleQPeriod ?? null,
        ocfMethod: c.financials?.ocfMethod ?? null,
        sharesOutstanding: c.financials?.sharesOutstanding ?? null,
        sharesKind: c.financials?.sharesKind ?? null,
        source: c.source,
      };
    });

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  res.setHeader("X-RateLimit-Policy", "advisory only (not enforced server-side); 60 req/min recommended per IP");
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
      "cashBasis",
      "cashAvailableUsd",
      "cashBasisUncertain",
      "cashFilingAccn",
      "totalDebtUsd",
      "debtDate",
      "debtLtUsd",
      "debtStUsd",
      "debtCompleteness",
      "debtMethod",
      "debtIsStale",
      "debtFilingAccn",
      "debtFreshness",
      "debtValuationEligible",
      "debtValuationStatus",
      "valuationDebtUsd",
      "restrictedCashUsd",
      "restrictedCashDate",
      "restrictedCashDeducted",
      "ocfQUsd",
      "ocfQPeriod",
      "ocf4qAvgUsd",
      "ocf4qCount",
      "ocfAnnualProxyUsd",
      "ocfAnnualProxyPeriod",
      "ocfAgeDays",
      "ocfIsStale",
      "ocfStaleQUsd",
      "ocfStaleQPeriod",
      "ocfMethod",
      "sharesOutstanding",
      "sharesKind",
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

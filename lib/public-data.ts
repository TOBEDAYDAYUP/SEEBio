import { openResearchDatabase } from "./sqlite";
import type { PublicCatalog, PublicCompany } from "./public-types";

const numOrNull = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const strOrNull = (v: unknown) =>
  typeof v === "string" && v.trim() ? v.trim() : null;

export async function readPublicCatalog(): Promise<PublicCatalog> {
  const db = openResearchDatabase("public.sqlite");
  try {
    const byId = new Map<string, PublicCompany>();
    for (const row of db
      .prepare("SELECT * FROM companies ORDER BY ticker")
      .all()) {
      const ticker = String(row.ticker);
      byId.set(ticker, {
        id: ticker.toLowerCase(),
        ticker,
        name: String(row.name),
        exchange: String(row.exchange),
        source: String(row.source),
        drugs: [],
        filings: [],
      });
    }
    const prodCols = new Set(
      db
        .prepare("PRAGMA table_info(products)")
        .all()
        .map((c) => String(c.name)),
    );
    const enriched = prodCols.has("protection_expiry");
    const hasPathway = prodCols.has("regulatory_pathway");
    for (const p of db
      .prepare("SELECT * FROM products ORDER BY name,application")
      .all()) {
      byId.get(String(p.ticker))?.drugs.push({
        name: String(p.name),
        applicant: String(p.applicant),
        application: String(p.application),
        source:
          "https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=" +
          p.application,
        ...(enriched
          ? {
              applType: strOrNull(p.appl_type),
              ingredient: strOrNull(p.ingredient),
              form: strOrNull(p.form),
              status: strOrNull(p.marketing_status),
              approvalDate: strOrNull(p.approval_date),
              patentExpiry: strOrNull(p.patent_expiry),
              exclusivityExpiry: strOrNull(p.exclusivity_expiry),
              protectionExpiry: strOrNull(p.protection_expiry),
              protectionKind: strOrNull(p.protection_kind),
              patentCount:
                typeof p.patent_count === "number" ? p.patent_count : 0,
            }
          : {}),
        ...(hasPathway
          ? {
              regulatoryPathway: strOrNull(p.regulatory_pathway),
              orphanExclusivityExpiry: strOrNull(p.orphan_exclusivity_expiry),
              referenceProduct: strOrNull(p.reference_product),
            }
          : {}),
      });
    }
    const hasFinTable = Boolean(
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='company_financials'",
        )
        .get(),
    );
    if (hasFinTable) {
      const finCols = new Set(
        db
          .prepare("PRAGMA table_info(company_financials)")
          .all()
          .map((c) => String(c.name)),
      );
      const hasExtFin = finCols.has("cash_period");
      for (const f of db.prepare("SELECT * FROM company_financials").all()) {
        const company = byId.get(String(f.ticker));
        if (!company) continue;
        company.financials = {
          cik: Number(f.cik),
          period: String(f.period),
          revenueUsd: numOrNull(f.revenue_usd),
          operatingIncomeUsd: numOrNull(f.operating_income_usd),
          netIncomeUsd: numOrNull(f.net_income_usd),
          rdUsd: numOrNull(f.rd_usd),
          cashUsd: numOrNull(f.cash_usd),
          cashDate: strOrNull(f.cash_date),
          ...(hasExtFin
            ? {
                cashPeriod: strOrNull(f.cash_period),
                cashFiledDate: strOrNull(f.cash_filed_date),
                cashBasis: finCols.has("cash_basis")
                  ? strOrNull(f.cash_basis)
                  : null,
                cashBasisTag: finCols.has("cash_basis_tag")
                  ? strOrNull(f.cash_basis_tag)
                  : null,
                cashAvailableUsd: finCols.has("cash_available_usd")
                  ? numOrNull(f.cash_available_usd)
                  : null,
                cashBasisUncertain: finCols.has("cash_basis_uncertain")
                  ? f.cash_basis_uncertain === 1
                    ? true
                    : f.cash_basis_uncertain === 0
                      ? false
                      : null
                  : null,
                cashFilingAccn: finCols.has("cash_filing_accn")
                  ? strOrNull(f.cash_filing_accn)
                  : null,
                cashFilingForm: finCols.has("cash_filing_form")
                  ? strOrNull(f.cash_filing_form)
                  : null,
                currency: strOrNull(f.currency),
                fetchedAt: strOrNull(f.fetched_at),
                shortTermInvUsd: numOrNull(f.short_term_inv_usd),
                shortTermInvDate: strOrNull(f.short_term_inv_date),
                restrictedCashUsd: finCols.has("restricted_cash_usd")
                  ? numOrNull(f.restricted_cash_usd)
                  : null,
                restrictedCashDate: finCols.has("restricted_cash_date")
                  ? strOrNull(f.restricted_cash_date)
                  : null,
                restrictedCashMethod: finCols.has("restricted_cash_method")
                  ? strOrNull(f.restricted_cash_method)
                  : null,
                restrictedCashDeducted: finCols.has("restricted_cash_deducted")
                  ? f.restricted_cash_deducted === 1
                    ? true
                    : f.restricted_cash_deducted === 0
                      ? false
                      : null
                  : null,
                totalDebtUsd: finCols.has("total_debt_usd")
                  ? numOrNull(f.total_debt_usd)
                  : null,
                debtDate: finCols.has("debt_date")
                  ? strOrNull(f.debt_date)
                  : null,
                debtLtUsd: finCols.has("debt_lt_usd")
                  ? numOrNull(f.debt_lt_usd)
                  : null,
                debtStUsd: finCols.has("debt_st_usd")
                  ? numOrNull(f.debt_st_usd)
                  : null,
                debtCompleteness: finCols.has("debt_completeness")
                  ? strOrNull(f.debt_completeness)
                  : null,
                debtMethod: finCols.has("debt_method")
                  ? strOrNull(f.debt_method)
                  : null,
                debtVerificationTier: finCols.has("debt_verification_tier")
                  ? strOrNull(f.debt_verification_tier)
                  : null,
                debtAuditNote: finCols.has("debt_audit_note")
                  ? strOrNull(f.debt_audit_note)
                  : null,
                debtIsStale: finCols.has("debt_is_stale")
                  ? f.debt_is_stale === 1
                    ? true
                    : f.debt_is_stale === 0
                      ? false
                      : null
                  : null,
                debtFilingAccn: finCols.has("debt_filing_accn")
                  ? strOrNull(f.debt_filing_accn)
                  : null,
                debtFilingForm: finCols.has("debt_filing_form")
                  ? strOrNull(f.debt_filing_form)
                  : null,
                ocfQUsd: numOrNull(f.ocf_q_usd),
                ocfQPeriod: strOrNull(f.ocf_q_period),
                ocf4qAvgUsd: numOrNull(f.ocf_4q_avg_usd),
                ocf4qCount: finCols.has("ocf_4q_count")
                  ? numOrNull(f.ocf_4q_count)
                  : null,
                ocfAvailAvgUsd: finCols.has("ocf_avail_avg_usd")
                  ? numOrNull(f.ocf_avail_avg_usd)
                  : null,
                ocfAvailQCount: finCols.has("ocf_avail_q_count")
                  ? numOrNull(f.ocf_avail_q_count)
                  : null,
                ocfAnnualProxyUsd: finCols.has("ocf_annual_proxy_usd")
                  ? numOrNull(f.ocf_annual_proxy_usd)
                  : null,
                ocfAnnualProxyPeriod: finCols.has("ocf_annual_proxy_period")
                  ? strOrNull(f.ocf_annual_proxy_period)
                  : null,
                ocfAgeDays: finCols.has("ocf_age_days")
                  ? numOrNull(f.ocf_age_days)
                  : null,
                ocfIsStale: finCols.has("ocf_is_stale")
                  ? f.ocf_is_stale === 1
                    ? true
                    : f.ocf_is_stale === 0
                      ? false
                      : null
                  : null,
                ocfStaleQUsd: finCols.has("ocf_stale_q_usd")
                  ? numOrNull(f.ocf_stale_q_usd)
                  : null,
                ocfStaleQPeriod: finCols.has("ocf_stale_q_period")
                  ? strOrNull(f.ocf_stale_q_period)
                  : null,
                ocfMethod: finCols.has("ocf_method")
                  ? strOrNull(f.ocf_method)
                  : null,
                ocfFetchStatus: finCols.has("ocf_fetch_status")
                  ? strOrNull(f.ocf_fetch_status)
                  : null,
                sharesOutstanding: numOrNull(f.shares_outstanding),
                sharesDate: strOrNull(f.shares_date),
                sharesKind: strOrNull(f.shares_kind),
                actualSharesOutstanding: finCols.has("actual_shares_outstanding")
                  ? numOrNull(f.actual_shares_outstanding)
                  : null,
                dilutedWeightedShares: finCols.has("diluted_weighted_shares")
                  ? numOrNull(f.diluted_weighted_shares)
                  : null,
                dilutedSharesDate: finCols.has("diluted_shares_date")
                  ? strOrNull(f.diluted_shares_date)
                  : null,
                reportingStandard: finCols.has("reporting_standard")
                  ? strOrNull(f.reporting_standard)
                  : null,
                reportingCurrency: finCols.has("reporting_currency")
                  ? strOrNull(f.reporting_currency)
                  : null,
                scaleAnomalyFlag: finCols.has("scale_anomaly_flag")
                  ? numOrNull(f.scale_anomaly_flag)
                  : null,
              }
            : {}),
          source: String(f.source),
        };
      }
    }

    const market = openResearchDatabase("market.sqlite");
    try {
      for (const f of market
        .prepare("select * from filings order by date desc")
        .all())
        byId
          .get(String(f.ticker))
          ?.filings.push({
            date: String(f.date),
            title: String(f.title),
            source: String(f.source),
          });
    } finally {
      market.close();
    }
    const evidence = openResearchDatabase("evidence.sqlite");
    try {
      for (const row of evidence.prepare("select * from profiles").all()) {
        const company = byId.get(String(row.ticker));
        if (company)
          company.profile = {
            description: String(row.description),
            industry: String(row.industry),
            region: String(row.region),
            source:
              "https://www.nasdaq.com/market-activity/stocks/" +
              company.id +
              "/company-profile",
          };
      }
      for (const row of evidence
        .prepare("select * from disclosures order by date desc")
        .all()) {
        const company = byId.get(String(row.ticker));
        if (company && !company.filings.some((f) => f.source === row.source))
          company.filings.push({
            date: String(row.date),
            title: "Form " + row.form,
            source: String(row.source),
          });
      }
      for (const company of byId.values())
        company.filings.sort((a, b) => b.date.localeCompare(a.date));
    } finally {
      evidence.close();
    }
    return {
      asOf: String(db.prepare("SELECT as_of FROM metadata").get()?.as_of),
      companies: [...byId.values()],
    };
  } finally {
    db.close();
  }
}

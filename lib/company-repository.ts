/**
 * Lightweight, parameterized single-company Repository Layer (R8-05).
 * Uses pooled read-only SQLite connections, selective columns, cached schema column sets,
 * and BoundedVersionedCache keyed by DB disk signatures — single-company APIs NEVER
 * construct the full-market Coverage object.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { BoundedVersionedCache } from "./cache.ts";
import type { ClosePoint, RegistryTrial } from "./coverage-types.ts";
import {
  getCombinedDatabaseSignature,
  getDatabaseFileSignature,
  getPooledResearchDatabase,
} from "./sqlite.ts";
import {
  getEntityByTicker,
  getPitFactsAsOf,
  getProductRevenueIntelligence,
  type BacktestMode,
} from "./pit-db.ts";
import type { CompanyFinancials, PublicCompany, PublicDrug } from "./public-types.ts";
type PublicFiling = { date: string; title: string; source: string };

const numOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const strOrNull = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

const ACTIVE_TRIAL_STATUSES = [
  "RECRUITING",
  "ACTIVE_NOT_RECRUITING",
  "NOT_YET_RECRUITING",
  "ENROLLING_BY_INVITATION",
] as const;

const _asOfCache = new BoundedVersionedCache<string>("repo_catalog_as_of", {
  maxEntries: 4,
  ttlMs: 300_000,
});
const _companyMetaCache = new BoundedVersionedCache<PublicCompany | null>("repo_company_meta", {
  maxEntries: 256,
  ttlMs: 120_000,
});
const _rightsJsonCache = new BoundedVersionedCache<Array<Record<string, unknown>>>("repo_verified_rights_json", {
  maxEntries: 4,
  ttlMs: 300_000,
});

function mapFinancialRow(
  f: Record<string, unknown>,
  cols: Set<string>,
): CompanyFinancials {
  const hasExt = cols.has("cash_period");
  return {
    cik: Number(f.cik),
    period: String(f.period),
    revenueUsd: numOrNull(f.revenue_usd),
    operatingIncomeUsd: numOrNull(f.operating_income_usd),
    netIncomeUsd: numOrNull(f.net_income_usd),
    rdUsd: numOrNull(f.rd_usd),
    cashUsd: numOrNull(f.cash_usd),
    cashDate: strOrNull(f.cash_date),
    ...(hasExt
      ? {
          cashPeriod: strOrNull(f.cash_period),
          cashFiledDate: strOrNull(f.cash_filed_date),
          cashBasis: cols.has("cash_basis") ? strOrNull(f.cash_basis) : null,
          cashBasisTag: cols.has("cash_basis_tag") ? strOrNull(f.cash_basis_tag) : null,
          cashAvailableUsd: cols.has("cash_available_usd") ? numOrNull(f.cash_available_usd) : null,
          cashBasisUncertain: cols.has("cash_basis_uncertain")
            ? f.cash_basis_uncertain === 1
              ? true
              : f.cash_basis_uncertain === 0
                ? false
                : null
            : null,
          cashFilingAccn: cols.has("cash_filing_accn") ? strOrNull(f.cash_filing_accn) : null,
          cashFilingForm: cols.has("cash_filing_form") ? strOrNull(f.cash_filing_form) : null,
          currency: strOrNull(f.currency),
          fetchedAt: strOrNull(f.fetched_at),
          shortTermInvUsd: numOrNull(f.short_term_inv_usd),
          shortTermInvDate: strOrNull(f.short_term_inv_date),
          restrictedCashUsd: cols.has("restricted_cash_usd") ? numOrNull(f.restricted_cash_usd) : null,
          restrictedCashDate: cols.has("restricted_cash_date") ? strOrNull(f.restricted_cash_date) : null,
          restrictedCashMethod: cols.has("restricted_cash_method") ? strOrNull(f.restricted_cash_method) : null,
          restrictedCashDeducted: cols.has("restricted_cash_deducted")
            ? f.restricted_cash_deducted === 1
              ? true
              : f.restricted_cash_deducted === 0
                ? false
                : null
            : null,
          totalDebtUsd: cols.has("total_debt_usd") ? numOrNull(f.total_debt_usd) : null,
          debtDate: cols.has("debt_date") ? strOrNull(f.debt_date) : null,
          debtLtUsd: cols.has("debt_lt_usd") ? numOrNull(f.debt_lt_usd) : null,
          debtStUsd: cols.has("debt_st_usd") ? numOrNull(f.debt_st_usd) : null,
          debtCompleteness: cols.has("debt_completeness") ? strOrNull(f.debt_completeness) : null,
          debtMethod: cols.has("debt_method") ? strOrNull(f.debt_method) : null,
          debtVerificationTier: cols.has("debt_verification_tier") ? strOrNull(f.debt_verification_tier) : null,
          debtAuditNote: cols.has("debt_audit_note") ? strOrNull(f.debt_audit_note) : null,
          debtIsStale: cols.has("debt_is_stale")
            ? f.debt_is_stale === 1
              ? true
              : f.debt_is_stale === 0
                ? false
                : null
            : null,
          debtFilingAccn: cols.has("debt_filing_accn") ? strOrNull(f.debt_filing_accn) : null,
          debtFilingForm: cols.has("debt_filing_form") ? strOrNull(f.debt_filing_form) : null,
          ocfQUsd: numOrNull(f.ocf_q_usd),
          ocfQPeriod: strOrNull(f.ocf_q_period),
          ocf4qAvgUsd: numOrNull(f.ocf_4q_avg_usd),
          ocf4qCount: cols.has("ocf_4q_count") ? numOrNull(f.ocf_4q_count) : null,
          ocfAvailAvgUsd: cols.has("ocf_avail_avg_usd") ? numOrNull(f.ocf_avail_avg_usd) : null,
          ocfAvailQCount: cols.has("ocf_avail_q_count") ? numOrNull(f.ocf_avail_q_count) : null,
          ocfAnnualProxyUsd: cols.has("ocf_annual_proxy_usd") ? numOrNull(f.ocf_annual_proxy_usd) : null,
          ocfAnnualProxyPeriod: cols.has("ocf_annual_proxy_period") ? strOrNull(f.ocf_annual_proxy_period) : null,
          ocfAgeDays: cols.has("ocf_age_days") ? numOrNull(f.ocf_age_days) : null,
          ocfIsStale: cols.has("ocf_is_stale")
            ? f.ocf_is_stale === 1
              ? true
              : f.ocf_is_stale === 0
                ? false
                : null
            : null,
          ocfStaleQUsd: cols.has("ocf_stale_q_usd") ? numOrNull(f.ocf_stale_q_usd) : null,
          ocfStaleQPeriod: cols.has("ocf_stale_q_period") ? strOrNull(f.ocf_stale_q_period) : null,
          ocfMethod: cols.has("ocf_method") ? strOrNull(f.ocf_method) : null,
          ocfFetchStatus: cols.has("ocf_fetch_status") ? strOrNull(f.ocf_fetch_status) : null,
          sharesOutstanding: numOrNull(f.shares_outstanding),
          sharesDate: strOrNull(f.shares_date),
          sharesKind: strOrNull(f.shares_kind),
          actualSharesOutstanding: cols.has("actual_shares_outstanding") ? numOrNull(f.actual_shares_outstanding) : null,
          dilutedWeightedShares: cols.has("diluted_weighted_shares") ? numOrNull(f.diluted_weighted_shares) : null,
          dilutedSharesDate: cols.has("diluted_shares_date") ? strOrNull(f.diluted_shares_date) : null,
          reportingStandard: cols.has("reporting_standard") ? strOrNull(f.reporting_standard) : null,
          reportingCurrency: cols.has("reporting_currency") ? strOrNull(f.reporting_currency) : null,
          scaleAnomalyFlag: cols.has("scale_anomaly_flag") ? numOrNull(f.scale_anomaly_flag) : null,
        }
      : {}),
    source: String(f.source),
  };
}

export function getCatalogAsOf(): string {
  const sig = getDatabaseFileSignature("public.sqlite");
  const hit = _asOfCache.get("asOf", sig);
  if (hit) return hit;
  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) return new Date().toISOString().slice(0, 10);
  const row = pool.db.prepare("SELECT as_of FROM metadata LIMIT 1").get() as { as_of?: string } | undefined;
  const val = row?.as_of ? String(row.as_of) : new Date().toISOString().slice(0, 10);
  _asOfCache.set("asOf", val, sig);
  return val;
}

export function getRepositoryDataVersion(): string {
  return getCombinedDatabaseSignature(["public.sqlite", "trials.sqlite", "market.sqlite", "pit.sqlite"]);
}

export function getCompanyFinancials(ticker: string): {
  financials: CompanyFinancials | null;
  rawInstrumentsJson: string | null;
  actualSharesOutstanding: number | null;
  dilutedWeightedShares: number | null;
} {
  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) {
    return { financials: null, rawInstrumentsJson: null, actualSharesOutstanding: null, dilutedWeightedShares: null };
  }
  const hasFin = Boolean(
    pool.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='company_financials'").get(),
  );
  if (!hasFin) {
    return { financials: null, rawInstrumentsJson: null, actualSharesOutstanding: null, dilutedWeightedShares: null };
  }
  const cols = pool.columnsOf("company_financials");
  const row = pool.db
    .prepare("SELECT * FROM company_financials WHERE ticker = ? LIMIT 1")
    .get(ticker.trim().toUpperCase()) as Record<string, unknown> | undefined;
  if (!row) {
    return { financials: null, rawInstrumentsJson: null, actualSharesOutstanding: null, dilutedWeightedShares: null };
  }
  return {
    financials: mapFinancialRow(row, cols),
    rawInstrumentsJson:
      cols.has("sec_instruments_json") && typeof row.sec_instruments_json === "string"
        ? row.sec_instruments_json
        : null,
    actualSharesOutstanding:
      cols.has("actual_shares_outstanding") ? numOrNull(row.actual_shares_outstanding) : null,
    dilutedWeightedShares:
      cols.has("diluted_weighted_shares") ? numOrNull(row.diluted_weighted_shares) : null,
  };
}

export function countCompanyProducts(ticker: string): number {
  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) return 0;
  const row = pool.db
    .prepare("SELECT count(*) AS n FROM products WHERE ticker = ?")
    .get(ticker.trim().toUpperCase()) as { n?: number } | undefined;
  return Number(row?.n ?? 0);
}

export function getCompanyProducts(ticker: string, limit?: number): PublicDrug[] {
  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) return [];
  const cols = pool.columnsOf("products");
  const enriched = cols.has("protection_expiry");
  const hasPathway = cols.has("regulatory_pathway");
  const sql =
    limit && limit > 0
      ? "SELECT * FROM products WHERE ticker = ? ORDER BY name, application LIMIT ?"
      : "SELECT * FROM products WHERE ticker = ? ORDER BY name, application";
  const rows = (
    limit && limit > 0
      ? pool.db.prepare(sql).all(ticker.trim().toUpperCase(), String(Math.floor(limit)))
      : pool.db.prepare(sql).all(ticker.trim().toUpperCase())
  ) as Record<string, unknown>[];

  return rows.map((p) => ({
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
          patentCount: typeof p.patent_count === "number" ? p.patent_count : 0,
        }
      : {}),
    ...(hasPathway
      ? {
          regulatoryPathway: strOrNull(p.regulatory_pathway),
          orphanExclusivityExpiry: strOrNull(p.orphan_exclusivity_expiry),
          referenceProduct: strOrNull(p.reference_product),
        }
      : {}),
  }));
}

export function getCompanyFilings(ticker: string, limit = 100): PublicFiling[] {
  const sym = ticker.trim().toUpperCase();
  const filings: PublicFiling[] = [];
  const seen = new Set<string>();
  const mPool = getPooledResearchDatabase("market.sqlite");
  if (mPool) {
    const rows = mPool.db
      .prepare("SELECT date, title, source FROM filings WHERE ticker = ? ORDER BY date DESC LIMIT ?")
      .all(sym, String(limit)) as Array<{ date: string; title: string; source: string }>;
    for (const r of rows) {
      seen.add(r.source);
      filings.push({ date: String(r.date), title: String(r.title), source: String(r.source) });
    }
  }
  const ePool = getPooledResearchDatabase("evidence.sqlite");
  if (ePool) {
    const rows = ePool.db
      .prepare("SELECT date, form, source FROM disclosures WHERE ticker = ? ORDER BY date DESC LIMIT ?")
      .all(sym, String(limit)) as Array<{ date: string; form: string; source: string }>;
    for (const r of rows) {
      if (!seen.has(r.source)) {
        seen.add(r.source);
        filings.push({ date: String(r.date), title: "Form " + r.form, source: String(r.source) });
      }
    }
  }
  return filings.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

export function getCompanyByTicker(
  ticker: string,
  opts: {
    includeProducts?: boolean;
    includeFilings?: boolean;
    includeFinancials?: boolean;
    includeProfile?: boolean;
  } = {},
): PublicCompany | null {
  const sym = ticker.trim().toUpperCase();
  const cacheKey = `${sym}:${opts.includeProducts ? 1 : 0}:${opts.includeFilings ? 1 : 0}:${opts.includeFinancials ? 1 : 0}:${opts.includeProfile ? 1 : 0}`;
  const sig = getCombinedDatabaseSignature([
    "public.sqlite",
    ...(opts.includeFilings ? ["market.sqlite", "evidence.sqlite"] : opts.includeProfile ? ["evidence.sqlite"] : []),
  ]);
  const cached = _companyMetaCache.get(cacheKey, sig);
  if (cached !== undefined) return cached;

  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) return null;
  const row = pool.db
    .prepare("SELECT ticker, name, exchange, source FROM companies WHERE ticker = ? LIMIT 1")
    .get(sym) as { ticker: string; name: string; exchange: string; source: string } | undefined;
  if (!row) {
    _companyMetaCache.set(cacheKey, null, sig);
    return null;
  }
  const company: PublicCompany = {
    id: row.ticker.toLowerCase(),
    ticker: row.ticker,
    name: row.name,
    exchange: row.exchange,
    source: row.source,
    drugs: opts.includeProducts ? getCompanyProducts(sym) : [],
    filings: opts.includeFilings ? getCompanyFilings(sym) : [],
    ...(opts.includeFinancials ? { financials: getCompanyFinancials(sym).financials ?? undefined } : {}),
  };
  if (opts.includeProfile) {
    const ePool = getPooledResearchDatabase("evidence.sqlite");
    if (ePool) {
      const p = ePool.db
        .prepare("SELECT description, industry, region FROM profiles WHERE ticker = ? LIMIT 1")
        .get(sym) as { description: string; industry: string; region: string } | undefined;
      if (p) {
        company.profile = {
          description: p.description,
          industry: p.industry,
          region: p.region,
          source: `https://www.nasdaq.com/market-activity/stocks/${company.id}/company-profile`,
        };
      }
    }
  }
  _companyMetaCache.set(cacheKey, company, sig);
  return company;
}

export function getCompanyById(
  idOrTicker: string,
  opts: {
    includeProducts?: boolean;
    includeFilings?: boolean;
    includeFinancials?: boolean;
    includeProfile?: boolean;
  } = {},
): PublicCompany | null {
  return getCompanyByTicker(idOrTicker.trim().toUpperCase(), opts);
}

export function countActiveCompanyTrials(ticker: string): number {
  const pool = getPooledResearchDatabase("trials.sqlite");
  if (!pool) return 0;
  // trials.sqlite stores ticker in lowercase
  const row = pool.db
    .prepare(
      `SELECT count(*) AS n FROM trials WHERE ticker = ? AND upper(status) IN (${ACTIVE_TRIAL_STATUSES.map(() => "?").join(",")})`,
    )
    .get(ticker.trim().toLowerCase(), ...ACTIVE_TRIAL_STATUSES) as { n?: number } | undefined;
  return Number(row?.n ?? 0);
}

export function getCompanyTrials(
  ticker: string,
  opts: { activeOnly?: boolean; limit?: number } = {},
): RegistryTrial[] {
  const pool = getPooledResearchDatabase("trials.sqlite");
  if (!pool) return [];
  const cols = pool.columnsOf("trials");
  const hasOwnership = cols.has("ownership_audit_json");
  const selectCols = [
    "nct",
    "ticker",
    "sponsor",
    "title",
    "updated",
    "status",
    "phase",
    "conditions",
    "interventions",
    "completion",
    "certainty",
    ...(hasOwnership ? ["ownership_audit_json"] : []),
  ].join(", ");

  const symLower = ticker.trim().toLowerCase();
  const where = opts.activeOnly
    ? `WHERE ticker = ? AND upper(status) IN (${ACTIVE_TRIAL_STATUSES.map(() => "?").join(",")})`
    : "WHERE ticker = ?";
  const params: string[] = opts.activeOnly
    ? [symLower, ...ACTIVE_TRIAL_STATUSES]
    : [symLower];
  const limitClause = opts.limit && opts.limit > 0 ? " LIMIT ?" : "";
  if (opts.limit && opts.limit > 0) params.push(String(Math.floor(opts.limit)));

  const rows = pool.db
    .prepare(`SELECT ${selectCols} FROM trials ${where} ORDER BY updated DESC, nct${limitClause}`)
    .all(...params) as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.nct),
    ticker: String(r.ticker),
    sponsor: String(r.sponsor),
    title: String(r.title),
    date: String(r.updated),
    status: String(r.status),
    phase: String(r.phase),
    source: "https://clinicaltrials.gov/study/" + r.nct,
    conditions: JSON.parse(String(r.conditions)),
    interventions: JSON.parse(String(r.interventions)),
    completion: r.completion as string | null,
    certainty: r.certainty as string | null,
    ...(hasOwnership && r.ownership_audit_json
      ? { ownershipAudit: JSON.parse(String(r.ownership_audit_json)) }
      : {}),
  }));
}

export function getCompanyLatestPrice(ticker: string): ClosePoint | null {
  const pool = getPooledResearchDatabase("market.sqlite");
  if (!pool) return null;
  const row = pool.db
    .prepare(
      "SELECT date, close, open, high, low, volume, source FROM daily WHERE ticker = ? ORDER BY date DESC LIMIT 1",
    )
    .get(ticker.trim().toUpperCase()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    date: String(row.date),
    close: Number(row.close),
    open: numOrNull(row.open),
    high: numOrNull(row.high),
    low: numOrNull(row.low),
    volume: numOrNull(row.volume),
    source: String(row.source),
    currency: "USD",
  };
}

export function getVerifiedRightsEntriesByTicker(ticker: string): Array<Record<string, unknown>> {
  const rightsPath = path.join(process.cwd(), "data", "verified_asset_rights.json");
  if (!existsSync(rightsPath)) return [];
  const st = statSync(rightsPath);
  const sig = `${Math.floor(st.mtimeMs)}:${st.size}`;
  let all = _rightsJsonCache.get("all", sig);
  if (!all) {
    try {
      const parsed = JSON.parse(readFileSync(rightsPath, "utf-8")) as { rights?: Array<Record<string, unknown>> };
      all = Array.isArray(parsed.rights) ? parsed.rights : [];
      _rightsJsonCache.set("all", all, sig);
    } catch {
      return [];
    }
  }
  const sym = ticker.trim().toUpperCase();
  return all.filter((r) => String(r.ticker ?? "").toUpperCase() === sym);
}

export function getCompanyOwnership(ticker: string) {
  return {
    rightsEntries: getVerifiedRightsEntriesByTicker(ticker),
    trials: getCompanyTrials(ticker),
  };
}

export function getCompanyRevenue(ticker: string) {
  return getProductRevenueIntelligence(ticker.trim().toUpperCase());
}

export function getCompanyHistoricalFacts(
  ticker: string,
  asOfIso: string | null,
  backtestMode: BacktestMode = "PUBLIC_INFORMATION_AS_OF",
) {
  return {
    entity: getEntityByTicker(ticker),
    pit: getPitFactsAsOf(ticker, asOfIso, undefined, backtestMode),
  };
}

export function getCompanyValuationInputs(ticker: string) {
  const sym = ticker.trim().toUpperCase();
  const asOf = getCatalogAsOf();
  const company = getCompanyByTicker(sym);
  if (!company) return null;
  const finBundle = getCompanyFinancials(sym);
  const productCount = countCompanyProducts(sym);
  const activeTrialCount = countActiveCompanyTrials(sym);
  const latestPrice = getCompanyLatestPrice(sym);
  return {
    asOf,
    company: { ...company, financials: finBundle.financials ?? undefined },
    finBundle,
    productCount,
    activeTrialCount,
    latestPrice,
  };
}

export function listCompaniesWithFinancials(opts: {
  ticker?: string;
  limit?: number;
  offset?: number;
} = {}): { asOf: string; rows: Array<{ company: PublicCompany; drugCount: number }> } {
  const asOf = getCatalogAsOf();
  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) return { asOf, rows: [] };
  const cols = pool.columnsOf("company_financials");
  const limit = Math.max(1, Math.min(1000, Math.floor(opts.limit ?? 100)));
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const tk = opts.ticker?.trim().toUpperCase() || "";

  const baseSelect = `
    SELECT c.ticker AS c_ticker, c.name AS c_name, c.exchange AS c_exchange, c.source AS c_source,
           COALESCE(pc.drug_count, 0) AS drug_count,
           f.*
    FROM companies c
    LEFT JOIN company_financials f ON f.ticker = c.ticker
    LEFT JOIN (SELECT ticker, count(*) AS drug_count FROM products GROUP BY ticker) pc ON pc.ticker = c.ticker
  `;
  const sql = tk
    ? `${baseSelect} WHERE c.ticker = ? ORDER BY c.ticker LIMIT ? OFFSET ?`
    : `${baseSelect} ORDER BY c.ticker LIMIT ? OFFSET ?`;
  const rawRows = (
    tk
      ? pool.db.prepare(sql).all(tk, String(limit), String(offset))
      : pool.db.prepare(sql).all(String(limit), String(offset))
  ) as Record<string, unknown>[];

  const rows = rawRows.map((r) => ({
    company: {
      id: String(r.c_ticker).toLowerCase(),
      ticker: String(r.c_ticker),
      name: String(r.c_name),
      exchange: String(r.c_exchange),
      source: String(r.c_source),
      drugs: [],
      filings: [],
      ...(r.period ? { financials: mapFinancialRow(r, cols) } : {}),
    } satisfies PublicCompany,
    drugCount: Number(r.drug_count ?? 0),
  }));
  return { asOf, rows };
}

export function searchMatchingCompaniesByPrompt(question: string, maxResults = 6): PublicCompany[] {
  const pool = getPooledResearchDatabase("public.sqlite");
  if (!pool) return [];
  const lower = question.toLowerCase();
  const words = new Set(lower.match(/[a-z0-9-]+/g) || []);
  const all = pool.db
    .prepare("SELECT ticker, name, exchange, source FROM companies ORDER BY ticker")
    .all() as Array<{ ticker: string; name: string; exchange: string; source: string }>;
  const matched: PublicCompany[] = [];
  const matchedTickers = new Set<string>();
  for (const r of all) {
    if (words.has(r.ticker.toLowerCase()) || lower.includes(r.name.toLowerCase())) {
      matchedTickers.add(r.ticker);
      const full = getCompanyByTicker(r.ticker, { includeProducts: true, includeFinancials: true, includeProfile: true });
      if (full) matched.push(full);
      if (matched.length >= maxResults) return matched;
    }
  }
  if (matched.length < maxResults) {
    const drugHits = pool.db
      .prepare("SELECT DISTINCT ticker, name FROM products WHERE length(name) > 3 AND instr(lower(?), lower(name)) > 0 LIMIT 20")
      .all(question) as Array<{ ticker: string; name: string }>;
    for (const h of drugHits) {
      if (matchedTickers.has(h.ticker)) continue;
      matchedTickers.add(h.ticker);
      const full = getCompanyByTicker(h.ticker, { includeProducts: true, includeFinancials: true, includeProfile: true });
      if (full) matched.push(full);
      if (matched.length >= maxResults) break;
    }
  }
  return matched;
}

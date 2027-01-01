import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../../../../lib/coverage";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";
import {
  classifyCompanyValuationModel,
  computeWacc,
  normalizeProvenance,
  runCorporateDcf,
  runValuationOverlapAudit,
  solveReverseDcfGrowth,
  solveReverseDcfMulti,
  type CompanyValuationClass,
} from "../../../../../lib/institutional-valuation";
import { getRegionalEconomicsByTicker } from "../../../../../lib/pit-db";

type StoredModelEntry = {
  ticker: string;
  name: string;
  cik: number;
  asOf: string;
  modelClass: CompanyValuationClass;
  valuationPath: "PATH_A_INTEGRATED_CORPORATE_DCF" | "PATH_B_SOTP";
  outcomeStatus: string;
  outcomeReasons: string[];
  omittedAssets: string[];
  defaults: {
    baseRevenueUsd: number;
    revenueGrowthRates: number[];
    cogsPctOfRev: number;
    rdPctOfRev: number;
    sgaPctOfRev: number;
    otherOpExPctOfRev?: number;
    otherOpExNote?: string;
    daPctOfRev: number;
    capexPctOfRev: number;
    nwcPctOfDeltaRev: number;
    taxRate: number;
    initialNolCarryforwardUsd: number;
    riskFreeRate: number;
    riskFreeDate: string;
    equityRiskPremium: number;
    leveredBeta: number;
    rawOlsBeta: number | null;
    betaProvenance: string;
    costOfDebtPreTax: number;
    wacc: number;
    terminalGrowthRate: number;
    terminalRoic: number;
    exitMultiple: number;
    exitMultipleSource: string;
    eligibleCashUsd: number;
    nonOperatingInvestmentsUsd: number;
    financialDebtUsd: number | null;
    debtStatus: "VERIFIED_POSITIVE" | "VERIFIED_ZERO" | "UNKNOWN" | "STALE" | "PARTIAL";
    debtDate: string | null;
    basicShares: number;
    dilutedShares: number;
    marketCloseRefUsd: number | null;
    marketCloseDate: string | null;
    historicalOcfUsd: number | null;
    historicalCapexUsd: number | null;
    historicalInterestUsd: number | null;
    sbcUsdAnnualReference: number | null;
  };
  referencePipelineMctsUsd: number | null;
  referencePipelineStatus: string | null;
  archetypeDegeneracyWarning: boolean;
  historicalYears: number[];
  productCount: number;
  activeTrialCount: number;
  regionalRightsCount: number;
};

let cachedModels: Record<string, StoredModelEntry> | null = null;
let cachedGapMap: Record<string, unknown> | null = null;
let cachedWaccMap: Record<string, unknown> | null = null;
function loadStoredModels(): Record<string, StoredModelEntry> {
  if (cachedModels) return cachedModels;
  const r7p = path.join(process.cwd(), "data", "r7_9_company_models.json");
  const r6p = path.join(process.cwd(), "data", "r6_9_company_models.json");
  const p = existsSync(r7p) ? r7p : r6p;
  if (!existsSync(p)) return {};
  try {
    const raw = JSON.parse(readFileSync(p, "utf-8"));
    cachedModels = raw?.models ?? {};
    return cachedModels!;
  } catch {
    return {};
  }
}
function loadGapMap(): Record<string, unknown> {
  if (cachedGapMap) return cachedGapMap;
  const p = path.join(process.cwd(), "reports", "strategic-upgrade-round7", "VALUATION_GAP_ATTRIBUTION.json");
  if (!existsSync(p)) return {};
  try {
    const arr = JSON.parse(readFileSync(p, "utf-8"))?.cases ?? [];
    cachedGapMap = Object.fromEntries(arr.map((x: { ticker: string }) => [x.ticker.toUpperCase(), x]));
    return cachedGapMap!;
  } catch {
    return {};
  }
}
function loadWaccMap(): Record<string, unknown> {
  if (cachedWaccMap) return cachedWaccMap;
  const p = path.join(process.cwd(), "reports", "strategic-upgrade-round7", "WACC_RECALCULATION.json");
  if (!existsSync(p)) return {};
  try {
    cachedWaccMap = JSON.parse(readFileSync(p, "utf-8"))?.cases ?? {};
    return cachedWaccMap!;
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

  const storedMap = loadStoredModels();
  const stored = storedMap[company.ticker.toUpperCase()];
  const reg = getRegionalEconomicsByTicker(company.ticker);
  const fin = company.financials;
  const activeTrials = coverage.trials.filter(
    (t) =>
      t.ticker.toUpperCase() === company.ticker.toUpperCase() &&
      ["RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING", "ENROLLING_BY_INVITATION"].includes(
        (t.status || "").toUpperCase(),
      ),
  ).length;

  const isFlagship9 = Boolean(stored);
  const d = stored?.defaults ?? {
    baseRevenueUsd: fin?.revenueUsd ?? 0,
    revenueGrowthRates: [0.03, 0.03, 0.03, 0.03, 0.03],
    cogsPctOfRev: 0.25,
    rdPctOfRev: fin?.revenueUsd && fin?.rdUsd ? Math.min(1.5, Math.max(0.02, fin.rdUsd / fin.revenueUsd)) : 0.25,
    sgaPctOfRev: 0.25,
    otherOpExPctOfRev: 0,
    otherOpExNote: "No FY other opex reconciliation cached (non-flagship dynamic baseline)",
    daPctOfRev: 0.04,
    capexPctOfRev: 0.035,
    nwcPctOfDeltaRev: 0.08,
    taxRate: 0.21,
    initialNolCarryforwardUsd: 0,
    riskFreeRate: 0.052,
    riskFreeDate: "2026-12-31",
    equityRiskPremium: 0.05,
    leveredBeta: 1.0,
    rawOlsBeta: null,
    betaProvenance: "MODEL_ASSUMPTION",
    costOfDebtPreTax: 0.06,
    wacc: 0.095,
    terminalGrowthRate: 0.02,
    terminalRoic: 0.14,
    exitMultiple: 10.0,
    exitMultipleSource: "Default sector proxy (MODEL_ASSUMPTION)",
    eligibleCashUsd: fin?.cashAvailableUsd ?? fin?.cashUsd ?? 0,
    nonOperatingInvestmentsUsd: fin?.shortTermInvUsd ?? 0,
    financialDebtUsd:
      fin?.debtCompleteness === "complete" && !fin?.debtIsStale && fin?.totalDebtUsd !== null && fin?.totalDebtUsd !== undefined
        ? fin.totalDebtUsd
        : null,
    debtStatus:
      fin?.debtCompleteness === "complete" && !fin?.debtIsStale && fin?.totalDebtUsd !== null && fin?.totalDebtUsd !== undefined
        ? fin.totalDebtUsd > 0
          ? "VERIFIED_POSITIVE"
          : "VERIFIED_ZERO"
        : "UNKNOWN",
    debtDate: fin?.debtDate ?? null,
    basicShares: fin?.actualSharesOutstanding ?? fin?.sharesOutstanding ?? 0,
    dilutedShares: fin?.dilutedWeightedShares ?? fin?.actualSharesOutstanding ?? fin?.sharesOutstanding ?? 0,
    marketCloseRefUsd: coverage.prices[company.id]?.slice(-1)[0]?.close ?? null,
    marketCloseDate: coverage.prices[company.id]?.slice(-1)[0]?.date ?? null,
    historicalOcfUsd: null,
    historicalCapexUsd: null,
    historicalInterestUsd: null,
    sbcUsdAnnualReference: null,
  };

  const classification = classifyCompanyValuationModel({
    ticker: company.ticker,
    name: company.name,
    annualRevenueUsd: d.baseRevenueUsd,
    productCount: company.drugs.length,
    activeTrialCount: activeTrials,
  });

  const mktCap =
    d.marketCloseRefUsd !== null && d.basicShares > 0
      ? d.marketCloseRefUsd * d.basicShares
      : null;

  const wacc = computeWacc({
    riskFreeRate: { value: d.riskFreeRate, provenance: normalizeProvenance("HISTORICAL_OBSERVATION"), asOf: d.riskFreeDate, source: "^TNX 10Y US Treasury Yield" },
    equityRiskPremium: { value: d.equityRiskPremium, provenance: "MODEL_ASSUMPTION", source: "Long-run US ERP" },
    leveredBeta: {
      value: d.leveredBeta,
      provenance: normalizeProvenance(d.betaProvenance),
      note: `Raw 2Y OLS beta: ${d.rawOlsBeta ?? "N/A"}`,
    },
    costOfDebtPreTax: { value: d.costOfDebtPreTax, provenance: "CALCULATED_ESTIMATE" },
    marginalTaxRate: { value: d.taxRate, provenance: "CALCULATED_ESTIMATE" },
    equityValueForWeights: { value: mktCap, provenance: mktCap ? "HISTORICAL_OBSERVATION" : "UNKNOWN" },
    debtValueForWeights: { value: d.financialDebtUsd ?? 0, provenance: d.debtStatus === "UNKNOWN" ? "UNKNOWN" : "OFFICIAL_DISCLOSURE" },
  });

  const dcfInputs = {
    ticker: company.ticker,
    cashFlowMode: "FCFF" as const,
    discountRateBasis: "WACC" as const,
    discountRate: d.wacc,
    baseRevenueUsd: d.baseRevenueUsd,
    revenueGrowthRates: d.revenueGrowthRates,
    cogsPctOfRev: d.cogsPctOfRev,
    rdPctOfRev: d.rdPctOfRev,
    sgaPctOfRev: d.sgaPctOfRev,
    otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
    daPctOfRev: d.daPctOfRev,
    capexPctOfRev: d.capexPctOfRev,
    nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
    taxRate: d.taxRate,
    initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
    terminalMode: classification.recommendedTerminalMode,
    longTermGrowthRate: d.terminalGrowthRate,
    terminalRoic: d.terminalRoic,
    reinvestmentMode: "ROIC_VALUE_DRIVER" as const,
    exitMultiple: d.exitMultiple,
    exitMultipleSource: d.exitMultipleSource,
    eligibleCashUsd: d.eligibleCashUsd,
    nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
    financialDebtUsd: d.financialDebtUsd,
    debtStatus: d.debtStatus,
    basicShares: d.basicShares,
    dilutedShares: d.dilutedShares,
    valuationPath: classification.recommendedPath,
    historicalOcfUsd: d.historicalOcfUsd,
    historicalCapexUsd: d.historicalCapexUsd,
    historicalInterestUsd: d.historicalInterestUsd,
    sbcUsdAnnualReference: d.sbcUsdAnnualReference,
    omittedOperatingAssetsNote:
      stored?.omittedAssets?.[0] ?? (isFlagship9 ? null : "Non-flagship dynamic baseline; verify 10-K historicals before relying on outputs."),
  };
  const dcfBase = runCorporateDcf(dcfInputs);
  const reverseDcfMulti = solveReverseDcfMulti(d.marketCloseRefUsd, dcfInputs);

  const overlapAudit = runValuationOverlapAudit({
    ticker: company.ticker,
    path: classification.recommendedPath,
    corporateDcfExplicitPvUsd: dcfBase.explicitCashFlowPvUsd,
    corporateDcfTerminalPvUsd: dcfBase.terminal.discountedTerminalValueUsd ?? 0,
    includesOngoingRdReinvestment: true,
    commercialPortfolioRunoffPvUsd: dcfBase.explicitCashFlowPvUsd,
    pipelineStandaloneRnpvUsd: stored?.referencePipelineMctsUsd ?? 0,
    licensingAndRegionalPvUsd: 0,
    unallocatedCorporateCostsPvUsd: 0,
    allianceRevenueAlreadyInCorporateRev: true,
    royaltiesAlreadyInCorporateRev: true,
    cashAddedOnce: true,
    debtDeductedOnce: true,
    financingProceedsIncludedInEv: false,
    newIndicationsIncludedInCommercial: true,
  });

  const reverseDcf =
    d.marketCloseRefUsd && d.baseRevenueUsd > 0 && d.debtStatus !== "UNKNOWN"
      ? solveReverseDcfGrowth(d.marketCloseRefUsd, {
          ticker: company.ticker,
          cashFlowMode: "FCFF",
          discountRateBasis: "WACC",
          discountRate: d.wacc,
          baseRevenueUsd: d.baseRevenueUsd,
          cogsPctOfRev: d.cogsPctOfRev,
          rdPctOfRev: d.rdPctOfRev,
          sgaPctOfRev: d.sgaPctOfRev,
          otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
          daPctOfRev: d.daPctOfRev,
          capexPctOfRev: d.capexPctOfRev,
          nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
          taxRate: d.taxRate,
          initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
          terminalMode: classification.recommendedTerminalMode,
          longTermGrowthRate: d.terminalGrowthRate,
          terminalRoic: d.terminalRoic,
          eligibleCashUsd: d.eligibleCashUsd,
          nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
          financialDebtUsd: d.financialDebtUsd,
          debtStatus: d.debtStatus,
          basicShares: d.basicShares,
          dilutedShares: d.dilutedShares,
          valuationPath: classification.recommendedPath,
        })
      : { impliedAnnualGrowthPct: null, converged: false, note: "Insufficient verified inputs (e.g. debt UNKNOWN or zero commercial revenue) for Reverse DCF." };

  const r7XlsxFile = path.join(
    process.cwd(),
    "reports",
    "strategic-upgrade-round7",
    "COMPANY_MODELS",
    `${company.ticker.toUpperCase()}_model.xlsx`,
  );
  const xlsxFile = existsSync(r7XlsxFile)
    ? r7XlsxFile
    : path.join(
        process.cwd(),
        "reports",
        "strategic-upgrade-round6",
        "COMPANY_MODELS",
        `${company.ticker.toUpperCase()}_model.xlsx`,
      );
  const gapMap = loadGapMap();
  const waccMap = loadWaccMap();

  res.setHeader("Cache-Control", "public, max-age=180");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "institutional_valuation_model",
      coverage.asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          modelRound: existsSync(r7XlsxFile) ? "R7" : "R6",
          isFlagship16TabWorkbook: existsSync(xlsxFile),
          excelDownloadUrl: `/api/v1/companies/${encodeURIComponent(company.ticker)}/valuation-export`,
          classification,
          defaults: d,
          wacc,
          waccPeerAudit: waccMap[company.ticker.toUpperCase()] ?? null,
          dcfBase,
          overlapAudit,
          reverseDcf,
          reverseDcfMulti,
          gapAttribution: gapMap[company.ticker.toUpperCase()] ?? null,
          archetypeDegeneracyWarning: stored?.archetypeDegeneracyWarning ?? false,
          referencePipelineMctsUsd: stored?.referencePipelineMctsUsd ?? null,
          referencePipelineStatus: stored?.referencePipelineStatus ?? null,
          regionalRightsCount: reg.rights.length,
        },
      ],
      { id: company.ticker, asOf: coverage.asOf },
    ),
  );
}

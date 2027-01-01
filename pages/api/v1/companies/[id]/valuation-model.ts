import type { NextApiRequest, NextApiResponse } from "next";
import { getCompanyValuationInputs } from "../../../../../lib/company-repository";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";
import { SHARED_VALUATION_DEFAULTS } from "../../../../../lib/financial-domain";
import {
  resolveCashField,
  resolveDebtField,
  resolveShortTermInvestmentsField,
  resolveSharesField,
} from "../../../../../lib/financial-status";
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
import { loadJsonArtifact, loadProductionManifest } from "../../../../../lib/production-artifacts";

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
    reinvestmentMode?: "ROIC_VALUE_DRIVER" | "DIRECT_FCFF_GROWTH";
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

type FlagshipModelsSnapshot = { models: Record<string, StoredModelEntry> };
type MapByTickerSnapshot = { byTicker: Record<string, unknown> };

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
  const bundle = getCompanyValuationInputs(key);
  if (!bundle) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }

  const { asOf, company, productCount, activeTrialCount, latestPrice } = bundle;
  const tk = company.ticker.toUpperCase();

  const modelsArt = loadJsonArtifact<FlagshipModelsSnapshot>("flagshipModels");
  const gapArt = loadJsonArtifact<MapByTickerSnapshot>("valuationGaps");
  const waccArt = loadJsonArtifact<MapByTickerSnapshot>("waccPeerAudit");
  const manifest = loadProductionManifest();
  const hasExcel = Boolean(manifest.data?.artifacts?.[`excelModel:${tk}`]);

  const stored = modelsArt.status === "READY" ? modelsArt.data?.models?.[tk] : undefined;
  const reg = getRegionalEconomicsByTicker(tk);
  const fin = company.financials;
  const isFlagship9 = Boolean(stored);

  const debtField = resolveDebtField(fin, asOf);
  const cashField = resolveCashField(fin, asOf);
  const stiField = resolveShortTermInvestmentsField(fin, asOf);
  const sharesField = resolveSharesField(fin);

  const mappedDebtStatus: "VERIFIED_POSITIVE" | "VERIFIED_ZERO" | "UNKNOWN" | "STALE" | "PARTIAL" =
    debtField.status === "VERIFIED_POSITIVE" ||
    debtField.status === "VERIFIED_ZERO" ||
    debtField.status === "STALE" ||
    debtField.status === "PARTIAL"
      ? debtField.status
      : "UNKNOWN";

  const d = stored?.defaults ?? {
    baseRevenueUsd: fin?.revenueUsd ?? 0,
    revenueGrowthRates: [0.03, 0.03, 0.03, 0.03, 0.03],
    cogsPctOfRev: SHARED_VALUATION_DEFAULTS.defaultCogsPct,
    rdPctOfRev:
      fin?.revenueUsd && fin?.rdUsd
        ? Math.min(1.5, Math.max(0.02, fin.rdUsd / fin.revenueUsd))
        : SHARED_VALUATION_DEFAULTS.defaultRdPct,
    sgaPctOfRev: SHARED_VALUATION_DEFAULTS.defaultSgaPct,
    otherOpExPctOfRev: 0,
    otherOpExNote: "No FY other opex reconciliation cached (non-flagship dynamic baseline)",
    daPctOfRev: SHARED_VALUATION_DEFAULTS.defaultDaPct,
    capexPctOfRev: SHARED_VALUATION_DEFAULTS.defaultCapexPct,
    nwcPctOfDeltaRev: SHARED_VALUATION_DEFAULTS.defaultNwcPctOfDeltaRev,
    taxRate: SHARED_VALUATION_DEFAULTS.statutoryCorporateTaxRate,
    initialNolCarryforwardUsd: 0,
    riskFreeRate: SHARED_VALUATION_DEFAULTS.riskFreeRateFallback,
    riskFreeDate: SHARED_VALUATION_DEFAULTS.riskFreeDateFallback,
    equityRiskPremium: SHARED_VALUATION_DEFAULTS.equityRiskPremium,
    leveredBeta: 1.0,
    rawOlsBeta: null,
    betaProvenance: "MODEL_ASSUMPTION",
    costOfDebtPreTax: 0.06,
    wacc: SHARED_VALUATION_DEFAULTS.defaultWaccFallback,
    terminalGrowthRate: SHARED_VALUATION_DEFAULTS.terminalGrowthFallback,
    terminalRoic: SHARED_VALUATION_DEFAULTS.terminalRoicFallback,
    reinvestmentMode: "ROIC_VALUE_DRIVER" as const,
    exitMultiple: SHARED_VALUATION_DEFAULTS.exitMultipleFallback,
    exitMultipleSource: "Default sector proxy (MODEL_ASSUMPTION)",
    eligibleCashUsd: cashField.eligibleForValuation && cashField.valuationValue !== null ? cashField.valuationValue : 0,
    nonOperatingInvestmentsUsd: stiField.eligibleForValuation && stiField.valuationValue !== null ? stiField.valuationValue : 0,
    financialDebtUsd: debtField.eligibleForValuation ? debtField.valuationValue : null,
    debtStatus: mappedDebtStatus,
    debtDate: debtField.asOfDate,
    basicShares: sharesField.actualCommon.valuationValue ?? sharesField.legacyFallback.valuationValue ?? 0,
    dilutedShares:
      sharesField.dilutedWeightedAvg.valuationValue ??
      sharesField.actualCommon.valuationValue ??
      sharesField.legacyFallback.valuationValue ??
      0,
    marketCloseRefUsd: latestPrice?.close ?? null,
    marketCloseDate: latestPrice?.date ?? null,
    historicalOcfUsd: null,
    historicalCapexUsd: null,
    historicalInterestUsd: null,
    sbcUsdAnnualReference: null,
  };

  const classification = classifyCompanyValuationModel({
    ticker: tk,
    name: company.name,
    annualRevenueUsd: d.baseRevenueUsd,
    productCount,
    activeTrialCount,
  });

  const mktCap =
    d.marketCloseRefUsd !== null && d.basicShares > 0
      ? d.marketCloseRefUsd * d.basicShares
      : null;

  const debtWeightEligible =
    d.debtStatus === "VERIFIED_POSITIVE" || d.debtStatus === "VERIFIED_ZERO";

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
    debtValueForWeights: {
      value: debtWeightEligible ? d.financialDebtUsd : null,
      provenance: debtWeightEligible ? "OFFICIAL_DISCLOSURE" : "UNKNOWN",
    },
  });

  const dcfInputs = {
    ticker: tk,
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
    reinvestmentMode: d.reinvestmentMode ?? ("ROIC_VALUE_DRIVER" as const),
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
      stored?.omittedAssets?.[0] ??
      (isFlagship9 ? null : "Non-flagship dynamic baseline; verify 10-K historicals before relying on outputs."),
  };
  const dcfBase = runCorporateDcf(dcfInputs);
  const reverseDcfMulti = solveReverseDcfMulti(d.marketCloseRefUsd, dcfInputs);

  const overlapAudit = runValuationOverlapAudit({
    ticker: tk,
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
    d.marketCloseRefUsd && d.baseRevenueUsd > 0 && debtWeightEligible
      ? solveReverseDcfGrowth(d.marketCloseRefUsd, {
          ticker: tk,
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
      : {
          impliedAnnualGrowthPct: null,
          converged: false,
          note: "Insufficient verified inputs (e.g. debt UNKNOWN/STALE/PARTIAL or zero commercial revenue) for Reverse DCF.",
        };

  res.setHeader("Cache-Control", "public, max-age=180");
  res.setHeader("X-API-Version", "1.0");
  if (manifest.dataVersion) res.setHeader("X-Data-Version", manifest.dataVersion);
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "institutional_valuation_model",
      asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          modelVersion: manifest.manifestVersion ?? "UNAVAILABLE",
          dataVersion: manifest.dataVersion ?? "UNAVAILABLE",
          artifactStatus: modelsArt.status,
          artifactError: modelsArt.error,
          isFlagship16TabWorkbook: hasExcel,
          excelDownloadUrl: `/api/v1/companies/${encodeURIComponent(company.ticker)}/valuation-export`,
          classification,
          defaults: d,
          financialFieldStatuses: {
            cash: cashField,
            shortTermInvestments: stiField,
            debt: debtField,
            shares: sharesField,
          },
          wacc,
          waccPeerAudit: waccArt.status === "READY" ? (waccArt.data?.byTicker?.[tk] ?? null) : null,
          dcfBase,
          overlapAudit,
          reverseDcf,
          reverseDcfMulti,
          gapAttribution: gapArt.status === "READY" ? (gapArt.data?.byTicker?.[tk] ?? null) : null,
          archetypeDegeneracyWarning: stored?.archetypeDegeneracyWarning ?? false,
          referencePipelineMctsUsd: stored?.referencePipelineMctsUsd ?? null,
          referencePipelineStatus: stored?.referencePipelineStatus ?? null,
          regionalRightsCount: reg.rights.length,
        },
      ],
      { id: company.ticker, asOf },
    ),
  );
}

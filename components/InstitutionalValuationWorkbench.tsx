"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";
import { formatCompactUsd, formatPct, formatPerShare } from "../lib/formatters";
import {
  classifyCompanyValuationModel,
  runCorporateDcf,
  runProductPatentAdjustedDcf,
  runValuationOverlapAudit,
  solveReverseDcfGrowth,
  type CashFlowMode,
  type CompanyValuationClass,
  type ErosionCurvePreset,
  type TerminalValueMode,
} from "../lib/institutional-valuation";
import {
  createInitialGrowthState,
  deriveScenarioGrowthRates,
  resetGrowthState,
  resolveEffectiveGrowthRates,
  type GrowthEditorState,
} from "../lib/workbench-growth";
import { DataStateBanner } from "./DataStateBanner";
import { useApiResource } from "./useApiResource";
import { WorkbenchControls } from "./valuation/WorkbenchControls";
import { WorkbenchDcfTab } from "./valuation/WorkbenchDcfTab";
import { WorkbenchSensitivityTab } from "./valuation/WorkbenchSensitivityTab";
import { WorkbenchReverseDcfTab } from "./valuation/WorkbenchReverseDcfTab";

const ProductRevenuePanel = dynamic(
  () => import("./ProductRevenuePanel").then((m) => m.ProductRevenuePanel),
  { ssr: false, loading: () => <p className="muted" role="status">Loading product revenue intelligence…</p> },
);
const RegionalEconomicsPanel = dynamic(
  () => import("./RegionalEconomicsPanel").then((m) => m.RegionalEconomicsPanel),
  { ssr: false, loading: () => <p className="muted" role="status">Loading regional economics…</p> },
);

type WorkbenchTab =
  | "overview"
  | "revenues"
  | "dcf"
  | "product"
  | "pipeline"
  | "sotp"
  | "capital"
  | "regional"
  | "sensitivity"
  | "reverse"
  | "sources";

type ApiModelPayload = {
  ticker: string;
  modelVersion?: string;
  dataVersion?: string;
  artifactStatus?: string;
  isFlagship16TabWorkbook: boolean;
  excelDownloadUrl: string;
  classification: {
    autoClass: CompanyValuationClass;
    activeClass: CompanyValuationClass;
    recommendedPath: "PATH_A_INTEGRATED_CORPORATE_DCF" | "PATH_B_SOTP";
    recommendedTerminalMode: TerminalValueMode;
    rationale: string;
    eligibleClasses: CompanyValuationClass[];
  };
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
  archetypeDegeneracyWarning: boolean;
  referencePipelineMctsUsd: number | null;
  referencePipelineStatus: string | null;
  reverseDcfMulti?: {
    targetMarketPriceUsd: number | null;
    impliedRevenueGrowthPct: number | null;
    impliedOperatingMarginPct: number | null;
    impliedTerminalGrowthPct: number | null;
    impliedYear5FcfUsd: number | null;
    impliedCommercialPerformanceNote: string;
  };
  gapAttribution?: {
    rawGapPctVsModel: number | null;
    keyDrivers: string[];
    missingAssets: string[];
    structuralUncertainty: string[];
    disclaimer: string;
  } | null;
  dcfBase?: {
    outcomeStatus?: string;
    omittedAssets?: string[];
  };
};

const SUB_TABS: Array<[WorkbenchTab, string]> = [
  ["overview", "Overview"],
  ["revenues", "Product Revenues & Cliff"],
  ["dcf", "Corporate DCF"],
  ["product", "Product DCF"],
  ["pipeline", "Pipeline rNPV"],
  ["sotp", "Sum-of-the-Parts"],
  ["capital", "Capital Structure"],
  ["regional", "Regional Economics"],
  ["sensitivity", "Scenarios & Sensitivity"],
  ["reverse", "Reverse DCF & Gap"],
  ["sources", "Equity Bridge & Sources"],
];

const STATUS_STYLE: Record<string, string> = {
  COMPLETE_SCENARIO: "badge-up",
  PARTIAL_VALUATION: "badge-accent",
  MISSING_OPERATING_ASSETS: "badge-down",
  FINANCING_DEFICIT: "badge-down",
  DISTRESS_SCENARIO: "badge-down",
  INSUFFICIENT_EVIDENCE: "badge-neutral",
};

export function InstitutionalValuationWorkbench({
  company,
  trials,
  asOf,
  marketPrice,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  marketPrice?: number | null;
}) {
  const apiUrl = `/api/v1/companies/${encodeURIComponent(company.ticker)}/valuation-model`;
  const req = useApiResource<{ data?: ApiModelPayload[] }>(apiUrl, { timeoutMs: 12_000, maxRetries: 1 });
  const payload =
    req.status === "SUCCESS" && req.data?.data?.[0]?.ticker?.toUpperCase() === company.ticker.toUpperCase()
      ? req.data.data[0]
      : null;

  const [tab, setTab] = useState<WorkbenchTab>("overview");
  const [modelClass, setModelClass] = useState<CompanyValuationClass>("DIVERSIFIED_LARGE_PHARMA");
  const [cfMode, setCfMode] = useState<CashFlowMode>("FCFF");
  const [termMode, setTermMode] = useState<TerminalValueMode>("GORDON_GROWTH");
  const [growthState, setGrowthState] = useState<GrowthEditorState>(() => createInitialGrowthState([0.03, 0.03, 0.03, 0.03, 0.03]));
  const [marginDeltaPct, setMarginDeltaPct] = useState(0);
  const [waccOverridePct, setWaccOverridePct] = useState<number | null>(null);
  const [termGPct, setTermGPct] = useState(2.0);
  const [exitMult, setExitMult] = useState(11.0);
  const [erosionPreset, setErosionPreset] = useState<ErosionCurvePreset>("BASE_EROSION");
  const [royaltyPct, setRoyaltyPct] = useState(0);
  const [raiseM, setRaiseM] = useState(0);
  const [posMultiplier, setPosMultiplier] = useState(1.0);

  useEffect(() => {
    if (!payload) return;
    const d = payload.defaults;
    setModelClass(payload.classification.activeClass);
    setTermMode(payload.classification.recommendedTerminalMode);
    setGrowthState(createInitialGrowthState(d.revenueGrowthRates));
    setMarginDeltaPct(0);
    setWaccOverridePct(null);
    setTermGPct(Number((d.terminalGrowthRate * 100).toFixed(2)));
    setExitMult(d.exitMultiple);
    setRaiseM(0);
    setRoyaltyPct(0);
    setPosMultiplier(1.0);
    setCfMode("FCFF");
  }, [payload]);

  const resetAssumptions = () => {
    if (!payload) return;
    const d = payload.defaults;
    setModelClass(payload.classification.activeClass);
    setTermMode(payload.classification.recommendedTerminalMode);
    setGrowthState(resetGrowthState(d.revenueGrowthRates));
    setMarginDeltaPct(0);
    setWaccOverridePct(null);
    setTermGPct(Number((d.terminalGrowthRate * 100).toFixed(2)));
    setExitMult(d.exitMultiple);
    setRaiseM(0);
    setRoyaltyPct(0);
    setPosMultiplier(1.0);
    setCfMode("FCFF");
  };

  const d = payload?.defaults;
  const activeClassInfo = useMemo(() => {
    if (!d) return null;
    return classifyCompanyValuationModel({
      ticker: company.ticker,
      name: company.name,
      annualRevenueUsd: d.baseRevenueUsd,
      productCount: company.drugs.length,
      activeTrialCount: trials.length,
      userSelectedClass: modelClass,
    });
  }, [d, company.ticker, company.name, company.drugs.length, trials.length, modelClass]);

  const effectiveGrowthRates = useMemo(
    () => resolveEffectiveGrowthRates(growthState),
    [growthState],
  );
  const effectiveWacc = d ? (waccOverridePct !== null ? waccOverridePct / 100 : d.wacc) : 0.09;
  const waccDisplayPct = d ? (waccOverridePct !== null ? waccOverridePct : Number((d.wacc * 100).toFixed(4))) : 8.0;
  const liveKe = d ? d.riskFreeRate + d.leveredBeta * d.equityRiskPremium : 0.09;
  const discountRate = cfMode === "FCFF" ? effectiveWacc : liveKe;
  const activeReinvMode = d?.reinvestmentMode ?? (cfMode === "FCFF" ? "ROIC_VALUE_DRIVER" : "DIRECT_FCFF_GROWTH");

  const dcfBase = useMemo(() => {
    if (!d || !activeClassInfo) return null;
    const sgaAdj = Math.max(0.01, d.sgaPctOfRev - marginDeltaPct / 100);
    return runCorporateDcf({
      ticker: company.ticker,
      cashFlowMode: cfMode,
      discountRateBasis: cfMode === "FCFF" ? "WACC" : "COST_OF_EQUITY",
      discountRate,
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: effectiveGrowthRates,
      cogsPctOfRev: d.cogsPctOfRev,
      rdPctOfRev: d.rdPctOfRev,
      sgaPctOfRev: sgaAdj,
      otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
      daPctOfRev: d.daPctOfRev,
      capexPctOfRev: d.capexPctOfRev,
      nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
      taxRate: d.taxRate,
      initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
      interestExpenseAfterTaxUsdPerYear: cfMode === "FCFE" ? (d.historicalInterestUsd ?? 0) * (1 - d.taxRate) : 0,
      netBorrowingUsdPerYear: 0,
      terminalMode: termMode,
      longTermGrowthRate: termGPct / 100,
      terminalRoic: d.terminalRoic,
      reinvestmentMode: activeReinvMode,
      exitMultiple: exitMult,
      exitMultipleSource: d.exitMultipleSource,
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: activeClassInfo.recommendedPath,
      incrementalPipelineRnpvUsd:
        activeClassInfo.recommendedPath === "PATH_B_SOTP"
          ? (payload?.referencePipelineMctsUsd ?? 0) * posMultiplier
          : 0,
      plannedEquityRaiseUsd: raiseM * 1e6,
      omittedOperatingAssetsNote: payload?.dcfBase?.omittedAssets?.[0] ?? null,
      historicalOcfUsd: d.historicalOcfUsd,
      historicalCapexUsd: d.historicalCapexUsd,
      historicalInterestUsd: d.historicalInterestUsd,
      sbcUsdAnnualReference: d.sbcUsdAnnualReference,
    });
  }, [d, activeClassInfo, company.ticker, cfMode, discountRate, effectiveGrowthRates, marginDeltaPct, termMode, termGPct, activeReinvMode, exitMult, payload?.referencePipelineMctsUsd, payload?.dcfBase?.omittedAssets, posMultiplier, raiseM]);

  const dcfBear = useMemo(() => {
    if (!d || !activeClassInfo) return null;
    return runCorporateDcf({
      ticker: company.ticker,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: Math.max(0.03, effectiveWacc + 0.015),
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: deriveScenarioGrowthRates(effectiveGrowthRates, -0.025),
      cogsPctOfRev: d.cogsPctOfRev + 0.02,
      rdPctOfRev: d.rdPctOfRev,
      sgaPctOfRev: Math.max(0.01, d.sgaPctOfRev - marginDeltaPct / 100 + 0.01),
      otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
      daPctOfRev: d.daPctOfRev,
      capexPctOfRev: d.capexPctOfRev,
      nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
      taxRate: d.taxRate,
      initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
      terminalMode: termMode,
      longTermGrowthRate: Math.max(0, (termGPct - 1.0) / 100),
      terminalRoic: d.terminalRoic,
      reinvestmentMode: activeReinvMode,
      exitMultiple: Math.max(4, exitMult - 2),
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: activeClassInfo.recommendedPath,
    });
  }, [d, activeClassInfo, company.ticker, effectiveWacc, effectiveGrowthRates, marginDeltaPct, termMode, termGPct, activeReinvMode, exitMult]);

  const dcfBull = useMemo(() => {
    if (!d || !activeClassInfo) return null;
    return runCorporateDcf({
      ticker: company.ticker,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: Math.max(0.035, effectiveWacc - 0.01),
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: deriveScenarioGrowthRates(effectiveGrowthRates, 0.025),
      cogsPctOfRev: Math.max(0.01, d.cogsPctOfRev - 0.02),
      rdPctOfRev: d.rdPctOfRev,
      sgaPctOfRev: Math.max(0.01, d.sgaPctOfRev - marginDeltaPct / 100 - 0.01),
      otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
      daPctOfRev: d.daPctOfRev,
      capexPctOfRev: d.capexPctOfRev,
      nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
      taxRate: d.taxRate,
      initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
      terminalMode: termMode,
      longTermGrowthRate: Math.min(Math.max(0.02, effectiveWacc - 0.015), (termGPct + 0.5) / 100),
      terminalRoic: d.terminalRoic,
      reinvestmentMode: activeReinvMode,
      exitMultiple: exitMult + 2,
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: activeClassInfo.recommendedPath,
    });
  }, [d, activeClassInfo, company.ticker, effectiveWacc, effectiveGrowthRates, marginDeltaPct, termMode, termGPct, activeReinvMode, exitMult]);

  const sampleProduct = company.drugs[0];
  const productDcf = useMemo(() => {
    if (!d) return null;
    const expYr = sampleProduct?.protectionExpiry ? Number(sampleProduct.protectionExpiry.slice(0, 4)) : 2030;
    const meanG = effectiveGrowthRates.reduce((a, b) => a + b, 0) / Math.max(1, effectiveGrowthRates.length);
    return runProductPatentAdjustedDcf({
      drugName: sampleProduct?.name || `${company.ticker} Consolidated Commercial Proxy`,
      isBiologic: (sampleProduct?.applType || "").toUpperCase() === "BLA",
      historicalAnnualSalesUsd: null,
      historicalGrowthRate: meanG,
      patentExpiryYear: Number.isFinite(expYr) ? expYr : null,
      regulatoryExclusivityYear: null,
      expectedCompetitiveEntryYear: null,
      baseYear: 2026,
      horizonYears: 8,
      erosionPreset,
      preCliffGrowthRate: meanG,
      operatingMarginPct: Math.max(0.05, 1 - d.cogsPctOfRev - d.rdPctOfRev - d.sgaPctOfRev),
      taxRate: d.taxRate,
      royaltyObligationPct: royaltyPct / 100,
      discountRate: Math.max(0.03, effectiveWacc),
    });
  }, [d, sampleProduct, company.ticker, effectiveGrowthRates, erosionPreset, royaltyPct, effectiveWacc]);

  const overlapAudit = useMemo(() => {
    if (!dcfBase || !activeClassInfo) return null;
    return runValuationOverlapAudit({
      ticker: company.ticker,
      path: activeClassInfo.recommendedPath,
      corporateDcfExplicitPvUsd: dcfBase.explicitCashFlowPvUsd,
      corporateDcfTerminalPvUsd: dcfBase.terminal.discountedTerminalValueUsd ?? 0,
      includesOngoingRdReinvestment: true,
      commercialPortfolioRunoffPvUsd: dcfBase.explicitCashFlowPvUsd,
      pipelineStandaloneRnpvUsd: (payload?.referencePipelineMctsUsd ?? 0) * posMultiplier,
      licensingAndRegionalPvUsd: 0,
      unallocatedCorporateCostsPvUsd: 0,
      allianceRevenueAlreadyInCorporateRev: true,
      royaltiesAlreadyInCorporateRev: true,
      cashAddedOnce: true,
      debtDeductedOnce: true,
      financingProceedsIncludedInEv: false,
      newIndicationsIncludedInCommercial: true,
    });
  }, [dcfBase, activeClassInfo, company.ticker, payload?.referencePipelineMctsUsd, posMultiplier]);

  const revDcf = useMemo(() => {
    const px = marketPrice ?? d?.marketCloseRefUsd;
    if (!d || !activeClassInfo || !px || d.baseRevenueUsd <= 0 || d.debtStatus === "UNKNOWN" || d.debtStatus === "STALE" || d.debtStatus === "PARTIAL") return null;
    return solveReverseDcfGrowth(px, {
      ticker: company.ticker,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: Math.max(0.03, effectiveWacc),
      baseRevenueUsd: d.baseRevenueUsd,
      cogsPctOfRev: d.cogsPctOfRev,
      rdPctOfRev: d.rdPctOfRev,
      sgaPctOfRev: Math.max(0.01, d.sgaPctOfRev - marginDeltaPct / 100),
      otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
      daPctOfRev: d.daPctOfRev,
      capexPctOfRev: d.capexPctOfRev,
      nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
      taxRate: d.taxRate,
      initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
      terminalMode: termMode,
      longTermGrowthRate: termGPct / 100,
      terminalRoic: d.terminalRoic,
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: activeClassInfo.recommendedPath,
    });
  }, [d, activeClassInfo, company.ticker, marketPrice, effectiveWacc, marginDeltaPct, termMode, termGPct]);

  if (req.status === "ERROR" || req.status === "EMPTY" || req.status === "LOADING" || req.status === "IDLE") {
    return (
      <DataStateBanner
        status={req.status}
        label={`institutional valuation model for ${company.ticker}`}
        error={req.error}
        lastUpdatedAt={req.lastUpdatedAt}
        sourceFreshness={req.sourceFreshness}
        onRetry={req.retry}
      />
    );
  }
  if (!payload || !d || !dcfBase || !activeClassInfo) {
    return (
      <DataStateBanner
        status="LOADING"
        label={`institutional valuation model for ${company.ticker}`}
      />
    );
  }

  const pxRef = marketPrice ?? d.marketCloseRefUsd;
  const issuePx = pxRef && pxRef > 0 ? pxRef * 0.9 : 10;
  const newShares = raiseM > 0 ? (raiseM * 1e6) / issuePx : 0;
  const postDilShares = d.dilutedShares + newShares;
  const debtIneligible = d.debtStatus === "UNKNOWN" || d.debtStatus === "STALE" || d.debtStatus === "PARTIAL";

  return (
    <section
      className="panel"
      style={{ display: "grid", gap: "16px", padding: "18px 20px" }}
      data-testid="institutional-valuation-workbench"
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "18px", fontFamily: "var(--font-serif, Newsreader, Georgia, serif)" }}>
              Institutional Valuation Workbench
            </h2>
            <span className={`badge ${STATUS_STYLE[dcfBase.outcomeStatus] || "badge-neutral"}`}>
              {dcfBase.outcomeStatus.replace(/_/g, " ")}
            </span>
            {payload.archetypeDegeneracyWarning && (
              <span className="badge badge-down">Pipeline MCTS: REVIEW REQUIRED</span>
            )}
          </div>
          <p className="muted" style={{ fontSize: "12px", margin: "4px 0 0" }}>
            {activeClassInfo.activeClass.replace(/_/g, " ")} · {activeClassInfo.recommendedPath.replace(/_/g, " ")} · Model {payload.modelVersion ?? "baseline"} · Scenario analysis only
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={resetAssumptions}
            data-testid="workbench-reset"
            style={{ padding: "6px 12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)", fontSize: "12.5px", cursor: "pointer" }}
          >
            Reset Assumptions
          </button>
          <a
            href={payload.excelDownloadUrl}
            download
            style={{ padding: "6px 12px", borderRadius: "8px", border: "1px solid var(--accent, #245B45)", background: "var(--accent, #245B45)", color: "#fff", fontSize: "12.5px", textDecoration: "none", fontWeight: 500 }}
          >
            Export Excel (.xlsx){payload.isFlagship16TabWorkbook ? " · 16 Tabs" : ""}
          </a>
        </div>
      </div>

      <WorkbenchControls
        modelClass={modelClass}
        eligibleClasses={payload.classification.eligibleClasses}
        onModelClassChange={setModelClass}
        cfMode={cfMode}
        onCfModeChange={setCfMode}
        termMode={termMode}
        onTermModeChange={setTermMode}
        growthState={growthState}
        onGrowthStateChange={setGrowthState}
        effectiveRates={effectiveGrowthRates}
        marginDeltaPct={marginDeltaPct}
        onMarginDeltaPctChange={setMarginDeltaPct}
        waccInputPct={waccDisplayPct}
        waccOverridden={waccOverridePct !== null}
        onWaccChange={(v) => setWaccOverridePct(v)}
        termGPct={termGPct}
        onTermGPctChange={setTermGPct}
        raiseM={raiseM}
        onRaiseMChange={setRaiseM}
      />

      {termMode === "GORDON_GROWTH" && discountRate <= termGPct / 100 && (
        <div role="alert" style={{ padding: "10px 12px", borderRadius: "8px", border: "1px solid #dc2626", background: "#fef2f2", color: "#991b1b", fontSize: "12.5px" }}>
          <strong>Invalid Terminal Input:</strong> Discount rate ({formatPct(discountRate, 2)}) must be strictly greater than terminal growth ({termGPct.toFixed(2)}%). Gordon Growth EV is suppressed.
        </div>
      )}

      {/* Key Metrics Summary Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", padding: "12px 0", fontVariantNumeric: "tabular-nums" }}>
        <div><span className="muted" style={{ fontSize: "11px" }}>Explicit 5Y PV</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{formatCompactUsd(dcfBase.explicitCashFlowPvUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Terminal PV ({dcfBase.tvShareOfEvPct !== null ? `${dcfBase.tvShareOfEvPct.toFixed(0)}% EV` : "—"})</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{formatCompactUsd(dcfBase.terminal.discountedTerminalValueUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Operating EV</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{formatCompactUsd(dcfBase.enterpriseValueUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Net Debt</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{debtIneligible ? d.debtStatus : formatCompactUsd((d.financialDebtUsd ?? 0) - d.eligibleCashUsd - d.nonOperatingInvestmentsUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Raw Equity / Floor</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{formatCompactUsd(dcfBase.rawResidualEquityUsd)}</div><small className="muted">Floor: {formatCompactUsd(dcfBase.limitedLiabilityEquityFloorUsd)}</small></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Diluted $/sh (Ref {formatPerShare(pxRef)})</span><div style={{ fontSize: "16px", fontWeight: 600 }} data-testid="workbench-base-per-share">{formatPerShare(dcfBase.dilutedPerShareRawUsd)}</div><small className="muted">Scenario only</small></div>
      </div>

      {/* Sub-Tabs */}
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", borderBottom: "1px solid var(--line)", paddingBottom: "8px" }}>
        {SUB_TABS.map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            style={{
              padding: "5px 10px",
              borderRadius: "999px",
              border: tab === k ? "1px solid var(--accent, #245B45)" : "1px solid transparent",
              background: tab === k ? "rgba(120,156,137,0.16)" : "transparent",
              fontSize: "12px",
              fontWeight: tab === k ? 600 : 400,
              cursor: "pointer",
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div style={{ display: "grid", gap: "10px", fontSize: "13px" }}>
          <p style={{ margin: 0 }}>{activeClassInfo.rationale}</p>
          {dcfBase.outcomeReasons.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: "18px" }} className="muted">
              {dcfBase.outcomeReasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          )}
          {dcfBase.warnings.length > 0 && (
            <div style={{ fontSize: "12px", color: "#92400e", background: "#fffbeb", padding: "8px 10px", borderRadius: "6px", border: "1px solid #fde68a" }}>
              {dcfBase.warnings.join(" · ")}
            </div>
          )}
        </div>
      )}
      {tab === "revenues" && <ProductRevenuePanel ticker={company.ticker} />}
      {tab === "dcf" && <WorkbenchDcfTab dcfBase={dcfBase} cfMode={cfMode} />}
      {tab === "product" && (
        <div style={{ display: "grid", gap: "10px", fontSize: "12.5px" }}>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "end" }}>
            <label style={{ display: "grid", gap: "3px" }}>
              Erosion Curve
              <select value={erosionPreset} onChange={(e) => setErosionPreset(e.target.value as ErosionCurvePreset)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }}>
                <option value="BASE_EROSION">Base Erosion</option>
                <option value="ACCELERATED_EROSION">Accelerated Erosion</option>
                <option value="DELAYED_COMPETITION">Delayed Competition</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: "3px" }}>
              Royalty Obligation (%)
              <input type="number" step="0.5" min="0" max="40" value={royaltyPct} onChange={(e) => setRoyaltyPct(Math.max(0, Number(e.target.value) || 0))} style={{ width: "86px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }} />
            </label>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {productDcf?.disclosure} · Patent expiry ≠ instant $0 revenue. Product-level revenues are preserved as <strong>UNKNOWN</strong> until disaggregated SEC product sales are verified.
          </p>
        </div>
      )}
      {tab === "pipeline" && (
        <div style={{ display: "grid", gap: "10px", fontSize: "12.5px" }}>
          <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              Clinical PoS Multiplier:
              <input type="number" step="0.1" min="0.2" max="2.0" value={posMultiplier} onChange={(e) => setPosMultiplier(Math.max(0.2, Math.min(2.0, Number(e.target.value) || 1)))} style={{ width: "70px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px" }} />
            </label>
            <span>Ref MCTS Status: <strong>{payload.referencePipelineStatus || "missing"}</strong></span>
            <span>Ref MCTS Mean: <strong>{formatCompactUsd(payload.referencePipelineMctsUsd)}</strong></span>
          </div>
          {payload.archetypeDegeneracyWarning && (
            <div style={{ padding: "8px 10px", borderRadius: "6px", border: "1px solid #dc2626", background: "#fef2f2", color: "#991b1b" }}>
              <strong>REVIEW_REQUIRED:</strong> Generic Oncology archetype degeneracy detected. Excluded from Path A Corporate EV.
            </div>
          )}
          <p className="muted" style={{ margin: 0 }}>
            Path A Integrated Corporate DCF sets standalone pipeline add-on to <strong>$0</strong> (ongoing R&amp;D + Terminal Value already funds replacement).
          </p>
        </div>
      )}
      {tab === "sotp" && overlapAudit && (
        <div style={{ display: "grid", gap: "10px" }}>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Waterfall Line ({overlapAudit.path.replace(/_/g, " ")})</th><th className="num">Amount</th><th>Included?</th><th>Note</th></tr></thead>
              <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                {overlapAudit.waterfall.map((w) => (
                  <tr key={w.label}><td>{w.label}</td><td className="num">{formatCompactUsd(w.amountUsd)}</td><td>{w.included ? "Yes" : "Excluded"}</td><td className="muted" style={{ fontSize: "11.5px" }}>{w.note}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Double-Count Vector Check</th><th>Status</th><th>Detail</th></tr></thead>
              <tbody>
                {overlapAudit.checks.map((c) => (
                  <tr key={c.vector}><td>{c.vector}</td><td><span className={`badge ${c.status === "PASS" ? "badge-up" : "badge-down"}`}>{c.status}</span></td><td className="muted" style={{ fontSize: "11.5px" }}>{c.detail}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {tab === "capital" && (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Capital &amp; WACC Component</th><th className="num">Value</th><th>Provenance</th></tr></thead>
            <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
              <tr><td>Risk-Free Rate (10Y UST, {d.riskFreeDate})</td><td className="num">{formatPct(d.riskFreeRate, 2)}</td><td><span className="badge badge-up">Observed Market Input</span></td></tr>
              <tr><td>Equity Risk Premium</td><td className="num">{formatPct(d.equityRiskPremium, 2)}</td><td><span className="badge badge-neutral">Model Assumption</span></td></tr>
              <tr><td>Applied Levered Beta (Raw 2Y OLS: {d.rawOlsBeta ?? "N/A"})</td><td className="num">{d.leveredBeta.toFixed(2)}</td><td><span className="badge badge-accent">{d.betaProvenance.replace(/_/g, " ")}</span></td></tr>
              <tr><td>Cost of Equity (CAPM)</td><td className="num">{formatPct(liveKe, 2)}</td><td>Formula</td></tr>
              <tr><td>Pre-Tax Cost of Debt</td><td className="num">{formatPct(d.costOfDebtPreTax, 2)}</td><td>Historical Estimate</td></tr>
              <tr><td>Financial Debt ({d.debtDate || "N/A"})</td><td className="num">{debtIneligible ? d.debtStatus : formatCompactUsd(d.financialDebtUsd)}</td><td><span className={`badge ${debtIneligible ? "badge-down" : "badge-up"}`}>{d.debtStatus}</span></td></tr>
              <tr><td>Planned Raise Dilution ({raiseM > 0 ? `$${raiseM}M @ ${formatPerShare(issuePx)}` : "None"})</td><td className="num">{postDilShares > 0 ? `${(postDilShares / 1e6).toFixed(2)}M sh` : "—"}</td><td>User Assumption (excluded from EV)</td></tr>
            </tbody>
          </table>
        </div>
      )}
      {tab === "regional" && <RegionalEconomicsPanel ticker={company.ticker} asOf={asOf} />}
      {tab === "sensitivity" && <WorkbenchSensitivityTab dcfBear={dcfBear} dcfBase={dcfBase} dcfBull={dcfBull} />}
      {tab === "reverse" && (
        <WorkbenchReverseDcfTab
          pxRef={pxRef}
          marketCloseDate={d.marketCloseDate}
          reverseDcfMulti={payload.reverseDcfMulti}
          fallbackImpliedGrowthPct={revDcf?.impliedAnnualGrowthPct}
          fallbackNote={revDcf?.note}
          gapAttribution={payload.gapAttribution}
        />
      )}
      {tab === "sources" && (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Bridge / Source Line</th><th className="num">Value</th><th>Provenance / Detail</th></tr></thead>
            <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
              <tr><td>Base Annual Revenue</td><td className="num">{formatCompactUsd(d.baseRevenueUsd)}</td><td>SEC companyfacts</td></tr>
              <tr><td>Other OpEx / Amort Reconciliation</td><td className="num">{formatPct(d.otherOpExPctOfRev ?? 0, 2)}</td><td>{d.otherOpExNote || "None"}</td></tr>
              <tr><td>Eligible Cash + STI</td><td className="num">{formatCompactUsd(d.eligibleCashUsd + d.nonOperatingInvestmentsUsd)}</td><td>Unrestricted reported</td></tr>
              <tr><td>Financial Debt</td><td className="num">{debtIneligible ? d.debtStatus : formatCompactUsd(d.financialDebtUsd)}</td><td>{d.debtStatus} ({d.debtDate || "N/A"})</td></tr>
              <tr><td>Raw Residual Equity (Untruncated)</td><td className="num">{formatCompactUsd(dcfBase.rawResidualEquityUsd)}</td><td>{dcfBase.outcomeStatus}</td></tr>
              <tr><td>Limited-Liability Equity Floor</td><td className="num">{formatCompactUsd(dcfBase.limitedLiabilityEquityFloorUsd)}</td><td>MAX(0, Raw Equity)</td></tr>
              <tr><td>16-Tab Formula Excel Model</td><td className="num"><a href={payload.excelDownloadUrl} download>Download .xlsx</a></td><td>{payload.isFlagship16TabWorkbook ? "Verified production artifact" : "Dynamic snapshot"}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

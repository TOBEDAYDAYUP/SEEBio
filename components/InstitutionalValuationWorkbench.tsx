"use client";

import { useEffect, useMemo, useState } from "react";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";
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
import { ProductRevenuePanel } from "./ProductRevenuePanel";
import { RegionalEconomicsPanel } from "./RegionalEconomicsPanel";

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

function fmtUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "Suppressed";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

function fmtPct(v: number | null | undefined, digits = 1) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtPs(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "Suppressed";
  return `$${v.toFixed(2)}`;
}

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
  const [payload, setPayload] = useState<ApiModelPayload | null>(null);
  const [loadedTicker, setLoadedTicker] = useState("");
  const [tab, setTab] = useState<WorkbenchTab>("overview");

  // Interactive editable scenario state
  const [modelClass, setModelClass] = useState<CompanyValuationClass>("DIVERSIFIED_LARGE_PHARMA");
  const [cfMode, setCfMode] = useState<CashFlowMode>("FCFF");
  const [termMode, setTermMode] = useState<TerminalValueMode>("GORDON_GROWTH");
  const [growthPct, setGrowthPct] = useState(2.5);
  const [marginDeltaPct, setMarginDeltaPct] = useState(0);
  const [waccPct, setWaccPct] = useState(8.0);
  const [termGPct, setTermGPct] = useState(2.0);
  const [exitMult, setExitMult] = useState(11.0);
  const [erosionPreset, setErosionPreset] = useState<ErosionCurvePreset>("BASE_EROSION");
  const [royaltyPct, setRoyaltyPct] = useState(0);
  const [raiseM, setRaiseM] = useState(0);
  const [posMultiplier, setPosMultiplier] = useState(1.0);

  useEffect(() => {
    const ctrl = new AbortController();
    setPayload(null);
    setLoadedTicker("");
    fetch(`/api/v1/companies/${encodeURIComponent(company.ticker)}/valuation-model`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (ctrl.signal.aborted) return;
        const row = json?.data?.[0] as ApiModelPayload | undefined;
        if (row) {
          setPayload(row);
          setLoadedTicker(company.ticker.toUpperCase());
          const d = row.defaults;
          const avgG = (d.revenueGrowthRates.reduce((a, b) => a + b, 0) / Math.max(1, d.revenueGrowthRates.length)) * 100;
          setModelClass(row.classification.activeClass);
          setTermMode(row.classification.recommendedTerminalMode);
          setGrowthPct(Number(avgG.toFixed(2)));
          setMarginDeltaPct(0);
          setWaccPct(Number((d.wacc * 100).toFixed(4)));
          setTermGPct(Number((d.terminalGrowthRate * 100).toFixed(2)));
          setExitMult(d.exitMultiple);
          setRaiseM(0);
          setRoyaltyPct(0);
          setPosMultiplier(1.0);
          setCfMode("FCFF");
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [company.ticker]);

  const resetAssumptions = () => {
    if (!payload) return;
    const d = payload.defaults;
    const avgG = (d.revenueGrowthRates.reduce((a, b) => a + b, 0) / Math.max(1, d.revenueGrowthRates.length)) * 100;
    setModelClass(payload.classification.activeClass);
    setTermMode(payload.classification.recommendedTerminalMode);
    setGrowthPct(Number(avgG.toFixed(2)));
    setMarginDeltaPct(0);
    setWaccPct(Number((d.wacc * 100).toFixed(4)));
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

  const liveKe = d ? d.riskFreeRate + d.leveredBeta * d.equityRiskPremium : 0.09;
  const discountRate = cfMode === "FCFF" ? waccPct / 100 : liveKe;

  const dcfBase = useMemo(() => {
    if (!d || !activeClassInfo) return null;
    const sgaAdj = Math.max(0.01, d.sgaPctOfRev - marginDeltaPct / 100);
    return runCorporateDcf({
      ticker: company.ticker,
      cashFlowMode: cfMode,
      discountRateBasis: cfMode === "FCFF" ? "WACC" : "COST_OF_EQUITY",
      discountRate,
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: Array(5).fill(growthPct / 100),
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
  }, [d, activeClassInfo, company.ticker, cfMode, discountRate, growthPct, marginDeltaPct, termMode, termGPct, exitMult, payload?.referencePipelineMctsUsd, payload?.dcfBase?.omittedAssets, posMultiplier, raiseM]);

  const dcfBear = useMemo(() => {
    if (!d || !activeClassInfo) return null;
    return runCorporateDcf({
      ticker: company.ticker,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: Math.max(0.03, waccPct / 100 + 0.015),
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: Array(5).fill((growthPct - 2.5) / 100),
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
      exitMultiple: Math.max(4, exitMult - 2),
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: activeClassInfo.recommendedPath,
    });
  }, [d, activeClassInfo, company.ticker, waccPct, growthPct, marginDeltaPct, termMode, termGPct, exitMult]);

  const dcfBull = useMemo(() => {
    if (!d || !activeClassInfo) return null;
    return runCorporateDcf({
      ticker: company.ticker,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: Math.max(0.035, waccPct / 100 - 0.01),
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: Array(5).fill((growthPct + 2.5) / 100),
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
      longTermGrowthRate: Math.min(Math.max(0.02, waccPct / 100 - 0.015), (termGPct + 0.5) / 100),
      terminalRoic: d.terminalRoic,
      exitMultiple: exitMult + 2,
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: activeClassInfo.recommendedPath,
    });
  }, [d, activeClassInfo, company.ticker, waccPct, growthPct, marginDeltaPct, termMode, termGPct, exitMult]);

  const sampleProduct = company.drugs[0];
  const productDcf = useMemo(() => {
    if (!d) return null;
    const expYr = sampleProduct?.protectionExpiry ? Number(sampleProduct.protectionExpiry.slice(0, 4)) : 2030;
    return runProductPatentAdjustedDcf({
      drugName: sampleProduct?.name || `${company.ticker} Consolidated Commercial Proxy`,
      isBiologic: (sampleProduct?.applType || "").toUpperCase() === "BLA",
      // Product-level sales are UNKNOWN unless explicitly disaggregated; use consolidated only as clearly labeled illustrative proxy if 0 products disclosed.
      historicalAnnualSalesUsd: null,
      historicalGrowthRate: growthPct / 100,
      patentExpiryYear: Number.isFinite(expYr) ? expYr : null,
      regulatoryExclusivityYear: null,
      expectedCompetitiveEntryYear: null,
      baseYear: 2026,
      horizonYears: 8,
      erosionPreset,
      preCliffGrowthRate: growthPct / 100,
      operatingMarginPct: Math.max(0.05, 1 - d.cogsPctOfRev - d.rdPctOfRev - d.sgaPctOfRev),
      taxRate: d.taxRate,
      royaltyObligationPct: royaltyPct / 100,
      discountRate: Math.max(0.03, waccPct / 100),
    });
  }, [d, sampleProduct, company.ticker, growthPct, erosionPreset, royaltyPct, waccPct]);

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
    if (!d || !activeClassInfo || !px || d.baseRevenueUsd <= 0 || d.debtStatus === "UNKNOWN") return null;
    return solveReverseDcfGrowth(px, {
      ticker: company.ticker,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: Math.max(0.03, waccPct / 100),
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
  }, [d, activeClassInfo, company.ticker, marketPrice, waccPct, marginDeltaPct, termMode, termGPct]);

  if (!payload || loadedTicker !== company.ticker.toUpperCase() || !d || !dcfBase || !activeClassInfo) {
    return (
      <section className="panel" style={{ padding: "16px", fontSize: "13px" }}>
        Loading institutional valuation model for <strong>{company.ticker}</strong>…
      </section>
    );
  }

  const pxRef = marketPrice ?? d.marketCloseRefUsd;
  const issuePx = pxRef && pxRef > 0 ? pxRef * 0.9 : 10;
  const newShares = raiseM > 0 ? (raiseM * 1e6) / issuePx : 0;
  const postDilShares = d.dilutedShares + newShares;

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
            {activeClassInfo.activeClass.replace(/_/g, " ")} · {activeClassInfo.recommendedPath.replace(/_/g, " ")} · Scenario analysis only (NOT a verified target stock price)
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={resetAssumptions}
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

      {/* Interactive Controls Bar */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))", gap: "10px", padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)", fontSize: "11.5px" }}>
        <label style={{ display: "grid", gap: "3px" }}>
          Model Class
          <select value={modelClass} onChange={(e) => setModelClass(e.target.value as CompanyValuationClass)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)", fontSize: "11.5px" }}>
            {payload.classification.eligibleClasses.map((cls) => (
              <option key={cls} value={cls}>{cls.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Cash Flow / Rate
          <select value={cfMode} onChange={(e) => setCfMode(e.target.value as CashFlowMode)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)", fontSize: "11.5px" }}>
            <option value="FCFF">FCFF @ WACC</option>
            <option value="FCFE">FCFE @ Cost of Equity</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Terminal Mode
          <select value={termMode} onChange={(e) => setTermMode(e.target.value as TerminalValueMode)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)", fontSize: "11.5px" }}>
            <option value="GORDON_GROWTH">Gordon Growth</option>
            <option value="EXIT_MULTIPLE">Exit Multiple</option>
            <option value="EXPLICIT_PRODUCT_RUNOFF">Product Run-Off</option>
            <option value="NO_TERMINAL_VALUE">No Terminal Value</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Rev Growth (%)
          <input type="number" step="0.5" value={growthPct} onChange={(e) => setGrowthPct(Number(e.target.value) || 0)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Margin Δ (pp)
          <input type="number" step="0.5" value={marginDeltaPct} onChange={(e) => setMarginDeltaPct(Number(e.target.value) || 0)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          WACC (%)
          <input type="number" step="0.25" min="1" max="30" value={waccPct} onChange={(e) => setWaccPct(Number(e.target.value) || 8)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Terminal g (%)
          <input type="number" step="0.25" min="-5" max="15" value={termGPct} onChange={(e) => setTermGPct(Number(e.target.value) || 0)} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Equity Raise ($M)
          <input type="number" step="50" min="0" value={raiseM} onChange={(e) => setRaiseM(Math.max(0, Number(e.target.value) || 0))} style={{ padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)" }} />
        </label>
      </div>

      {/* Live WACC <= g Guard Warning */}
      {termMode === "GORDON_GROWTH" && discountRate <= termGPct / 100 && (
        <div role="alert" style={{ padding: "10px 12px", borderRadius: "8px", border: "1px solid #dc2626", background: "#fef2f2", color: "#991b1b", fontSize: "12.5px" }}>
          <strong>Invalid Terminal Input:</strong> Discount rate ({fmtPct(discountRate, 2)}) must be strictly greater than terminal growth ({termGPct.toFixed(2)}%). Gordon Growth EV is suppressed.
        </div>
      )}

      {/* Key Metrics Summary Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", padding: "12px 0", fontVariantNumeric: "tabular-nums" }}>
        <div><span className="muted" style={{ fontSize: "11px" }}>Explicit 5Y PV</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{fmtUsd(dcfBase.explicitCashFlowPvUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Terminal PV ({dcfBase.tvShareOfEvPct !== null ? `${dcfBase.tvShareOfEvPct.toFixed(0)}% EV` : "—"})</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{fmtUsd(dcfBase.terminal.discountedTerminalValueUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Operating EV</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{fmtUsd(dcfBase.enterpriseValueUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Net Debt</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{d.debtStatus === "UNKNOWN" ? "UNKNOWN" : fmtUsd((d.financialDebtUsd ?? 0) - d.eligibleCashUsd - d.nonOperatingInvestmentsUsd)}</div></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Raw Equity / Floor</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{fmtUsd(dcfBase.rawResidualEquityUsd)}</div><small className="muted">Floor: {fmtUsd(dcfBase.limitedLiabilityEquityFloorUsd)}</small></div>
        <div><span className="muted" style={{ fontSize: "11px" }}>Diluted $/sh (Ref {fmtPs(pxRef)})</span><div style={{ fontSize: "16px", fontWeight: 600 }}>{fmtPs(dcfBase.dilutedPerShareRawUsd)}</div><small className="muted">Scenario only</small></div>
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

      {/* Tab Content */}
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

      {tab === "revenues" && (
        <ProductRevenuePanel ticker={company.ticker} />
      )}

      {tab === "dcf" && (
        <div style={{ display: "grid", gap: "12px" }}>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Year</th><th className="num">Revenue</th><th className="num">EBIT</th><th className="num">NOPAT</th><th className="num">+ D&amp;A</th><th className="num">- CapEx</th><th className="num">- ΔNWC</th><th className="num">{cfMode}</th><th className="num">PV</th>
                </tr>
              </thead>
              <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                {dcfBase.years.map((y) => (
                  <tr key={y.year}>
                    <td>Year {y.year}</td>
                    <td className="num">{fmtUsd(y.revenueUsd)}</td>
                    <td className="num">{fmtUsd(y.ebitUsd)}</td>
                    <td className="num">{fmtUsd(y.nopatUsd)}</td>
                    <td className="num">{fmtUsd(y.daUsd)}</td>
                    <td className="num">{fmtUsd(-y.capexUsd)}</td>
                    <td className="num">{fmtUsd(-y.deltaNwcUsd)}</td>
                    <td className="num"><strong>{fmtUsd(y.cashFlowUsd)}</strong></td>
                    <td className="num">{fmtUsd(y.presentValueUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>OCF → FCFF Reconciliation</th><th className="num">Amount</th><th>Note</th></tr></thead>
              <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                {dcfBase.ocfToFcffReconciliation.map((r) => (
                  <tr key={r.line}><td>{r.line}</td><td className="num">{fmtUsd(r.amountUsd)}</td><td className="muted" style={{ fontSize: "11.5px" }}>{r.note}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
            <span>Ref MCTS Mean: <strong>{fmtUsd(payload.referencePipelineMctsUsd)}</strong></span>
          </div>
          {payload.archetypeDegeneracyWarning && (
            <div style={{ padding: "8px 10px", borderRadius: "6px", border: "1px solid #dc2626", background: "#fef2f2", color: "#991b1b" }}>
              <strong>REVIEW_REQUIRED (R6-03):</strong> Both BMY (<code>pumitamig</code>) and MRK (<code>intismeran</code>) yield identical $944.5M because they share the generic Oncology archetype + seed 42. Excluded from Path A Corporate EV.
            </div>
          )}
          <p className="muted" style={{ margin: 0 }}>
            Path A Integrated Corporate DCF sets standalone pipeline add-on to <strong>$0</strong> (ongoing R&amp;D + Terminal Value already funds replacement). Switch Model Class to Clinical/Royalty (Path B SOTP) to inspect incremental pipeline rNPV.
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
                  <tr key={w.label}><td>{w.label}</td><td className="num">{fmtUsd(w.amountUsd)}</td><td>{w.included ? "Yes" : "Excluded"}</td><td className="muted" style={{ fontSize: "11.5px" }}>{w.note}</td></tr>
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
              <tr><td>Risk-Free Rate (10Y UST, {d.riskFreeDate})</td><td className="num">{fmtPct(d.riskFreeRate, 2)}</td><td><span className="badge badge-up">Observed Market Input</span></td></tr>
              <tr><td>Equity Risk Premium</td><td className="num">{fmtPct(d.equityRiskPremium, 2)}</td><td><span className="badge badge-neutral">Model Assumption</span></td></tr>
              <tr><td>Applied Levered Beta (Raw 2Y OLS: {d.rawOlsBeta ?? "N/A"})</td><td className="num">{d.leveredBeta.toFixed(2)}</td><td><span className="badge badge-accent">{d.betaProvenance.replace(/_/g, " ")}</span></td></tr>
              <tr><td>Cost of Equity (CAPM)</td><td className="num">{fmtPct(liveKe, 2)}</td><td>Formula</td></tr>
              <tr><td>Pre-Tax Cost of Debt</td><td className="num">{fmtPct(d.costOfDebtPreTax, 2)}</td><td>Historical Estimate</td></tr>
              <tr><td>Financial Debt ({d.debtDate || "N/A"})</td><td className="num">{d.debtStatus === "UNKNOWN" ? "UNKNOWN" : fmtUsd(d.financialDebtUsd)}</td><td><span className={`badge ${d.debtStatus === "UNKNOWN" ? "badge-down" : "badge-up"}`}>{d.debtStatus}</span></td></tr>
              <tr><td>Planned Raise Dilution ({raiseM > 0 ? `$${raiseM}M @ ${fmtPs(issuePx)}` : "None"})</td><td className="num">{postDilShares > 0 ? `${(postDilShares / 1e6).toFixed(2)}M sh` : "—"}</td><td>User Assumption (excluded from EV)</td></tr>
            </tbody>
          </table>
        </div>
      )}

      {tab === "regional" && (
        <RegionalEconomicsPanel ticker={company.ticker} asOf={asOf} />
      )}

      {tab === "sensitivity" && (
        <div style={{ display: "grid", gap: "12px" }}>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Scenario</th><th className="num">Explicit PV</th><th className="num">Terminal PV</th><th className="num">Operating EV</th><th className="num">Raw Equity</th><th className="num">Diluted $/sh</th></tr></thead>
              <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                {[
                  ["Bear", dcfBear],
                  ["Base (Active)", dcfBase],
                  ["Bull", dcfBull],
                ].map(([lbl, sc]) => {
                  const s = sc as typeof dcfBase;
                  return (
                    <tr key={String(lbl)}>
                      <td><strong>{String(lbl)}</strong></td>
                      <td className="num">{fmtUsd(s?.explicitCashFlowPvUsd)}</td>
                      <td className="num">{fmtUsd(s?.terminal.discountedTerminalValueUsd)}</td>
                      <td className="num">{fmtUsd(s?.enterpriseValueUsd)}</td>
                      <td className="num">{fmtUsd(s?.rawResidualEquityUsd)}</td>
                      <td className="num"><strong>{fmtPs(s?.dilutedPerShareRawUsd)}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>WACC \ {dcfBase.sensitivityMatrix[0]?.[0]?.axis2Type === "EXIT_MULTIPLE" ? "Exit EV/EBITDA" : dcfBase.sensitivityMatrix[0]?.[0]?.axis2Type === "RUNOFF_EROSION" ? "Erosion Rate" : dcfBase.sensitivityMatrix[0]?.[0]?.axis2Type === "NONE" ? "No TV" : "Term g"}</th>
                  {dcfBase.sensitivityMatrix[0]?.map((cell, ci) => (
                    <th key={ci} className="num">
                      {cell.axis2Type === "EXIT_MULTIPLE"
                        ? `${cell.axis2Value.toFixed(1)}x`
                        : cell.axis2Type === "NONE"
                          ? "—"
                          : fmtPct(cell.axis2Value, 2)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                {dcfBase.sensitivityMatrix.map((row, ri) => (
                  <tr key={ri}>
                    <td><strong>{fmtPct(row[0]?.wacc, 2)}</strong></td>
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className="num"
                        style={ri === 2 && ci === 2 ? { fontWeight: 700, background: "rgba(120,156,137,0.14)" } : undefined}
                      >
                        {cell.valid ? fmtPs(cell.perShareUsd) : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Center cell (highlighted) uses the exact same core evaluator as the main model ({fmtPs(dcfBase.sensitivityMatrix[2]?.[2]?.perShareUsd)} vs main {fmtPs(dcfBase.dilutedPerShareRawUsd)}) · TV Mode: <strong>{dcfBase.terminal.mode}</strong> · Reinvestment: <strong>{dcfBase.terminal.reinvestmentMode ?? "N/A"}</strong> ({dcfBase.terminal.reinvestmentRatePct !== null ? `${dcfBase.terminal.reinvestmentRatePct.toFixed(1)}%` : "—"}).
          </p>
        </div>
      )}

      {tab === "reverse" && (
        <div style={{ display: "grid", gap: "12px", fontSize: "13px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px", paddingBottom: "10px", borderBottom: "1px solid var(--line)" }}>
            <div>
              <div className="muted small">Market-Implied 5Y Growth</div>
              <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {payload.reverseDcfMulti?.impliedRevenueGrowthPct !== null && payload.reverseDcfMulti?.impliedRevenueGrowthPct !== undefined
                  ? `${payload.reverseDcfMulti.impliedRevenueGrowthPct.toFixed(2)}%`
                  : revDcf?.impliedAnnualGrowthPct !== null && revDcf?.impliedAnnualGrowthPct !== undefined
                    ? `${revDcf.impliedAnnualGrowthPct.toFixed(2)}%`
                    : "N/A"}
              </div>
            </div>
            <div>
              <div className="muted small">Implied EBIT Margin</div>
              <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {payload.reverseDcfMulti?.impliedOperatingMarginPct !== null && payload.reverseDcfMulti?.impliedOperatingMarginPct !== undefined
                  ? `${payload.reverseDcfMulti.impliedOperatingMarginPct.toFixed(1)}%`
                  : "N/A"}
              </div>
            </div>
            <div>
              <div className="muted small">Implied Terminal g</div>
              <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {payload.reverseDcfMulti?.impliedTerminalGrowthPct !== null && payload.reverseDcfMulti?.impliedTerminalGrowthPct !== undefined
                  ? `${payload.reverseDcfMulti.impliedTerminalGrowthPct.toFixed(2)}%`
                  : "N/A"}
              </div>
            </div>
            <div>
              <div className="muted small">Implied Year-5 FCF</div>
              <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {fmtUsd(payload.reverseDcfMulti?.impliedYear5FcfUsd)}
              </div>
            </div>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Reference Market Close: <strong>{fmtPs(pxRef)}</strong> ({d.marketCloseDate || "latest"}). {payload.reverseDcfMulti?.impliedCommercialPerformanceNote || revDcf?.note || "Reverse DCF is strictly diagnostic — NEVER fed back into forward DCF assumptions."}
          </p>
          {payload.gapAttribution && (
            <div style={{ display: "grid", gap: "8px", padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)" }}>
              <strong>Valuation Gap Attribution (Diagnostic Only — NOT a target price or rating)</strong>
              <div><strong>Key Drivers:</strong> {payload.gapAttribution.keyDrivers.join(" · ")}</div>
              <div><strong>Missing / Unmodeled Assets:</strong> {payload.gapAttribution.missingAssets.join(" · ")}</div>
              <div><strong>Structural Uncertainty:</strong> {payload.gapAttribution.structuralUncertainty.join(" · ")}</div>
              <small className="muted">{payload.gapAttribution.disclaimer}</small>
            </div>
          )}
        </div>
      )}

      {tab === "sources" && (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Bridge / Source Line</th><th className="num">Value</th><th>Provenance / Detail</th></tr></thead>
            <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
              <tr><td>Base Annual Revenue</td><td className="num">{fmtUsd(d.baseRevenueUsd)}</td><td>SEC FY{payload.isFlagship16TabWorkbook ? "2025 companyfacts" : " snapshot"}</td></tr>
              <tr><td>Other OpEx / Amort Reconciliation</td><td className="num">{fmtPct(d.otherOpExPctOfRev ?? 0, 2)}</td><td>{d.otherOpExNote || "None"}</td></tr>
              <tr><td>Eligible Cash + STI</td><td className="num">{fmtUsd(d.eligibleCashUsd + d.nonOperatingInvestmentsUsd)}</td><td>Unrestricted reported</td></tr>
              <tr><td>Financial Debt</td><td className="num">{d.debtStatus === "UNKNOWN" ? "UNKNOWN" : fmtUsd(d.financialDebtUsd)}</td><td>{d.debtStatus} ({d.debtDate || "N/A"})</td></tr>
              <tr><td>Raw Residual Equity (Untruncated)</td><td className="num">{fmtUsd(dcfBase.rawResidualEquityUsd)}</td><td>{dcfBase.outcomeStatus}</td></tr>
              <tr><td>Limited-Liability Equity Floor</td><td className="num">{fmtUsd(dcfBase.limitedLiabilityEquityFloorUsd)}</td><td>MAX(0, Raw Equity)</td></tr>
              <tr><td>16-Tab Formula Excel Model</td><td className="num"><a href={payload.excelDownloadUrl} download>Download .xlsx</a></td><td>{payload.isFlagship16TabWorkbook ? "Recalculated & mutation-verified" : "Dynamic snapshot"}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

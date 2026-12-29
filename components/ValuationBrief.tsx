"use client";
import { useMemo, useState } from "react";
import type { RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";
import {
  computeCashRunway,
  computeFinancingDilution,
  computePerShareBridge,
  monthsBetweenIso,
  resolveDebtForValuation,
  resolveProvenancedUsd,
  type FinancingInstrument,
  type ValueProvenance,
} from "../lib/biotech-finance";
import { buildCatalystTimeline, shiftIsoByMonths } from "../lib/catalysts";
import type { CompanyValuationSummary } from "../lib/valuation";

function usd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "N/A";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

function fmtPerShare(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "Suppressed";
  return `$${v.toFixed(3)}`;
}

const PROV_META: Record<ValueProvenance, { label: string; cls: string }> = {
  verified: { label: "Verified", cls: "badge badge-up" },
  verified_zero: { label: "Verified 0", cls: "badge badge-neutral" },
  model_estimate: { label: "Model Estimate", cls: "badge badge-neutral" },
  stale: { label: "Stale (>180d)", cls: "badge badge-down" },
  unavailable: { label: "Unavailable", cls: "badge badge-down" },
  user_assumption: { label: "Assumption", cls: "badge badge-accent" },
  not_applicable: { label: "N/A", cls: "badge badge-neutral" },
};

function ProvBadge({ p }: { p: ValueProvenance }) {
  const m = PROV_META[p];
  return (
    <span className={m.cls} style={{ fontSize: "10.5px", padding: "2px 6px" }}>
      {m.label}
    </span>
  );
}

type DilutionSnapshot = {
  id: string;
  label: string;
  instrument: FinancingInstrument;
  raiseM: number;
  discountOrPremiumPct: number;
  feePct: number;
  delayMonths: number;
  costIncreasePct: number;
  headroomStartMo: number | null;
  newSharesM: number;
  dilutionPct: number;
  perSharePrimaryUsd: number | null;
  perShareIfConvertedUsd?: number | null;
};

export function ValuationBrief({
  company,
  trials,
  asOf,
  mcts,
  marketPrice,
  marketPriceDate,
  allowStaleCash = false,
  costIncreasePct = 0,
  delayMonths = 0,
  onCostIncreaseChange,
  onDelayMonthsChange,
  onResetStress,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  mcts: CompanyValuationSummary;
  marketPrice?: number | null;
  marketPriceDate?: string | null;
  allowStaleCash?: boolean;
  costIncreasePct?: number;
  delayMonths?: number;
  onCostIncreaseChange?: (pct: number) => void;
  onDelayMonthsChange?: (months: number) => void;
  onResetStress?: () => void;
}) {
  const fin = company.financials;
  const [includeSti, setIncludeSti] = useState(
    Boolean(fin?.shortTermInvUsd && fin.shortTermInvUsd > 0),
  );
  const [completedFinancingStr, setCompletedFinancingStr] = useState("");
  const [restrictedOverrideStr, setRestrictedOverrideStr] = useState("");

  // Financing & Dilution simulator (R01)
  const [instrument, setInstrument] =
    useState<FinancingInstrument>("equity_follow_on");
  const [raiseM, setRaiseM] = useState(0);
  const [sharePriceInput, setSharePriceInput] = useState(
    marketPrice && marketPrice > 0 ? Number(marketPrice.toFixed(2)) : 10,
  );
  const [discountPct, setDiscountPct] = useState(10);
  const [conversionPremiumPct, setConversionPremiumPct] = useState(25);
  const [feePct, setFeePct] = useState(5);
  const [shelfCapM, setShelfCapM] = useState(0);
  const [shelfAvailM, setShelfAvailM] = useState(0);
  const [snapshots, setSnapshots] = useState<DilutionSnapshot[]>([]);

  // Per-Share Bridge overrides (R02): ALWAYS string defaulting to "" (never null -> 0)
  const [debtOverrideStr, setDebtOverrideStr] = useState("");
  const [hqOverrideStr, setHqOverrideStr] = useState("");
  const [currencyMismatch, setCurrencyMismatch] = useState(false);
  const [rightsUnverified, setRightsUnverified] = useState(false);
  const [allowBasicSharesAsProxy, setAllowBasicSharesAsProxy] = useState(false);

  const restrictedOverrideActive = restrictedOverrideStr.trim() !== "";
  const financingRes = resolveProvenancedUsd(0, completedFinancingStr);
  const debtRes = useMemo(
    () =>
      resolveDebtForValuation(
        {
          totalDebtUsd: fin?.totalDebtUsd,
          debtDate: fin?.debtDate,
          debtLtUsd: fin?.debtLtUsd,
          debtStUsd: fin?.debtStUsd,
          debtCompleteness: fin?.debtCompleteness,
          debtIsStale: fin?.debtIsStale,
          debtMethod: fin?.debtMethod,
          asOf,
        },
        debtOverrideStr,
      ),
    [
      fin?.totalDebtUsd,
      fin?.debtDate,
      fin?.debtLtUsd,
      fin?.debtStUsd,
      fin?.debtCompleteness,
      fin?.debtIsStale,
      fin?.debtMethod,
      asOf,
      debtOverrideStr,
    ],
  );
  const hqRes =
    hqOverrideStr.trim() !== ""
      ? resolveProvenancedUsd(null, hqOverrideStr)
      : { value: 0, provenance: "user_assumption" as ValueProvenance };

  // Next active catalyst window (strictly excluding suspended/withdrawn/terminated)
  const nextCatalyst = useMemo(() => {
    const timeline = buildCatalystTimeline({
      asOf,
      companies: [company],
      trials,
      prices: {},
    });
    const upcoming = timeline
      .filter(
        (ev) =>
          (ev.kind === "expected_readout" ||
            ev.kind === "primary_completion" ||
            ev.kind === "company_guided") &&
          ev.sortDate >= asOf,
      )
      .sort((a, b) => a.sortDate.localeCompare(b.sortDate));
    return upcoming[0] ?? null;
  }, [asOf, company, trials]);

  const baseWinStartMo = nextCatalyst
    ? monthsBetweenIso(asOf, nextCatalyst.readoutStartIso || nextCatalyst.date)
    : null;
  const baseWinEndMo = nextCatalyst
    ? monthsBetweenIso(asOf, nextCatalyst.readoutEndIso || nextCatalyst.date)
    : null;
  const delayedWinStartMo =
    baseWinStartMo !== null ? baseWinStartMo + Math.max(0, delayMonths) : null;
  const delayedWinEndMo =
    baseWinEndMo !== null ? baseWinEndMo + Math.max(0, delayMonths) : null;
  const shiftedCatalystDate = nextCatalyst
    ? shiftIsoByMonths(nextCatalyst.date, Math.max(0, delayMonths))
    : null;

  const isCashStale = Boolean(mcts.budgetBreakdown?.cashStale);
  const isOcfStaleFlag =
    fin?.ocfIsStale === true || fin?.ocfMethod === "stale_standalone_ocf";
  const verifiedStandaloneOcf =
    fin?.ocfMethod === "annual_div4" ||
    fin?.ocfMethod === "annual_div4_proxy" ||
    isOcfStaleFlag
      ? null
      : (fin?.ocfQUsd ?? null);
  const annualProxyOcf =
    fin?.ocfAnnualProxyUsd ??
    (fin?.ocfMethod === "annual_div4" || fin?.ocfMethod === "annual_div4_proxy"
      ? (fin?.ocfQUsd ?? null)
      : null);
  const strict4qAvg =
    !isOcfStaleFlag && fin?.ocf4qCount === 4 ? (fin?.ocf4qAvgUsd ?? null) : null;
  const partialAvg =
    !isOcfStaleFlag &&
    strict4qAvg === null &&
    fin?.ocfAvailAvgUsd !== null &&
    fin?.ocfAvailAvgUsd !== undefined
      ? { avg: fin.ocfAvailAvgUsd, n: fin.ocfAvailQCount ?? 0 }
      : null;

  const runway = useMemo(
    () =>
      computeCashRunway({
        cashUsd: fin?.cashUsd ?? null,
        shortTermInvUsd: fin?.shortTermInvUsd ?? null,
        includeShortTermInv: includeSti,
        restrictedCashUsd: fin?.restrictedCashUsd ?? null,
        restrictedCashDate: fin?.restrictedCashDate ?? null,
        cashBasis: fin?.cashBasis ?? null,
        cashBasisUncertain: fin?.cashBasisUncertain ?? null,
        restrictedOverrideMillionsStr: restrictedOverrideStr,
        completedFinancingUsd:
          completedFinancingStr.trim() !== "" ? (financingRes.value ?? 0) : 0,
        ocfLatestQUsd: verifiedStandaloneOcf,
        ocfQPeriod: fin?.ocfQPeriod ?? null,
        ocfIsStale: isOcfStaleFlag,
        ocfStaleQPeriod: fin?.ocfStaleQPeriod ?? null,
        asOf,
        cashDate: fin?.cashDate ?? null,
        ocf4QAvgUsd: strict4qAvg,
        ocfAnnualProxyUsd: annualProxyOcf,
        nextWindowStartMonths: delayedWinStartMo,
        nextWindowEndMonths: delayedWinEndMo,
        cashStale: isCashStale,
        allowStaleCash,
      }),
    [
      fin,
      asOf,
      includeSti,
      restrictedOverrideStr,
      completedFinancingStr,
      financingRes.value,
      verifiedStandaloneOcf,
      isOcfStaleFlag,
      strict4qAvg,
      annualProxyOcf,
      delayedWinStartMo,
      delayedWinEndMo,
      isCashStale,
      allowStaleCash,
    ],
  );

  const existingShares = fin?.sharesOutstanding ?? 0;
  const dilution = useMemo(
    () =>
      computeFinancingDilution({
        existingShares,
        sharePrice: sharePriceInput,
        raiseAmountUsd: raiseM * 1e6,
        discountPct,
        conversionPremiumPct,
        feePct,
        instrument,
        shelfCapacityUsd: shelfCapM > 0 ? shelfCapM * 1e6 : null,
        shelfAvailableUsd: shelfAvailM > 0 ? shelfAvailM * 1e6 : null,
      }),
    [
      existingShares,
      sharePriceInput,
      raiseM,
      discountPct,
      conversionPremiumPct,
      feePct,
      instrument,
      shelfCapM,
      shelfAvailM,
    ],
  );

  const marketedProv: ValueProvenance =
    mcts.commercialDcfUsd > 0 ? "model_estimate" : "not_applicable";
  const pipelineProv: ValueProvenance =
    mcts.modelStatus === "completed"
      ? "model_estimate"
      : mcts.modelStatus === "no_active_programs"
        ? "not_applicable"
        : "unavailable";
  const cashProv: ValueProvenance = restrictedOverrideActive && !runway.cashBasisUncertain
    ? "user_assumption"
    : runway.cashBasisUncertain
      ? "unavailable"
      : fin?.cashUsd === null || fin?.cashUsd === undefined
        ? "unavailable"
        : runway.effectiveLiquidityUsd === 0
          ? "verified_zero"
          : "verified";
  const stressAllowed = mcts.modelStatus === "completed";

  const bridgeBase = useMemo(
    () =>
      computePerShareBridge({
        valuationDate: asOf,
        marketedPvUsd: mcts.commercialDcfUsd,
        marketedProvenance: marketedProv,
        riskAdjustedPipelineUsd:
          mcts.modelStatus === "no_active_programs"
            ? 0
            : mcts.pipelineMctsMeanUsd,
        pipelineProvenance: pipelineProv,
        netCashUsd: runway.effectiveLiquidityUsd,
        cashProvenance: cashProv,
        debtUsd: debtRes.valuationDebtUsd,
        debtProvenance: debtRes.provenance,
        debtExclusionReason: debtRes.exclusionReason,
        unallocatedHqUsd: hqRes.value,
        hqProvenance: hqRes.provenance,
        dilutedShares: existingShares > 0 ? existingShares : null,
        sharesKind: fin?.sharesKind ?? null,
        allowBasicSharesAsProxy,
        staleCash: isCashStale,
        staleCashOverridden: allowStaleCash && isCashStale,
        cashBasisUncertain: runway.cashBasisUncertain,
        cashUncertaintyReason: runway.cashBasisUncertain ? runway.note : null,
        currencyMismatch,
        rightsUnverified,
      }),
    [
      asOf,
      mcts.commercialDcfUsd,
      mcts.modelStatus,
      mcts.pipelineMctsMeanUsd,
      marketedProv,
      pipelineProv,
      runway.effectiveLiquidityUsd,
      runway.cashBasisUncertain,
      runway.note,
      cashProv,
      debtRes.valuationDebtUsd,
      debtRes.provenance,
      debtRes.exclusionReason,
      hqRes.value,
      hqRes.provenance,
      existingShares,
      fin?.sharesKind,
      allowBasicSharesAsProxy,
      isCashStale,
      allowStaleCash,
      currencyMismatch,
      rightsUnverified,
    ],
  );

  // For equity/ATM, single post column. For convertible, TWO mutually exclusive columns (R01).
  const bridgePostPrimary = useMemo(
    () =>
      computePerShareBridge({
        valuationDate: asOf,
        marketedPvUsd: mcts.commercialDcfUsd,
        marketedProvenance: marketedProv,
        riskAdjustedPipelineUsd:
          mcts.modelStatus === "no_active_programs"
            ? 0
            : mcts.pipelineMctsMeanUsd,
        pipelineProvenance: pipelineProv,
        netCashUsd:
          runway.effectiveLiquidityUsd !== null
            ? runway.effectiveLiquidityUsd + dilution.netCashProceedsUsd
            : null,
        cashProvenance: cashProv,
        debtUsd:
          debtRes.valuationDebtUsd !== null
            ? debtRes.valuationDebtUsd + dilution.debtAddedUsd
            : null,
        debtProvenance: debtRes.provenance,
        debtExclusionReason: debtRes.exclusionReason,
        unallocatedHqUsd: hqRes.value,
        hqProvenance: hqRes.provenance,
        dilutedShares:
          dilution.valid && dilution.postShares > 0
            ? dilution.postShares
            : existingShares > 0
              ? existingShares
              : null,
        sharesKind: fin?.sharesKind ?? null,
        allowBasicSharesAsProxy,
        staleCash: isCashStale,
        staleCashOverridden: allowStaleCash && isCashStale,
        cashBasisUncertain: runway.cashBasisUncertain,
        cashUncertaintyReason: runway.cashBasisUncertain ? runway.note : null,
        currencyMismatch,
        rightsUnverified,
      }),
    [
      asOf,
      mcts.commercialDcfUsd,
      mcts.modelStatus,
      mcts.pipelineMctsMeanUsd,
      marketedProv,
      pipelineProv,
      runway.effectiveLiquidityUsd,
      runway.cashBasisUncertain,
      runway.note,
      dilution,
      cashProv,
      debtRes.valuationDebtUsd,
      debtRes.provenance,
      debtRes.exclusionReason,
      hqRes.value,
      hqRes.provenance,
      existingShares,
      fin?.sharesKind,
      allowBasicSharesAsProxy,
      isCashStale,
      allowStaleCash,
      currencyMismatch,
      rightsUnverified,
    ],
  );

  const convIfConvLeg = dilution.convertibleLegs?.ifConverted;
  const bridgeIfConverted = useMemo(() => {
    if (!convIfConvLeg) return null;
    return computePerShareBridge({
      valuationDate: asOf,
      marketedPvUsd: mcts.commercialDcfUsd,
      marketedProvenance: marketedProv,
      riskAdjustedPipelineUsd:
        mcts.modelStatus === "no_active_programs"
          ? 0
          : mcts.pipelineMctsMeanUsd,
      pipelineProvenance: pipelineProv,
      netCashUsd:
        runway.effectiveLiquidityUsd !== null
          ? runway.effectiveLiquidityUsd + convIfConvLeg.cashAddedUsd
          : null,
      cashProvenance: cashProv,
      debtUsd: debtRes.valuationDebtUsd,
      debtProvenance: debtRes.provenance,
      debtExclusionReason: debtRes.exclusionReason,
      unallocatedHqUsd: hqRes.value,
      hqProvenance: hqRes.provenance,
      dilutedShares: convIfConvLeg.postShares,
      sharesKind: fin?.sharesKind ?? null,
      allowBasicSharesAsProxy,
      staleCash: isCashStale,
      staleCashOverridden: allowStaleCash && isCashStale,
      cashBasisUncertain: runway.cashBasisUncertain,
      cashUncertaintyReason: runway.cashBasisUncertain ? runway.note : null,
      currencyMismatch,
      rightsUnverified,
    });
  }, [
    convIfConvLeg,
    asOf,
    mcts.commercialDcfUsd,
    mcts.modelStatus,
    mcts.pipelineMctsMeanUsd,
    marketedProv,
    pipelineProv,
    runway.effectiveLiquidityUsd,
    runway.cashBasisUncertain,
    runway.note,
    cashProv,
    debtRes.valuationDebtUsd,
    debtRes.provenance,
    debtRes.exclusionReason,
    hqRes.value,
    hqRes.provenance,
    fin?.sharesKind,
    allowBasicSharesAsProxy,
    isCashStale,
    allowStaleCash,
    currencyMismatch,
    rightsUnverified,
  ]);

  const runwayBadge = {
    covered: "badge badge-up",
    tight: "badge badge-down",
    net_inflow: "badge badge-up",
    unknown: "badge badge-neutral",
    stale_cash: "badge badge-down",
    stale_ocf: "badge badge-down",
    uncertain_cash_basis: "badge badge-down",
    unavailable_cash: "badge badge-neutral",
  }[runway.status];

  const runwayLabel =
    runway.status === "net_inflow"
      ? "Cash-Generating (Net Inflow)"
      : runway.status === "uncertain_cash_basis"
        ? "Paused (Uncertain Cash Basis)"
        : runway.status === "stale_ocf"
        ? "Paused (Stale OCF >180d)"
        : runway.status === "unknown"
          ? "Unknown (No Verified Q OCF)"
          : runway.status === "stale_cash"
            ? "Paused (Stale Cash >180d)"
            : runway.status === "unavailable_cash"
              ? "Unavailable Cash"
              : runway.runwayMonthsLatest !== null
                ? `${runway.runwayMonthsLatest.toFixed(1)} mo${runway.staleCashOverridden ? " (Stale Override)" : ""}`
                : "N/A";

  const saveSnapshot = () => {
    const leg = dilution.convertibleLegs?.ifConverted;
    setSnapshots((prev) => [
      {
        id: String(Date.now()),
        label: `${instrument.replaceAll("_", " ")} $${raiseM}M`,
        instrument,
        raiseM,
        discountOrPremiumPct:
          instrument === "convertible" ? conversionPremiumPct : discountPct,
        feePct,
        delayMonths,
        costIncreasePct,
        headroomStartMo: runway.headroomToStartMonths,
        newSharesM: (leg ? leg.newShares : dilution.newShares) / 1e6,
        dilutionPct: leg ? leg.dilutionPct : dilution.dilutionPct,
        perSharePrimaryUsd: bridgePostPrimary.perShareUsd,
        perShareIfConvertedUsd: bridgeIfConverted?.perShareUsd ?? null,
      },
      ...prev.slice(0, 4),
    ]);
  };

  const resetAllScenarios = () => {
    setRaiseM(0);
    setDiscountPct(10);
    setConversionPremiumPct(25);
    setFeePct(5);
    setShelfCapM(0);
    setShelfAvailM(0);
    setDebtOverrideStr("");
    setHqOverrideStr("");
    setRestrictedOverrideStr("");
    setCompletedFinancingStr("");
    setCurrencyMismatch(false);
    setRightsUnverified(false);
    setAllowBasicSharesAsProxy(false);
    onResetStress?.();
  };

  return (
    <section
      className="panel"
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: "16px",
      }}
    >
      <div className="section-title" style={{ marginTop: 0, marginBottom: 0 }}>
        <div>
          <h2>Investor Research Brief — Cash → Catalyst &amp; Dilution → Value</h2>
          <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
            Shared valuation date: <strong>{asOf}</strong>
            {fin?.cashDate ? ` · SEC cash period end: ${fin.cashDate}` : ""}
            {fin?.cashFiledDate ? ` (filed ${fin.cashFiledDate})` : ""}
            {fin?.ocfMethod ? ` · OCF method: ${fin.ocfMethod}` : ""}
            {allowStaleCash && isCashStale ? " · STALE CASH OVERRIDE ACTIVE" : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button"
            className="secondary small"
            onClick={resetAllScenarios}
          >
            Reset Scenario
          </button>
          <span className="badge badge-neutral">Scenario Valuation</span>
        </div>
      </div>

      {/* 1. CASH RUNWAY */}
      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: "12px",
          padding: "14px",
        }}
      >
        <div className="section-title" style={{ margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px" }}>
            1. Cash Runway &amp; Burn Rate
          </h3>
          <span className={runwayBadge}>{runwayLabel}</span>
        </div>
        <div className="kpigrid" style={{ marginBottom: "10px" }}>
          <div className="kpicard">
            <span>Gross Unrestricted Cash</span>
            <strong>{usd(runway.effectiveLiquidityUsd)}</strong>
            <small>
              Cash {usd(fin?.cashUsd)}
              {fin?.cashBasis === "unrestricted_reported"
                ? " (unrestricted)"
                : fin?.cashBasis === "includes_restricted"
                  ? " (incl. restricted)"
                  : ""}
              {includeSti && fin?.shortTermInvUsd
                ? ` + STI ${usd(fin.shortTermInvUsd)}`
                : ""}
              {runway.restrictedDeductedUsd > 0
                ? ` − Restr. ${usd(runway.restrictedDeductedUsd)}`
                : fin?.restrictedCashUsd && fin.restrictedCashUsd > 0 && fin?.cashBasis === "unrestricted_reported"
                  ? ` (sep. restr. ${usd(fin.restrictedCashUsd)} not deducted)`
                  : ""}
              {completedFinancingStr.trim() !== "" && financingRes.value
                ? ` + Fin. ${usd(financingRes.value)}`
                : ""}
            </small>
          </div>
          <div className="kpicard">
            <span>Verified Standalone Q OCF</span>
            <strong>
              {verifiedStandaloneOcf !== null
                ? usd(verifiedStandaloneOcf)
                : "Unavailable"}
            </strong>
            <small>
              {verifiedStandaloneOcf !== null
                ? `${fin?.ocfQPeriod || "Period N/A"} (${fin?.ocfMethod || "SEC"})`
                : isOcfStaleFlag
                  ? `Last Q ${fin?.ocfStaleQPeriod || "N/A"} (${usd(fin?.ocfStaleQUsd)}) excluded — stale >180d`
                  : annualProxyOcf !== null
                    ? `Est. FY/4 proxy: ${usd(annualProxyOcf)} (annual_div4_proxy — not verified Q)`
                    : "No SEC quarterly OCF"}
              {strict4qAvg !== null
                ? ` · 4Q avg ${usd(strict4qAvg)}`
                : partialAvg && partialAvg.n > 0
                  ? ` · ${partialAvg.n}Q partial avg ${usd(partialAvg.avg)} (<4Q)`
                  : ""}
            </small>
          </div>
          <div className="kpicard">
            <span>Next Active Catalyst</span>
            <strong>
              {nextCatalyst
                ? delayMonths > 0 && shiftedCatalystDate
                  ? `${shiftedCatalystDate} (was ${nextCatalyst.date})`
                  : nextCatalyst.date
                : "None indexed"}
            </strong>
            <small>
              {nextCatalyst
                ? `${nextCatalyst.ticker} · ${nextCatalyst.kind.replaceAll("_", " ")}${delayMonths > 0 ? ` (+${delayMonths}m once/program)` : ""}`
                : "No active future readout/completion"}
            </small>
          </div>
          <div className="kpicard">
            <span>Headroom to Catalyst Window</span>
            <strong>
              {runway.headroomToStartMonths !== null
                ? `${runway.headroomToStartMonths.toFixed(1)} mo`
                : "N/A"}
            </strong>
            <small>
              {runway.headroomToEndMonths !== null &&
              runway.headroomToEndMonths !== runway.headroomToStartMonths
                ? `End of window: ${runway.headroomToEndMonths.toFixed(1)} mo`
                : runway.note}
            </small>
          </div>
        </div>
        <div className="toolbar" style={{ marginBottom: 0, fontSize: "12.5px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <input
              type="checkbox"
              checked={includeSti}
              disabled={!fin?.shortTermInvUsd}
              onChange={(e) => setIncludeSti(e.target.checked)}
            />
            Include Short-Term Investments (
            {fin?.shortTermInvUsd ? usd(fin.shortTermInvUsd) : "N/A"})
          </label>
          <label>
            Restricted cash ($M)
            <input
              type="number"
              min="0"
              step="1"
              style={{ width: "90px" }}
              placeholder={
                fin?.cashBasis === "unrestricted_reported"
                  ? "0 (excl.)"
                  : fin?.restrictedCashUsd !== null && fin?.restrictedCashUsd !== undefined
                    ? String((fin.restrictedCashUsd / 1e6).toFixed(1))
                    : "Unknown"
              }
              value={restrictedOverrideStr}
              onChange={(e) => setRestrictedOverrideStr(e.target.value)}
            />
          </label>
          <label>
            Completed post-period financing ($M)
            <input
              type="number"
              min="0"
              step="1"
              style={{ width: "90px" }}
              placeholder="0"
              value={completedFinancingStr}
              onChange={(e) => setCompletedFinancingStr(e.target.value)}
            />
          </label>
        </div>
      </div>

      {/* 2. FINANCING & DILUTION */}
      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: "12px",
          padding: "14px",
        }}
      >
        <div className="section-title" style={{ margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px" }}>
            2. Financing &amp; Dilution Scenario
          </h3>
          <button type="button" className="secondary small" onClick={saveSnapshot}>
            Save Scenario Snapshot
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "10px",
            marginBottom: "10px",
          }}
        >
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Instrument
            <select
              value={instrument}
              onChange={(e) =>
                setInstrument(e.target.value as FinancingInstrument)
              }
            >
              <option value="equity_follow_on">Equity Follow-On</option>
              <option value="atm">ATM Facility</option>
              <option value="convertible">Convertible Note</option>
            </select>
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Planned raise ($M)
            <input
              type="number"
              min="0"
              step="5"
              value={raiseM}
              onChange={(e) => setRaiseM(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Ref. share price ($)
            <input
              type="number"
              min="0.01"
              step="0.25"
              value={sharePriceInput}
              onChange={(e) =>
                setSharePriceInput(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
          {instrument === "convertible" ? (
            <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
              Conversion premium (%)
              <input
                type="number"
                min="0"
                max="300"
                step="1"
                value={conversionPremiumPct}
                onChange={(e) =>
                  setConversionPremiumPct(
                    Math.max(0, Math.min(300, Number(e.target.value) || 0)),
                  )
                }
              />
            </label>
          ) : (
            <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
              Offering discount (%)
              <input
                type="number"
                min="0"
                max="80"
                step="1"
                value={discountPct}
                onChange={(e) =>
                  setDiscountPct(
                    Math.max(0, Math.min(80, Number(e.target.value) || 0)),
                  )
                }
              />
            </label>
          )}
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Fees (%)
            <input
              type="number"
              min="0"
              max="25"
              step="0.5"
              value={feePct}
              onChange={(e) =>
                setFeePct(Math.max(0, Math.min(25, Number(e.target.value) || 0)))
              }
            />
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Shelf capacity / avail. ($M)
            <div style={{ display: "flex", gap: "4px" }}>
              <input
                type="number"
                min="0"
                placeholder="Cap"
                value={shelfCapM || ""}
                onChange={(e) =>
                  setShelfCapM(Math.max(0, Number(e.target.value) || 0))
                }
              />
              <input
                type="number"
                min="0"
                placeholder="Avail"
                value={shelfAvailM || ""}
                onChange={(e) =>
                  setShelfAvailM(Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Trial delay (mo) / cost (+%)
            <div style={{ display: "flex", gap: "4px" }}>
              <input
                type="number"
                min="0"
                disabled={!stressAllowed}
                placeholder="Mo"
                value={delayMonths || ""}
                onChange={(e) =>
                  onDelayMonthsChange?.(Math.max(0, Number(e.target.value) || 0))
                }
              />
              <input
                type="number"
                min="0"
                disabled={!stressAllowed}
                placeholder="+%"
                value={costIncreasePct || ""}
                onChange={(e) =>
                  onCostIncreaseChange?.(
                    Math.max(0, Number(e.target.value) || 0),
                  )
                }
              />
            </div>
          </label>
        </div>
        {!stressAllowed && (
          <p className="muted" style={{ fontSize: "12px", margin: "0 0 8px" }}>
            Pipeline cost/delay revaluation disabled while simulation status is{" "}
            <strong>{mcts.modelStatus}</strong> (cannot apply stress to an unavailable pipeline NPV).
          </p>
        )}
        {stressAllowed && (costIncreasePct > 0 || delayMonths > 0) && (
          <p className="muted" style={{ fontSize: "12px", margin: "0 0 8px" }}>
            Stress applied directly to future cost cash flows (+{costIncreasePct}%) and once per program on its current active stage ({delayMonths} mo → {Math.round(delayMonths / 3)}Q discrete MCTS rounding; unified across Catalyst Timeline, Cash Runway, Static rNPV, and MCTS).{" "}
            {mcts.fixedPolicyStressedMeanUsd !== undefined &&
              mcts.fixedPolicyStressedMeanUsd !== null &&
              mcts.pipelineMctsMeanUsd !== null && (
                <>
                  Fixed baseline policy: <strong>{usd(mcts.fixedPolicyStressedMeanUsd)}</strong> vs Re-optimized MCTS:{" "}
                  <strong>{usd(mcts.pipelineMctsMeanUsd)}</strong> (policy delta:{" "}
                  {usd(mcts.pipelineMctsMeanUsd - mcts.fixedPolicyStressedMeanUsd)}).
                </>
              )}
          </p>
        )}
        <div className="muted" style={{ fontSize: "12.5px" }}>
          Existing shares:{" "}
          <strong>
            {existingShares > 0
              ? `${(existingShares / 1e6).toFixed(2)}M (${fin?.sharesKind || "SEC"})`
              : "Unavailable"}
          </strong>{" "}
          · Net cash proceeds: <strong>{usd(dilution.netCashProceedsUsd)}</strong>{" "}
          (fees: {usd(dilution.feesUsd)})
          {dilution.convertibleLegs ? (
            <>
              {" "}· Conv. price: <strong>${dilution.convertibleLegs.conversionPrice.toFixed(2)}</strong>{" "}
              · <em>Unconverted:</em> +{usd(dilution.convertibleLegs.unconverted.debtAddedUsd)} debt, 0 new shares{" "}
              · <em>If-Converted:</em> +{usd(0)} debt, +{(dilution.convertibleLegs.ifConverted.newShares / 1e6).toFixed(2)}M shares (+{dilution.convertibleLegs.ifConverted.dilutionPct.toFixed(1)}%).
            </>
          ) : (
            <>
              {" "}· New shares: <strong>{(dilution.newShares / 1e6).toFixed(2)}M</strong> (+{dilution.dilutionPct.toFixed(1)}%) · Ownership change: <strong>{dilution.ownershipChangePct.toFixed(2)}%</strong>
            </>
          )}
          {dilution.shelfWarning && (
            <span className="badge badge-down" style={{ marginLeft: "8px" }}>
              {dilution.shelfWarning}
            </span>
          )}
        </div>
        {dilution.convertibleLegs && (
          <p className="muted" style={{ fontSize: "12px", margin: "6px 0 0" }}>
            {dilution.convertibleLegs.simplificationNotice}
          </p>
        )}
        {snapshots.length > 0 && (
          <div className="tablewrap" style={{ marginTop: "10px", marginBottom: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Snapshot</th>
                  <th className="num">Delay / Cost</th>
                  <th className="num">Headroom</th>
                  <th className="num">New Shares</th>
                  <th className="num">
                    {instrument === "convertible" ? "Unconv. / If-Conv." : "Post $/sh"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((s) => (
                  <tr key={s.id}>
                    <td>{s.label}</td>
                    <td className="num">
                      {s.delayMonths}m / +{s.costIncreasePct}%
                    </td>
                    <td className="num">
                      {s.headroomStartMo !== null
                        ? `${s.headroomStartMo.toFixed(1)} mo`
                        : "N/A"}
                    </td>
                    <td className="num">+{s.newSharesM.toFixed(2)}M</td>
                    <td className="num">
                      {s.perShareIfConvertedUsd !== null && s.perShareIfConvertedUsd !== undefined
                        ? `${fmtPerShare(s.perSharePrimaryUsd)} / ${fmtPerShare(s.perShareIfConvertedUsd)}`
                        : fmtPerShare(s.perSharePrimaryUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. PER-SHARE EQUITY BRIDGE */}
      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: "12px",
          padding: "14px",
        }}
      >
        <div className="section-title" style={{ margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px" }}>
            3. Per-Share Equity Bridge (Scenario Valuation)
          </h3>
          <span className="badge badge-neutral">
            Not a Target Price · As of {asOf}
          </span>
        </div>
        <div className="tablewrap" style={{ marginBottom: "10px" }}>
          <table>
            <thead>
              <tr>
                <th>Bridge Component</th>
                <th>Source</th>
                <th className="num">Base Scenario</th>
                {dilution.convertibleLegs && bridgeIfConverted ? (
                  <>
                    <th className="num">Post (Unconverted — Debt)</th>
                    <th className="num">Post (If-Converted — Shares)</th>
                  </>
                ) : (
                  <th className="num">Post-Financing / Stress</th>
                )}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Approved Drugs Asset PV (10Y Est.)</td>
                <td><ProvBadge p={bridgeBase.provenance.marketed} /></td>
                <td className="num">{usd(bridgeBase.components.marketedPvUsd)}</td>
                <td className="num">{usd(bridgePostPrimary.components.marketedPvUsd)}</td>
                {bridgeIfConverted && (
                  <td className="num">{usd(bridgeIfConverted.components.marketedPvUsd)}</td>
                )}
              </tr>
              <tr>
                <td>+ Risk-Adjusted Pipeline (MCTS)</td>
                <td><ProvBadge p={bridgeBase.provenance.pipeline} /></td>
                <td className="num">
                  {bridgeBase.components.riskAdjustedPipelineUsd !== null
                    ? usd(bridgeBase.components.riskAdjustedPipelineUsd)
                    : "N/A"}
                </td>
                <td className="num">
                  {bridgePostPrimary.components.riskAdjustedPipelineUsd !== null
                    ? usd(bridgePostPrimary.components.riskAdjustedPipelineUsd)
                    : "N/A"}
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    {bridgeIfConverted.components.riskAdjustedPipelineUsd !== null
                      ? usd(bridgeIfConverted.components.riskAdjustedPipelineUsd)
                      : "N/A"}
                  </td>
                )}
              </tr>
              <tr>
                <td>+ Gross Unrestricted Cash</td>
                <td><ProvBadge p={bridgeBase.provenance.cash} /></td>
                <td className="num">{usd(bridgeBase.components.grossCashUsd)}</td>
                <td className="num">{usd(bridgePostPrimary.components.grossCashUsd)}</td>
                {bridgeIfConverted && (
                  <td className="num">{usd(bridgeIfConverted.components.grossCashUsd)}</td>
                )}
              </tr>
              <tr>
                <td>− Total Debt</td>
                <td><ProvBadge p={bridgeBase.provenance.debt} /></td>
                <td className="num">
                  {bridgeBase.components.debtUsd !== null
                    ? `−${usd(bridgeBase.components.debtUsd)}`
                    : debtRes.eligibility === "stale_excluded" && debtRes.historicalDebtUsd !== null
                      ? `Excluded (Hist: ${usd(debtRes.historicalDebtUsd)})`
                      : "Unknown"}
                </td>
                <td className="num">
                  {bridgePostPrimary.components.debtUsd !== null
                    ? `−${usd(bridgePostPrimary.components.debtUsd)}`
                    : debtRes.eligibility === "stale_excluded" && debtRes.historicalDebtUsd !== null
                      ? `Excluded (Hist: ${usd(debtRes.historicalDebtUsd)})`
                      : "Unknown"}
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    {bridgeIfConverted.components.debtUsd !== null
                      ? `−${usd(bridgeIfConverted.components.debtUsd)}`
                      : debtRes.eligibility === "stale_excluded" && debtRes.historicalDebtUsd !== null
                        ? `Excluded (Hist: ${usd(debtRes.historicalDebtUsd)})`
                        : "Unknown"}
                  </td>
                )}
              </tr>
              <tr>
                <td>− Unallocated HQ Overhead</td>
                <td><ProvBadge p={bridgeBase.provenance.hq} /></td>
                <td className="num">−{usd(bridgeBase.components.unallocatedHqUsd)}</td>
                <td className="num">−{usd(bridgePostPrimary.components.unallocatedHqUsd)}</td>
                {bridgeIfConverted && (
                  <td className="num">−{usd(bridgeIfConverted.components.unallocatedHqUsd)}</td>
                )}
              </tr>
              <tr>
                <td>Shares ({fin?.sharesKind || "Unknown"})</td>
                <td><ProvBadge p={bridgeBase.provenance.shares} /></td>
                <td className="num">
                  {existingShares > 0 ? `${(existingShares / 1e6).toFixed(2)}M` : "N/A"}
                </td>
                <td className="num">
                  {dilution.valid && dilution.postShares > 0
                    ? `${(dilution.postShares / 1e6).toFixed(2)}M`
                    : existingShares > 0
                      ? `${(existingShares / 1e6).toFixed(2)}M`
                      : "N/A"}
                </td>
                {bridgeIfConverted && convIfConvLeg && (
                  <td className="num">{`${(convIfConvLeg.postShares / 1e6).toFixed(2)}M`}</td>
                )}
              </tr>
              <tr>
                <td>
                  <strong>Scenario Valuation / Share</strong>
                </td>
                <td className="muted" style={{ fontSize: "11.5px" }}>
                  {marketPrice ? `Mkt: $${marketPrice.toFixed(2)}` : "Mkt: N/A"}
                  {marketPriceDate ? ` (${marketPriceDate})` : ""}
                </td>
                <td className="num">
                  <strong>{fmtPerShare(bridgeBase.perShareUsd)}</strong>
                </td>
                <td className="num">
                  <strong>{fmtPerShare(bridgePostPrimary.perShareUsd)}</strong>
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    <strong>{fmtPerShare(bridgeIfConverted.perShareUsd)}</strong>
                  </td>
                )}
              </tr>
            </tbody>
          </table>
        </div>
        {bridgeBase.status === "suppressed" && (
          <p className="muted" style={{ fontSize: "12.5px", color: "#b45309", margin: "0 0 8px" }}>
            Per-share value suppressed: {bridgeBase.suppressionReasons.join(" ")}
          </p>
        )}
        {debtRes.eligibility === "stale_excluded" && debtRes.historicalDebtUsd !== null && (
          <p className="muted" style={{ fontSize: "12px", margin: "0 0 8px" }}>
            Historical SEC debt reference ({debtRes.historicalDebtDate || "date unknown"}
            {debtRes.debtAgeDays !== null ? `, ${debtRes.debtAgeDays}d old` : ""}):{" "}
            <strong>{usd(debtRes.historicalDebtUsd)}</strong> — stale (&gt;180d) and excluded from default valuation (never defaulted to $0). Enter an explicit override to run a scenario.
          </p>
        )}
        {debtRes.eligibility === "user_override" &&
          debtRes.historicalDebtUsd !== null &&
          debtRes.freshness === "stale" && (
            <p className="muted" style={{ fontSize: "12px", margin: "0 0 8px" }}>
              Manual debt assumption active ({usd(debtRes.valuationDebtUsd)}). Preserved historical SEC reference ({debtRes.historicalDebtDate || "date unknown"}):{" "}
              <strong>{usd(debtRes.historicalDebtUsd)}</strong> (stale &gt;180d). Clear override to restore default exclusion.
            </p>
          )}
        {(fin?.totalDebtUsd === null || fin?.totalDebtUsd === undefined) &&
          fin?.debtCompleteness?.startsWith("partial_") && (
            <p className="muted" style={{ fontSize: "12px", margin: "0 0 8px" }}>
              Partial SEC debt ({fin.debtDate || "period N/A"}): LT{" "}
              <strong>{usd(fin.debtLtUsd)}</strong> / ST{" "}
              <strong>{usd(fin.debtStUsd)}</strong> (
              {fin.debtCompleteness === "partial_component_only"
                ? "partial_component_only — narrow components only, no verified total; excluded from default valuation"
                : `${fin.debtCompleteness} — missing side is NOT defaulted to $0`}
              ).
            </p>
          )}
        <div className="toolbar" style={{ marginBottom: 0, fontSize: "12px" }}>
          <label>
            Debt override ($M)
            <div style={{ display: "flex", gap: "4px" }}>
              <input
                type="number"
                min="0"
                style={{ width: "110px" }}
                placeholder={
                  debtRes.eligibility === "stale_excluded" && debtRes.historicalDebtUsd !== null
                    ? `Stale (${(debtRes.historicalDebtUsd / 1e6).toFixed(1)})`
                    : !debtRes.valuationEligible || debtRes.historicalDebtUsd === null
                      ? "Unknown"
                      : debtRes.historicalDebtUsd === 0
                        ? "0 (SEC)"
                        : String((debtRes.historicalDebtUsd / 1e6).toFixed(1))
                }
                value={debtOverrideStr}
                onChange={(e) => setDebtOverrideStr(e.target.value)}
              />
              {debtOverrideStr !== "" && (
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setDebtOverrideStr("")}
                >
                  Clear
                </button>
              )}
            </div>
          </label>
          <label>
            Unallocated HQ ($M, assumption)
            <input
              type="number"
              min="0"
              style={{ width: "96px" }}
              placeholder="0"
              value={hqOverrideStr}
              onChange={(e) => setHqOverrideStr(e.target.value)}
            />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <input
              type="checkbox"
              checked={currencyMismatch}
              onChange={(e) => setCurrencyMismatch(e.target.checked)}
            />
            Currency mismatch
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <input
              type="checkbox"
              checked={rightsUnverified}
              onChange={(e) => setRightsUnverified(e.target.checked)}
            />
            Commercialization rights unverified
          </label>
          {fin?.sharesKind === "CommonOutstanding" && (
            <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <input
                type="checkbox"
                checked={allowBasicSharesAsProxy}
                onChange={(e) => setAllowBasicSharesAsProxy(e.target.checked)}
              />
              Use basic shares as diluted proxy
            </label>
          )}
        </div>
      </div>
    </section>
  );
}

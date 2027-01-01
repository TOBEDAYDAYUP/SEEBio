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
import {
  formatCashBasisLabel,
  formatCatalystKind,
  formatDebtCompleteness,
  formatDebtVerificationTier,
  formatInstrumentLabel,
  formatModelStatusExplanation,
  formatModelStatusLabel,
  formatOcfMethod,
  formatSharesKind,
  humanizeSuppressionReason,
} from "../lib/valuation-labels";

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
  verified: { label: "Disclosed (SEC)", cls: "badge badge-up" },
  verified_zero: { label: "Audited $0", cls: "badge badge-neutral" },
  model_estimate: { label: "Model Estimate", cls: "badge badge-neutral" },
  stale: { label: "Stale (>180d)", cls: "badge badge-down" },
  unavailable: { label: "Unavailable", cls: "badge badge-down" },
  user_assumption: { label: "User Assumption", cls: "badge badge-accent" },
  not_applicable: { label: "N/A", cls: "badge badge-neutral" },
};

function ProvBadge({ p }: { p: ValueProvenance }) {
  const m = PROV_META[p];
  return <span className={`vf-prov-badge ${m.cls}`}>{m.label}</span>;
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
  const defaultIncludeSti = Boolean(fin?.shortTermInvUsd && fin.shortTermInvUsd > 0);
  const [customOpen, setCustomOpen] = useState(false);
  const [includeSti, setIncludeSti] = useState(defaultIncludeSti);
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
  const cashProv: ValueProvenance =
    restrictedOverrideActive && !runway.cashBasisUncertain
      ? "user_assumption"
      : runway.cashBasisUncertain
        ? "unavailable"
        : fin?.cashUsd === null || fin?.cashUsd === undefined
          ? "unavailable"
          : runway.effectiveLiquidityUsd === 0
            ? "verified_zero"
            : "verified";
  const stressAllowed = mcts.modelStatus === "completed";
  const missingPipelineMapping =
    mcts.modelStatus === "no_active_programs" && (fin?.rdUsd ?? 0) > 1_000_000;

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

  const runwayHeadline =
    runway.status === "net_inflow"
      ? "Self-funded (Runway N/A)"
      : runway.status === "uncertain_cash_basis"
        ? "Paused"
        : runway.status === "stale_ocf"
          ? "Paused"
          : runway.status === "unknown"
            ? "Unknown"
            : runway.status === "stale_cash"
              ? "Paused"
              : runway.status === "unavailable_cash"
                ? "Unavailable"
                : runway.runwayMonthsLatest !== null
                  ? `${runway.runwayMonthsLatest.toFixed(1)} mo`
                  : "N/A";

  const runwayBadgeLabel =
    runway.status === "net_inflow"
      ? "Net inflow"
      : runway.status === "uncertain_cash_basis"
        ? "Unclear cash basis"
        : runway.status === "stale_ocf"
          ? "Stale OCF (>180d)"
          : runway.status === "unknown"
            ? "No verified Q OCF"
            : runway.status === "stale_cash"
              ? "Stale cash (>180d)"
              : runway.status === "unavailable_cash"
                ? "No SEC cash"
                : runway.staleCashOverridden
                  ? "Stale cash override"
                  : runway.status === "tight"
                    ? "Tight runway"
                    : "Covers catalyst";

  const activeScenarioCount =
    Number(includeSti !== defaultIncludeSti) +
    Number(completedFinancingStr.trim() !== "") +
    Number(restrictedOverrideStr.trim() !== "") +
    Number(raiseM > 0) +
    Number(delayMonths > 0) +
    Number(costIncreasePct > 0) +
    Number(shelfCapM > 0 || shelfAvailM > 0) +
    Number(debtOverrideStr.trim() !== "") +
    Number(hqOverrideStr.trim() !== "") +
    Number(currencyMismatch) +
    Number(rightsUnverified) +
    Number(allowBasicSharesAsProxy);

  const hasStressOrRaise =
    raiseM > 0 || delayMonths > 0 || costIncreasePct > 0;

  const sharesLabel = formatSharesKind(fin?.sharesKind);
  const cashBasisLabel = formatCashBasisLabel(fin?.cashBasis);

  const exportScenarioJson = () => {
    const payload = {
      ticker: company.ticker,
      asOf,
      scenarioLabel: "INTEGRATED_SCENARIO_ESTIMATE_NOT_TARGET_PRICE",
      cashRunwayStatus: runway.status,
      effectiveLiquidityUsd: runway.effectiveLiquidityUsd,
      debtValuationUsd: debtRes.valuationDebtUsd,
      debtVerificationTier: fin?.debtVerificationTier ?? null,
      commercialDcfUsd: mcts.commercialDcfUsd,
      pipelineMctsMeanUsd: mcts.modelStatus === "completed" ? mcts.pipelineMctsMeanUsd : null,
      pipelineModelStatus: mcts.modelStatus,
      basePerShareUsd: bridgeBase.perShareUsd,
      postFinancingPerShareUsd: bridgePostPrimary.perShareUsd,
      financingAssumptions: { instrument, raiseM, discountPct, feePct, delayMonths, costIncreasePct },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${company.ticker}_scenario_${asOf}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveSnapshot = () => {
    const leg = dilution.convertibleLegs?.ifConverted;
    setSnapshots((prev) => [
      {
        id: String(Date.now()),
        label: `${formatInstrumentLabel(instrument)} $${raiseM}M`,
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
    setIncludeSti(defaultIncludeSti);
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

  const openDebtEditor = () => {
    setCustomOpen(true);
  };

  return (
    <section className="vf-brief">
      <header className="vf-header">
        <div>
          <h2 className="vf-title">Valuation &amp; Scenario Brief</h2>
          <p className="vf-subtitle">
            As of <strong>{asOf}</strong>
            {fin?.cashDate ? ` · SEC cash period ${fin.cashDate}` : ""}
            {allowStaleCash && isCashStale ? " · Stale cash override active" : ""}
          </p>
        </div>
        <div className="vb-head-actions">
          <button
            type="button"
            className={"vf-toggle-btn" + (customOpen ? " is-open" : "")}
            aria-expanded={customOpen}
            onClick={() => setCustomOpen((prev) => !prev)}
          >
            {customOpen ? "Hide Customize Scenario" : "Customize Scenario"}
            {activeScenarioCount > 0 && (
              <span className="vf-count-pill">{activeScenarioCount} active</span>
            )}
          </button>
          {activeScenarioCount > 0 && (
            <button
              type="button"
              className="secondary small"
              onClick={resetAllScenarios}
            >
              Reset
            </button>
          )}
        </div>
      </header>

      {/* Above-the-fold 3-pillar editorial summary */}
      <div className="vf-summary-strip">
        <div className="vf-pillar">
          <div className="vf-pillar-head">
            <span className="vf-eyebrow">Cash Runway</span>
            <span className={runwayBadge}>{runwayBadgeLabel}</span>
          </div>
          <strong className="vf-metric">{runwayHeadline}</strong>
          <p className="vf-pillar-copy">
            {usd(runway.effectiveLiquidityUsd)} available cash
            {cashBasisLabel ? ` (${cashBasisLabel})` : ""} ·{" "}
            {verifiedStandaloneOcf !== null
              ? `${usd(verifiedStandaloneOcf)} quarterly OCF`
              : isOcfStaleFlag
                ? `OCF excluded (stale >180d)`
                : annualProxyOcf !== null
                  ? `FY/4 proxy ${usd(annualProxyOcf)} (unverified Q)`
                  : "no verified quarterly OCF"}
          </p>
          <p className="vf-pillar-meta">
            {nextCatalyst ? (
              <>
                Next catalyst:{" "}
                <strong>
                  {delayMonths > 0 && shiftedCatalystDate
                    ? shiftedCatalystDate
                    : nextCatalyst.date}
                </strong>{" "}
                ({formatCatalystKind(nextCatalyst.kind)}
                {runway.headroomToStartMonths !== null
                  ? ` · ${runway.headroomToStartMonths.toFixed(1)} mo headroom`
                  : ""}
                )
              </>
            ) : (
              "No active future catalyst indexed"
            )}
          </p>
        </div>

        <div className="vf-pillar">
          <div className="vf-pillar-head">
            <span className="vf-eyebrow">Scenario Value / Share</span>
            <span className="vf-quiet-tag">Not a target price</span>
          </div>
          <strong className="vf-metric">
            {fmtPerShare(bridgeBase.perShareUsd)}
          </strong>
          <p className="vf-pillar-copy">
            {marketPrice ? (
              <>
                vs <strong>${marketPrice.toFixed(2)}</strong> market price
                {marketPriceDate ? ` (${marketPriceDate})` : ""}
              </>
            ) : (
              "Market price unavailable"
            )}
            {hasStressOrRaise && bridgePostPrimary.perShareUsd !== null && (
              <>
                {" "}· Post-scenario:{" "}
                <strong>{fmtPerShare(bridgePostPrimary.perShareUsd)}</strong>
              </>
            )}
          </p>
          <p className="vf-pillar-meta">
            {bridgeBase.status === "suppressed"
              ? humanizeSuppressionReason(
                  bridgeBase.suppressionReasons[0] || "Missing required inputs",
                )
              : `${existingShares > 0 ? `${(existingShares / 1e6).toFixed(2)}M ${sharesLabel.toLowerCase()}` : "Shares N/A"}`}
          </p>
        </div>

        <div className="vf-pillar">
          <div className="vf-pillar-head">
            <span className="vf-eyebrow">Asset Value Breakdown</span>
            <span className="vf-quiet-tag">Model estimate</span>
          </div>
          <div className="vf-breakdown-list">
            <div className="vf-breakdown-row">
              <span>Approved drugs (10Y est.)</span>
              <strong>{usd(mcts.commercialDcfUsd)}</strong>
            </div>
            <div className="vf-breakdown-row">
              <span>Clinical pipeline (MCTS)</span>
              <strong>
                {mcts.modelStatus === "completed"
                  ? usd(mcts.pipelineMctsMeanUsd)
                  : missingPipelineMapping
                    ? "Missing pipeline mapping"
                    : formatModelStatusLabel(mcts.modelStatus)}
              </strong>
            </div>
          </div>
          {missingPipelineMapping && (
            <p className="vf-note" style={{ marginTop: "6px", color: "var(--down, #b45309)" }}>
              <strong>Missing Pipeline Mapping:</strong> {usd(fin?.rdUsd)} R&amp;D
              expense reported, but 0 active trials are linked to this ticker in
              the registry index. Do not interpret this as zero pipeline value.
            </p>
          )}
          <p className="vf-pillar-meta">
            {fin?.revenueUsd
              ? `SEC revenue: ${usd(fin.revenueUsd)}`
              : "Pre-revenue or unreported"}
            {company.drugs.length > 0
              ? ` · ${company.drugs.length} FDA drugs`
              : ""}
            {mcts.cliff5ySalesUsd > 0
              ? ` · ${usd(mcts.cliff5ySalesUsd)} expiring in 5Y`
              : ""}
          </p>
        </div>
      </div>

      {/* Collapsible Customize Scenario drawer */}
      {customOpen && (
        <div className="vf-drawer" aria-label="Customize valuation scenario">
          <div className="vf-drawer-group">
            <h3 className="vf-drawer-heading">Cash &amp; Liquidity</h3>
            <div className="vb-controls vf-controls-bare">
              <label className="vb-check">
                <input
                  type="checkbox"
                  checked={includeSti}
                  disabled={!fin?.shortTermInvUsd}
                  onChange={(e) => setIncludeSti(e.target.checked)}
                />
                Include Short-Term Investments (
                {fin?.shortTermInvUsd ? usd(fin.shortTermInvUsd) : "N/A"})
              </label>
              <label className="vb-control-inline">
                Restricted cash ($M)
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder={
                    fin?.cashBasis === "unrestricted_reported"
                      ? "0 (excl.)"
                      : fin?.restrictedCashUsd !== null &&
                          fin?.restrictedCashUsd !== undefined
                        ? String((fin.restrictedCashUsd / 1e6).toFixed(1))
                        : "Unknown"
                  }
                  value={restrictedOverrideStr}
                  onChange={(e) => setRestrictedOverrideStr(e.target.value)}
                />
              </label>
              <label className="vb-control-inline">
                Completed post-period financing ($M)
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={completedFinancingStr}
                  onChange={(e) => setCompletedFinancingStr(e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="vf-drawer-group">
            <div className="vf-drawer-head">
              <h3 className="vf-drawer-heading">
                Financing, Dilution &amp; Trial Stress
              </h3>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="secondary small"
                  onClick={exportScenarioJson}
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  className="secondary small"
                  onClick={saveSnapshot}
                >
                  Save Scenario Snapshot
                </button>
              </div>
            </div>
            <div className="vb-form-grid">
              <label className="vb-field">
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
              <label className="vb-field">
                Planned raise ($M)
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={raiseM}
                  onChange={(e) =>
                    setRaiseM(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>
              <label className="vb-field">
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
                <label className="vb-field">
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
                <label className="vb-field">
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
              <label className="vb-field">
                Fees (%)
                <input
                  type="number"
                  min="0"
                  max="25"
                  step="0.5"
                  value={feePct}
                  onChange={(e) =>
                    setFeePct(
                      Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                    )
                  }
                />
              </label>
              <label className="vb-field vb-field-pair">
                Shelf capacity / avail. ($M)
                <div className="vb-pair">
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
              <label className="vb-field vb-field-pair">
                Trial delay (mo) / cost (+%)
                <div className="vb-pair">
                  <input
                    type="number"
                    min="0"
                    disabled={!stressAllowed}
                    placeholder="Mo"
                    value={delayMonths || ""}
                    onChange={(e) =>
                      onDelayMonthsChange?.(
                        Math.max(0, Number(e.target.value) || 0),
                      )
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
              <p className="vf-note">
                Trial delay and cost stress are unavailable right now:{" "}
                {formatModelStatusExplanation(mcts.modelStatus, mcts.statusReason)}
              </p>
            )}
            {stressAllowed && (costIncreasePct > 0 || delayMonths > 0) && (
              <p className="vf-note">
                Stress applied to future cost cash flows (+{costIncreasePct}%)
                and once per active program stage ({delayMonths} mo →{" "}
                {Math.round(delayMonths / 3)}Q MCTS rounding).{" "}
                {mcts.fixedPolicyStressedMeanUsd !== undefined &&
                  mcts.fixedPolicyStressedMeanUsd !== null &&
                  mcts.pipelineMctsMeanUsd !== null && (
                    <>
                      Fixed baseline policy:{" "}
                      <strong>{usd(mcts.fixedPolicyStressedMeanUsd)}</strong> vs
                      re-optimized MCTS:{" "}
                      <strong>{usd(mcts.pipelineMctsMeanUsd)}</strong> (delta:{" "}
                      {usd(
                        mcts.pipelineMctsMeanUsd -
                          mcts.fixedPolicyStressedMeanUsd,
                      )}
                      ).
                    </>
                  )}
              </p>
            )}
            <p className="vf-note">
              Existing shares:{" "}
              <strong>
                {existingShares > 0
                  ? `${(existingShares / 1e6).toFixed(2)}M (${sharesLabel})`
                  : "Unavailable"}
              </strong>{" "}
              · Net cash proceeds:{" "}
              <strong>{usd(dilution.netCashProceedsUsd)}</strong> (fees:{" "}
              {usd(dilution.feesUsd)})
              {dilution.convertibleLegs ? (
                <>
                  {" "}· Conv. price:{" "}
                  <strong>
                    ${dilution.convertibleLegs.conversionPrice.toFixed(2)}
                  </strong>{" "}
                  · Unconverted: +{usd(dilution.convertibleLegs.unconverted.debtAddedUsd)} debt, 0 new shares · If-Converted:{" "}
                  +{(dilution.convertibleLegs.ifConverted.newShares / 1e6).toFixed(2)}M shares (+
                  {dilution.convertibleLegs.ifConverted.dilutionPct.toFixed(1)}%).
                </>
              ) : (
                <>
                  {" "}· New shares:{" "}
                  <strong>{(dilution.newShares / 1e6).toFixed(2)}M</strong> (+
                  {dilution.dilutionPct.toFixed(1)}%) · Ownership change:{" "}
                  <strong>{dilution.ownershipChangePct.toFixed(2)}%</strong>
                </>
              )}
              {dilution.shelfWarning && (
                <span className="badge badge-down vf-inline-badge">
                  {dilution.shelfWarning}
                </span>
              )}
            </p>
            {dilution.convertibleLegs && (
              <p className="vf-note">
                {dilution.convertibleLegs.simplificationNotice}
              </p>
            )}
          </div>

          <div className="vf-drawer-group">
            <h3 className="vf-drawer-heading">
              Bridge Overrides &amp; Disclosures
            </h3>
            <div className="vb-controls vf-controls-bare">
              <label className="vb-control-inline">
                Debt override ($M)
                <span className="vb-inline-group">
                  <input
                    type="number"
                    min="0"
                    placeholder={
                      debtRes.eligibility === "stale_excluded" &&
                      debtRes.historicalDebtUsd !== null
                        ? `Stale (${(debtRes.historicalDebtUsd / 1e6).toFixed(1)})`
                        : !debtRes.valuationEligible ||
                            debtRes.historicalDebtUsd === null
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
                </span>
              </label>
              <label className="vb-control-inline">
                Unallocated HQ ($M, assumption)
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={hqOverrideStr}
                  onChange={(e) => setHqOverrideStr(e.target.value)}
                />
              </label>
              <label className="vb-check">
                <input
                  type="checkbox"
                  checked={currencyMismatch}
                  onChange={(e) => setCurrencyMismatch(e.target.checked)}
                />
                Currency mismatch
              </label>
              <label className="vb-check">
                <input
                  type="checkbox"
                  checked={rightsUnverified}
                  onChange={(e) => setRightsUnverified(e.target.checked)}
                />
                Commercialization rights unverified
              </label>
              {fin?.sharesKind === "CommonOutstanding" && (
                <label className="vb-check">
                  <input
                    type="checkbox"
                    checked={allowBasicSharesAsProxy}
                    onChange={(e) =>
                      setAllowBasicSharesAsProxy(e.target.checked)
                    }
                  />
                  Use basic shares as diluted proxy
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {snapshots.length > 0 && (
        <div className="tablewrap vf-snapshots">
          <table>
            <thead>
              <tr>
                <th>Saved Scenario</th>
                <th className="num">Delay / Cost</th>
                <th className="num">Headroom</th>
                <th className="num">New Shares</th>
                <th className="num">
                  {instrument === "convertible"
                    ? "Unconv. / If-Conv."
                    : "Post $/sh"}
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
                    {s.perShareIfConvertedUsd !== null &&
                    s.perShareIfConvertedUsd !== undefined
                      ? `${fmtPerShare(s.perSharePrimaryUsd)} / ${fmtPerShare(s.perShareIfConvertedUsd)}`
                      : fmtPerShare(s.perSharePrimaryUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Open Per-Share Equity Bridge */}
      <div className="vf-section">
        <div className="vf-section-head">
          <h3 className="vf-section-title">Per-Share Equity Bridge</h3>
          <span className="vf-quiet-tag">As of {asOf} · Scenario estimate</span>
        </div>
        <div className="tablewrap vf-tablewrap">
          <table>
            <thead>
              <tr>
                <th>Component</th>
                <th>Source</th>
                <th className="num">Base Scenario</th>
                {dilution.convertibleLegs && bridgeIfConverted ? (
                  <>
                    <th className="num">Post (Unconverted)</th>
                    <th className="num">Post (If-Converted)</th>
                  </>
                ) : (
                  <th className="num">Post-Scenario</th>
                )}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Approved Drugs (10Y Est.)</td>
                <td>
                  <ProvBadge p={bridgeBase.provenance.marketed} />
                </td>
                <td className="num">
                  {usd(bridgeBase.components.marketedPvUsd)}
                </td>
                <td className="num">
                  {usd(bridgePostPrimary.components.marketedPvUsd)}
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    {usd(bridgeIfConverted.components.marketedPvUsd)}
                  </td>
                )}
              </tr>
              <tr>
                <td>+ Risk-Adjusted Pipeline (MCTS)</td>
                <td>
                  <ProvBadge p={bridgeBase.provenance.pipeline} />
                </td>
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
                    {bridgeIfConverted.components.riskAdjustedPipelineUsd !==
                    null
                      ? usd(
                          bridgeIfConverted.components.riskAdjustedPipelineUsd,
                        )
                      : "N/A"}
                  </td>
                )}
              </tr>
              <tr>
                <td>+ Unrestricted Cash</td>
                <td>
                  <ProvBadge p={bridgeBase.provenance.cash} />
                </td>
                <td className="num">
                  {usd(bridgeBase.components.grossCashUsd)}
                </td>
                <td className="num">
                  {usd(bridgePostPrimary.components.grossCashUsd)}
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    {usd(bridgeIfConverted.components.grossCashUsd)}
                  </td>
                )}
              </tr>
              <tr>
                <td>− Total Debt</td>
                <td>
                  <ProvBadge p={bridgeBase.provenance.debt} />
                </td>
                <td className="num">
                  {bridgeBase.components.debtUsd !== null
                    ? `−${usd(bridgeBase.components.debtUsd)}`
                    : debtRes.eligibility === "stale_excluded" &&
                        debtRes.historicalDebtUsd !== null
                      ? `Excluded (Hist: ${usd(debtRes.historicalDebtUsd)})`
                      : "Unknown"}
                </td>
                <td className="num">
                  {bridgePostPrimary.components.debtUsd !== null
                    ? `−${usd(bridgePostPrimary.components.debtUsd)}`
                    : debtRes.eligibility === "stale_excluded" &&
                        debtRes.historicalDebtUsd !== null
                      ? `Excluded (Hist: ${usd(debtRes.historicalDebtUsd)})`
                      : "Unknown"}
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    {bridgeIfConverted.components.debtUsd !== null
                      ? `−${usd(bridgeIfConverted.components.debtUsd)}`
                      : debtRes.eligibility === "stale_excluded" &&
                          debtRes.historicalDebtUsd !== null
                        ? `Excluded (Hist: ${usd(debtRes.historicalDebtUsd)})`
                        : "Unknown"}
                  </td>
                )}
              </tr>
              <tr>
                <td>− Unallocated HQ Overhead</td>
                <td>
                  <ProvBadge p={bridgeBase.provenance.hq} />
                </td>
                <td className="num">
                  −{usd(bridgeBase.components.unallocatedHqUsd)}
                </td>
                <td className="num">
                  −{usd(bridgePostPrimary.components.unallocatedHqUsd)}
                </td>
                {bridgeIfConverted && (
                  <td className="num">
                    −{usd(bridgeIfConverted.components.unallocatedHqUsd)}
                  </td>
                )}
              </tr>
              <tr>
                <td>Shares ({sharesLabel})</td>
                <td>
                  <ProvBadge p={bridgeBase.provenance.shares} />
                </td>
                <td className="num">
                  {existingShares > 0
                    ? `${(existingShares / 1e6).toFixed(2)}M`
                    : "N/A"}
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
              <tr className="vf-total-row">
                <td>
                  <strong>Scenario Valuation / Share</strong>
                </td>
                <td className="vf-market-cell">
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

        <div className="vf-disclosures">
          {fin?.reportingCurrency && fin.reportingCurrency !== "USD" && (
            <p className="vf-note">
              <strong>Non-USD reporting currency ({fin.reportingCurrency}):</strong>{" "}
              Original-currency IFRS figures are preserved separately and not mixed directly into USD columns without historical period-end/average FX conversion.
            </p>
          )}
          {bridgeBase.status === "suppressed" && (
            <p className="vf-alert-copy">
              Per-share value suppressed:{" "}
              {bridgeBase.suppressionReasons
                .map(humanizeSuppressionReason)
                .join(" ")}
            </p>
          )}
          {debtRes.eligibility === "stale_excluded" &&
            debtRes.historicalDebtUsd !== null && (
              <p className="vf-note">
                Historical SEC debt ({debtRes.historicalDebtDate || "date unknown"}
                {debtRes.debtAgeDays !== null
                  ? `, ${debtRes.debtAgeDays}d old`
                  : ""}
                ): <strong>{usd(debtRes.historicalDebtUsd)}</strong> — older
                than 180 days, so it is excluded from default valuation (never
                defaulted to $0).{" "}
                <button
                  type="button"
                  className="vf-inline-link"
                  onClick={openDebtEditor}
                >
                  Enter debt assumption
                </button>
              </p>
            )}
          {debtRes.eligibility === "user_override" &&
            debtRes.historicalDebtUsd !== null &&
            debtRes.freshness === "stale" && (
              <p className="vf-note">
                Manual debt assumption active (
                <strong>{usd(debtRes.valuationDebtUsd)}</strong>). Preserved
                historical SEC reference ({debtRes.historicalDebtDate || "date unknown"}
                ): {usd(debtRes.historicalDebtUsd)} (stale &gt;180d).{" "}
                <button
                  type="button"
                  className="vf-inline-link"
                  onClick={() => setDebtOverrideStr("")}
                >
                  Clear override
                </button>
              </p>
            )}
          {(fin?.totalDebtUsd === null || fin?.totalDebtUsd === undefined) &&
            fin?.debtCompleteness?.startsWith("partial_") && (
              <p className="vf-note">
                Partial SEC debt ({fin.debtDate || "period N/A"}): LT{" "}
                <strong>{usd(fin.debtLtUsd)}</strong> / ST{" "}
                <strong>{usd(fin.debtStUsd)}</strong> —{" "}
                {formatDebtCompleteness(fin.debtCompleteness)}.
              </p>
            )}
        </div>

        <details className="vf-audit-details">
          <summary>Verification dependencies &amp; data confidence</summary>
          <p className="muted" style={{ fontSize: "12px", margin: "8px 0 10px" }}>
            Disclosed SEC facts, mathematical calculations, model estimates, and user assumptions are tracked separately. A composite scenario valuation is never labeled fully verified unless every dependency below passes.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "8px", fontSize: "12px" }}>
            <div><strong>Liquidity (Cash):</strong> <ProvBadge p={runway.effectiveLiquidityUsd !== null && !isCashStale && !fin?.cashBasisUncertain ? "verified" : isCashStale ? "stale" : "unavailable"} /></div>
            <div><strong>Financial Debt:</strong> <ProvBadge p={debtRes.provenance} />{fin?.debtVerificationTier && <span className="muted" style={{ marginLeft: "6px", fontSize: "11px" }}>{formatDebtVerificationTier(fin.debtVerificationTier)}</span>}</div>
            <div><strong>Capital Structure:</strong> <span className="badge badge-neutral">{fin?.actualSharesOutstanding ? "Actual + Lifecycle Audit" : "Unverified"}</span></div>
            <div><strong>Drug Ownership Rights:</strong> <span className={`badge ${mcts.modelStatus === "completed" ? "badge-up" : missingPipelineMapping ? "badge-down" : "badge-neutral"}`}>{mcts.modelStatus === "completed" ? "Active Programs Verified" : missingPipelineMapping ? "Missing Pipeline Mapping" : "Unverified / Paused"}</span></div>
            <div><strong>Drug-Level Revenues:</strong> <span className="badge badge-neutral">Model Estimate</span></div>
            <div><strong>Calculation Parity:</strong> <span className="badge badge-up">Calculated (Math)</span></div>
            <div><strong>Reporting Currency:</strong> <span className={`badge ${fin?.reportingCurrency && fin.reportingCurrency !== "USD" ? "badge-down" : "badge-neutral"}`}>{fin?.reportingCurrency || "USD"}</span></div>
            <div><strong>Integrated Valuation:</strong> <span className="badge badge-neutral">Scenario Estimate (Not Target)</span></div>
          </div>
        </details>

        <details className="vf-audit-details">
          <summary>Sources &amp; audit details</summary>
          <dl className="vf-audit-grid">
            <div>
              <dt>Cash filing</dt>
              <dd>
                {fin?.cashDate || "Unavailable"}
                {fin?.cashFiledDate ? ` (filed ${fin.cashFiledDate})` : ""}
                {cashBasisLabel ? ` · ${cashBasisLabel}` : ""}
              </dd>
            </div>
            <div>
              <dt>Operating cash flow method</dt>
              <dd>
                {formatOcfMethod(fin?.ocfMethod)}
                {fin?.ocfMethod && (
                  <>
                    {" "}
                    <code className="vf-code">{fin.ocfMethod}</code>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Quarterly OCF average</dt>
              <dd>
                {strict4qAvg !== null
                  ? `4Q average: ${usd(strict4qAvg)}`
                  : partialAvg && partialAvg.n > 0
                    ? `${partialAvg.n}Q partial average: ${usd(partialAvg.avg)}`
                    : "Unavailable"}
                {isOcfStaleFlag && fin?.ocfStaleQPeriod
                  ? ` · excluded stale ${fin.ocfStaleQPeriod} (${usd(fin.ocfStaleQUsd)})`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>Debt disclosure</dt>
              <dd>
                {formatDebtCompleteness(fin?.debtCompleteness)}
                {fin?.debtVerificationTier
                  ? ` · ${formatDebtVerificationTier(fin.debtVerificationTier)}`
                  : ""}
                {fin?.debtDate ? ` · ${fin.debtDate}` : ""}
                {fin?.debtCompleteness && (
                  <>
                    {" "}
                    <code className="vf-code">{fin.debtCompleteness}</code>
                  </>
                )}
                {fin?.debtAuditNote && (
                  <div className="muted" style={{ fontSize: "11px", marginTop: "2px" }}>
                    {fin.debtAuditNote}
                  </div>
                )}
              </dd>
            </div>
            <div>
              <dt>Share count basis</dt>
              <dd>
                {sharesLabel}
                {fin?.sharesKind && (
                  <>
                    {" "}
                    <code className="vf-code">{fin.sharesKind}</code>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Pipeline simulation status</dt>
              <dd>{formatModelStatusExplanation(mcts.modelStatus, mcts.statusReason)}</dd>
            </div>
          </dl>
        </details>
      </div>
    </section>
  );
}

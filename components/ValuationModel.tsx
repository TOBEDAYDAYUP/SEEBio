"use client";
import { DeepSimulation, useWorkspaceStorage } from "./WorkspaceSync";
import {
  Fragment,
  useRef,
  useId,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";
import Link from "next/link";
import {
  formatQualityUsd,
  modelCompanyProducts,
  runCompanyMcts,
  tenYearDcf,
  wilsonCi95,
  type CompanyValuationSummary,
  type DataQualityGrade,
  type ScenarioMode,
} from "../lib/valuation";
import { SpotIllustration } from "./SpotIllustration";
import { ValuationBrief } from "./ValuationBrief";

function usd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

type FocusItem = {
  kind: "product" | "pipeline";
  key: string;
  name: string;
  stage: string;
  archetype: string;
  expiry: string;
  sales: number;
  salesLow?: number | null;
  salesHigh?: number | null;
  margin: number;
  pos: number;
  value: number;
  valueLow?: number | null;
  valueHigh?: number | null;
  qualityGrade: DataQualityGrade;
  qualityLabel: string;
  visits: number | null;
  visitSharePct: number;
  eligiblePatients: number;
  treatedSharePct: number;
  annualPriceUsd: number;
  runwayYears: number;
  decayAfterCliff: number;
  source: string;
};

export function CompanyValuationDesk({
  company,
  trials,
  asOf,
  initialAsset = "",
  marketPrice = null,
  marketPriceDate = null,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  initialAsset?: string;
  marketPrice?: number | null;
  marketPriceDate?: string | null;
}) {
  // Don't replace a live ranking with a different precomputed list mid-click.
  const [precomputed, setPrecomputed] = useState<Partial<
    Record<ScenarioMode, CompanyValuationSummary>
  > | null>(process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1" ? {} : null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1") return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setPrecomputed({});
    }, 4000);
    fetch(`/api/mcts/${encodeURIComponent(company.id)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!controller.signal.aborted) setPrecomputed(d?.scenarios ?? {});
      })
      .catch(() => {
        if (!controller.signal.aborted) setPrecomputed({});
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [company.id]);

  if (!precomputed)
    return (
      <section className="panel" role="status">
        Loading drug and trial estimates…
      </section>
    );
  return (
    <ValuationResults
      company={company}
      trials={trials}
      asOf={asOf}
      initialAsset={initialAsset}
      marketPrice={marketPrice}
      marketPriceDate={marketPriceDate}
      precomputed={precomputed}
    />
  );
}

function ValuationResults({
  company,
  trials,
  asOf,
  initialAsset,
  marketPrice,
  marketPriceDate,
  precomputed,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  initialAsset: string;
  marketPrice?: number | null;
  marketPriceDate?: string | null;
  precomputed: Partial<Record<ScenarioMode, CompanyValuationSummary>>;
}) {
  const storage = useWorkspaceStorage();
  const [scenario, setScenario] = useState<ScenarioMode>("baseline");
  const [ratePct, setRatePct] = useState(10);
  const canRunDeep = useContext(DeepSimulation);
  const [requestedBudget, setBudget] = useState(512);
  const budget = canRunDeep ? requestedBudget : Math.min(requestedBudget, 2048);
  const [forceLive, setForceLive] = useState(false);
  const [allowStaleCash, setAllowStaleCash] = useState(false);
  const [customCostPct, setCustomCostPct] = useState<number | undefined>(undefined);
  const [customDelayMo, setCustomDelayMo] = useState<number | undefined>(undefined);
  const effectiveCostPct =
    customCostPct !== undefined ? customCostPct : scenario === "cost" ? 35 : 0;
  const effectiveDelayMo =
    customDelayMo !== undefined ? customDelayMo : scenario === "delay" ? 6 : 0;
  const modeledProducts = useMemo(
    () => modelCompanyProducts(company, asOf, ratePct / 100),
    [company, asOf, ratePct],
  );

  const hasCustomStress =
    customCostPct !== undefined || customDelayMo !== undefined;
  const stored =
    !forceLive && !allowStaleCash && !hasCustomStress && ratePct === 10
      ? precomputed[scenario]
      : undefined;

  const liveMcts = useMemo(() => {
    if (stored) return null;
    return runCompanyMcts(company, trials, modeledProducts, {
      scenario,
      discountRate: ratePct / 100,
      budget,
      paths: 200,
      seed: 42,
      asOf,
      allowStaleCash,
      costIncreasePct: customCostPct,
      delayMonths: customDelayMo,
    });
  }, [
    stored,
    company,
    trials,
    modeledProducts,
    scenario,
    ratePct,
    budget,
    asOf,
    allowStaleCash,
    customCostPct,
    customDelayMo,
  ]);

  const mcts = stored ?? liveMcts!;
  const isCompleted = mcts.modelStatus === "completed" && mcts.paths > 0;

  const items: FocusItem[] = useMemo(() => {
    const prods: FocusItem[] = modeledProducts
      .slice()
      .sort((a, b) => b.estDcfUsd - a.estDcfUsd)
      .slice(0, 40)
      .map((p) => ({
        kind: "product",
        key: "p:" + p.key,
        name: p.drug.name,
        stage: `${p.drug.regulatoryPathway || p.drug.applType || "FDA"} · ${p.drug.status || "Listed"}`,
        archetype: p.archetype.name,
        expiry: p.drug.protectionExpiry || (p.drug.regulatoryPathway?.includes("351(k)") ? "Biosimilar (No 12Y)" : "Unverified"),
        sales: p.estSalesUsd,
        salesLow: p.salesRangeLowUsd,
        salesHigh: p.salesRangeHighUsd,
        margin: p.estMarginPct,
        pos: 100,
        value: p.estDcfUsd,
        valueLow: p.dcfRangeLowUsd,
        valueHigh: p.dcfRangeHighUsd,
        qualityGrade: p.qualityGrade,
        qualityLabel: p.qualityLabel,
        visits: null,
        visitSharePct: 0,
        eligiblePatients: p.eligiblePatients,
        treatedSharePct: p.treatedSharePct,
        annualPriceUsd: p.annualPriceUsd,
        runwayYears:
          p.remainingProtectionYears !== null
            ? Math.max(0, Number(p.remainingProtectionYears.toFixed(1)))
            : 0,
        decayAfterCliff: p.decayAfterCliff,
        source: p.drug.source,
      }));
    const pipes: FocusItem[] = mcts.programs.map((prog) => ({
      kind: "pipeline",
      key: "t:" + prog.id,
      name: prog.label,
      stage: prog.stageLabel,
      archetype: prog.archetype.name,
      expiry: "~9Y post-launch",
      sales: prog.peakSalesUsd,
      salesLow: prog.peakSalesUsd * 0.65,
      salesHigh: prog.peakSalesUsd * 1.35,
      margin: prog.marginPct,
      pos: prog.cumulativePosPct,
      value: prog.analyticRnpvUsd,
      valueLow: prog.analyticRnpvUsd > 0 ? prog.analyticRnpvUsd * 0.65 : null,
      valueHigh: prog.analyticRnpvUsd > 0 ? prog.analyticRnpvUsd * 1.35 : null,
      qualityGrade: "C",
      qualityLabel: "Grade C · Modeled",
      visits: prog.mctsVisits,
      visitSharePct: prog.visitSharePct ?? 0,
      eligiblePatients: prog.eligiblePatients,
      treatedSharePct: prog.treatedSharePct,
      annualPriceUsd: prog.annualPriceUsd,
      runwayYears: 9,
      decayAfterCliff: prog.archetype.decayAfterCliff,
      source: `https://clinicaltrials.gov/study/${prog.trialId}`,
    }));
    return [...pipes, ...prods];
  }, [modeledProducts, mcts.programs]);

  const calculatorId = useId();
  const selectedRow = useRef<HTMLTableRowElement>(null);
  const [selection, select] = useState<{ context: string; key: string }>();
  const context = JSON.stringify([company.id, initialAsset]);
  const target = initialAsset.toLowerCase();
  const active =
    selection?.context === context
      ? items.find((item) => item.key === selection.key)
      : target
        ? items.find(
            (item) =>
              item.name.toLowerCase() === target ||
              item.key.toLowerCase().includes(target),
          )
        : undefined;

  useEffect(() => {
    const row = selectedRow.current;
    if (!row) return;
    const box = row.getBoundingClientRect();
    if (box.top < 76 || box.bottom + 280 > window.innerHeight) {
      row.scrollIntoView({ block: "start" });
    }
  }, [active?.key, context]);

  const assetKey = company.id + ":" + active?.key;
  const overrideKey = "seebio-valuations";
  function overrides() {
    try {
      return JSON.parse(storage.getItem(overrideKey) || "{}") || {};
    } catch {
      return {};
    }
  }
  const [scenarios, setScenarios] = useState<
    Record<string, Record<string, string>>
  >({});
  const [saveIssue, setSaveIssue] = useState(false);
  useEffect(() => setScenarios(overrides()), [storage]);
  const saved = scenarios[assetKey] || {};
  function customize(field?: string, value = "") {
    const next = { ...overrides() };
    if (field) next[assetKey] = { ...saved, [field]: value };
    else delete next[assetKey];
    setScenarios(next);
    try {
      storage.setItem(overrideKey, JSON.stringify(next));
      setSaveIssue(false);
    } catch {
      setSaveIssue(true);
    }
  }
  const patients = saved.patients ?? Math.round(active?.eligiblePatients ?? 0);
  const share = saved.share ?? Number(active?.treatedSharePct.toFixed(1) ?? 0);
  const price = saved.price ?? Math.round(active?.annualPriceUsd ?? 0);
  const margin = saved.margin ?? Number(active?.margin.toFixed(1) ?? 0);
  const runway = saved.runway ?? Number(active?.runwayYears.toFixed(1) ?? 0);
  const pos = saved.pos ?? Number(active?.pos.toFixed(1) ?? 0);

  const ePat = Math.max(0, Number(patients) || 0);
  const eShare = Math.max(0, Math.min(100, Number(share) || 0)) / 100;
  const ePrice = Math.max(0, Number(price) || 0);
  const eMargin = Math.max(0, Math.min(100, Number(margin) || 0));
  const eRunway = Math.max(0, Number(runway) || 0);
  const ePos = Math.max(0, Math.min(100, Number(pos) || 0)) / 100;
  const grossSales = ePat * eShare * ePrice;
  const customDcf =
    tenYearDcf(
      grossSales,
      eMargin,
      eRunway,
      active?.decayAfterCliff ?? 0.35,
      ratePct / 100,
    ) * ePos;

  const totalCombinedUsd = isCompleted && mcts.pipelineMctsMeanUsd !== null
    ? mcts.commercialDcfUsd + Math.max(0, mcts.pipelineMctsMeanUsd)
    : null;
  const sec = company.financials;
  const ci95 =
    isCompleted && mcts.pipelineMctsSeUsd !== null
      ? mcts.pipelineMctsSeUsd * 1.96
      : null;
  const rnpvCi95 =
    isCompleted && mcts.pipelineRnpvPolicySeUsd !== null
      ? mcts.pipelineRnpvPolicySeUsd * 1.96
      : null;
  const policyDeltaUsd =
    isCompleted &&
    mcts.pipelineMctsMeanUsd !== null &&
    mcts.pipelineRnpvPolicyMeanUsd !== null
      ? mcts.policyDiffMeanUsd !== null
        ? mcts.policyDiffMeanUsd
        : mcts.pipelineMctsMeanUsd - mcts.pipelineRnpvPolicyMeanUsd
      : null;
  const policyDeltaCi95 =
    isCompleted && mcts.policyDiffSeUsd !== null
      ? mcts.policyDiffSeUsd * 1.96
      : null;
  const mctsRuinCi =
    isCompleted && mcts.cashDepletionRatePct !== null
      ? wilsonCi95(
          Math.round((mcts.cashDepletionRatePct / 100) * mcts.paths),
          mcts.paths,
        )
      : null;
  const rnpvRuinCi =
    isCompleted && mcts.rnpvDepletionRatePct !== null
      ? wilsonCi95(
          Math.round((mcts.rnpvDepletionRatePct / 100) * mcts.paths),
          mcts.paths,
        )
      : null;
  const statusBadgeLabel: Record<string, string> = {
    completed: `${mcts.paths.toLocaleString("en-US")} Scenarios`,
    unavailable_cash: "Unavailable Cash",
    stale_cash: "Stale Cash (>180d)",
    uncertain_cash_basis: "Uncertain Cash Basis",
    unverified_pipeline_rights: "Unverified Pipeline Rights",
    data_anomaly: "Data Anomaly",
    no_active_programs: "No Active Programs",
    not_covered: "Not Covered",
  };
  const plainPriority = !isCompleted
    ? mcts.statusReason || mcts.mctsOptimalAction
    : mcts.mctsOptimalAction.startsWith("Advance ")
      ? "Top R&D priority: " + mcts.mctsOptimalAction.slice("Advance ".length)
      : mcts.mctsOptimalAction.includes("Preserve R&D cash")
        ? "Hold R&D cash — wait for stronger economics"
        : mcts.mctsOptimalAction;
  const bb = mcts.budgetBreakdown;
  const excl = mcts.excludedPrograms;
  const scenarioCountLabel = isCompleted
    ? `${mcts.paths.toLocaleString("en-US")} Scenarios`
    : statusBadgeLabel[mcts.modelStatus] || mcts.modelStatus;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        minWidth: 0,
        gap: "18px",
      }}
    >
      <ValuationBrief
        company={company}
        trials={trials}
        asOf={asOf}
        mcts={mcts}
        marketPrice={marketPrice}
        marketPriceDate={marketPriceDate}
        allowStaleCash={allowStaleCash}
        costIncreasePct={effectiveCostPct}
        delayMonths={effectiveDelayMo}
        onCostIncreaseChange={(pct) => setCustomCostPct(pct)}
        onDelayMonthsChange={(mo) => setCustomDelayMo(mo)}
        onResetStress={() => {
          setCustomCostPct(undefined);
          setCustomDelayMo(undefined);
          setScenario("baseline");
          setForceLive(false);
        }}
      />

      <div className="kpigrid">
        <div className="kpicard">
          <span>Reported Revenue &amp; Cash</span>
          <strong>
            {sec?.revenueUsd ? usd(sec.revenueUsd) : "Pre-revenue / Unreported"}
          </strong>
          <small>
            {sec
              ? `SEC (${sec.cashPeriod || sec.period}${sec.cashDate ? ` · ${sec.cashDate}` : ""}) · Cash ${sec.cashUsd !== null ? usd(sec.cashUsd) : "N/A"}${bb?.cashStale ? " (Stale)" : ""}`
              : "No SEC filing indexed"}
          </small>
        </div>
        <div className="kpicard">
          <span>
            Est. Approved Drugs Value{" "}
            <em className="badge badge-neutral">10Y Est.</em>
          </span>
          <strong>{usd(mcts.commercialDcfUsd)}</strong>
          <small>
            {company.drugs.length} FDA drugs · {usd(mcts.cliff5ySalesUsd)} sales
            expiring in 5Y
          </small>
        </div>
        <div className="kpicard">
          <span>
            Est. Clinical Pipeline Value{" "}
            <em
              className={
                isCompleted ? "badge badge-accent" : "badge badge-neutral"
              }
            >
              {scenarioCountLabel}
            </em>
          </span>
          <strong>
            {isCompleted ? usd(mcts.pipelineMctsMeanUsd) : "N/A"}
          </strong>
          <small>
            {isCompleted && mctsRuinCi
              ? `Cash shortfall: ${mctsRuinCi.ratePct.toFixed(1)}% (95% CI ${mctsRuinCi.lowPct.toFixed(1)}%–${mctsRuinCi.highPct.toFixed(1)}%) · Static rNPV policy: ${usd(mcts.pipelineRnpvPolicyMeanUsd)}`
              : statusBadgeLabel[mcts.modelStatus] || mcts.modelStatus}
          </small>
        </div>
        <div className="kpicard">
          <span>
            Total Estimated Drug Value{" "}
            <em className="badge badge-neutral">Combined Est.</em>
          </span>
          <strong>
            {totalCombinedUsd !== null
              ? usd(totalCombinedUsd)
              : `${usd(mcts.commercialDcfUsd)} (comm. only)`}
          </strong>
          <small>{plainPriority}</small>
        </div>
      </div>

      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>Pipeline Stress Test &amp; R&amp;D Cash Simulator</h2>
            <p
              className="muted"
              style={{ fontSize: "13px", margin: "6px 0 0" }}
            >
              {isCompleted
                ? `Simulates ${mcts.paths.toLocaleString("en-US")} clinical trial paths (${mcts.rollouts.toLocaleString("en-US")} rollouts/decision, ${mcts.programs.length} active programs) using separate spendable-cash and valuation-reward ledgers.`
                : `Status: ${statusBadgeLabel[mcts.modelStatus] || mcts.modelStatus} — ${mcts.statusReason || "Simulation paused rather than reporting zero risk."}`}
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span
              className={
                isCompleted
                  ? stored
                    ? "badge badge-up"
                    : "badge badge-accent"
                  : "badge badge-down"
              }
            >
              {isCompleted
                ? stored
                  ? `${mcts.paths.toLocaleString("en-US")} Precomputed`
                  : `${mcts.paths.toLocaleString("en-US")} Live`
                : statusBadgeLabel[mcts.modelStatus] || mcts.modelStatus}
            </span>
            <span className="badge badge-neutral">
              R&amp;D Budget:{" "}
              {mcts.cashBudgetUsd !== null ? usd(mcts.cashBudgetUsd) : "N/A"}
            </span>
            <span className="badge badge-neutral">
              {mcts.modelVersion || "p0-v2"}
            </span>
          </div>
        </div>
        <div className="toolbar" style={{ marginBottom: "6px" }}>
          <label>
            What-if scenario
            <select
              value={scenario}
              onChange={(e) => {
                setScenario(e.target.value as ScenarioMode);
                setCustomCostPct(undefined);
                setCustomDelayMo(undefined);
              }}
            >
              <option value="baseline">Base Case (Normal Conditions)</option>
              <option value="cost">Trial Costs Jump (+35%)</option>
              <option value="delay">Clinical Delays (+6 Months, Once/Program)</option>
              <option value="tight">Tighter R&amp;D Cash (-50%)</option>
            </select>
          </label>
          <label>
            Annual discount rate
            <select
              value={ratePct}
              onChange={(e) => setRatePct(Number(e.target.value))}
            >
              <option value={8}>8% (Lower Risk / Large Pharma)</option>
              <option value={10}>10% (Standard Bio-Pharma)</option>
              <option value={12}>12% (Conservative)</option>
              <option value={15}>15% (High-Risk Biotech)</option>
            </select>
          </label>
          {bb?.cashStale && !bb.futureDisclosure && bb.cashAvailableUsd !== null && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                alignSelf: "end",
                fontSize: "12.5px",
              }}
            >
              <input
                type="checkbox"
                checked={allowStaleCash}
                onChange={(e) => setAllowStaleCash(e.target.checked)}
              />
              Override stale cash warning
            </label>
          )}
          {(forceLive || allowStaleCash) &&
            ratePct === 10 &&
            precomputed[scenario] && (
              <button
                type="button"
                className="secondary small"
                style={{ alignSelf: "end" }}
                onClick={() => {
                  setForceLive(false);
                  setAllowStaleCash(false);
                }}
              >
                Reset to{" "}
                {precomputed[scenario]!.paths.toLocaleString("en-US")}-path
                baseline
              </button>
            )}
        </div>

        {bb && (
          <div
            className="muted"
            style={{ fontSize: "12.5px", margin: "6px 0 12px" }}
          >
            <strong>Budget Formula:</strong> Available Cash{" "}
            {bb.cashAvailableUsd !== null ? usd(bb.cashAvailableUsd) : "N/A"} ×{" "}
            {(bb.allocationRatio * 100).toFixed(0)}% allocation +{" "}
            {usd(bb.externalFinancingUsd)} external financing ×{" "}
            {bb.tightMultiplier}× stress ={" "}
            <strong>
              {bb.budgetUsd !== null ? usd(bb.budgetUsd) : "Unavailable"}
            </strong>{" "}
            · Asset sale inflow: {(bb.assetSalePct * 100).toFixed(0)}% (10Y DCF
            excluded from spendable cash)
            {bb.cashDate
              ? ` · Cash date: ${bb.cashDate}${bb.cashAgeDays !== null ? ` (${bb.cashAgeDays}d old)` : ""}`
              : ""}
            {allowStaleCash && bb.cashStale ? " · STALE OVERRIDE ACTIVE" : ""}
          </div>
        )}

        {isCompleted && mctsRuinCi && rnpvRuinCi ? (
          <>
            <div className="outcome-grid">
              <div className="outcome-card">
                <span>Bear Case (Bottom 10%)</span>
                <strong>{usd(mcts.pipelineP10Usd)}</strong>
                <small>If key clinical trials fail or stall</small>
              </div>
              <div className="outcome-card outcome-mid">
                <span>Typical Outcome (Median)</span>
                <strong>{usd(mcts.pipelineP50Usd)}</strong>
                <small>
                  Middle outcome across {mcts.paths.toLocaleString("en-US")}{" "}
                  runs
                </small>
              </div>
              <div className="outcome-card">
                <span>Bull Case (Top 10%)</span>
                <strong>{usd(mcts.pipelineP90Usd)}</strong>
                <small>If late-stage trials succeed smoothly</small>
              </div>
            </div>

            <details className="sim-details" open>
              <summary>
                Model Comparison, Statistical Confidence &amp; Fairness Audit
              </summary>
              <div className="tablewrap" style={{ margin: "10px 0" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Model / Policy</th>
                      <th className="num">Mean Value</th>
                      <th className="num">95% MC CI</th>
                      <th className="num">
                        Cash Depletion (Wilson 95% CI)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Unconstrained Analytic rNPV (Sum)</td>
                      <td className="num">
                        <strong>{usd(mcts.pipelineStaticRnpvUsd)}</strong>
                      </td>
                      <td className="num muted">Deterministic</td>
                      <td className="num muted">Ignores cash limit</td>
                    </tr>
                    <tr>
                      <td>Static rNPV Policy (Cash-Constrained)</td>
                      <td className="num">
                        <strong>{usd(mcts.pipelineRnpvPolicyMeanUsd)}</strong>
                      </td>
                      <td className="num">
                        {rnpvCi95 !== null ? `±${usd(rnpvCi95)}` : "—"}
                      </td>
                      <td className="num">
                        {rnpvRuinCi.ratePct.toFixed(1)}% [
                        {rnpvRuinCi.lowPct.toFixed(1)}%,{" "}
                        {rnpvRuinCi.highPct.toFixed(1)}%]
                      </td>
                    </tr>
                    <tr>
                      <td>
                        Dynamic MCTS Policy (
                        {mcts.rollouts.toLocaleString("en-US")} rollouts)
                      </td>
                      <td className="num">
                        <strong>{usd(mcts.pipelineMctsMeanUsd)}</strong>
                      </td>
                      <td className="num">
                        {ci95 !== null ? `±${usd(ci95)}` : "—"}
                      </td>
                      <td className="num">
                        {mctsRuinCi.ratePct.toFixed(1)}% [
                        {mctsRuinCi.lowPct.toFixed(1)}%,{" "}
                        {mctsRuinCi.highPct.toFixed(1)}%]
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <strong>Paired Lift (MCTS − Static rNPV)</strong>
                      </td>
                      <td className="num">
                        <strong>{usd(policyDeltaUsd)}</strong>
                      </td>
                      <td className="num">
                        {policyDeltaCi95 !== null
                          ? `±${usd(policyDeltaCi95)}`
                          : "—"}
                      </td>
                      <td className="num muted">
                        SE ±{mctsRuinCi.sePct.toFixed(2)}% (n=
                        {mcts.paths.toLocaleString("en-US")})
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
          <p
            className="muted"
            style={{ fontSize: "12.5px", marginBottom: "10px" }}
          >
            <strong>Engine Provenance:</strong>{" "}
            {stored
              ? "Offline Python precomputed database (scripts/precompute-mcts.py → database/mcts.sqlite)."
              : "Live TypeScript mirror (lib/valuation.ts) matching the offline Python equations."}{" "}
            <strong>Fairness Checks:</strong> Active deduplicated trials only (excludes Completed/Terminated/Withdrawn &amp; Healthy PK studies); identical quarterly cash flows &amp; discounting; paired Common Random Numbers (zero lookahead); overhead survival reserve on Static rNPV policy. Reported confidence intervals reflect <em>Monte Carlo sampling error only</em> (parameter uncertainty not included).{" "}
            <Link href="/workspace?view=methodology">Read full Methodology →</Link>
          </p>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <label>
              Custom live simulation depth
              <select
                value={budget}
                onChange={(e) => {
                  setBudget(Number(e.target.value));
                  setForceLive(true);
                }}
              >
                <option value={512}>512 rollouts (Fast)</option>
                <option value={2048}>2,048 rollouts (Deep)</option>
                <option value={4096} disabled={!canRunDeep}>
                  4,096 rollouts ({canRunDeep ? "Max" : "Pro"})
                </option>
              </select>
            </label>
          </div>
        </details>
          </>
        ) : (
          <div
            className="muted"
            style={{
              padding: "14px",
              borderRadius: "10px",
              border: "1px dashed var(--line)",
              marginBottom: "10px",
              fontSize: "13px",
            }}
          >
            <strong>
              No model result ({statusBadgeLabel[mcts.modelStatus] || mcts.modelStatus}):
            </strong>{" "}
            {mcts.statusReason || "Required inputs are unavailable or stale."}{" "}
            Risk is intentionally shown as <strong>N/A</strong> rather than 0%.
          </div>
        )}

        {excl && excl.totalTrials > 0 && (
          <details className="sim-details" style={{ marginTop: "10px" }}>
            <summary>
              Trial Filtering Audit ({excl.includedPrograms} included ·{" "}
              {excl.totalTrials - excl.includedPrograms} excluded of{" "}
              {excl.totalTrials})
            </summary>
            <p className="muted" style={{ fontSize: "12.5px", margin: "8px 0" }}>
              Inactive/terminated/withdrawn/suspended:{" "}
              <strong>{excl.excludedInactive}</strong> · Healthy volunteer PK:{" "}
              <strong>{excl.excludedHealthyPk}</strong>
              {excl.excludedComparatorOrBackground !== undefined && (
                <>
                  {" "}· Comparator/background only:{" "}
                  <strong>{excl.excludedComparatorOrBackground}</strong>
                </>
              )}
              {excl.excludedThirdPartyOwned !== undefined && (
                <>
                  {" "}· Third-party owned:{" "}
                  <strong>{excl.excludedThirdPartyOwned}</strong>
                </>
              )}
              {excl.excludedVerifiedAssetAssociation !== undefined && (
                <>
                  {" "}· Asset association only (unverified rights):{" "}
                  <strong>{excl.excludedVerifiedAssetAssociation}</strong>
                </>
              )}
              {excl.excludedInferredSponsorAssociation !== undefined && (
                <>
                  {" "}· Inferred sponsor association (orgStudyId only):{" "}
                  <strong>{excl.excludedInferredSponsorAssociation}</strong>
                </>
              )}
              {excl.excludedPartneredUnverifiedSplit !== undefined && (
                <>
                  {" "}· Partnered (unverified split):{" "}
                  <strong>{excl.excludedPartneredUnverifiedSplit}</strong>
                </>
              )}
              {excl.excludedUnverifiedOwnership !== undefined && (
                <>
                  {" "}· Unverified ownership:{" "}
                  <strong>{excl.excludedUnverifiedOwnership}</strong>
                </>
              )}
              {" "}· Duplicate canonical assets:{" "}
              <strong>{excl.excludedDuplicateStem}</strong> · Truncated above
              16-program cap: <strong>{excl.excludedTruncatedOverCap}</strong>
            </p>
            {(mcts.rightsCoverage ?? excl.rightsCoverage) && (() => {
              const rc = (mcts.rightsCoverage ?? excl.rightsCoverage)!;
              return (
                <p className="muted" style={{ fontSize: "12.5px", margin: "4px 0 8px" }}>
                  <strong>Rights Coverage:</strong>{" "}
                  {rc.verifiedEconomicRightsTrials}/{rc.totalActiveNonPkTrials} active non-PK trials verified
                  {rc.valuationCoveragePct !== null ? ` (${rc.valuationCoveragePct.toFixed(1)}%)` : ""}
                  {" "}· {rc.exclusionDisclosure}
                </p>
              );
            })()}
            {excl.samples.length > 0 && (
              <div style={{ fontSize: "12px", maxHeight: "140px", overflow: "auto" }}>
                {excl.samples.slice(0, 20).map((s, idx) => (
                  <div key={`${s.id}-${idx}`} className="muted">
                    <code>{s.id}</code> — {s.reason}
                  </div>
                ))}
              </div>
            )}
          </details>
        )}
      </section>

      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>
              Valuation Breakdown by Drug &amp; Clinical Trial (
              {mcts.programs.length} pipeline +{" "}
              {Math.min(40, modeledProducts.length)} approved)
            </h2>
          </div>
          <small className="muted">
            Select a row to adjust assumptions and estimate 10-year value.
          </small>
        </div>
        {items.length ? (
          <div
            className="tablewrap compact-table valuation-rows"
            style={{ marginBottom: 0 }}
          >
            <table>
              <thead>
                <tr>
                  <th>Drug / Trial Program</th>
                  <th>Patent / Protection</th>
                  <th className="num">Est. Annual Sales</th>
                  <th className="num">Approval Odds</th>
                  <th className="num">Est. 10Y Value</th>
                  <th className="num">R&amp;D Priority</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const selected = active?.key === item.key;
                  return (
                    <Fragment key={item.key}>
                      <tr
                        ref={selected ? selectedRow : undefined}
                        className="clickable-row"
                        style={{
                          background: selected
                            ? "var(--active-surface)"
                            : undefined,
                        }}
                        onClick={() =>
                          select({ context, key: selected ? "" : item.key })
                        }
                      >
                        <td className="col-asset">
                          <button
                            type="button"
                            className="calc-open"
                            aria-expanded={selected}
                            aria-controls={selected ? calculatorId : undefined}
                          >
                            <span aria-hidden="true">›</span>
                            {item.name}
                          </button>
                          <small className="subline">
                            <span
                              className="badge badge-neutral"
                              style={{ marginRight: "6px" }}
                            >
                              {item.stage}
                            </span>
                            {item.archetype}
                          </small>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>{item.expiry}</td>
                        <td className="num">
                          <strong>
                            {item.kind === "product"
                              ? formatQualityUsd(
                                  item.sales,
                                  item.qualityGrade,
                                  item.salesLow,
                                  item.salesHigh,
                                )
                              : formatQualityUsd(
                                  item.sales,
                                  "C",
                                  item.salesLow,
                                  item.salesHigh,
                                )}
                          </strong>
                          <small className="subline">
                            {item.qualityLabel}
                            {item.qualityGrade !== "E" && item.sales > 0
                              ? ` · ${item.margin.toFixed(0)}% margin`
                              : ""}
                          </small>
                        </td>
                        <td className="num">
                          {item.kind === "product" ? (
                            <span className="badge badge-up">Approved</span>
                          ) : (
                            `${item.pos.toFixed(0)}%`
                          )}
                        </td>
                        <td className="num">
                          <strong>
                            {item.kind === "pipeline" && item.value < 0
                              ? usd(item.value)
                              : formatQualityUsd(
                                  item.value,
                                  item.qualityGrade,
                                  item.valueLow,
                                  item.valueHigh,
                                )}
                          </strong>
                        </td>
                        <td className="num">
                          {item.visits !== null ? (
                            <span style={{ whiteSpace: "nowrap" }}>
                              <span className="badge badge-accent">
                                {item.visitSharePct.toFixed(0)}% focus
                              </span>
                              <span className="mcts-bar" aria-hidden="true">
                                <i
                                  style={{
                                    width: `${Math.min(100, item.visitSharePct * 2)}%`,
                                  }}
                                />
                              </span>
                            </span>
                          ) : (
                            <span className="badge badge-neutral">
                              Marketed
                            </span>
                          )}
                        </td>
                      </tr>
                      {selected && active && (
                        <tr className="calc-detail">
                          <td colSpan={6}>
                            <section id={calculatorId} className="calc-inline">
                              <div
                                className="section-title"
                                style={{ marginTop: 0 }}
                              >
                                <div>
                                  <h2>{active.name} — Scenario calculator</h2>
                                  <p
                                    className="muted"
                                    style={{
                                      fontSize: "13px",
                                      margin: "6px 0 0",
                                    }}
                                  >
                                    {active.kind === "pipeline"
                                      ? "Clinical Pipeline Program"
                                      : "Approved Drug"}{" "}
                                    · {active.archetype}. Changes update this
                                    scenario only. The table keeps its original
                                    estimates.
                                  </p>
                                </div>
                                <button
                                  className="secondary small"
                                  type="button"
                                  disabled={!Object.keys(saved).length}
                                  onClick={() => customize()}
                                >
                                  Restore model defaults
                                </button>
                                {saveIssue && (
                                  <span role="alert">
                                    Could not save this scenario.
                                  </span>
                                )}
                                <a
                                  href={active.source}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Official source ↗
                                </a>
                              </div>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns:
                                    "repeat(auto-fit, minmax(min(100%, 175px), 1fr))",
                                  gap: "12px",
                                  marginBottom: "16px",
                                  minWidth: 0,
                                }}
                              >
                                <label
                                  style={{
                                    display: "grid",
                                    gap: "5px",
                                    minWidth: 0,
                                    fontSize: "12px",
                                    color: "var(--muted)",
                                  }}
                                >
                                  Target patient pool
                                  <input
                                    type="number"
                                    min="0"
                                    value={patients}
                                    onChange={(e) =>
                                      customize("patients", e.target.value)
                                    }
                                  />
                                </label>
                                <label
                                  style={{
                                    display: "grid",
                                    gap: "5px",
                                    minWidth: 0,
                                    fontSize: "12px",
                                    color: "var(--muted)",
                                  }}
                                >
                                  Expected market share (%)
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.5"
                                    value={share}
                                    onChange={(e) =>
                                      customize("share", e.target.value)
                                    }
                                  />
                                </label>
                                <label
                                  style={{
                                    display: "grid",
                                    gap: "5px",
                                    minWidth: 0,
                                    fontSize: "12px",
                                    color: "var(--muted)",
                                  }}
                                >
                                  Net price / patient / yr ($)
                                  <input
                                    type="number"
                                    min="0"
                                    value={price}
                                    onChange={(e) =>
                                      customize("price", e.target.value)
                                    }
                                  />
                                </label>
                                <label
                                  style={{
                                    display: "grid",
                                    gap: "5px",
                                    minWidth: 0,
                                    fontSize: "12px",
                                    color: "var(--muted)",
                                  }}
                                >
                                  Profit margin (%)
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.5"
                                    value={margin}
                                    onChange={(e) =>
                                      customize("margin", e.target.value)
                                    }
                                  />
                                </label>
                                <label
                                  style={{
                                    display: "grid",
                                    gap: "5px",
                                    minWidth: 0,
                                    fontSize: "12px",
                                    color: "var(--muted)",
                                  }}
                                >
                                  Years before generics
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    value={runway}
                                    onChange={(e) =>
                                      customize("runway", e.target.value)
                                    }
                                  />
                                </label>
                                <label
                                  style={{
                                    display: "grid",
                                    gap: "5px",
                                    minWidth: 0,
                                    fontSize: "12px",
                                    color: "var(--muted)",
                                  }}
                                >
                                  Approval odds (%)
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="1"
                                    value={pos}
                                    onChange={(e) =>
                                      customize("pos", e.target.value)
                                    }
                                  />
                                </label>
                              </div>
                              <div className="pvstats" style={{ marginTop: 0 }}>
                                <div>
                                  <span>Estimated Peak Annual Sales</span>
                                  <strong>{usd(grossSales)}</strong>
                                  <small className="muted">
                                    {ePat.toLocaleString("en-US")} patients ×{" "}
                                    {(eShare * 100).toFixed(1)}% share ×{" "}
                                    {usd(ePrice)}/yr
                                  </small>
                                </div>
                                <div>
                                  <span>
                                    Estimated 10-Year Value (Today&apos;s $)
                                  </span>
                                  <strong>{usd(customDcf)}</strong>
                                  <small className="muted">
                                    {eMargin.toFixed(1)}% profit margin ·{" "}
                                    {(ePos * 100).toFixed(0)}% approval odds ·{" "}
                                    {eRunway.toFixed(1)} yrs protected ·{" "}
                                    {ratePct}% discount rate
                                  </small>
                                </div>
                              </div>
                            </section>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">
            No products or clinical trials indexed for this company.
          </p>
        )}
      </section>
    </div>
  );
}

export function GlobalMctsDesk({ data }: { data: Coverage }) {
  const defaultId =
    data.companies.find((c) => c.id === "jnj")?.id ||
    data.companies.find((c) => c.id === "lly")?.id ||
    data.companies[0]?.id ||
    "";
  const [companyId, setCompanyId] = useState(defaultId);
  const company =
    data.companies.find((c) => c.id === companyId) || data.companies[0];
  const presets = [
    "jnj",
    "lly",
    "abbv",
    "pfe",
    "vrtx",
    "mrna",
    "alny",
    "bmrn",
  ].filter((id) => data.companies.some((c) => c.id === id));
  const companyTrials = data.trials.filter((t) => t.ticker === company.id);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        minWidth: 0,
        gap: "18px",
      }}
    >
      <section className="panel">
        <div className="editorial-inline" style={{ marginBottom: "14px" }}>
          <div>
            <h2>🧮 Company Drug &amp; Pipeline Valuation</h2>
            <p
              className="muted"
              style={{ fontSize: "13.5px", marginBottom: 0 }}
            >
              Estimate what a biopharma company&apos;s approved drugs and
              clinical pipeline are worth — combining official SEC revenue &amp;
              cash, FDA patent expiration dates, and a dynamic clinical trial
              simulator (actual path count shown per company).
            </p>
          </div>
          <SpotIllustration name="valuation" className="spot-banner" />
        </div>
        <div className="toolbar" style={{ marginBottom: "10px" }}>
          <label style={{ flex: "1 1 280px" }}>
            Choose company
            <select
              value={company.id}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              {data.companies
                .slice()
                .sort(
                  (a, b) =>
                    data.trials.filter((t) => t.ticker === b.id).length -
                      data.trials.filter((t) => t.ticker === a.id).length ||
                    (b.financials?.revenueUsd ?? 0) -
                      (a.financials?.revenueUsd ?? 0) ||
                    b.drugs.length - a.drugs.length,
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.ticker} · {c.name} (
                    {data.trials.filter((t) => t.ticker === c.id).length} trials
                    · {c.drugs.length} FDA drugs)
                  </option>
                ))}
            </select>
          </label>
          <a
            className="secondary small"
            style={{ alignSelf: "end" }}
            href={`/workspace?view=companies&id=${company.id}&tab=markets`}
          >
            Open {company.ticker} Company Page →
          </a>
        </div>
        <div className="chips">
          {presets.map((id) => (
            <button
              key={id}
              type="button"
              className="chipbtn"
              aria-pressed={company.id === id}
              onClick={() => setCompanyId(id)}
            >
              {id.toUpperCase()}
            </button>
          ))}
        </div>
      </section>

      <CompanyValuationDesk
        key={company.id}
        company={company}
        trials={companyTrials}
        asOf={data.asOf}
        marketPrice={data.prices[company.id]?.at(-1)?.close ?? null}
        marketPriceDate={data.prices[company.id]?.at(-1)?.date ?? null}
      />
    </div>
  );
}

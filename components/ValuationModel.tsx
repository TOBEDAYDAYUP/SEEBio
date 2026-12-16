"use client";
import { useEffect, useMemo, useState } from "react";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";
import {
  modelCompanyProducts,
  runCompanyMcts,
  tenYearDcf,
  type CompanyValuationSummary,
  type ScenarioMode,
} from "../lib/valuation";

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
  margin: number;
  pos: number;
  value: number;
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
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  initialAsset?: string;
}) {
  const [scenario, setScenario] = useState<ScenarioMode>("baseline");
  const [ratePct, setRatePct] = useState(10);
  const [budget, setBudget] = useState(512);
  const [forceLive, setForceLive] = useState(false);
  const [precomputed, setPrecomputed] = useState<
    Partial<Record<ScenarioMode, CompanyValuationSummary>>
  >({});

  useEffect(() => {
    const controller = new AbortController();
    setPrecomputed({});
    setForceLive(false);
    if (process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1") return;
    fetch(`/api/mcts/${encodeURIComponent(company.id)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.scenarios && !controller.signal.aborted) {
          setPrecomputed(d.scenarios);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [company.id]);

  const modeledProducts = useMemo(
    () => modelCompanyProducts(company, asOf, ratePct / 100),
    [company, asOf, ratePct],
  );

  const stored =
    !forceLive && ratePct === 10 ? precomputed[scenario] : undefined;

  const liveMcts = useMemo(() => {
    if (stored) return null;
    return runCompanyMcts(company, trials, modeledProducts, {
      scenario,
      discountRate: ratePct / 100,
      budget,
      paths: 200,
      seed: 42,
    });
  }, [stored, company, trials, modeledProducts, scenario, ratePct, budget]);

  const mcts = stored ?? liveMcts!;

  const items: FocusItem[] = useMemo(() => {
    const prods: FocusItem[] = modeledProducts
      .slice()
      .sort((a, b) => b.estDcfUsd - a.estDcfUsd)
      .slice(0, 40)
      .map((p) => ({
        kind: "product",
        key: "p:" + p.key,
        name: p.drug.name,
        stage: `${p.drug.applType || "FDA"} · ${p.drug.status || "Listed"}`,
        archetype: p.archetype.name,
        expiry: p.drug.protectionExpiry || "Unprotected",
        sales: p.estSalesUsd,
        margin: p.estMarginPct,
        pos: 100,
        value: p.estDcfUsd,
        visits: null,
        visitSharePct: 0,
        eligiblePatients: p.eligiblePatients,
        treatedSharePct: p.treatedSharePct,
        annualPriceUsd: p.annualPriceUsd,
        runwayYears:
          p.remainingProtectionYears !== null
            ? Math.max(0, Number(p.remainingProtectionYears.toFixed(1)))
            : p.drug.applType === "ANDA"
              ? 10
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
      margin: prog.marginPct,
      pos: prog.cumulativePosPct,
      value: prog.analyticRnpvUsd,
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

  const [selectedKey, setSelectedKey] = useState("");
  useEffect(() => {
    if (initialAsset) {
      const hit = items.find(
        (x) =>
          x.name.toLowerCase() === initialAsset.toLowerCase() ||
          x.key.toLowerCase().includes(initialAsset.toLowerCase()),
      );
      if (hit) {
        setSelectedKey(hit.key);
        return;
      }
    }
    if (!items.some((x) => x.key === selectedKey) && items.length) {
      setSelectedKey(items[0].key);
    }
  }, [initialAsset, items, selectedKey]);

  const active = items.find((x) => x.key === selectedKey) || items[0];

  const [patients, setPatients] = useState("");
  const [share, setShare] = useState("");
  const [price, setPrice] = useState("");
  const [margin, setMargin] = useState("");
  const [runway, setRunway] = useState("");
  const [pos, setPos] = useState("");

  useEffect(() => {
    if (!active) return;
    setPatients(String(Math.round(active.eligiblePatients)));
    setShare(String(Number(active.treatedSharePct.toFixed(1))));
    setPrice(String(Math.round(active.annualPriceUsd)));
    setMargin(String(Number(active.margin.toFixed(1))));
    setRunway(String(Number(active.runwayYears.toFixed(1))));
    setPos(String(Number(active.pos.toFixed(1))));
  }, [active?.key]);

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

  const totalCombinedUsd =
    mcts.commercialDcfUsd + Math.max(0, mcts.pipelineMctsMeanUsd);
  const sec = company.financials;
  const ci95 = (mcts.pipelineMctsSeUsd ?? 0) * 1.96;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: "18px" }}>
      <div className="kpigrid">
        <div className="kpicard">
          <span>Disclosed SEC anchor</span>
          <strong>{sec?.revenueUsd ? usd(sec.revenueUsd) : "Unavailable"}</strong>
          <small>
            {sec
              ? `${sec.period} rev · Cash ${usd(sec.cashUsd)}`
              : "Using therapeutic archetype benchmarks"}
          </small>
        </div>
        <div className="kpicard">
          <span>
            Commercial product DCF <em className="badge badge-neutral">Model est.</em>
          </span>
          <strong>{usd(mcts.commercialDcfUsd)}</strong>
          <small>
            {company.drugs.length} FDA refs · 5Y cliff sales:{" "}
            {usd(mcts.cliff5ySalesUsd)}
          </small>
        </div>
        <div className="kpicard">
          <span>
            Pipeline MCTS value <em className="badge badge-accent">MCTS vs rNPV</em>
          </span>
          <strong>{usd(mcts.pipelineMctsMeanUsd)}</strong>
          <small>
            Static rNPV: {usd(mcts.pipelineRnpvPolicyMeanUsd)} · Cash ruin:{" "}
            {mcts.cashDepletionRatePct.toFixed(1)}%
          </small>
        </div>
        <div className="kpicard">
          <span>
            Company total model <em className="badge badge-neutral">Model est.</em>
          </span>
          <strong>{usd(totalCombinedUsd)}</strong>
          <small>{mcts.mctsOptimalAction}</small>
        </div>
      </div>

      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <span className="eyebrow">Monte Carlo decision tree · Quarterly simulation</span>
            <h2>MCTS vs Static rNPV Policy Engine</h2>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span className={stored ? "badge badge-up" : "badge badge-accent"}>
              {stored
                ? `SQLite Pre-Computed · ${mcts.rollouts.toLocaleString("en-US")} rollouts · ${mcts.paths.toLocaleString("en-US")} MC paths`
                : `Live Browser Engine · ${mcts.rollouts.toLocaleString("en-US")} rollouts · ${mcts.paths.toLocaleString("en-US")} MC paths`}
            </span>
            <span className="badge badge-neutral">
              Budget: {usd(mcts.cashBudgetUsd)} R&amp;D reserve
            </span>
          </div>
        </div>
        <div className="toolbar" style={{ marginBottom: "10px" }}>
          <label>
            Stress scenario
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ScenarioMode)}
            >
              <option value="baseline">Baseline</option>
              <option value="cost">R&amp;D Cost +35%</option>
              <option value="delay">Stage Delay +2Q</option>
              <option value="tight">Tight Cash (-50%)</option>
            </select>
          </label>
          <label>
            Discount rate (WACC)
            <select
              value={ratePct}
              onChange={(e) => setRatePct(Number(e.target.value))}
            >
              <option value={8}>8%</option>
              <option value={10}>10% (Pre-computed Base)</option>
              <option value={12}>12%</option>
              <option value={15}>15%</option>
            </select>
          </label>
          <label>
            Live browser rollouts
            <select
              value={budget}
              onChange={(e) => {
                setBudget(Number(e.target.value));
                setForceLive(true);
              }}
            >
              <option value={512}>512 (Fast)</option>
              <option value={2048}>2,048 (Deep)</option>
              <option value={4096}>4,096 (Max)</option>
            </select>
          </label>
          {forceLive && ratePct === 10 && precomputed[scenario] && (
            <button
              type="button"
              className="secondary small"
              style={{ alignSelf: "end" }}
              onClick={() => setForceLive(false)}
            >
              Use DB 4,096×1,000 result
            </button>
          )}
        </div>
        <p className="muted" style={{ fontSize: "13px", marginBottom: 0 }}>
          95% CI: <strong>±{usd(ci95)}</strong> · Path distribution (P10 / Median / P90):{" "}
          <strong>
            {usd(mcts.pipelineP10Usd)} / {usd(mcts.pipelineP50Usd)} /{" "}
            {usd(mcts.pipelineP90Usd)}
          </strong>{" "}
          · Policy delta vs greedy rNPV:{" "}
          <strong>{usd(mcts.pipelineMctsMeanUsd - mcts.pipelineRnpvPolicyMeanUsd)}</strong>
        </p>
      </section>

      {active && (
        <section className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>
            <div>
              <span className="eyebrow">
                {active.kind === "pipeline" ? "Pipeline Asset Model" : "Commercial Product Model"} · {active.archetype}
              </span>
              <h2>{active.name} — Auto-Calibrated Formula</h2>
            </div>
            <a href={active.source} target="_blank" rel="noreferrer">
              Primary source ↗
            </a>
          </div>
          <p className="muted" style={{ fontSize: "13px", marginBottom: "14px" }}>
            Pre-populated using {sec?.revenueUsd ? "SEC XBRL financial anchors" : "therapeutic archetype benchmarks"}, FDA Orange Book protection dates, and clinical phase transition probabilities. Adjust any driver below:
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
              marginBottom: "16px",
            }}
          >
            <label style={{ display: "grid", gap: "5px", fontSize: "12px", color: "var(--muted)" }}>
              Eligible patients
              <input
                type="number"
                min="0"
                value={patients}
                onChange={(e) => setPatients(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px", fontSize: "12px", color: "var(--muted)" }}>
              Treated share (%)
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={share}
                onChange={(e) => setShare(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px", fontSize: "12px", color: "var(--muted)" }}>
              Annual net price (USD)
              <input
                type="number"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px", fontSize: "12px", color: "var(--muted)" }}>
              Operating margin (%)
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={margin}
                onChange={(e) => setMargin(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px", fontSize: "12px", color: "var(--muted)" }}>
              Protection runway (Yrs)
              <input
                type="number"
                min="0"
                step="0.5"
                value={runway}
                onChange={(e) => setRunway(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: "5px", fontSize: "12px", color: "var(--muted)" }}>
              Clinical PoS (%)
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={pos}
                onChange={(e) => setPos(e.target.value)}
              />
            </label>
          </div>
          <div className="pvstats" style={{ marginTop: 0 }}>
            <div>
              <span>Modeled Annual / Peak Opportunity</span>
              <strong>{usd(grossSales)}</strong>
              <small className="muted">
                {ePat.toLocaleString("en-US")} pts × {(eShare * 100).toFixed(1)}% × {usd(ePrice)}
              </small>
            </div>
            <div>
              <span>Risk-Adjusted 10Y Asset DCF (Model est.)</span>
              <strong>{usd(customDcf)}</strong>
              <small className="muted">
                {eMargin.toFixed(1)}% margin · {(ePos * 100).toFixed(1)}% PoS · {eRunway.toFixed(1)}Y runway · {ratePct}% WACC
              </small>
            </div>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <span className="eyebrow">Asset-level breakdown</span>
            <h2>
              Auto-Generated Product &amp; Pipeline Models ({mcts.programs.length} R&amp;D programs +{" "}
              {Math.min(40, modeledProducts.length)} commercial assets)
            </h2>
          </div>
          <small className="muted">Click any row to inspect &amp; edit its formula</small>
        </div>
        {items.length ? (
          <div className="tablewrap" style={{ marginBottom: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Asset &amp; Archetype</th>
                  <th>Exclusivity</th>
                  <th className="num">Est. Sales &amp; Margin</th>
                  <th className="num">PoS</th>
                  <th className="num">10Y DCF / rNPV</th>
                  <th className="num">MCTS Tree Visits</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const selected = active?.key === item.key;
                  return (
                    <tr
                      key={item.key}
                      style={{
                        cursor: "pointer",
                        background: selected ? "var(--active-surface)" : undefined,
                      }}
                      onClick={() => setSelectedKey(item.key)}
                    >
                      <td className="col-asset">
                        <strong>{item.name}</strong>
                        <small className="subline">
                          <span className="badge badge-neutral" style={{ marginRight: "6px" }}>
                            {item.stage}
                          </span>
                          {item.archetype}
                        </small>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{item.expiry}</td>
                      <td className="num">
                        <strong>{usd(item.sales)}</strong>
                        <small className="subline">{item.margin.toFixed(1)}% margin</small>
                      </td>
                      <td className="num">{item.pos.toFixed(1)}%</td>
                      <td className="num">
                        <strong>{usd(item.value)}</strong>
                      </td>
                      <td className="num">
                        {item.visits !== null ? (
                          <span style={{ whiteSpace: "nowrap" }}>
                            <span className="badge badge-accent">
                              {item.visits.toLocaleString("en-US")} (
                              {item.visitSharePct.toFixed(1)}%)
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
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No products or clinical trials indexed for this company.</p>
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
  const presets = ["jnj", "lly", "abbv", "pfe", "vrtx", "mrna", "alny", "bmrn"].filter(
    (id) => data.companies.some((c) => c.id === id),
  );
  const companyTrials = data.trials.filter((t) => t.ticker === company.id);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: "18px" }}>
      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <span className="eyebrow">Audited P1 Laboratory Benchmark + Pre-Computed Deep MCTS</span>
            <h2>SEEBIO Monte Carlo Tree Search Valuation</h2>
          </div>
          <span className="badge badge-up">MCTS 470.59 vs rNPV 157.13</span>
        </div>
        <p className="muted" style={{ fontSize: "13px", marginBottom: "14px" }}>
          Pre-computed in SQLite at 4,096 root tree rollouts × 1,000 paired CRN paths across all covered clinical-stage &amp; large-cap issuers (vs 14.3% audited baseline cash depletion in the offline P1 study). Select any company below to inspect MCTS branch allocation and edit custom WACC scenarios:
        </p>
        <div className="toolbar" style={{ marginBottom: "10px" }}>
          <label style={{ flex: "1 1 260px" }}>
            Select covered company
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
                    {data.trials.filter((t) => t.ticker === c.id).length} trials ·{" "}
                    {c.drugs.length} FDA)
                  </option>
                ))}
            </select>
          </label>
          <a
            className="secondary small"
            style={{ alignSelf: "end" }}
            href={`/workspace?view=companies&id=${company.id}&tab=markets`}
          >
            Open {company.ticker} profile →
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
      />
    </div>
  );
}

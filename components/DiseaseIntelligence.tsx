"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import {
  buildDiseaseDetail,
  buildDiseaseDirectory,
  projectPatients,
  TREATMENT_DIRECTIONS,
  type DiseaseDetail,
  type TherapeuticArea,
  type TreatmentDirectionId,
} from "../lib/disease-intel";
import { move, percent, price } from "./PriceChart";
import { ProductModal } from "./ProductModal";
import { Table } from "./Records";
import { SpotIllustration } from "./SpotIllustration";
import { StudyModal } from "./StudyModal";
import { stockLink } from "./StockDesk";
import { formatQualityUsd, modelCompanyProducts } from "../lib/valuation";

function compactNum(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    notation: Math.abs(v) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 10_000 ? 2 : 0,
  }).format(v);
}

function usd(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v) || v <= 0) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

function formatLabel(value?: string | null) {
  if (!value || value === "NA") return "Unspecified";
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/phase\s*(\d)/gi, "Phase $1")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function diseaseHref(slug: string) {
  return "/workspace?" + new URLSearchParams({ view: "diseases", id: slug });
}

const AREAS: ("All" | TherapeuticArea)[] = [
  "All",
  "Cardiometabolic",
  "Oncology",
  "Immunology",
  "Neurology / CNS",
  "Rare / Genetic",
  "Respiratory",
  "Infectious",
  "Specialty Medicine",
];

export function DiseaseDirectoryView({ data }: { data: Coverage }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [area, setArea] = useState<"All" | TherapeuticArea>("All");
  const [sort, setSort] = useState("trials");
  const [page, setPage] = useState(0);

  const items = useMemo(() => buildDiseaseDirectory(data), [data]);

  const featured = useMemo(() => {
    const preferred = [
      "obesity",
      "non-small-cell-lung-cancer",
      "type-2-diabetes",
      "multiple-myeloma",
      "alzheimers-disease",
      "ulcerative-colitis",
    ];
    const picked = preferred
      .map((s) => items.find((i) => i.slug === s))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    if (picked.length < 6) {
      for (const it of items) {
        if (!picked.some((p) => p.slug === it.slug)) picked.push(it);
        if (picked.length >= 6) break;
      }
    }
    return picked;
  }, [items]);

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = items.filter(
      (it) =>
        (area === "All" || it.area === area) &&
        (!needle ||
          `${it.name} ${it.area} ${it.topTickers.join(" ")}`
            .toLowerCase()
            .includes(needle)),
    );
    return list.sort((a, b) => {
      if (sort === "market")
        return b.estAnnualMarketUsd - a.estAnnualMarketUsd || b.trialCount - a.trialCount;
      if (sort === "growth")
        return b.annualGrowthPct - a.annualGrowthPct || b.trialCount - a.trialCount;
      if (sort === "drugs")
        return b.approvedDrugCount - a.approvedDrugCount || b.trialCount - a.trialCount;
      if (sort === "name") return a.name.localeCompare(b.name);
      return b.trialCount - a.trialCount || b.companyCount - a.companyCount;
    });
  }, [items, area, needle, sort]);

  const pageSize = 25;
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const p = Math.min(page, last);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "18px", minWidth: 0 }}>
      <section className="panel editorial-banner" style={{ margin: 0 }}>
        <div>
          <h2>🩺 Disease &amp; Market Intelligence</h2>
          <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
            Click any disease to inspect <strong>US patient volume &amp; 10-year growth</strong>,{" "}
            <strong>competing treatment directions</strong> (GLP-1s, ADCs, biologics, oral pills, RNA),{" "}
            <strong>approved products &amp; estimated sales</strong>, and active clinical sponsors.
          </p>
        </div>
        <SpotIllustration name="disease" className="spot-banner" />
      </section>

      <div>
        <div className="section-title" style={{ marginTop: "4px" }}>
          <h2>🔥 High-Interest Indication Markets</h2>
          <small className="muted">Click any card to open full disease dossier</small>
        </div>
        <div className="bellgrid" style={{ marginBottom: 0 }}>
          {featured.map((d) => (
            <article
              key={d.slug}
              className="bellcard bellcard-link"
              role="link"
              tabIndex={0}
              onClick={() => router.push(diseaseHref(d.slug))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(diseaseHref(d.slug));
                }
              }}
            >
              <div className="bellhead">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                    <span className="badge badge-accent">{d.area}</span>
                    <span className="badge badge-neutral">
                      +{d.annualGrowthPct.toFixed(1)}%/yr
                    </span>
                  </div>
                  <span className="bellname" title={d.name}>
                    {d.name}
                  </span>
                </div>
                <span className="badge badge-up">{d.trialCount} trials</span>
              </div>
              <div className="bellprice">
                <div>
                  <small className="muted" style={{ fontSize: "11px", display: "block" }}>
                    Est. US Patients · Market
                  </small>
                  <strong style={{ fontSize: "18px" }}>
                    {compactNum(d.usPrevalence)}
                  </strong>{" "}
                  <span className="muted" style={{ fontSize: "13px" }}>
                    · {usd(d.estAnnualMarketUsd)}/yr
                  </span>
                </div>
              </div>
              <div className="bellfoot">
                <span>💊 {d.approvedDrugCount} matched FDA</span>
                <span>🧬 {d.phase3Count} Ph3</span>
                <span>{d.topTickers.slice(0, 3).join(" · ")}</span>
              </div>
            </article>
          ))}
        </div>
      </div>

      <section className="panel" style={{ margin: 0 }}>
        <div className="toolbar">
          <input
            type="search"
            style={{ minWidth: "240px", flex: "1 1 260px", maxWidth: "420px" }}
            aria-label="Search diseases"
            placeholder="Search disease, therapeutic area, or company ticker…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
          <select
            aria-label="Sort diseases"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(0);
            }}
          >
            <option value="trials">Most Active Trials</option>
            <option value="market">Largest Est. US Market</option>
            <option value="growth">Fastest Patient Growth</option>
            <option value="drugs">Most Approved Drugs</option>
            <option value="name">Name: A → Z</option>
          </select>
          <small>{filtered.length.toLocaleString("en-US")} conditions</small>
        </div>

        <div className="chips" style={{ marginBottom: "14px" }}>
          {AREAS.map((a) => (
            <button
              key={a}
              type="button"
              className="chipbtn"
              aria-pressed={area === a}
              onClick={() => {
                setArea(a);
                setPage(0);
              }}
            >
              {a}
            </button>
          ))}
        </div>

        <Table
          heads={[
            "Disease & Therapeutic Area",
            "US Patients & Growth",
            "Est. Annual Market",
            "Treatment Directions",
            "Approved & Trials",
            "Leading Pharmas",
          ]}
          rows={filtered.slice(p * pageSize, (p + 1) * pageSize).map((d) => [
            <div className="col-asset">
              <a
                className="text-link-btn"
                href={diseaseHref(d.slug)}
              >
                <strong>{d.name}</strong>
              </a>
              <small className="subline">
                <span className="badge badge-neutral">{d.area}</span>{" "}
                <span className="muted">{d.epiBasis}</span>
              </small>
            </div>,
            <div style={{ whiteSpace: "nowrap" }}>
              <strong>{compactNum(d.usPrevalence)}</strong>
              <small className="subline" style={{ color: "var(--accent-ink)" }}>
                +{d.annualGrowthPct.toFixed(1)}%/yr → {compactNum(d.projected10YPatients)} (2036)
              </small>
            </div>,
            <span style={{ whiteSpace: "nowrap" }}>
              <strong>{usd(d.estAnnualMarketUsd)}</strong>
            </span>,
            <div className="chips" style={{ gap: "4px" }}>
              {d.directions.slice(0, 3).map((dir) => (
                <span key={dir} className="badge badge-neutral">
                  {TREATMENT_DIRECTIONS[dir].shortLabel}
                </span>
              ))}
            </div>,
            <div style={{ whiteSpace: "nowrap" }}>
              <strong>{d.trialCount}</strong> trials ·{" "}
              <span className="muted">{d.approvedDrugCount} FDA</span>
              {d.phase3Count > 0 && (
                <small className="subline" style={{ color: "var(--accent-ink)" }}>
                  {d.phase3Count} in Phase 3
                </small>
              )}
            </div>,
            <span className="chips" style={{ gap: "4px" }}>
              {d.topTickers.slice(0, 4).map((tk) => (
                <a
                  key={tk}
                  className="ticker-tag"
                  href={"/workspace?view=companies&id=" + tk.toLowerCase()}
                >
                  {tk}
                </a>
              ))}
            </span>,
          ])}
        />

        {last > 0 && (
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <button type="button" disabled={!p} onClick={() => setPage(p - 1)}>
              Previous
            </button>
            <small>
              Page {p + 1} of {last + 1}
            </small>
            <button
              type="button"
              disabled={p >= last}
              onClick={() => setPage(p + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function PatientGrowthSvg({
  baseline,
  annualGrowthPct,
  scenario,
  baseYear,
}: {
  baseline: number;
  annualGrowthPct: number;
  scenario: "low" | "base" | "high";
  baseYear: number;
}) {
  const mult = scenario === "low" ? 0.55 : scenario === "high" ? 1.55 : 1;
  const histYears = [-6, -4, -2, 0];
  const futYears = [0, 2, 4, 6, 8, 10];
  const histPts = histYears.map((t) => ({
    year: baseYear + t,
    val: projectPatients(baseline, annualGrowthPct, t, 1),
  }));
  const seriesFor = (m: number) =>
    futYears.map((t) => ({
      year: baseYear + t,
      val: projectPatients(baseline, annualGrowthPct, t, m),
    }));

  const highPts = seriesFor(1.55);
  const lowPts = seriesFor(0.55);
  const activePts = seriesFor(mult);

  const minVal = Math.min(...histPts.map((x) => x.val)) * 0.94;
  const maxVal = Math.max(...highPts.map((x) => x.val)) * 1.05;

  const w = 640,
    h = 216,
    l = 58,
    r = 624,
    top = 18,
    bot = 178;
  const minY = baseYear - 6;
  const maxY = baseYear + 10;
  const x = (yr: number) => l + ((yr - minY) / (maxY - minY)) * (r - l);
  const y = (v: number) =>
    bot - ((v - minVal) / Math.max(1, maxVal - minVal)) * (bot - top);

  const toPoints = (pts: { year: number; val: number }[]) =>
    pts.map((pt) => `${x(pt.year).toFixed(1)},${y(pt.val).toFixed(1)}`).join(" ");

  return (
    <figure className="disease-chart">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="10-year US patient population projection"
      >
        {[0, 0.33, 0.66, 1].map((f, i) => {
          const v = minVal + (maxVal - minVal) * f;
          return (
            <g key={i}>
              <line
                x1={l}
                x2={r}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--line)"
                strokeDasharray="3 4"
              />
              <text x={l - 8} y={y(v) + 4} textAnchor="end">
                {compactNum(Math.round(v))}
              </text>
            </g>
          );
        })}
        <polygon
          points={`${toPoints(highPts)} ${toPoints([...lowPts].reverse())}`}
          fill="var(--accent-mark)"
          opacity="0.14"
        />
        <line
          x1={x(baseYear)}
          x2={x(baseYear)}
          y1={top}
          y2={bot}
          stroke="var(--control-stroke)"
          strokeDasharray="4 4"
        />
        <polyline
          points={toPoints(histPts)}
          fill="none"
          stroke="#60a5fa"
          strokeWidth="2.6"
        />
        {histPts.map((pt) => (
          <circle key={pt.year} cx={x(pt.year)} cy={y(pt.val)} r="3.5" fill="#60a5fa" />
        ))}
        <polyline
          points={toPoints(activePts)}
          fill="none"
          stroke="var(--accent-mark)"
          strokeWidth="2.8"
          strokeDasharray="6 4"
        />
        {activePts.map((pt) => (
          <circle
            key={pt.year}
            cx={x(pt.year)}
            cy={y(pt.val)}
            r="3.2"
            fill="var(--accent-mark)"
          />
        ))}
        {[baseYear - 6, baseYear - 2, baseYear, baseYear + 5, baseYear + 10].map(
          (yr) => (
            <text key={yr} x={x(yr)} y={h - 8} textAnchor="middle">
              {yr}
            </text>
          ),
        )}
      </svg>
      <div className="disease-chart-legend">
        <span>
          <i style={{ background: "#60a5fa" }} /> Estimated Historical Trend
        </span>
        <span>
          <i style={{ background: "var(--accent-mark)" }} />{" "}
          {scenario === "low" ? "Conservative" : scenario === "high" ? "High" : "Base"} Forecast
        </span>
        <span>
          <i style={{ background: "var(--accent-mark)", opacity: 0.35 }} /> Low–High Growth Band
        </span>
      </div>
    </figure>
  );
}

export function DiseaseDetailView({
  data,
  diseaseId,
}: {
  data: Coverage;
  diseaseId: string;
}) {
  const router = useRouter();
  const detail: DiseaseDetail | null = useMemo(
    () => buildDiseaseDetail(data, diseaseId, modelCompanyProducts),
    [data, diseaseId],
  );

  const [scenario, setScenario] = useState<"low" | "base" | "high">("base");
  const [treatedPct, setTreatedPct] = useState(50);
  const [sharePct, setSharePct] = useState(15);
  const [netPriceUsd, setNetPriceUsd] = useState(25000);

  const [selectedDirection, setSelectedDirection] = useState<
    TreatmentDirectionId | "all"
  >("all");
  const [phaseFilter, setPhaseFilter] = useState<string>("all");

  const [activeProduct, setActiveProduct] = useState<{
    company: DiseaseDetail["competitors"][number]["company"];
    modeled: DiseaseDetail["matchedProducts"][number]["modeled"];
  } | null>(null);
  const [activeStudy, setActiveStudy] = useState<RegistryTrial | null>(null);

  useEffect(() => {
    if (!detail) return;
    setTreatedPct(detail.group.diagnosedTreatedPct);
    setSharePct(15);
    setNetPriceUsd(detail.group.typicalAnnualPriceUsd);
    setSelectedDirection("all");
    setPhaseFilter("all");
  }, [detail?.group.slug]);

  if (!detail) {
    return (
      <section className="panel">
        <h2>Disease record unavailable</h2>
        <p className="muted">
          We couldn&apos;t locate this indication in the current clinical snapshot.
        </p>
        <Link className="primary small" href="/workspace?view=diseases">
          ← Browse all diseases
        </Link>
      </section>
    );
  }

  const { group, directions, competitors, matchedProducts, trials } = detail;
  const baseYear = Number(data.asOf.slice(0, 4)) || 2026;
  const scenMult = scenario === "low" ? 0.55 : scenario === "high" ? 1.55 : 1;
  const proj5 = projectPatients(
    group.usPrevalence,
    group.annualGrowthPct,
    5,
    scenMult,
  );
  const proj10 = projectPatients(
    group.usPrevalence,
    group.annualGrowthPct,
    10,
    scenMult,
  );
  const cumGrowthPct =
    group.usPrevalence > 0
      ? ((proj10 / group.usPrevalence - 1) * 100).toFixed(1)
      : "0.0";

  const treatedPatients10Y = proj10 * (treatedPct / 100);
  const totalDiseaseMarket10Y = treatedPatients10Y * netPriceUsd;
  const singleDrugPeakSales = totalDiseaseMarket10Y * (sharePct / 100);

  const visibleProducts = matchedProducts.filter(
    (p) => selectedDirection === "all" || p.direction === selectedDirection,
  );
  const visibleTrials = trials.filter((t) => {
    const dirOk =
      selectedDirection === "all" || t.direction === selectedDirection;
    const phOk =
      phaseFilter === "all" ||
      (phaseFilter === "PHASE3" && /3/.test(t.phase)) ||
      (phaseFilter === "PHASE2" && /2/.test(t.phase) && !/3/.test(t.phase)) ||
      (phaseFilter === "PHASE1" && /1/.test(t.phase) && !/2|3/.test(t.phase));
    return dirOk && phOk;
  });

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "18px", minWidth: 0 }}>
      <div>
        <Link className="muted" style={{ fontSize: "13px" }} href="/workspace?view=diseases">
          ← Back to Diseases
        </Link>
      </div>

      {/* 1. Clinical & Commercial Hero Briefing */}
      <section className="panel editorial-banner" style={{ margin: 0 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginBottom: "8px" }}>
            <span className="badge badge-accent">{group.area}</span>
            <span className="badge badge-neutral">{group.epiBasis}</span>
            {group.rawNames.length > 1 && (
              <span className="badge badge-neutral">
                Merged {group.rawNames.length} registry aliases
              </span>
            )}
          </div>
          <h1 style={{ fontSize: "clamp(26px, 2.8vw, 36px)", marginBottom: "10px", letterSpacing: "-0.025em" }}>
            {group.name}
          </h1>
          <div className="disease-brief-grid">
            <div>
              <strong>What This Condition Is</strong>
              <p className="muted">{group.whatItIs}</p>
            </div>
            <div>
              <strong>Unmet Need &amp; Competitive Battleground</strong>
              <p className="muted">{group.unmetNeed}</p>
            </div>
          </div>
        </div>
        <SpotIllustration name="disease" className="spot-banner" />
      </section>

      {/* 2. Top 4 Epidemiology & Market KPIs */}
      <div className="kpigrid" style={{ marginBottom: 0 }}>
        <div className="kpicard">
          <span>Est. US Patient Pool ({baseYear})</span>
          <strong>{compactNum(group.usPrevalence)}</strong>
          <small>
            {group.diagnosedTreatedPct}% typically drug-treated · +{group.annualGrowthPct.toFixed(1)}%/yr base
          </small>
        </div>
        <div className="kpicard">
          <span>Projected Patients ({baseYear + 10})</span>
          <strong>{compactNum(proj10)}</strong>
          <small>
            +{cumGrowthPct}% 10-year change ({scenario} scenario)
          </small>
        </div>
        <div className="kpicard">
          <span>Est. Annual US Market</span>
          <strong>{usd(detail.estAnnualMarketUsd)}</strong>
          <small>
            Baseline treated pool × ~{usd(group.typicalAnnualPriceUsd)}/yr
          </small>
        </div>
        <div className="kpicard">
          <span>Competitive Landscape</span>
          <strong>
            {competitors.length} pharmas · {trials.length} trials
          </strong>
          <small>
            {matchedProducts.length} matched FDA drugs · {directions.length} treatment directions
          </small>
        </div>
      </div>

      {/* 3. Patient Growth Chart + Market & Peak Drug Simulator */}
      <section className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>📈 Patient Population Growth &amp; Market Simulator</h2>
            <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
              See how patient growth translates into total disease spending and potential peak sales for a leading drug.
            </p>
          </div>
          <div className="segbar" style={{ marginBottom: 0 }} role="group" aria-label="Population growth scenario">
            {(
              [
                ["low", "🐻 Conservative"],
                ["base", "⚖️ Base"],
                ["high", "🐂 High Growth"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={scenario === k}
                onClick={() => setScenario(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="disease-sim-grid">
          <PatientGrowthSvg
            baseline={group.usPrevalence}
            annualGrowthPct={group.annualGrowthPct}
            scenario={scenario}
            baseYear={baseYear}
          />
          <div className="disease-sim-controls">
            <label>
              Drug-Treated Rate · <strong>{treatedPct}%</strong> of patients
              <input
                type="range"
                min="5"
                max="95"
                step="1"
                value={treatedPct}
                onChange={(e) => setTreatedPct(Number(e.target.value))}
              />
            </label>
            <label>
              Single-Drug Target Share · <strong>{sharePct}%</strong> of treated pool
              <input
                type="range"
                min="1"
                max="60"
                step="1"
                value={sharePct}
                onChange={(e) => setSharePct(Number(e.target.value))}
              />
            </label>
            <label>
              Estimated Net Price / Patient / Year (USD)
              <input
                type="number"
                min="0"
                step="500"
                value={netPriceUsd}
                onChange={(e) => setNetPriceUsd(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <div className="pvstats" style={{ marginTop: "4px", paddingTop: "10px" }}>
              <div>
                <span>Est. Disease Market ({baseYear + 10})</span>
                <strong>{usd(totalDiseaseMarket10Y)}</strong>
                <small className="muted">
                  {compactNum(Math.round(treatedPatients10Y))} treated patients
                </small>
              </div>
              <div>
                <span>Implied Winning Drug Sales</span>
                <strong>{usd(singleDrugPeakSales)}</strong>
                <small className="muted">
                  At {sharePct}% share ({baseYear + 5} pool: {compactNum(proj5)})
                </small>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Treatment Directions & Mechanisms ("不同的治疗方向") */}
      <section className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>🧬 Competing Treatment Directions ({directions.length})</h2>
            <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
              Click any mechanism card to filter the approved drugs and clinical trials below.
            </p>
          </div>
          {selectedDirection !== "all" && (
            <button
              type="button"
              className="secondary small"
              onClick={() => setSelectedDirection("all")}
            >
              Show All Directions
            </button>
          )}
        </div>
        <div className="disease-dir-grid">
          {directions.map((dir) => {
            const active = selectedDirection === dir.id;
            return (
              <button
                key={dir.id}
                type="button"
                className={"disease-dir-card" + (active ? " disease-dir-active" : "")}
                aria-pressed={active}
                onClick={() =>
                  setSelectedDirection(active ? "all" : dir.id)
                }
              >
                <div className="disease-dir-top">
                  <strong>{dir.label}</strong>
                  <span className="badge badge-accent">{dir.furthestPhase}</span>
                </div>
                <p className="muted">{dir.description}</p>
                <div className="disease-dir-meta">
                  <span>
                    <strong>{dir.approvedCount}</strong> FDA approved ·{" "}
                    <strong>{dir.trialCount}</strong> trials
                  </span>
                  {dir.sampleMolecules.length > 0 && (
                    <small className="muted">
                      Key assets: {dir.sampleMolecules.slice(0, 3).join(", ")}
                    </small>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Approved Drugs & Estimated Sales in This Disease */}
      <section className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>
              💊 Approved Products &amp; Estimated Sales ({visibleProducts.length})
            </h2>
            <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
              Click any drug to inspect FDA approval, patent cliff, and full commercial model. Sales estimates are anchored to SEC filings or therapeutic benchmarks.
            </p>
          </div>
        </div>
        {visibleProducts.length > 0 ? (
          <div className="tablewrap compact-table" style={{ marginBottom: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Product &amp; Active Ingredient</th>
                  <th>Company</th>
                  <th>Direction</th>
                  <th>Patent Expiry</th>
                  <th className="num">Est. Annual Sales</th>
                  <th className="num">Est. 10Y Value</th>
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map((item) => {
                  const d = item.modeled.drug;
                  const rem = item.modeled.remainingProtectionYears;
                  return (
                    <tr
                      key={`${item.company.id}:${d.application}:${d.name}`}
                      className="clickable-row"
                      onClick={() =>
                        setActiveProduct({
                          company: item.company,
                          modeled: item.modeled,
                        })
                      }
                    >
                      <td className="col-asset">
                        <button
                          type="button"
                          className="text-link-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveProduct({
                              company: item.company,
                              modeled: item.modeled,
                            });
                          }}
                        >
                          <strong>{d.name}</strong>
                        </button>
                        <small className="subline">
                          {d.ingredient || d.applType || "FDA Approved"} ·{" "}
                          {item.matchReason}
                        </small>
                      </td>
                      <td>
                        <a
                          className="ticker-tag"
                          href={stockLink(item.company, "products")}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.company.ticker}
                        </a>
                      </td>
                      <td>
                        <span className="badge badge-neutral">
                          {TREATMENT_DIRECTIONS[item.direction].shortLabel}
                        </span>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {d.protectionExpiry ? (
                          <>
                            <span>{d.protectionExpiry}</span>
                            {rem !== null && (
                              <small className="subline muted">
                                {rem >= 0 ? `${rem.toFixed(1)}y left` : "Expired"}
                              </small>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="num">
                        <strong>
                          {formatQualityUsd(
                            item.modeled.estSalesUsd,
                            item.modeled.qualityGrade,
                            item.modeled.salesRangeLowUsd,
                            item.modeled.salesRangeHighUsd,
                          )}
                        </strong>
                        <small className="subline muted">
                          {item.modeled.qualityLabel}
                        </small>
                      </td>
                      <td className="num">
                        <strong>
                          {formatQualityUsd(
                            item.modeled.estDcfUsd,
                            item.modeled.qualityGrade,
                            item.modeled.dcfRangeLowUsd,
                            item.modeled.dcfRangeHighUsd,
                          )}
                        </strong>
                        <small className="subline muted">
                          {item.modeled.qualityGrade !== "E" && item.modeled.estSalesUsd > 0
                            ? `${item.modeled.estMarginPct.toFixed(0)}% margin`
                            : "No active est."}
                        </small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted" style={{ marginBottom: 0 }}>
            No currently approved FDA products matched this direction in the snapshot—most activity here is in clinical development below.
          </p>
        )}
      </section>

      {/* 6. Competing Biopharma Leaderboard ("哪些药企") */}
      <section className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>🏢 Competing Biopharma Companies ({competitors.length})</h2>
            <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
              Companies developing or marketing therapies for {group.name}, with latest stock quote, company-wide SEC revenue/R&amp;D, and trial depth.
            </p>
          </div>
        </div>
        <div className="tablewrap compact-table" style={{ marginBottom: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th className="num">Stock Quote</th>
                <th className="num">Company SEC Revenue</th>
                <th className="num">Matched Drug Sales (Est.)</th>
                <th>Pipeline Depth</th>
                <th>Next Catalyst</th>
              </tr>
            </thead>
            <tbody>
              {competitors.map((c) => (
                <tr key={c.company.id}>
                  <td className="col-asset">
                    <a className="recordlink" href={stockLink(c.company)}>
                      <span className="ticker-tag" style={{ marginRight: "8px" }}>
                        {c.company.ticker}
                      </span>
                      <strong>{c.company.name}</strong>
                    </a>
                    <small className="subline">
                      {c.directions
                        .slice(0, 3)
                        .map((d) => TREATMENT_DIRECTIONS[d].shortLabel)
                        .join(" · ")}
                    </small>
                  </td>
                  <td className="num">
                    {c.latestPrice != null ? (
                      <>
                        <strong>{price(c.latestPrice)}</strong>
                        <small
                          className="subline"
                          style={{
                            color:
                              (c.dayChangePct ?? 0) >= 0
                                ? "var(--accent-ink)"
                                : "var(--negative-ink)",
                          }}
                        >
                          {percent(c.dayChangePct)}
                        </small>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="num">
                    {c.totalSecRevenueUsd != null ? (
                      <>
                        <strong>{usd(c.totalSecRevenueUsd)}</strong>
                        <small className="subline muted">
                          R&amp;D: {usd(c.totalSecRdUsd)}
                        </small>
                      </>
                    ) : (
                      "Pre-rev / N/A"
                    )}
                  </td>
                  <td className="num">
                    {c.matchedProductsCount > 0 ? (
                      <>
                        <strong>{usd(c.matchedProductsEstSalesUsd)}</strong>
                        <small className="subline muted">
                          {c.matchedProductsCount}{" "}
                          {c.matchedProductsCount === 1 ? "drug" : "drugs"}
                        </small>
                      </>
                    ) : (
                      "Pipeline only"
                    )}
                  </td>
                  <td>
                    <div className="chips" style={{ gap: "4px" }}>
                      {c.phase3Count > 0 && (
                        <span className="badge badge-up">Ph3: {c.phase3Count}</span>
                      )}
                      {c.phase2Count > 0 && (
                        <span className="badge badge-accent">Ph2: {c.phase2Count}</span>
                      )}
                      {c.phase1Count > 0 && (
                        <span className="badge badge-neutral">Ph1: {c.phase1Count}</span>
                      )}
                      {c.phase3Count + c.phase2Count + c.phase1Count === 0 && (
                        <span className="badge badge-neutral">
                          {c.trialCount} studies
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {c.nextCatalystDate ? (
                      <span className="badge badge-accent">
                        {c.nextCatalystDate}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 7. Active Clinical Trials in This Disease */}
      <section className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>🔬 Clinical Trials in {group.name} ({visibleTrials.length})</h2>
            <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
              Click any trial to inspect arms, primary endpoints, and eligibility criteria from ClinicalTrials.gov.
            </p>
          </div>
          <div className="chips">
            {(
              [
                ["all", "All Phases"],
                ["PHASE3", "Phase 3"],
                ["PHASE2", "Phase 2"],
                ["PHASE1", "Phase 1"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className="chipbtn"
                aria-pressed={phaseFilter === k}
                onClick={() => setPhaseFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {visibleTrials.length > 0 ? (
          <div className="tablewrap compact-table" style={{ marginBottom: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Study &amp; Title</th>
                  <th>Sponsor</th>
                  <th>Interventions &amp; Direction</th>
                  <th>Phase &amp; Status</th>
                  <th>Est. Completion</th>
                </tr>
              </thead>
              <tbody>
                {visibleTrials.slice(0, 40).map((t) => (
                  <tr
                    key={t.id}
                    className="clickable-row"
                    onClick={() => setActiveStudy(t)}
                  >
                    <td className="col-asset">
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveStudy(t);
                        }}
                      >
                        <strong>{t.title}</strong>
                      </button>
                      <small className="subline">{t.id}</small>
                    </td>
                    <td>
                      <a
                        className="ticker-tag"
                        href={"/workspace?view=companies&id=" + t.ticker + "&tab=pipeline"}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {t.ticker.toUpperCase()}
                      </a>
                    </td>
                    <td>
                      <span>{t.interventions.join(", ") || "Unspecified"}</span>
                      <small className="subline">
                        <span className="badge badge-neutral">
                          {TREATMENT_DIRECTIONS[t.direction].shortLabel}
                        </span>
                      </small>
                    </td>
                    <td>
                      <span className="badge badge-accent">
                        {formatLabel(t.phase)}
                      </span>
                      <small className="subline">{formatLabel(t.status)}</small>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {t.completion || "Unscheduled"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted" style={{ marginBottom: 0 }}>
            No clinical trials match the current Phase / Direction filters.
          </p>
        )}
      </section>

      {activeProduct && (
        <ProductModal
          company={activeProduct.company}
          drug={activeProduct.modeled.drug}
          modeled={activeProduct.modeled}
          trials={data.trials.filter((t) => t.ticker === activeProduct.company.id)}
          asOf={data.asOf}
          onClose={() => setActiveProduct(null)}
          onCustomizeForecast={(drugName) =>
            router.push(
              `/workspace?view=companies&id=${encodeURIComponent(activeProduct.company.id)}&tab=markets&asset=${encodeURIComponent(drugName)}`,
            )
          }
        />
      )}

      {activeStudy && (
        <StudyModal trial={activeStudy} onClose={() => setActiveStudy(null)} />
      )}
    </div>
  );
}

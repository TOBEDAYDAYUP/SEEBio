"use client";
import { useCatalog } from "./Catalog";

import { useState } from "react";
import { forecast, opportunity, type Disease } from "../lib/research";
import styles from "./Disease.module.css";

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const amount = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});
const counts = new Intl.NumberFormat("en-US");

const scenarios = ["Low", "Base", "High"] as const;
type Scenario = (typeof scenarios)[number];

function recordUrl(view: string, id: string) {
  return (
    "/workspace?view=" +
    encodeURIComponent(view) +
    "&id=" +
    encodeURIComponent(id)
  );
}

function Readout({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className={styles.readout}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function ForecastChart({ d, scenario }: { d: Disease; scenario: Scenario }) {
  const { year } = useCatalog();
  const years = Array.from({ length: 11 }, (_, i) => i);
  const low = Math.min(...d.history.map((p) => p.patients)) * 0.96;
  const high = forecast(d, 10, "High") * 1.03;
  const x = (yr: number) => 62 + (yr - (year - 10)) * 29.7;
  const y = (value: number) => 201 - (170 * (value - low)) / (high - low);
  const points = (values: { year: number; patients: number }[]) =>
    values.map((p) => x(p.year) + "," + y(p.patients)).join(" ");
  const future = (s: Scenario) =>
    years.map((t) => ({ year: year + t, patients: forecast(d, t, s) }));
  return (
    <figure className={styles.figure}>
      <svg
        viewBox="0 0 684 236"
        role="img"
        aria-label={
          d.name +
          " US patient population. The " +
          scenario.toLowerCase() +
          " projection increases from " +
          counts.format(d.baseline) +
          " in " +
          year +
          " to " +
          counts.format(forecast(d, 10, scenario)) +
          " in " +
          (year + 10) +
          "."
        }
      >
        {[0, 1, 2, 3].map((i) => {
          const value = low + ((high - low) * i) / 3;
          return (
            <g key={i}>
              <line
                x1="62"
                x2="656"
                y1={y(value)}
                y2={y(value)}
                stroke="#293949"
                strokeDasharray="3 5"
              />
              <text x="53" y={y(value) + 4} textAnchor="end">
                {compact.format(value)}
              </text>
            </g>
          );
        })}
        <polygon
          points={points([...future("High"), ...future("Low").reverse()])}
          fill="#36baa4"
          opacity=".16"
        />
        <line
          x1={x(year)}
          x2={x(year)}
          y1="19"
          y2="201"
          stroke="#738691"
          strokeDasharray="3 4"
        />
        <polyline
          points={points(d.history)}
          fill="none"
          stroke="#82b2f9"
          strokeWidth="3"
        />
        {d.history.map((p) => (
          <circle
            key={p.year}
            cx={x(p.year)}
            cy={y(p.patients)}
            r="4"
            fill="#82b2f9"
          >
            <title>
              {p.year} · {counts.format(p.patients)} illustrative patients
            </title>
          </circle>
        ))}
        {scenarios.map((s) => (
          <polyline
            key={s}
            points={points(future(s))}
            fill="none"
            stroke={s === scenario ? "#57e4c4" : "#549888"}
            strokeWidth={s === scenario ? 3 : 1}
            strokeDasharray={s === scenario ? "6 4" : "3 5"}
          />
        ))}
        {[year - 10, year - 5, year, year + 5, year + 10].map((t) => (
          <text key={t} x={x(t)} y="224" textAnchor="middle">
            {t}
          </text>
        ))}
      </svg>
      <figcaption>
        <span>
          <i className={styles.history} />
          Illustrative history
        </span>
        <span>
          <i className={styles.future} />
          {scenario} projection
        </span>
        <span>
          <i className={styles.band} />
          Low–high scenario range
        </span>
      </figcaption>
    </figure>
  );
}

function DiseasePrograms({ d }: { d: Disease }) {
  const { programs, drugs, companies } = useCatalog();
  const tracks = programs.filter((p) => p.diseaseId === d.id);
  return (
    <section className={"panel " + styles.card}>
      <h2>Therapeutic landscape</h2>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              <th>Company</th>
              <th>Indication-specific stage</th>
              <th>Patient subgroup</th>
            </tr>
          </thead>
          <tbody>
            {tracks.map((p) => {
              const drug = drugs.find((item) => item.id === p.drugId)!;
              const company = companies.find(
                (item) => item.id === drug.companyId,
              )!;
              return (
                <tr key={p.id}>
                  <td>
                    <a href={recordUrl("drugs", drug.id)}>{drug.name}</a>
                  </td>
                  <td>
                    <a href={recordUrl("companies", company.id)}>
                      {company.name}
                    </a>
                  </td>
                  <td>{p.stage}</td>
                  <td>{p.subgroup}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const descriptions: Record<string, string> = {
  psoriasis:
    "A chronic inflammatory skin condition characterized by raised, scaly plaques.",
  arthritis: "An autoimmune condition involving persistent joint inflammation.",
  "lung-cancer":
    "A group of lung cancers classified by tumor histology and molecular characteristics.",
  diabetes:
    "A metabolic condition involving insulin resistance and elevated blood glucose.",
  ms: "An immune-mediated condition affecting the central nervous system.",
  obesity:
    "A chronic condition involving excess adiposity, with heterogeneous metabolic and functional effects.",
};

export function DiseaseView({ id }: { id: string }) {
  const { diseases, year, provenance } = useCatalog();
  const d = diseases.find((item) => item.id === id);
  const [scenario, setScenario] = useState<Scenario>("Base");
  if (!d)
    return (
      <section className="panel">
        <h2>Disease record unavailable</h2>
        <a href="/workspace?view=diseases">Browse diseases</a>
      </section>
    );
  const fifth = forecast(d, 5, scenario),
    tenth = forecast(d, 10, scenario);
  const cagr = ((tenth / d.baseline) ** 0.1 - 1) * 100;
  return (
    <div className={styles.stack}>
      <div>
        <div className="eyebrow">{d.area} · US disease intelligence</div>
        <h1>{d.name}</h1>
        <p className="muted">{descriptions[d.id]}</p>
      </div>
      <section className={"panel " + styles.card}>
        <div className={styles.heading}>
          <div>
            <div className="eyebrow">Population intelligence</div>
            <h2>Ten-year prevalence outlook</h2>
          </div>
          <div className={styles.segment} aria-label="Forecast scenario">
            {scenarios.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === scenario}
                onClick={() => setScenario(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.readouts}>
          <Readout
            label={year + " US prevalence"}
            value={compact.format(d.baseline)}
          />
          <Readout
            label={year + 5 + " projection"}
            value={compact.format(fifth)}
          />
          <Readout
            label={year + 10 + " projection"}
            value={compact.format(tenth)}
          />
          <Readout
            label="10-year growth"
            value={"+" + ((tenth / d.baseline - 1) * 100).toFixed(1) + "%"}
            detail={cagr.toFixed(2) + "% annualized"}
          />
        </div>
        <ForecastChart d={d} scenario={scenario} />
        <details className={styles.details}>
          <summary>Forecast methodology &amp; inputs</summary>
          <p>
            {d.model} model, version {provenance.version}. The baseline
            represents people living with the condition in the United States.
            The base annual growth assumption is {(d.growth * 100).toFixed(1)}%.
            Low and high scenarios use half and one-and-a-half times that
            assumption.
          </p>
          <code>
            {d.model === "Linear trend"
              ? "patients(t) = baseline × (1 + annual growth × t)"
              : "patients(t) = baseline × (1 + annual growth)ᵗ"}
          </code>
          <p>
            Four illustrative historical points are connected for readability.
            Intermediate years have no recorded estimates. Scenario bounds
            reflect user assumptions. Age structure, mortality, diagnosis rates,
            and changing eligibility are outside this model.
          </p>
          <a href="/workspace?view=sources">
            SEEBIO demonstration dataset · {provenance.asOf}
          </a>
        </details>
      </section>
      <DiseasePrograms d={d} />
      <Opportunity key={d.id} initialDisease={d.id} />
    </div>
  );
}

export function Opportunity({ initialDisease }: { initialDisease?: string }) {
  const { diseases, year } = useCatalog();
  const [diseaseId, setDiseaseId] = useState(
    diseases.find((d) => d.id === initialDisease)?.id ?? diseases[0].id,
  );
  const [horizon, setHorizon] = useState(5);
  const [scenario, setScenario] = useState<Scenario>("Base");
  const [eligible, setEligible] = useState(20);
  const [share, setShare] = useState(10);
  const [price, setPrice] = useState("5000");
  const d = diseases.find((item) => item.id === diseaseId)!;
  const population = forecast(d, horizon, scenario);
  const treated = (((population * eligible) / 100) * share) / 100;
  const annualPrice = Number(price);
  const priceValid =
    price.trim() !== "" &&
    Number.isFinite(annualPrice) &&
    annualPrice >= 0 &&
    annualPrice <= 10000000;
  return (
    <section className={"panel " + styles.card}>
      <div className="eyebrow">Commercial scenario</div>
      <h2>Market opportunity</h2>
      <p className="muted">
        Translate projected US prevalence into an annual gross sales scenario
        using your own eligibility, penetration, and price assumptions.
      </p>
      <div className={styles.controls}>
        <label>
          Indication
          <select
            value={diseaseId}
            onChange={(e) => setDiseaseId(e.target.value)}
          >
            {diseases.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Projection year
          <select
            value={horizon}
            onChange={(e) => setHorizon(Number(e.target.value))}
          >
            {Array.from({ length: 11 }, (_, t) => (
              <option key={t} value={t}>
                {year + t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Population scenario
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value as Scenario)}
          >
            {scenarios.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.controls}>
        <label>
          Eligible population · {eligible}%
          <input
            type="range"
            min="0"
            max="100"
            value={eligible}
            onChange={(e) => setEligible(Number(e.target.value))}
          />
        </label>
        <label>
          Share of eligible patients · {share}%
          <input
            type="range"
            min="0"
            max="100"
            value={share}
            onChange={(e) => setShare(Number(e.target.value))}
          />
        </label>
        <label>
          Annual price per patient (USD)
          <input
            type="number"
            min="0"
            max="10000000"
            step="any"
            value={price}
            aria-invalid={!priceValid}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      {!priceValid && (
        <p role="alert">Enter an annual price from $0 through $10 million.</p>
      )}
      <div className={styles.readouts} aria-live="polite">
        <Readout
          label="Projected prevalence"
          value={compact.format(population)}
        />
        <Readout
          label="Eligible patients"
          value={compact.format(Math.round((population * eligible) / 100))}
        />
        <Readout
          label="Modeled treated patients"
          value={compact.format(Math.round(treated))}
        />
        <Readout
          label="Annual gross opportunity"
          value={
            priceValid
              ? amount.format(
                  opportunity(
                    population,
                    eligible / 100,
                    share / 100,
                    annualPrice,
                  ),
                )
              : "—"
          }
        />
      </div>
      <details className={styles.details}>
        <summary>Scenario calculation</summary>
        <p>
          Projected prevalence × eligible fraction × share of eligible patients
          × annual price per patient. The calculation assumes full-year
          treatment for all modeled patients. Rebates, discontinuation, access
          restrictions, and development risk are excluded. Inputs and results
          are illustrative.
        </p>
        <a href={recordUrl("diseases", d.id)}>
          Explore {d.name.toLowerCase()} population data
        </a>
      </details>
    </section>
  );
}

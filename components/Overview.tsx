"use client";
import { useCatalog } from "./Catalog";
import { useState } from "react";
import { forecast, score } from "../lib/research";
import { url, A, fmt, Relations } from "./Records";
import Icon from "./Icon";
import { Developments } from "./ClinicalEvidence";
const benchmarks = [
  ["NBI", "Nasdaq Biotechnology", 4812.65, 1.24],
  ["XBI", "SPDR S&P Biotech", 97.43, 0.86],
  ["IBB", "iShares Biotechnology", 143.71, -0.32],
  ["XPH", "SPDR Pharmaceuticals", 51.26, 0.58],
] as const;
const stages = [
  "Preclinical",
  "Phase I",
  "Phase I/II",
  "Phase II",
  "Phase II/III",
  "Phase III",
  "Regulatory Review",
  "Approved",
];
export default function Overview() {
  const { catalysts, program, companies, programs, drug, drugs, diseases } =
    useCatalog();
  const [cell, setCell] = useState<{ id: string; s: string } | null>(null);
  const [period, setPeriod] = useState("1D");
  const multipliers: Record<string, number> = {
    "1D": 1,
    "5D": 1.7,
    "1M": 2.6,
    YTD: 5.4,
  };
  return (
    <>
      <div className="section-title">
        <h2>Market snapshot</h2>
        <select
          aria-label="Benchmark return period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          {Object.keys(multipliers).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="benchgrid">
        {benchmarks.map(([t, n, v, r], i) => (
          <div className="panel bench" key={t}>
            <b>{t}</b>
            <small>{n}</small>
            <strong>
              {v.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </strong>
            <span className={r > 0 ? "gain" : "loss"}>
              {r > 0 ? "+" : ""}
              {(r * multipliers[period]).toFixed(2)}%
            </span>
            <svg viewBox="0 0 96 35" aria-hidden="true">
              <polyline
                points={Array.from({ length: 20 }, (_, j) =>
                  [
                    j * 5,
                    18 +
                      Math.sin(j * 1.5 + i) * 4 +
                      Math.cos(j * 0.8) * 4 -
                      (j - 10) * r,
                  ]
                    .map((n) => n.toFixed(2))
                    .join(","),
                ).join(" ")}
                fill="none"
                stroke={r > 0 ? "#64c9ac" : "#eb8f91"}
                strokeWidth="2"
              />
            </svg>
          </div>
        ))}
      </div>
      <div className="section-title">
        <h2>Upcoming catalysts</h2>
        <a href={url("catalysts")}>View calendar</a>
      </div>
      <div className="panel eventlist">
        {catalysts.slice(0, 3).map((e) => (
          <div className="event" key={e.id}>
            <time>
              <small>
                {new Date(e.date + "T12:00:00Z").toLocaleDateString("en-US", {
                  month: "short",
                  timeZone: "UTC",
                })}
              </small>
              {e.date.slice(-2)}
            </time>
            <div>
              <A v="catalysts" id={e.id}>
                {e.title}
              </A>
              <Relations p={program(e.programId)} />
            </div>
            <span className="pill">{e.certainty}</span>
          </div>
        ))}
      </div>
      <div className="section-title">
        <h2>Pipeline heatmap</h2>
        <span className="muted">Asset–indication programs</span>
      </div>
      <div className="panel heat tablewrap">
        <table>
          <thead>
            <tr>
              <th>Company</th>
              {stages.map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {companies.map((c) => (
              <tr key={c.id}>
                <td>
                  <A v="companies" id={c.id}>
                    {c.ticker}
                  </A>
                </td>
                {stages.map((s) => {
                  const n = programs.filter(
                    (p) => p.stage === s && drug(p.drugId).companyId === c.id,
                  ).length;
                  return (
                    <td key={s}>
                      <button
                        aria-label={c.name + ", " + s + ", " + n + " programs"}
                        className={n ? "hot" : ""}
                        onClick={() => setCell({ id: c.id, s })}
                      >
                        {n}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {cell && (
          <div className="panel">
            <b>
              {companies.find((c) => c.id === cell.id)?.name} · {cell.s}
            </b>
            {programs
              .filter(
                (p) =>
                  p.stage === cell.s && drug(p.drugId).companyId === cell.id,
              )
              .map((p) => (
                <Relations key={p.id} p={p} />
              ))}
            {!programs.some(
              (p) => p.stage === cell.s && drug(p.drugId).companyId === cell.id,
            ) && <p>No programs at this stage.</p>}
          </div>
        )}
      </div>
      <div className="section-title">
        <h2>Companies to research</h2>
        <a href={url("companies")}>All companies</a>
      </div>
      <div className="cardgrid">
        {companies.slice(0, 3).map((c) => (
          <a className="panel" href={url("companies", c.id)} key={c.id}>
            <span className="eyebrow">{c.ticker} · Commercial stage</span>
            <h3>{c.name}</h3>
            <p>
              {c.area} · ${c.cap}B market cap
            </p>
            <p>
              {drugs
                .filter((a) => a.companyId === c.id)
                .map((x) => x.name)
                .join(" / ")}
            </p>
            <strong>{score(c)}/100</strong> fundamental score
          </a>
        ))}
      </div>
      <div className="section-title">
        <h2>Disease opportunity</h2>
        <a href={url("diseases")}>Explore indications</a>
      </div>
      <div className="cardgrid">
        {diseases.slice(0, 3).map((d) => (
          <a href={url("diseases", d.id)} className="panel" key={d.id}>
            <Icon name="diseases" />
            <h3>{d.name}</h3>
            <p>
              {fmt(d.baseline)} U.S. patients · {fmt(forecast(d, 10))} projected
              in 2036
            </p>
          </a>
        ))}
      </div>
      <Developments />
    </>
  );
}

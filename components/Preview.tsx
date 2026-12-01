"use client";
import { useCatalog } from "./Catalog";
import { useState } from "react";
import Icon from "./Icon";
import { score, forecast } from "../lib/research";
const names = [
  "Financials",
  "Pipeline",
  "Market",
  "Competition",
  "Diversity",
  "Patents",
];
export function Radar({ values }: { values: number[] }) {
  const point = (i: number, r: number) =>
    [
      110 + Math.sin((i * Math.PI) / 3) * r,
      84 - Math.cos((i * Math.PI) / 3) * r,
    ]
      .map((v) => v.toFixed(2))
      .join(",");
  const poly = (r: number) => values.map((_, i) => point(i, r)).join(" ");
  return (
    <svg
      className="radar"
      viewBox="0 0 220 170"
      role="img"
      aria-label={"Six factors: " + values.join(", ")}
    >
      {[12, 24, 36, 48, 60].map((r) => (
        <polygon key={r} points={poly(r)} fill="none" stroke="#294343" />
      ))}
      {values.map((_, i) => (
        <line
          key={i}
          x1="110"
          y1="84"
          x2={point(i, 60).split(",")[0]}
          y2={point(i, 60).split(",")[1]}
          stroke="#294343"
        />
      ))}
      <polygon
        points={values.map((v, i) => point(i, v * 0.6)).join(" ")}
        fill="#28bea647"
        stroke="#4cd8bc"
        strokeWidth="2"
      />
      {values.map((v, i) => (
        <circle
          key={i}
          cx={point(i, v * 0.6).split(",")[0]}
          cy={point(i, v * 0.6).split(",")[1]}
          r="2.5"
          fill="#86f3d8"
        />
      ))}
      {names.map((n, i) => {
        const [x, y] = point(i, 73).split(",");
        return (
          <text
            key={n}
            x={x}
            y={y}
            fill="#9daead"
            fontSize="8.7"
            textAnchor={i === 0 || i === 3 ? "middle" : i < 3 ? "start" : "end"}
          >
            {n}
          </text>
        );
      })}
    </svg>
  );
}
export default function Preview() {
  const { companies, diseases, programs, drugs, catalysts } = useCatalog();
  const [index, set] = useState(0);
  const c = companies[index],
    d = diseases.find((x) =>
      programs.some(
        (p) =>
          p.diseaseId === x.id &&
          drugs.some((a) => a.id === p.drugId && a.companyId === c.id),
      ),
    )!;
  const own = programs.filter((p) =>
    drugs.some((x) => x.companyId === c.id && x.id === p.drugId),
  );
  const next = catalysts.find((e) => own.some((p) => p.id === e.programId));
  return (
    <div className="preview">
      <div className="pvbar">
        <span>
          <i className="dot" />
          Research terminal
        </span>
        <small>DEMO WORKSPACE</small>
      </div>
      <div className="pvbody">
        <div className="pvcompany">
          <span className="companymark">
            <Icon name="network" size={25} />
          </span>
          <div>
            <select
              value={index}
              aria-label="Preview company"
              onChange={(e) => set(+e.target.value)}
            >
              {companies.slice(0, 3).map((x, i) => (
                <option value={i} key={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <p>
              {c.ticker} <b>·</b> {c.area}
            </p>
          </div>
          <span className="tiny-tag">Commercial</span>
        </div>
        <div className="pvmetrics">
          {[
            ["Market cap", "$" + c.cap + "B"],
            ["Annual revenue", "$" + c.revenue + "B"],
            ["Fundamental score", score(c) + "/100"],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <div className="pvpane">
          <div>
            <h4>Fundamental profile</h4>
            <Radar values={c.factors} />
          </div>
          <div>
            <h4>Clinical pipeline</h4>
            <div className="mini-bars">
              {["Phase I", "Phase II", "Phase III", "Approved"].map((s, i) => (
                <div key={s}>
                  <span>{s}</span>
                  <i>
                    <b
                      style={{
                        width:
                          own.filter((x) => x.stage === s).length * 62 + "%",
                        background: [
                          "#507d92",
                          "#699ca4",
                          "#46a993",
                          "#49ccac",
                        ][i],
                      }}
                    />
                  </i>
                  <em>{own.filter((x) => x.stage === s).length}</em>
                </div>
              ))}
            </div>
            <small className="pvnote">Asset–indication programs</small>
          </div>
        </div>
        <div className="pvforecast">
          <span>
            <Icon name="opportunity" size={15} />
            10-year patient demand
          </span>
          <svg
            className="sparkforecast"
            viewBox="0 0 90 20"
            aria-label="Historical and projected patient demand"
          >
            <path d="M1 17 12 15 24 14 38 11" fill="none" stroke="#77aadb" />
            <path
              d="m38 11 12-2 12-2 12-2 14-3"
              fill="none"
              stroke="#62d7b7"
              strokeDasharray="3 2"
            />
          </svg>
          <b>+{((forecast(d, 10) / d.baseline - 1) * 100).toFixed(1)}%</b>
        </div>
        <div className="pvforecast pvcatalyst">
          <span>
            <Icon name="catalysts" size={15} />
            {next?.title || "No scheduled milestone"}
          </span>
          <small>{next?.date}</small>
        </div>
      </div>
    </div>
  );
}

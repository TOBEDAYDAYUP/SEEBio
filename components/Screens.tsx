"use client";
import type { ResearchSnapshot } from "../lib/research";
import { useCatalog } from "./Catalog";
import { useEffect, useState } from "react";
import { score, type Company } from "../lib/research";
import { exposureByHorizon, financialHistory } from "../lib/financials";
export const issuerInfo: Record<string, [string, string]> = {
  asterion: ["NASDAQ", "United States"],
  meridian: ["NYSE", "United States"],
  valence: ["NYSE", "United States"],
  northline: ["TSX", "Canada"],
  lumenvale: ["NASDAQ", "United States"],
  oriel: ["NASDAQ", "United States"],
};
export const defaults = {
  exchange: "All",
  country: "All",
  stage: "All",
  modality: "All",
  profit: "All",
  catalyst: "All",
  growth: 0,
  approved: 0,
  late: 0,
  diversity: 0,
  financial: 0,
  pipeline: 0,
  opportunity: 0,
  coverage: 0,
  maxExposure: 100,
};
export type Filters = typeof defaults;
export function qualifies(c: Company, f: Filters, catalog: ResearchSnapshot) {
  const { drugs, programs, catalysts } = catalog;
  const assets = drugs.filter((a) => a.companyId === c.id),
    ps = programs.filter((p) => assets.some((a) => a.id === p.drugId)),
    [exchange, country] = issuerInfo[c.id] || ["Unavailable", "Unavailable"],
    history = financialHistory(c).annual;
  const growth = 100 * (history.at(-1)!.revenue / history.at(-2)!.revenue - 1);
  return (
    (f.exchange === "All" || exchange === f.exchange) &&
    (f.country === "All" || country === f.country) &&
    (f.stage === "All" || f.stage === "Commercial stage") &&
    (f.modality === "All" || assets.some((d) => d.modality === f.modality)) &&
    (f.profit === "All" || (f.profit === "Profitable") === c.earnings > 0) &&
    (f.catalyst === "All" ||
      catalysts.some(
        (e) =>
          ps.some((p) => p.id === e.programId) &&
          e.date <=
            (f.catalyst === "Within 30 days" ? "2026-12-31" : "2027-03-01"),
      )) &&
    growth >= f.growth &&
    assets.filter((a) => a.sales > 0).length >= f.approved &&
    ps.filter((p) => p.stage === "Phase III").length >= f.late &&
    c.factors[0] >= f.financial &&
    c.factors[1] >= f.pipeline &&
    c.factors[2] >= f.opportunity &&
    c.factors[4] >= f.diversity &&
    (c.factors.length / 6) * 100 >= f.coverage &&
    (exposureByHorizon(c, 5) / c.revenue) * 100 <= f.maxExposure
  );
}
export type SavedScreen = {
  filters: Filters;
  area: string;
  sort: string;
  q: string;
  cap: number;
  score: number;
};
export function FiltersPanel({
  value,
  change,
  screen,
  restore,
}: {
  value: Filters;
  change: (f: Filters) => void;
  screen: SavedScreen;
  restore: (s: SavedScreen) => void;
}) {
  const { drugs } = useCatalog();
  const [name, setName] = useState(""),
    [saved, setSaved] = useState<Record<string, SavedScreen>>({}),
    [msg, setMsg] = useState("");
  useEffect(() => {
    try {
      setSaved(JSON.parse(localStorage.getItem("seebio-screens") || "{}"));
    } catch {}
  }, []);
  const choices = [
    ["exchange", "Exchange", ["NASDAQ", "NYSE", "TSX"]],
    ["country", "Country", ["United States", "Canada"]],
    ["stage", "Company stage", ["Commercial stage", "Clinical stage"]],
    ["modality", "Drug modality", [...new Set(drugs.map((d) => d.modality))]],
    ["profit", "Profitability", ["Profitable", "Loss-making"]],
    ["catalyst", "Upcoming catalyst", ["Within 30 days", "Within 90 days"]],
  ] as const;
  const nums = [
    ["growth", "Minimum revenue growth (%)"],
    ["approved", "Minimum approved drugs"],
    ["late", "Minimum Phase III programs"],
    ["diversity", "Revenue diversification score"],
    ["financial", "Financial strength score"],
    ["pipeline", "Pipeline strength score"],
    ["opportunity", "Market opportunity score"],
    ["coverage", "Factor coverage (%)"],
    ["maxExposure", "Maximum five-year exposure (%)"],
  ] as const;
  return (
    <details className="panel filters">
      <summary>Screening filters & saved screens</summary>
      <div className="filterfields">
        {choices.map(([k, n, options]) => (
          <label key={k}>
            {n}
            <select
              value={value[k]}
              onChange={(e) => change({ ...value, [k]: e.target.value })}
            >
              {["All", ...options].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        ))}
        {nums.map(([k, n]) => (
          <label key={k}>
            {n}
            <input
              type="number"
              value={value[k]}
              onChange={(e) =>
                change({ ...value, [k]: Number(e.target.value) })
              }
            />
          </label>
        ))}
      </div>
      <div className="toolbar">
        <input
          aria-label="Screen name"
          placeholder="Screen name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
        <button
          disabled={!name.trim()}
          onClick={() => {
            const next = { ...saved, [name.trim()]: screen };
            localStorage.setItem("seebio-screens", JSON.stringify(next));
            setSaved(next);
            setMsg("Screen saved.");
          }}
        >
          Save screen
        </button>
        <select
          aria-label="Load saved screen"
          value=""
          onChange={(e) => {
            const selected = saved[e.target.value];
            if (selected) {
              restore(selected);
              setName(e.target.value);
              setMsg("Screen applied.");
            }
          }}
        >
          <option value="">Load saved screen</option>
          {Object.keys(saved).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <small role="status">{msg}</small>
      </div>
    </details>
  );
}

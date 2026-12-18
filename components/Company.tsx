"use client";
import { useWorkspaceStorage } from "./WorkspaceSync";
import { useCatalog } from "./Catalog";

import { useEffect, useState, type ReactNode } from "react";
import { factorNames, score, type Company } from "../lib/research";
import {
  exposureByHorizon,
  financeSource,
  financialHistory,
  financialRatios,
  protectionRecords,
} from "../lib/financials";
import "./company.css";

const tabs = [
  "Overview",
  "Financials",
  "Products",
  "Pipeline",
  "Markets",
  "Competition",
  "Patents",
  "Catalysts",
  "Valuation",
  "Sources",
] as const;
type Tab = (typeof tabs)[number];
const money = (x: number) =>
  "$" +
  x.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }) +
  "B";
const pct = (part: number, total: number) =>
  ((100 * part) / total).toFixed(1) + "%";
const link = (view: string, id?: string) =>
  "/workspace?view=" + view + (id ? "&id=" + encodeURIComponent(id) : "");
const formatDate = (date: string) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function RecordTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: ReactNode[][];
}) {
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function StageTrack({ stage }: { stage: string }) {
  const stages = [
    "Discovery",
    "Preclinical",
    "Phase I",
    "Phase II",
    "Phase III",
    "Regulatory Review",
    "Approved",
  ];
  const active = stages.indexOf(stage);
  return (
    <div className="co-stage">
      <span>{stage}</span>
      <div aria-hidden="true">
        {stages.map((name, i) => (
          <i key={name} className={i <= active ? "reached" : ""} />
        ))}
      </div>
    </div>
  );
}
function readWatchlist(storage: ReturnType<typeof useWorkspaceStorage>): string[] {
  try {
    const stored: unknown = JSON.parse(
      storage.getItem("seebio-watchlist") || "[]",
    );
    return Array.isArray(stored)
      ? stored.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
}
function Watch({ id }: { id: string }) {
  const storage = useWorkspaceStorage();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const refresh = () => setSaved(readWatchlist(storage).includes(id));
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [id]);
  function toggle() {
    const list = readWatchlist(storage);
    const next = list.includes(id)
      ? list.filter((value) => value !== id)
      : [...list, id];
    try {
      storage.setItem("seebio-watchlist", JSON.stringify(next));
      setSaved(next.includes(id));
      setError("");
      window.dispatchEvent(new Event("storage"));
    } catch {
      setError("Your browser could not save this watchlist change.");
    }
  }
  return (
    <div>
      <button className="co-watch" aria-pressed={saved} onClick={toggle}>
        {saved ? "✓ Watching" : "+ Watchlist"}
      </button>
      {error && <p role="status">{error}</p>}
    </div>
  );
}

const ranges = { "5D": 5, "1M": 22, "3M": 66, "6M": 132, "1Y": 252 };
type Range = keyof typeof ranges;
function Performance({ company }: { company: Company }) {
  const { companies, provenance } = useCatalog();
  const [range, setRange] = useState<Range>("3M");
  const [selected, setSelected] = useState<number | null>(null);
  const seed = companies.indexOf(company) + 1;
  function movement(i: number) {
    return (
      0.82 +
      0.00072 * i +
      0.023 * Math.sin(i * 0.073 + seed) +
      0.016 * Math.sin(i * 0.241 + seed * 0.44) +
      0.007 * Math.sin(i * 1.6 + seed)
    );
  }
  const count = ranges[range];
  const points = Array.from(
    { length: count },
    (_, i) => (company.price * movement(252 - count + i)) / movement(251),
  );
  const bottom = Math.min(...points) * 0.999,
    top = Math.max(...points) * 1.001;
  const X = (i: number) => 10 + (i * 490) / (count - 1),
    Y = (price: number) => 15 + (130 * (top - price)) / (top - bottom);
  const path = points
    .map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p).toFixed(1))
    .join(" ");
  const index = selected === null ? count - 1 : Math.min(selected, count - 1);
  const observedDate = new Date(provenance.asOf + "T12:00:00Z");
  for (let sessions = count - 1 - index; sessions > 0;) {
    observedDate.setUTCDate(observedDate.getUTCDate() - 1);
    if (observedDate.getUTCDay() !== 0 && observedDate.getUTCDay() !== 6)
      sessions--;
  }
  return (
    <section className="panel co-card">
      <div className="co-top">
        <h2>Share performance</h2>
        <span className="co-tag">Simulated prices</span>
      </div>
      <div className="co-ranges">
        {(Object.keys(ranges) as Range[]).map((label) => (
          <button
            key={label}
            aria-pressed={range === label}
            onClick={() => {
              setRange(label);
              setSelected(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <svg
        className="co-line"
        viewBox="0 0 512 158"
        role="img"
        aria-label={company.ticker + " simulated close over " + range}
      >
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            d={`M10 ${15 + i * 43}H500`}
            stroke="#28363e"
            strokeDasharray="3 5"
          />
        ))}
        <path d={path + "L500 150H10Z"} fill="#21b49e" opacity=".08" />
        <path
          d={path}
          fill="none"
          stroke="#47c9ae"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <circle cx={X(index)} cy={Y(points[index])} r="4" fill="#b7f6e7" />
      </svg>
      <label className="co-scrub">
        <span>
          {formatDate(observedDate.toISOString().slice(0, 10))} · $
          {points[index].toFixed(2)}
        </span>
        <input
          aria-label="Inspect simulated trading session"
          type="range"
          min="0"
          max={count - 1}
          value={index}
          onChange={(e) => setSelected(Number(e.target.value))}
        />
      </label>
      <small>
        Generated weekday closing prices. Exchange holidays and trading volume
        are outside this sample.
      </small>
    </section>
  );
}
const factorDescriptions = [
  "Examines capital resources and funding capacity. Review cash, debt and net income in Financials.",
  "Examines development stage and the breadth of asset–indication tracks. Review Pipeline for the underlying programs.",
  "Examines the commercial scope of target indications. Review Markets for the illustrative U.S. baseline populations.",
  "Examines overlap with other companies in the same indication. Subgroups and treatment settings can differ.",
  "Examines dependence on the largest commercial product. The residual revenue category has no asset-level attribution.",
  "Represents an illustrative assessment of legal protection. Review Patents for the synthetic U.S. timeline and revenue exposure.",
];
function Radar({ company }: { company: Company }) {
  const { provenance } = useCatalog();
  const [axis, setAxis] = useState(0);
  function xy(i: number, value: number) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    return [90 + Math.cos(a) * value * 0.69, 90 + Math.sin(a) * value * 0.69];
  }
  const polygon = (values: readonly number[]) =>
    values.map((v, i) => xy(i, v).join(",")).join(" ");
  return (
    <section className="panel co-card">
      <div className="co-top">
        <h2>Fundamental profile</h2>
        <strong className="co-score">
          {score(company)} <small>/ 100</small>
        </strong>
      </div>
      <div className="co-radar">
        <svg
          viewBox="0 0 180 180"
          role="img"
          aria-label="Six-factor fundamental profile"
        >
          {[25, 50, 75, 100].map((n) => (
            <polygon
              key={n}
              points={polygon(factorNames.map(() => n))}
              stroke="#32424c"
              fill="none"
            />
          ))}
          {factorNames.map((name, i) => (
            <line
              key={name}
              x1="90"
              y1="90"
              x2={xy(i, 100)[0]}
              y2={xy(i, 100)[1]}
              stroke="#32424c"
            />
          ))}
          <polygon
            points={polygon(company.factors)}
            fill="#30c6a9"
            fillOpacity=".19"
            stroke="#4dd6b9"
            strokeWidth="2"
          />
          {company.factors.map((v, i) => (
            <circle
              key={i}
              cx={xy(i, v)[0]}
              cy={xy(i, v)[1]}
              r={axis === i ? 5 : 3}
              fill="#62dbc1"
            />
          ))}
        </svg>
        <div>
          {factorNames.map((name, i) => (
            <button
              className="co-factor"
              aria-pressed={i === axis}
              key={name}
              onClick={() => setAxis(i)}
            >
              {name}
              <b>{company.factors[i]}</b>
            </button>
          ))}
        </div>
      </div>
      <p className="co-note">{factorDescriptions[axis]}</p>
      <small>
        Demo dimension inputs · Equal weight (⅙ each) · Model{" "}
        {provenance.version} · <a href={link("methodology")}>Methodology</a>
      </small>
    </section>
  );
}

const trendMetrics = {
  revenue: "Revenue",
  operatingIncome: "Operating income",
  netIncome: "Net income",
  eps: "EPS",
  rd: "R&D expense",
  operatingCash: "Operating cash flow",
  freeCash: "Free cash flow",
  cash: "Cash",
  debt: "Long-term debt",
  shares: "Shares outstanding",
};
type TrendKey = keyof typeof trendMetrics;
const perShare = (v: number) => "$" + v.toFixed(2);
function Financials({ company }: { company: Company }) {
  const [frequency, setFrequency] = useState<"annual" | "quarterly">("annual");
  const [metric, setMetric] = useState<TrendKey>("revenue");
  const [offset, setOffset] = useState(0);
  const all = financialHistory(company)[frequency];
  const active = all[all.length - 1 - offset];
  const series = all.slice(frequency === "annual" ? 0 : -8);
  const fmt = (value: number) =>
    metric === "eps"
      ? perShare(value)
      : metric === "shares"
        ? value.toFixed(3) + "B"
        : money(value);
  const high = Math.max(...series.map((p) => p[metric]), 0),
    low = Math.min(...series.map((p) => p[metric]), 0);
  const range = high - low || 1,
    zero = 118 + (low / range) * 102;
  const rows = (entries: [string, number][]) =>
    entries.map(([label, value]) => [label, money(value)]);
  const changeFrequency = (value: typeof frequency) => {
    setFrequency(value);
    setOffset(0);
  };
  return (
    <>
      <section className="panel co-card">
        <div className="co-top">
          <h2>Financial trends</h2>
          <span className="co-tag">Fictional statements</span>
        </div>
        <div className="co-fin-controls">
          <div className="co-ranges">
            {(["annual", "quarterly"] as const).map((freq) => (
              <button
                key={freq}
                aria-pressed={frequency === freq}
                onClick={() => changeFrequency(freq)}
              >
                {freq === "annual" ? "Annual" : "Quarterly"}
              </button>
            ))}
          </div>
          <label>
            Measure{" "}
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as TrendKey)}
            >
              {(Object.keys(trendMetrics) as TrendKey[]).map((k) => (
                <option key={k} value={k}>
                  {trendMetrics[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <svg
          viewBox="0 0 580 146"
          className="co-trend"
          role="img"
          aria-label={
            trendMetrics[metric] +
            " across " +
            series.map((p) => p.label + " " + fmt(p[metric])).join(", ")
          }
        >
          {[0, 0.5, 1].map((n) => (
            <g key={n}>
              <line
                x1="58"
                x2="578"
                y1={118 - n * 102}
                y2={118 - n * 102}
                stroke="#30434a"
                strokeDasharray="3 5"
              />
              <text x="50" y={122 - n * 102} textAnchor="end">
                {fmt(low + range * n)}
              </text>
            </g>
          ))}
          {series.map((p, i) => {
            const width = 520 / series.length;
            const y = 118 - ((p[metric] - low) / range) * 102;
            return (
              <g key={p.label}>
                <rect
                  x={58 + width * (i + 0.25)}
                  y={Math.min(zero, y)}
                  width={width * 0.5}
                  height={Math.max(0.8, Math.abs(zero - y))}
                  rx="2"
                  fill={p.label === active.label ? "#83e5cd" : "#3d998b"}
                >
                  <title>{p.label + " · " + fmt(p[metric])}</title>
                </rect>
                <text x={58 + width * (i + 0.5)} y="138" textAnchor="middle">
                  {p.label.replace(" FY", " ’").replace("’20", "’")}
                </text>
              </g>
            );
          })}
        </svg>
        <small>
          Fiscal years end September 30. Amounts are USD billions, EPS is USD
          per share and share counts are billions. Trends show the five fiscal
          years or the eight latest quarters.
        </small>
      </section>
      <div className="co-fin-period">
        <h2>Statement detail</h2>
        <label>
          Period{" "}
          <select
            value={offset}
            onChange={(e) => setOffset(Number(e.target.value))}
          >
            {[...all].reverse().map((p, i) => (
              <option key={p.label} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid2 co-grid">
        <section className="panel co-card">
          <h2>Income statement</h2>
          <RecordTable
            headers={["Measure", active.label]}
            rows={[
              ...rows([
                ["Revenue", active.revenue],
                ["Cost of revenue", active.cost],
                ["Gross profit", active.grossProfit],
                ["Research and development", active.rd],
                ["Selling, general and administrative", active.sga],
                ["Operating income", active.operatingIncome],
                ["Interest expense", active.interest],
                ["Income tax", active.tax],
                ["Net income", active.netIncome],
              ]),
              ["EPS", perShare(active.eps)],
            ]}
          />
        </section>
        <section className="panel co-card">
          <h2>Balance sheet</h2>
          <RecordTable
            headers={["Period-end measure", active.label]}
            rows={[
              ...rows([
                ["Cash and cash equivalents", active.cash],
                ["Short-term investments", active.investments],
                ["Receivables", active.receivables],
                ["Inventory", active.inventory],
                ["Current assets", active.currentAssets],
                ["Total assets", active.assets],
                ["Current liabilities", active.currentLiabilities],
                ["Long-term debt", active.debt],
                ["Total liabilities", active.liabilities],
                ["Shareholders’ equity", active.equity],
                ["Net debt", active.debt - active.cash],
              ]),
              ["Shares outstanding", active.shares.toFixed(3) + "B"],
            ]}
          />
        </section>
      </div>
      <div className="grid2 co-grid">
        <section className="panel co-card">
          <h2>Cash flow</h2>
          <RecordTable
            headers={["Measure", active.label]}
            rows={rows([
              ["Operating cash flow", active.operatingCash],
              ["Capital expenditure", -active.capex],
              ["Acquisition expenditure", -active.acquisitions],
              ["Other investing flows, net", active.otherInvesting],
              ["Investing cash flow", active.investingCash],
              ["Dividend payments", -active.dividends],
              ["Share repurchases", -active.buybacks],
              [
                "Net borrowing",
                active.financingCash + active.dividends + active.buybacks,
              ],
              ["Financing cash flow", active.financingCash],
              ["Change in cash", active.cashChange],
              ["Free cash flow", active.freeCash],
            ])}
          />
        </section>
        <section className="panel co-card">
          <h2>Financial ratios</h2>
          <RecordTable
            headers={["Measure", active.label]}
            rows={financialRatios(active).map(([label, value, unit]) => [
              label,
              unit === "%" ? pct(value, 1) : value.toFixed(2) + "×",
            ])}
          />
          <small>
            Returns use period earnings and the average opening and closing
            balance. Quarterly returns cover a single quarter.
          </small>
        </section>
      </div>
    </>
  );
}
function Protection({ company }: { company: Company }) {
  const { provenance, drugs } = useCatalog();
  const records = protectionRecords(company);
  const events = records
    .flatMap((r) => [
      {
        date: r.patentEnd,
        label: "Listed patent expiration",
        drug: r.drugId,
        note: r.patentId,
      },
      {
        date: r.exclusivityEnd,
        label: "Regulatory exclusivity expiration",
        drug: r.drugId,
        note: "U.S. regulatory protection",
      },
      ...(r.marketEntry
        ? [
            {
              date: r.marketEntry,
              label: "Scenario market entry",
              drug: r.drugId,
              note: "Independent entry assumption",
            },
          ]
        : []),
    ])
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <section className="panel co-card">
        <div className="co-top">
          <h2>U.S. protection exposure</h2>
          <span className="co-tag">Fictional legal schedule</span>
        </div>
        <div className="metrics co-metrics">
          {[1, 3, 5, 10].map((years) => (
            <Metric
              key={years}
              label={"Within " + years + " year" + (years === 1 ? "" : "s")}
              value={pct(exposureByHorizon(company, years), company.revenue)}
            />
          ))}
        </div>
        <small>
          Share of current company-wide revenue from covered U.S. products whose
          last modeled patent or regulatory protection expires within each
          window after {formatDate(provenance.asOf)}. Each product is counted
          once. These percentages measure exposure and do not forecast lost
          sales.
        </small>
      </section>
      <section className="panel co-card">
        <h2>Protection timeline</h2>
        <ol className="co-timeline">
          {events.map((e) => (
            <li key={e.drug + e.label}>
              <time dateTime={e.date}>{formatDate(e.date)}</time>
              <div>
                <b>{e.label}</b>
                <span>
                  <a href={link("drugs", e.drug)}>
                    {drugs.find((d) => d.id === e.drug)?.name}
                  </a>{" "}
                  · {e.note}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="panel co-card">
        <h2>Product coverage</h2>
        <RecordTable
          headers={[
            "Asset",
            "Jurisdiction",
            "Illustrative patent",
            "Type",
            "U.S. sales",
            "Entry date",
          ]}
          rows={records.map((r) => [
            <a href={link("drugs", r.drugId)}>
              {drugs.find((d) => d.id === r.drugId)?.name}
            </a>,
            r.jurisdiction,
            r.patentId,
            r.patentType,
            money(r.usRevenue),
            r.marketEntry ? formatDate(r.marketEntry) : "Unscheduled",
          ])}
        />
        <small>
          All identifiers, dates and U.S. sales allocations are fictional.
          Litigation and settlement terms are unavailable. Market-entry dates
          are independent scenario inputs.
        </small>
      </section>
    </>
  );
}

export function CompanyView({
  id,
  initialTab = "",
}: {
  id: string;
  initialTab?: string;
}) {
  const { companies } = useCatalog();
  const company = companies.find((c) => c.id === id);
  if (!company)
    return (
      <section className="panel co-card">
        <h1>Company unavailable</h1>
        <a href={link("companies")}>Browse companies</a>
      </section>
    );
  return <CompanyDetail key={id} company={company} initialTab={initialTab} />;
}
function CompanyDetail({
  company: c,
  initialTab,
}: {
  company: Company;
  initialTab: string;
}) {
  const {
    drugs,
    programs,
    diseases,
    catalysts,
    provenance,
    trials,
    companies,
  } = useCatalog();
  const [tab, setTab] = useState<Tab>(
    tabs.find((t) => t.toLowerCase() === initialTab.toLowerCase()) ||
      "Overview",
  );
  const assets = drugs.filter((d) => d.companyId === c.id);
  const tracks = programs.filter((p) => assets.some((d) => d.id === p.drugId));
  const products = assets
    .filter((d) => d.sales > 0)
    .sort((a, b) => b.sales - a.sales);
  const indications = diseases.filter((d) =>
    tracks.some((p) => p.diseaseId === d.id),
  );
  const milestones = catalysts.filter((e) =>
    tracks.some((p) => p.id === e.programId),
  );
  const peers = programs.filter(
    (p) =>
      indications.some((d) => d.id === p.diseaseId) &&
      !tracks.some((t) => t.id === p.id),
  );
  const latestFinancial = financialHistory(c).annual.slice(-1)[0];
  const recordedSales = products.reduce((acc, d) => acc + d.sales, 0);
  const residual = c.revenue - recordedSales;
  const drugLink = (id: string) => (
    <a href={link("drugs", id)}>{drugs.find((d) => d.id === id)?.name}</a>
  );
  const diseaseLink = (id: string) => (
    <a href={link("diseases", id)}>{diseases.find((d) => d.id === id)?.name}</a>
  );
  const revenue = (
    <section className="panel co-card">
      <div className="co-top">
        <h2>Revenue composition</h2>
        <strong>{money(c.revenue)}</strong>
      </div>
      <div className="co-bar">
        {products.map((d) => (
          <span
            key={d.id}
            style={{ width: pct(d.sales, c.revenue), background: c.color }}
          />
        ))}
      </div>
      {products.map((d) => (
        <div className="co-row" key={d.id}>
          {drugLink(d.id)}
          <span>
            {money(d.sales)} · {pct(d.sales, c.revenue)}
          </span>
        </div>
      ))}
      <div className="co-row">
        <span>Unallocated revenue</span>
        <span>
          {money(residual)} · {pct(residual, c.revenue)}
        </span>
      </div>
      <small>
        Annual illustrative values. The fixture leaves the remaining revenue
        unallocated.
      </small>
    </section>
  );
  const risk = (
    <section className="panel co-card">
      <h2>Research risks</h2>
      <div className="co-row">
        <b>Product concentration</b>
        <span>
          {products[0] ? pct(products[0].sales, c.revenue) : "Unavailable"} in
          the largest tracked product
        </span>
      </div>
      <div className="co-row">
        <b>Clinical development</b>
        <span>
          {tracks.filter((p) => p.stage !== "Approved").length} investigational
          programs
        </span>
      </div>
      <div className="co-row">
        <b>Legal protection</b>
        <span>
          {pct(exposureByHorizon(c, 5), c.revenue)} of revenue exposed within 5
          years
        </span>
      </div>
      <small>Analytical observations from the demonstration inputs.</small>
    </section>
  );
  return (
    <article className="co-detail">
      <a className="co-back" href={link("companies")}>
        ‹ Companies
      </a>
      <header className="co-heading">
        <div>
          <span className="co-tag">{c.ticker} · Commercial stage</span>
          <h1>{c.name}</h1>
          <p>
            {c.area} <span>·</span> Demonstration issuer <span>·</span>{" "}
            {formatDate(provenance.asOf)}
          </p>
        </div>
        <Watch id={c.id} />
      </header>
      <div className="metrics co-metrics">
        <Metric label="Share price" value={"$" + c.price.toFixed(2)} />
        <Metric label="Market capitalization" value={money(c.cap)} />
        <Metric label="Annual revenue" value={money(c.revenue)} />
        <Metric label="Fundamental score" value={score(c) + " / 100"} />
      </div>
      <nav aria-label="Company research sections" className="tabs co-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            className={t === tab ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "Overview" && (
        <>
          <div className="grid2 co-grid">
            <Performance company={c} />
            <Radar company={c} />
          </div>
          <div className="grid2 co-grid">
            {revenue}
            {risk}
          </div>
        </>
      )}
      {tab === "Financials" && (
        <>
          <Financials company={c} />
          {revenue}
        </>
      )}
      {tab === "Products" && (
        <>
          <section className="panel co-card">
            <h2>Commercial portfolio</h2>
            <RecordTable
              headers={[
                "Product",
                "Modality",
                "Approved indication",
                "Annual revenue",
                "Revenue share",
              ]}
              rows={products.map((d) => [
                drugLink(d.id),
                d.modality,
                tracks
                  .filter((p) => p.drugId === d.id && p.stage === "Approved")
                  .map((p) => <div key={p.id}>{diseaseLink(p.diseaseId)}</div>),
                money(d.sales),
                pct(d.sales, c.revenue),
              ])}
            />
          </section>
          {revenue}
        </>
      )}
      {tab === "Pipeline" && (
        <section className="panel co-card">
          <h2>Indication-specific development</h2>
          <RecordTable
            headers={[
              "Asset",
              "Indication",
              "Stage",
              "Patient subgroup",
              "Trial",
            ]}
            rows={tracks.map((p) => [
              drugLink(p.drugId),
              diseaseLink(p.diseaseId),
              <StageTrack stage={p.stage} />,
              p.subgroup,
              trials.some((t) => t.programId === p.id)
                ? trials
                    .filter((t) => t.programId === p.id)
                    .map((t) => (
                      <a key={t.id} href={link("trials", t.id)}>
                        {t.id}
                      </a>
                    ))
                : "No linked trial",
            ])}
          />
        </section>
      )}
      {tab === "Markets" && (
        <section className="panel co-card">
          <h2>Disease exposure</h2>
          <RecordTable
            headers={[
              "Indication",
              "U.S. baseline prevalence",
              "Commercial exposure",
              "Investigational programs",
            ]}
            rows={indications.map((d) => [
              diseaseLink(d.id),
              d.baseline.toLocaleString("en-US"),
              tracks.filter(
                (p) => p.diseaseId === d.id && p.stage === "Approved",
              ).length,
              tracks.filter(
                (p) => p.diseaseId === d.id && p.stage !== "Approved",
              ).length,
            ])}
          />
          <small>
            Population counts are illustrative prevalence estimates. Commercial
            eligibility requires additional assumptions.
          </small>
        </section>
      )}
      {tab === "Competition" && (
        <section className="panel co-card">
          <h2>Overlapping indications</h2>
          {peers.length ? (
            <RecordTable
              headers={[
                "Company",
                "Asset",
                "Indication",
                "Stage",
                "Patient subgroup",
              ]}
              rows={peers.map((p) => {
                const d = drugs.find((x) => x.id === p.drugId)!;
                const owner = companies.find((x) => x.id === d.companyId)!;
                return [
                  <a href={link("companies", owner.id)}>{owner.name}</a>,
                  drugLink(d.id),
                  diseaseLink(p.diseaseId),
                  p.stage,
                  p.subgroup,
                ];
              })}
            />
          ) : (
            <p>No other tracked issuer has a program in these indications.</p>
          )}
          <small>
            Indication overlap is a starting point for comparison. Enrollment
            criteria, stage and treatment setting can differ.
          </small>
        </section>
      )}
      {tab === "Patents" && <Protection company={c} />}
      {tab === "Catalysts" && (
        <section className="panel co-card">
          <h2>Upcoming catalysts</h2>
          <RecordTable
            headers={[
              "Event",
              "Asset",
              "Type",
              "Expected date",
              "Date certainty",
            ]}
            rows={milestones.map((e) => [
              <a href={link("catalysts", e.id)}>{e.title}</a>,
              drugLink(tracks.find((p) => p.id === e.programId)!.drugId),
              e.type,
              formatDate(e.date),
              e.certainty,
            ])}
          />
          <small>
            Event dates and certainty labels belong to the demonstration
            scenario.
          </small>
        </section>
      )}
      {tab === "Valuation" && (
        <section className="panel co-card">
          <h2>Valuation snapshot</h2>
          <RecordTable
            headers={["Measure", "Value", "Method"]}
            rows={[
              [
                "Market capitalization",
                money(c.cap),
                "Demonstration equity value",
              ],
              [
                "Enterprise value",
                money(c.cap + c.debt - c.cash),
                "Equity value + debt − cash (simplified)",
              ],
              [
                "Trailing P/E",
                c.earnings > 0
                  ? (c.cap / c.earnings).toFixed(1) + "×"
                  : "Not meaningful",
                "Equity value ÷ annual net income",
              ],
              [
                "Price / sales",
                (c.cap / c.revenue).toFixed(1) + "×",
                "Equity value ÷ annual revenue",
              ],
              [
                "EV / sales",
                ((c.cap + c.debt - c.cash) / c.revenue).toFixed(1) + "×",
                "Simplified enterprise value ÷ annual revenue",
              ],
              [
                "EV / EBITDA",
                (
                  (c.cap + c.debt - c.cash) /
                  (latestFinancial.operatingIncome +
                    latestFinancial.depreciation)
                ).toFixed(1) + "×",
                "Simplified enterprise value ÷ operating income before depreciation",
              ],
              [
                "Price / book",
                (c.cap / latestFinancial.equity).toFixed(1) + "×",
                "Equity value ÷ book equity",
              ],
              [
                "Price / free cash flow",
                (c.cap / latestFinancial.freeCash).toFixed(1) + "×",
                "Equity value ÷ free cash flow",
              ],
              [
                "Dividend yield",
                pct(latestFinancial.dividends, c.cap),
                "Annual dividends ÷ equity value",
              ],
            ]}
          />
          <small>
            Forward guidance and consensus estimates are unavailable.
          </small>
        </section>
      )}
      {tab === "Sources" && (
        <section className="panel co-card">
          <h2>Sources and coverage</h2>
          <p>{provenance.description}</p>
          <RecordTable
            headers={["Record", "Source"]}
            rows={[
              ["Source", provenance.label],
              ["Snapshot", provenance.id],
              ["As of", formatDate(provenance.asOf)],
              ["Scoring coverage", "6 of 6 illustrative dimension scores"],
              ["Financial and patent schedules", financeSource],
              [
                "Financial periods",
                "FY2022–26 · 5 annual and 20 quarterly statements",
              ],
              [
                "Primary-source verification",
                "Demonstration records only; no issuer filings or verified patent registrations",
              ],
            ]}
          />
          <a href={link("sources")}>View data sources</a>
        </section>
      )}
    </article>
  );
}

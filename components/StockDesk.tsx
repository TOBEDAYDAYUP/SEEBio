"use client";
import { useEffect, useState } from "react";
import type { PublicCompany } from "../lib/public-types";
import type { Coverage } from "../lib/coverage-types";
import { PriceChart, price, move, percent } from "./PriceChart";
import { ResearchFeed } from "./ResearchFeed";
import { Table } from "./Records";
import { Issuer } from "./Issuer";
import Interpret from "./Interpret";
export const stockLink = (c: PublicCompany, tab = "overview") =>
  "/workspace?" + new URLSearchParams({ view: "companies", id: c.id, tab });
const link = (c: PublicCompany) => (
  <a className="recordlink" href={stockLink(c)}>
    <b>{c.ticker}</b> · {c.name}
  </a>
);
export function CompanyPicker({
  data,
  onPick,
  exclude = [],
}: {
  data: Coverage;
  onPick: (id: string) => void;
  exclude?: string[];
}) {
  const [query, set] = useState("");
  const matches = data.companies
    .filter(
      (c) =>
        !exclude.includes(c.id) &&
        (c.ticker + " " + c.name)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (b.ticker.toLowerCase() === query.toLowerCase() ? 1 : 0) -
          (a.ticker.toLowerCase() === query.toLowerCase() ? 1 : 0) ||
        b.drugs.length - a.drugs.length,
    )
    .slice(0, 6);
  return (
    <div className="stock-picker">
      <label>
        Find a stock
        <input
          value={query}
          onChange={(e) => set(e.target.value)}
          placeholder="Search by ticker or company name"
        />
      </label>
      <div className="picker-results">
        {matches.map((c) => (
          <button
            key={c.id}
            title={c.name}
            onClick={() => {
              onPick(c.id);
              set("");
            }}
          >
            + {c.ticker}
          </button>
        ))}
        {!matches.length && <small>No matches.</small>}
      </div>
    </div>
  );
}
function StockDirectory({
  data,
  follow,
  toggle,
  screen,
}: {
  data: Coverage;
  follow: string[];
  toggle: (id: string) => void;
  screen: boolean;
}) {
  const [q, setQ] = useState(""),
    [ex, setEx] = useState(""),
    [min, setMin] = useState(0),
    [clinical, setClinical] = useState(false),
    [quoted, setQuoted] = useState(false),
    [order, setOrder] = useState("products"),
    [page, setPage] = useState(0),
    [name, setName] = useState(""),
    [saved, setSaved] = useState<Record<string, string>>({});
  const counts = new Map<string, number>();
  for (const t of data.trials)
    counts.set(t.ticker, (counts.get(t.ticker) || 0) + 1);
  useEffect(() => {
    try {
      setSaved(
        JSON.parse(localStorage.getItem("seebio-public-screens") || "{}"),
      );
    } catch {}
  }, []);
  const rows = data.companies
    .filter(
      (c) =>
        (c.name + " " + c.ticker + " " + c.drugs.map((d) => d.name).join(" "))
          .toLowerCase()
          .includes(q.toLowerCase()) &&
        (!ex || c.exchange === ex) &&
        c.drugs.length >= min &&
        (!clinical || counts.has(c.id)) &&
        (!quoted || data.prices[c.id]?.length),
    )
    .sort(
      (a, b) =>
        Number(b.id === q.trim().toLowerCase()) -
          Number(a.id === q.trim().toLowerCase()) ||
        (order === "products"
          ? b.drugs.length - a.drugs.length ||
            (counts.get(b.id) || 0) - (counts.get(a.id) || 0) ||
            a.ticker.localeCompare(b.ticker)
          : order === "trials"
            ? (counts.get(b.id) || 0) - (counts.get(a.id) || 0) ||
              b.drugs.length - a.drugs.length ||
              a.ticker.localeCompare(b.ticker)
            : a.ticker.localeCompare(b.ticker)),
    );
  const size = 25,
    last = Math.max(0, Math.ceil(rows.length / size) - 1),
    shown = Math.min(page, last);
  function restore(key: string) {
    if (!saved[key]) return;
    const f = JSON.parse(saved[key]);
    setQ(f.q);
    setEx(f.ex);
    setMin(f.min);
    setClinical(f.clinical);
    setQuoted(f.quoted);
    setOrder(f.order);
    setPage(0);
  }
  return (
    <>
      <div className="panel directory-controls">
        <div className="toolbar">
          <label>
            Search universe
            <input
              value={q}
              placeholder="Ticker, company or product"
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            Exchange
            <select value={ex} onChange={(e) => setEx(e.target.value)}>
              <option value="">All exchanges</option>
              {[...new Set(data.companies.map((c) => c.exchange))]
                .sort()
                .map((x) => (
                  <option key={x}>{x}</option>
                ))}
            </select>
          </label>
          <label>
            Order by
            <select value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="ticker">Ticker</option>
              <option value="products">Linked products</option>
              <option value="trials">Tracked trials</option>
            </select>
          </label>
        </div>
        {screen && (
          <>
            <div className="toolbar">
              <label>
                Minimum linked products
                <input
                  type="number"
                  min={0}
                  value={min}
                  onChange={(e) => setMin(Math.max(0, +e.target.value))}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={clinical}
                  onChange={(e) => setClinical(e.target.checked)}
                />{" "}
                Tracked clinical trials
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={quoted}
                  onChange={(e) => setQuoted(e.target.checked)}
                />{" "}
                Price history available
              </label>
            </div>
            <div className="toolbar">
              <input
                aria-label="Screen name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Screen name"
              />
              <button
                disabled={!name.trim()}
                onClick={() => {
                  const next = {
                    ...saved,
                    [name.trim()]: JSON.stringify({
                      q,
                      ex,
                      min,
                      clinical,
                      quoted,
                      order,
                    }),
                  };
                  setSaved(next);
                  localStorage.setItem(
                    "seebio-public-screens",
                    JSON.stringify(next),
                  );
                }}
              >
                Save screen
              </button>
              <select
                aria-label="Saved screens"
                value=""
                onChange={(e) => restore(e.target.value)}
              >
                <option value="">Load saved screen</option>
                {Object.keys(saved).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>
      <div className="section-title">
        <h2>{rows.length.toLocaleString()} companies</h2>
        <small>Coverage as of {data.asOf}</small>
      </div>
      <Table
        heads={[
          "Company",
          "Exchange",
          "Linked products",
          "Tracked trials",
          "Latest close",
          "Watchlist",
        ]}
        rows={rows.slice(shown * size, (shown + 1) * size).map((c) => {
          const p = data.prices[c.id]?.at(-1);
          return [
            link(c),
            c.exchange,
            c.drugs.length,
            counts.get(c.id) || 0,
            p ? (
              <span>
                {price(p.close, p.currency)}
                <small className="subline">{p.date}</small>
              </span>
            ) : (
              "—"
            ),
            <button
              aria-label={
                (follow.includes(c.id) ? "Unfollow " : "Follow ") + c.ticker
              }
              aria-pressed={follow.includes(c.id)}
              onClick={() => toggle(c.id)}
            >
              {follow.includes(c.id) ? "Following" : "+ Follow"}
            </button>,
          ];
        })}
      />
      <div className="toolbar">
        <button disabled={shown === 0} onClick={() => setPage(shown - 1)}>
          Previous
        </button>
        <small>
          {shown + 1} / {last + 1}
        </small>
        <button disabled={shown >= last} onClick={() => setPage(shown + 1)}>
          Next
        </button>
      </div>
    </>
  );
}
function Compare({ data }: { data: Coverage }) {
  const [a, setA] = useState(
      data.companies.find((c) => c.id === "lly")?.id || data.companies[0].id,
    ),
    [b, setB] = useState(
      data.companies.find((c) => c.id === "pfe")?.id || data.companies[1].id,
    );
  const selected = [a, b].map((id) => data.companies.find((c) => c.id === id)!);
  const trialCount = (c: PublicCompany) =>
    data.trials.filter((t) => t.ticker === c.id).length;
  const metrics: [string, (c: PublicCompany) => React.ReactNode][] = [
    ["Company", link],
    ["Exchange", (c) => c.exchange],
    ["Linked products", (c) => c.drugs.length],
    ["Registered trials in coverage", trialCount],
    [
      "Latest close",
      (c) => {
        const p = data.prices[c.id]?.at(-1);
        return p ? price(p.close, p.currency) + " · " + p.date : "Unavailable";
      },
    ],
    [
      "Change between last two closes",
      (c) => percent(move(data.prices[c.id] || [])),
    ],
    ["Source", (c) => <a href={c.source}>Issuer record</a>],
  ];
  return (
    <>
      <div className="toolbar">
        {selected.map((c, i) => (
          <label key={i}>
            Company {i + 1}
            <select
              value={c.id}
              onChange={(e) => (i ? setB : setA)(e.target.value)}
            >
              {data.companies
                .filter((x) => x.id !== selected[1 - i].id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.ticker} · {x.name}
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
      <Table
        heads={["Metric", selected[0].ticker, selected[1].ticker]}
        rows={metrics.map(([m, get]) => [m, ...selected.map(get)])}
      />
    </>
  );
}
function EvidenceLookup({ data }: { data: Coverage }) {
  const [q, setQ] = useState(""),
    [asked, setAsked] = useState("");
  const words: string[] = asked.toLowerCase().match(/[a-z0-9-]+/g) || [];
  const all = data.companies
    .filter(
      (c) =>
        words.includes(c.id) ||
        asked.toLowerCase().includes(c.name.toLowerCase()) ||
        c.drugs.some(
          (d) =>
            d.name.length > 2 &&
            asked.toLowerCase().includes(d.name.toLowerCase()),
        ),
    )
    .slice(0, 8);
  return (
    <section className="panel">
      <h2>Research a stock</h2>
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setAsked(q.trim());
        }}
      >
        <input
          required
          aria-label="Research question"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="What is new for LLY?"
        />
        <button className="primary">Find evidence</button>
      </form>
      {asked && (
        <>
          <Interpret question={asked} />
          {!all.length ? (
            <p>Include a company ticker, full name, or linked product.</p>
          ) : (
            all.map((c) => (
              <article key={c.id}>
                <h3>{link(c)}</h3>
                <p>
                  {c.drugs.length} linked products ·{" "}
                  {data.trials.filter((t) => t.ticker === c.id).length} tracked
                  registry studies
                </p>
                <a href={c.source}>Issuer source</a>
                {data.trials
                  .filter((t) => t.ticker === c.id)
                  .slice(0, 2)
                  .map((t) => (
                    <p key={t.id}>
                      <a href={t.source}>{t.title}</a> · {t.date}
                    </p>
                  ))}
              </article>
            ))
          )}
        </>
      )}
    </section>
  );
}
export default function StockDesk({
  data,
  view,
  id,
  tab,
  follow,
  toggle,
}: {
  data: Coverage;
  view: string;
  id: string;
  tab: string;
  follow: string[];
  toggle: (id: string) => void;
}) {
  const [selected, setSelected] = useState(""),
    [scope, setScope] = useState("all"),
    [units, setUnits] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      setUnits(JSON.parse(localStorage.getItem("seebio-holdings") || "{}"));
    } catch {}
  }, []);
  const followed = data.companies.filter((c) => follow.includes(c.id));
  if (view === "companies" && id) {
    const c = data.companies.find((c) => c.id === id);
    return c ? (
      <Issuer
        key={id}
        company={c}
        trials={data.trials.filter((t) => t.ticker === id)}
        prices={data.prices[id] || []}
        tab={tab}
        followed={follow.includes(id)}
        toggle={() => toggle(id)}
      />
    ) : (
      <p>Company unavailable.</p>
    );
  }
  if (view === "companies" || view === "screener")
    return (
      <StockDirectory
        key={view}
        data={data}
        screen={view === "screener"}
        follow={follow}
        toggle={toggle}
      />
    );
  if (view === "compare") return <Compare data={data} />;
  if (view === "ai") return <EvidenceLookup data={data} />;
  if (view === "opportunity")
    return (
      <section className="panel">
        <h2>Choose a company to model its market opportunity</h2>
        <CompanyPicker
          data={data}
          onPick={(id) =>
            location.assign(
              "/workspace?view=companies&id=" + id + "&tab=markets",
            )
          }
        />
      </section>
    );
  const cohort = followed.filter(
    (c) => scope !== "holdings" || (units[c.id] || 0) > 0,
  );
  const active = cohort.find((c) => c.id === selected) || cohort[0];
  const holdings = cohort.filter((c) => Number(units[c.id]) > 0);
  const valued = holdings.filter(
    (c) => data.prices[c.id]?.at(-1)?.currency === "USD",
  );
  const value = valued.reduce(
    (total, c) => total + units[c.id] * data.prices[c.id].at(-1)!.close,
    0,
  );
  const dates = [
    ...new Set(valued.map((c) => data.prices[c.id].at(-1)!.date)),
  ].sort();
  return (
    <>
      <section className="panel">
        <div className="section-title">
          <div>
            <span className="eyebrow">Personal coverage</span>
            <h2>
              {view === "overview"
                ? "Your stocks"
                : "Manage followed companies"}
            </h2>
          </div>
          <small>{followed.length} followed</small>
        </div>
        {followed.length && view === "overview" ? (
          <details>
            <summary>Add another stock</summary>
            <CompanyPicker
              data={data}
              onPick={(id) => {
                toggle(id);
                setSelected(id);
              }}
              exclude={follow}
            />
          </details>
        ) : (
          <CompanyPicker
            data={data}
            onPick={(id) => {
              toggle(id);
              setSelected(id);
            }}
            exclude={follow}
          />
        )}
        {followed.length === 0 && (
          <p className="muted">
            Add your first stock above to track its price history and research
            updates.
          </p>
        )}
      </section>
      {view === "overview" && holdings.length > 0 && (
        <div className="panel holdings-value">
          <span className="eyebrow">Holdings with a recorded USD close</span>
          <h2>{valued.length ? price(value) : "Unavailable"}</h2>
          <small>
            {valued.length} of {holdings.length} positions valued
            {dates.length > 0 &&
              " · " +
                dates[0] +
                (dates.length > 1 ? " to " + dates.at(-1) : "")}
          </small>
        </div>
      )}
      {followed.length > 0 && (
        <>
          <div className="section-title">
            <h2>{view === "overview" ? "Price monitor" : "Watchlist"}</h2>
            <select
              aria-label="Stock group"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="all">All followed stocks</option>
              <option value="holdings">Holdings only</option>
            </select>
          </div>
          <Table
            heads={[
              "Stock",
              "Last close",
              "Change",
              "Close date",
              view === "watchlist" ? "Shares held" : "Shares",
              view === "watchlist" ? "Watchlist" : "History",
            ]}
            rows={cohort.map((c) => {
              const history = data.prices[c.id] || [],
                p = history.at(-1);
              return [
                link(c),
                p ? price(p.close, p.currency) : "Unavailable",
                percent(move(history)),
                p?.date || "—",
                view === "watchlist" ? (
                  <input
                    aria-label={"Shares held in " + c.ticker}
                    type="number"
                    min="0"
                    step="any"
                    defaultValue={units[c.id] || ""}
                    placeholder="0"
                    key={c.id + ":" + (units[c.id] || 0)}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isFinite(v) || v < 0) {
                        e.target.value = String(units[c.id] || "");
                        return;
                      }
                      const next = { ...units, [c.id]: v };
                      setUnits(next);
                      localStorage.setItem(
                        "seebio-holdings",
                        JSON.stringify(next),
                      );
                    }}
                  />
                ) : (
                  units[c.id] || "—"
                ),
                view === "watchlist" ? (
                  <button
                    aria-label={"Unfollow " + c.ticker}
                    onClick={() => toggle(c.id)}
                  >
                    Unfollow
                  </button>
                ) : (
                  <button
                    aria-pressed={active?.id === c.id}
                    onClick={() => setSelected(c.id)}
                  >
                    Chart
                  </button>
                ),
              ];
            })}
          />
          {view === "overview" && active && (
            <PriceChart
              key={active.id}
              ticker={active.ticker}
              points={data.prices[active.id] || []}
            />
          )}
        </>
      )}
      <ResearchFeed
        companies={scope === "holdings" ? cohort : followed}
        data={data}
      />
    </>
  );
}

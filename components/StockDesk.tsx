"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicCompany } from "../lib/public-types";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import { PriceChart, price, move, percent } from "./PriceChart";
import { ResearchFeed } from "./ResearchFeed";
import { PublicRecords } from "./PublicRecords";
import { Table } from "./Records";
import { Issuer } from "./Issuer";
import { StudyModal } from "./StudyModal";
import { GlobalMctsDesk } from "./ValuationModel";
import Interpret from "./Interpret";

export const stockLink = (c: PublicCompany, tab = "overview") =>
  "/workspace?" + new URLSearchParams({ view: "companies", id: c.id, tab });

const link = (c: PublicCompany) => (
  <a className="recordlink" href={stockLink(c)}>
    <span className="ticker-tag" style={{ marginRight: "8px" }}>
      {c.ticker}
    </span>
    <span>{c.name}</span>
  </a>
);

function deltaBadge(value: number | null) {
  if (value === null) return <span className="badge badge-neutral">—</span>;
  return (
    <span className={value >= 0 ? "badge badge-up" : "badge badge-down"}>
      {percent(value)}
    </span>
  );
}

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
    [filtersOpen, setFiltersOpen] = useState(screen),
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
  const activeFilterCount =
    (ex ? 1 : 0) + (min > 0 ? 1 : 0) + (clinical ? 1 : 0) + (quoted ? 1 : 0);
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
            : order === "price"
              ? (data.prices[b.id]?.at(-1)?.close ?? -1) -
                  (data.prices[a.id]?.at(-1)?.close ?? -1) ||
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
  function resetAll() {
    setQ("");
    setEx("");
    setMin(0);
    setClinical(false);
    setQuoted(false);
    setOrder("products");
    setPage(0);
  }
  return (
    <>
      <div className="panel directory-controls">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <label style={{ flex: "1 1 240px" }}>
            Search universe
            <input
              value={q}
              placeholder="Ticker, company, or FDA product"
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            Exchange
            <select
              value={ex}
              onChange={(e) => {
                setEx(e.target.value);
                setPage(0);
              }}
            >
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
              <option value="products">Linked products</option>
              <option value="trials">Tracked trials</option>
              <option value="price">Latest close</option>
              <option value="ticker">Ticker</option>
            </select>
          </label>
          <label style={{ alignSelf: "end" }}>
            <span style={{ visibility: "hidden" }}>Screener</span>
            <button
              type="button"
              aria-expanded={filtersOpen}
              className={filtersOpen || activeFilterCount ? "secondary small" : "small"}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              Screener filters
              {activeFilterCount > 0 && (
                <span className="badge badge-accent">{activeFilterCount}</span>
              )}
            </button>
          </label>
        </div>
        {filtersOpen && (
          <div className="screener-drawer">
            <div className="chips">
              <button
                type="button"
                className="chipbtn"
                onClick={() => {
                  setMin(50);
                  setPage(0);
                }}
              >
                50+ FDA products
              </button>
              <button
                type="button"
                className="chipbtn"
                onClick={() => {
                  setClinical(true);
                  setPage(0);
                }}
              >
                Has clinical pipeline
              </button>
              <button
                type="button"
                className="chipbtn"
                onClick={() => {
                  setQuoted(true);
                  setPage(0);
                }}
              >
                Has price history
              </button>
              {activeFilterCount > 0 && (
                <button type="button" className="chipbtn" onClick={resetAll}>
                  Reset filters
                </button>
              )}
            </div>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <label>
                Min linked products
                <input
                  type="number"
                  min={0}
                  style={{ width: "120px" }}
                  value={min}
                  onChange={(e) => {
                    setMin(Math.max(0, +e.target.value));
                    setPage(0);
                  }}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={clinical}
                  onChange={(e) => {
                    setClinical(e.target.checked);
                    setPage(0);
                  }}
                />{" "}
                Tracked clinical trials
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={quoted}
                  onChange={(e) => {
                    setQuoted(e.target.checked);
                    setPage(0);
                  }}
                />{" "}
                Price history available
              </label>
            </div>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <input
                aria-label="Screen name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Save preset name"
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
                Save preset
              </button>
              <select
                aria-label="Saved screens"
                value=""
                onChange={(e) => restore(e.target.value)}
              >
                <option value="">Load saved preset…</option>
                {Object.keys(saved).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
      <div className="section-title">
        <h2>{rows.length.toLocaleString("en-US")} companies</h2>
        <small className="muted">Snapshot {data.asOf}</small>
      </div>
      <Table
        heads={[
          "Company",
          "Exchange",
          "Products",
          "Trials",
          "Latest close",
          "Watchlist",
        ]}
        rows={rows.slice(shown * size, (shown + 1) * size).map((c) => {
          const hist = data.prices[c.id] || [];
          const p = hist.at(-1);
          const m = move(hist);
          return [
            link(c),
            <span className="badge badge-neutral">{c.exchange}</span>,
            <span className="num">{c.drugs.length.toLocaleString("en-US")}</span>,
            <span className="num">{counts.get(c.id) || 0}</span>,
            p ? (
              <span style={{ whiteSpace: "nowrap" }}>
                <strong>{price(p.close, p.currency)}</strong>{" "}
                {deltaBadge(m)}
                <small className="subline">{p.date}</small>
              </span>
            ) : (
              "—"
            ),
            <button
              className="small"
              aria-label={
                (follow.includes(c.id) ? "Unfollow " : "Follow ") + c.ticker
              }
              aria-pressed={follow.includes(c.id)}
              onClick={() => toggle(c.id)}
            >
              {follow.includes(c.id) ? "✓ Following" : "+ Follow"}
            </button>,
          ];
        })}
      />
      <div className="toolbar">
        <button disabled={shown === 0} onClick={() => setPage(shown - 1)}>
          Previous
        </button>
        <small>
          Page {shown + 1} of {last + 1}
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
  const trialsFor = (c: PublicCompany) =>
    data.trials.filter((t) => t.ticker === c.id);
  const peerPairs = [
    ["lly", "pfe"],
    ["jnj", "abbv"],
    ["amgn", "teva"],
    ["mrna", "bntx"],
  ].filter(
    ([x, y]) =>
      data.companies.some((c) => c.id === x) &&
      data.companies.some((c) => c.id === y),
  );
  const t0 = trialsFor(selected[0]),
    t1 = trialsFor(selected[1]);
  const c0 = new Set(t0.flatMap((t) => t.conditions));
  const sharedConditions = [...new Set(t1.flatMap((t) => t.conditions))].filter(
    (name) => c0.has(name),
  );
  const metrics: [string, (c: PublicCompany) => React.ReactNode][] = [
    ["Listing", link],
    ["Exchange", (c) => <span className="badge badge-neutral">{c.exchange}</span>],
    [
      "Latest close",
      (c) => {
        const p = data.prices[c.id]?.at(-1);
        return p ? (
          <>
            <strong>{price(p.close, p.currency)}</strong>{" "}
            <small className="muted">· {p.date}</small>
          </>
        ) : (
          "Unavailable"
        );
      },
    ],
    [
      "1D close change",
      (c) => deltaBadge(move(data.prices[c.id] || [])),
    ],
    [
      "Latest trading volume",
      (c) => {
        const p = data.prices[c.id]?.at(-1);
        return p?.volume != null ? p.volume.toLocaleString("en-US") : "Unavailable";
      },
    ],
    [
      "FDA product references",
      (c) => (
        <a href={stockLink(c, "products")}>
          {c.drugs.length.toLocaleString("en-US")} indexed
        </a>
      ),
    ],
    [
      "Registered trials in coverage",
      (c) => (
        <a href={stockLink(c, "pipeline")}>
          {trialsFor(c).length} tracked
        </a>
      ),
    ],
    [
      "Phase 3 clinical trials",
      (c) =>
        trialsFor(c).filter((t) => /PHASE\s*3\b/i.test(t.phase)).length,
    ],
    [
      "Recruiting studies",
      (c) =>
        trialsFor(c).filter(
          (t) => /RECRUITING/i.test(t.status) && !/NOT_RECRUITING/i.test(t.status),
        ).length,
    ],
    [
      "Indexed SEC filings",
      (c) => (
        <a href={stockLink(c, "filings")}>
          {c.filings.length} indexed
        </a>
      ),
    ],
    [
      "Issuer source",
      (c) => (
        <a href={c.source} target="_blank" rel="noreferrer">
          Nasdaq record ↗
        </a>
      ),
    ],
  ];
  return (
    <div style={{ display: "grid", gap: "18px" }}>
      <section className="panel">
        <div className="toolbar" style={{ marginBottom: "12px" }}>
          <label style={{ flex: "1 1 220px" }}>
            Company 1
            <select value={a} onChange={(e) => setA(e.target.value)}>
              {data.companies
                .filter((x) => x.id !== b)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.ticker} · {x.name}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            style={{ alignSelf: "end" }}
            title="Swap companies"
            onClick={() => {
              setA(b);
              setB(a);
            }}
          >
            ⇄ Swap
          </button>
          <label style={{ flex: "1 1 220px" }}>
            Company 2
            <select value={b} onChange={(e) => setB(e.target.value)}>
              {data.companies
                .filter((x) => x.id !== a)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.ticker} · {x.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        {peerPairs.length > 0 && (
          <div className="chips">
            {peerPairs.map(([x, y]) => (
              <button
                key={x + y}
                type="button"
                className="chipbtn"
                onClick={() => {
                  setA(x);
                  setB(y);
                }}
              >
                {x.toUpperCase()} vs {y.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </section>
      <PriceChart
        key={selected[0].id + ":" + selected[1].id}
        ticker={selected[0].ticker}
        points={data.prices[selected[0].id] || []}
        defaultPeer={selected[1].ticker}
      />
      {sharedConditions.length > 0 && (
        <section className="panel">
          <div className="eyebrow">Pipeline overlap</div>
          <h3 style={{ marginTop: "6px" }}>
            Shared conditions ({sharedConditions.length})
          </h3>
          <div className="chips">
            {sharedConditions.slice(0, 12).map((cond) => (
              <span key={cond} className="badge badge-accent">
                {cond}
              </span>
            ))}
          </div>
        </section>
      )}
      <Table
        heads={["Research metric", selected[0].ticker, selected[1].ticker]}
        rows={metrics.map(([m, get]) => [m, ...selected.map(get)])}
      />
    </div>
  );
}

function EvidenceLookup({ data }: { data: Coverage }) {
  const [q, setQ] = useState(""),
    [asked, setAsked] = useState("");
  const needle = asked.toLowerCase();
  const words: string[] = needle.match(/[a-z0-9-]+/g) || [];
  const companies = asked
    ? data.companies
        .filter(
          (c) =>
            words.includes(c.id) ||
            needle.includes(c.name.toLowerCase()) ||
            c.drugs.some(
              (d) =>
                d.name.length > 2 &&
                needle.includes(d.name.toLowerCase()),
            ),
        )
        .slice(0, 8)
    : [];
  const stopWords = new Set(["what", "is", "new", "for", "and", "the", "compare", "pipeline", "filings", "trials", "clinical", "with"]);
  const meaningfulTerms = words.filter((w) => w.length >= 3 && !stopWords.has(w));
  const companyIds = new Set(companies.map((c) => c.id));
  const nonCompanyTerms = meaningfulTerms.filter((term) => !companyIds.has(term));
  const matchingTrials =
    asked && (nonCompanyTerms.length > 0 || companyIds.size > 0)
      ? data.trials
          .filter((t) => {
            if (companyIds.size > 0 && nonCompanyTerms.length === 0) {
              return companyIds.has(t.ticker);
            }
            const hay = [
              t.id,
              t.title,
              t.ticker,
              ...t.conditions,
              ...t.interventions,
            ]
              .join(" ")
              .toLowerCase();
            return nonCompanyTerms.some((term) => hay.includes(term));
          })
          .slice(0, 8)
      : [];
  const prompts = [
    "What is new for LLY?",
    "Compare JNJ and PFE",
    "Ulcerative colitis clinical trials",
    "MRNA pipeline and filings",
  ];
  return (
    <div style={{ display: "grid", gap: "18px" }}>
      <section className="panel">
        <span className="eyebrow">Evidence retrieval · Coverage {data.asOf}</span>
        <h2 style={{ marginTop: "6px" }}>Query biopharmaceutical evidence</h2>
        <p className="muted" style={{ fontSize: "14px", marginBottom: "16px" }}>
          Search across covered equities, FDA product references, SEC filings, and ClinicalTrials.gov records with direct primary source links.
        </p>
        <form
          className="toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            setAsked(q.trim());
          }}
        >
          <input
            required
            style={{ flex: "1 1 280px", minWidth: "220px" }}
            aria-label="Research question"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ask about a ticker, FDA asset, or disease condition…"
          />
          <button className="primary small">Find evidence</button>
        </form>
        <div className="chips">
          {prompts.map((sample) => (
            <button
              key={sample}
              type="button"
              className="chipbtn"
              onClick={() => {
                setQ(sample);
                setAsked(sample);
              }}
            >
              {sample}
            </button>
          ))}
        </div>
      </section>
      {asked && (
        <>
          <Interpret question={asked} />
          {!companies.length && !matchingTrials.length ? (
            <section className="panel">
              <h3>No direct record matches</h3>
              <p className="muted">
                Include a company ticker (e.g. LLY, JNJ, PFE), drug product name, or study condition.
              </p>
            </section>
          ) : (
            <>
              {companies.length > 0 && (
                <div className={companies.length === 1 ? undefined : "grid2"}>
                  {companies.map((c) => {
                    const p = data.prices[c.id]?.at(-1);
                    const cTrials = data.trials.filter((t) => t.ticker === c.id);
                    return (
                      <article className="panel" key={c.id}>
                        <div className="bellhead">
                          <div>{link(c)}</div>
                          {p && (
                            <span className="badge badge-neutral">
                              {price(p.close, p.currency)}
                            </span>
                          )}
                        </div>
                        <p className="muted" style={{ fontSize: "13px", marginTop: "8px" }}>
                          {c.drugs.length.toLocaleString("en-US")} FDA product refs ·{" "}
                          {cTrials.length} tracked trials · {c.filings.length} filings
                        </p>
                        {c.filings[0] && (
                          <p style={{ fontSize: "13px", marginBottom: "8px" }}>
                            <strong>Latest filing ({c.filings[0].date}):</strong>{" "}
                            <a href={c.filings[0].source} target="_blank" rel="noreferrer">
                              {c.filings[0].title}
                            </a>
                          </p>
                        )}
                        {cTrials.slice(0, 2).map((t) => (
                          <p key={t.id} style={{ fontSize: "13px", marginBottom: "6px" }}>
                            <a href={t.source} target="_blank" rel="noreferrer">
                              {t.id}
                            </a>{" "}
                            · {t.title}
                          </p>
                        ))}
                      </article>
                    );
                  })}
                </div>
              )}
              {matchingTrials.length > 0 && (
                <section className="panel">
                  <div className="eyebrow">Registry matches</div>
                  <h3 style={{ marginTop: "6px" }}>
                    Related clinical studies ({matchingTrials.length})
                  </h3>
                  <div className="catalyst-list">
                    {matchingTrials.map((t) => (
                      <div className="catalyst-row" key={t.id}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                            <a
                              className="ticker-tag"
                              href={"/workspace?view=companies&id=" + t.ticker + "&tab=pipeline"}
                            >
                              {t.ticker.toUpperCase()}
                            </a>
                            <small>{t.id} · {t.conditions.slice(0, 2).join(", ")}</small>
                          </div>
                          <a
                            className="catalyst-title"
                            href={t.source}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {t.title}
                          </a>
                        </div>
                        <span className="badge badge-neutral">{t.date}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

const LEADER_IDS = [
  "lly",
  "jnj",
  "abbv",
  "pfe",
  "amgn",
  "mrna",
  "gsk",
  "teva",
  "sny",
  "bmy",
];

function ExecutiveOverview({
  data,
  follow,
  toggle,
}: {
  data: Coverage;
  follow: string[];
  toggle: (id: string) => void;
}) {
  const router = useRouter();
  const [modalTrial, setModalTrial] = useState<RegistryTrial | null>(null);
  const followed = data.companies.filter((c) => follow.includes(c.id));
  const totalProducts = data.companies.reduce((n, c) => n + c.drugs.length, 0);
  const conditionCount = new Set(data.trials.flatMap((t) => t.conditions)).size;
  const trialCounts = new Map<string, number>();
  for (const t of data.trials)
    trialCounts.set(t.ticker, (trialCounts.get(t.ticker) || 0) + 1);
  const bellwethers = LEADER_IDS.map((id) =>
    data.companies.find((c) => c.id === id),
  )
    .filter((c): c is PublicCompany => Boolean(c && data.prices[c.id]?.length))
    .slice(0, 6);
  const upcomingCatalysts = data.trials
    .filter(
      (t) =>
        t.certainty === "ESTIMATED" &&
        t.completion &&
        t.completion >= data.asOf,
    )
    .sort((a, b) => (a.completion || "").localeCompare(b.completion || ""))
    .slice(0, 6);

  return (
    <>
      <div className="kpigrid">
        <a className="kpicard" href="/workspace?view=companies">
          <span>Covered companies</span>
          <strong>{data.companies.length.toLocaleString("en-US")}</strong>
          <small>Explore directory →</small>
        </a>
        <a className="kpicard" href="/workspace?view=drugs">
          <span>FDA product references</span>
          <strong>{totalProducts.toLocaleString("en-US")}</strong>
          <small>Browse Drugs@FDA →</small>
        </a>
        <a className="kpicard" href="/workspace?view=trials">
          <span>Registered trials</span>
          <strong>{data.trials.length.toLocaleString("en-US")}</strong>
          <small>View clinical studies →</small>
        </a>
        <a className="kpicard" href="/workspace?view=diseases">
          <span>Tracked conditions</span>
          <strong>{conditionCount.toLocaleString("en-US")}</strong>
          <small>Browse indications →</small>
        </a>
      </div>

      <div className="section-title">
        <div>
          <span className="eyebrow">Market benchmark</span>
          <h2>Featured biopharma leaders</h2>
        </div>
        <a href="/workspace?view=companies">View all {data.companies.length} →</a>
      </div>
      <div className="bellgrid">
        {bellwethers.map((c) => {
          const hist = data.prices[c.id] || [];
          const p = hist.at(-1);
          const m = move(hist);
          const isFollowed = follow.includes(c.id);
          const targetUrl = stockLink(c);
          return (
            <article
              className="bellcard bellcard-link"
              key={c.id}
              role="link"
              tabIndex={0}
              onClick={() => router.push(targetUrl)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(targetUrl);
                }
              }}
            >
              <div className="bellhead">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <span className="ticker-tag">{c.ticker}</span>
                    <span className="badge badge-neutral">{c.exchange}</span>
                  </div>
                  <span className="bellname" title={c.name}>
                    {c.name}
                  </span>
                </div>
                <button
                  type="button"
                  className="small"
                  aria-pressed={isFollowed}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(c.id);
                  }}
                >
                  {isFollowed ? "✓" : "+ Follow"}
                </button>
              </div>
              <div className="bellprice">
                <strong>{p ? price(p.close, p.currency) : "—"}</strong>
                {deltaBadge(m)}
              </div>
              <div className="bellfoot">
                <span>{c.drugs.length.toLocaleString("en-US")} FDA refs</span>
                <span>{trialCounts.get(c.id) || 0} trials</span>
                <span>{p?.date || "—"}</span>
              </div>
            </article>
          );
        })}
      </div>

      <section className="panel" style={{ marginBottom: "20px" }}>
        <div className="section-title" style={{ margin: "0 0 12px" }}>
          <div>
            <span className="eyebrow">Personal monitor</span>
            <h2>
              {followed.length
                ? `${followed.length} followed ${followed.length === 1 ? "company" : "companies"}`
                : "Quick-follow a company"}
            </h2>
          </div>
          <a href="/workspace?view=watchlist">Open Watchlist →</a>
        </div>
        {followed.length > 0 ? (
          <div className="chips">
            {followed.map((c) => {
              const p = data.prices[c.id]?.at(-1);
              return (
                <a className="chipbtn" key={c.id} href={stockLink(c)}>
                  <strong>{c.ticker}</strong>{" "}
                  {p ? price(p.close, p.currency) : "—"}
                </a>
              );
            })}
          </div>
        ) : (
          <CompanyPicker data={data} onPick={toggle} exclude={follow} />
        )}
      </section>

      <div className="splitgrid">
        <section className="panel">
          <div className="section-title" style={{ margin: "0 0 10px" }}>
            <div>
              <span className="eyebrow">ClinicalTrials.gov</span>
              <h2>Upcoming clinical catalysts</h2>
            </div>
            <a href="/workspace?view=catalysts">View all →</a>
          </div>
          <div className="catalyst-list">
            {upcomingCatalysts.map((t) => (
              <div className="catalyst-row" key={t.id}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <a
                      className="ticker-tag"
                      href={"/workspace?view=companies&id=" + t.ticker + "&tab=pipeline"}
                    >
                      {t.ticker.toUpperCase()}
                    </a>
                    <small>{t.conditions[0] || t.id}</small>
                  </div>
                  <button
                    type="button"
                    className="text-link-btn catalyst-title"
                    title={t.title}
                    onClick={() => setModalTrial(t)}
                  >
                    {t.title}
                  </button>
                </div>
                <span className="badge badge-accent">{t.completion}</span>
              </div>
            ))}
            {!upcomingCatalysts.length && (
              <p className="muted">No upcoming estimated primary completions in coverage.</p>
            )}
          </div>
        </section>
        <ResearchFeed companies={followed} data={data} />
      </div>
      {modalTrial && (
        <StudyModal trial={modalTrial} onClose={() => setModalTrial(null)} />
      )}
    </>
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
    [watchTab, setWatchTab] = useState<"monitor" | "milestones">(
      view === "alerts" ? "milestones" : "monitor",
    ),
    [units, setUnits] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      setUnits(JSON.parse(localStorage.getItem("seebio-holdings") || "{}"));
    } catch {}
  }, []);
  const followed = data.companies.filter((c) => follow.includes(c.id));

  if (view === "companies" && id) {
    const c = data.companies.find((x) => x.id === id);
    return c ? (
      <Issuer
        key={id}
        company={c}
        trials={data.trials.filter((t) => t.ticker === id)}
        prices={data.prices[id] || []}
        asOf={data.asOf}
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
  if (view === "mcts") return <GlobalMctsDesk data={data} />;
  if (view === "ai") return <EvidenceLookup data={data} />;
  if (view === "overview")
    return <ExecutiveOverview data={data} follow={follow} toggle={toggle} />;
  if (view === "opportunity")
    return (
      <section className="panel">
        <h2>Choose a company to model its market opportunity</h2>
        <CompanyPicker
          data={data}
          onPick={(pickedId) =>
            location.assign(
              "/workspace?view=companies&id=" + pickedId + "&tab=markets",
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
      <div className="segbar" role="group" aria-label="Watchlist views">
        <button
          type="button"
          aria-pressed={watchTab === "monitor"}
          onClick={() => setWatchTab("monitor")}
        >
          Holdings &amp; Monitor ({followed.length})
        </button>
        <button
          type="button"
          aria-pressed={watchTab === "milestones"}
          onClick={() => setWatchTab("milestones")}
        >
          Followed Milestones
        </button>
      </div>

      {watchTab === "milestones" ? (
        <section className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>
            <div>
              <span className="eyebrow">Portfolio alerts</span>
              <h2>Followed study milestones</h2>
            </div>
            <a href="/workspace?view=catalysts">All coverage catalysts →</a>
          </div>
          {followed.length > 0 ? (
            <PublicRecords
              view="catalysts"
              data={{
                ...data,
                trials: data.trials.filter((t) => follow.includes(t.ticker)),
              }}
            />
          ) : (
            <>
              <p className="muted" style={{ marginBottom: "14px" }}>
                Follow one or more companies below to filter study milestones to your watchlist. Showing upcoming catalysts across coverage meanwhile:
              </p>
              <CompanyPicker data={data} onPick={toggle} exclude={follow} />
              <div style={{ marginTop: "16px" }}>
                <PublicRecords view="catalysts" data={data} />
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="section-title" style={{ marginTop: 0 }}>
              <div>
                <span className="eyebrow">Personal coverage</span>
                <h2>Manage followed companies</h2>
              </div>
              <small>{followed.length} followed</small>
            </div>
            <CompanyPicker
              data={data}
              onPick={(pickedId) => {
                toggle(pickedId);
                setSelected(pickedId);
              }}
              exclude={follow}
            />
            {followed.length === 0 && (
              <p className="muted">
                Follow companies above or from the directory to monitor holdings, daily closes, and live SEC/registry updates.
              </p>
            )}
          </section>

          {holdings.length > 0 && (
            <div className="panel holdings-value">
              <span className="eyebrow">Tracked holdings (USD closes)</span>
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
                <h2>Followed monitor</h2>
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
                  "1D change",
                  "Close date",
                  "Shares held",
                  "Actions",
                ]}
                rows={cohort.map((c) => {
                  const history = data.prices[c.id] || [],
                    p = history.at(-1);
                  return [
                    link(c),
                    p ? price(p.close, p.currency) : "Unavailable",
                    deltaBadge(move(history)),
                    p?.date || "—",
                    <input
                      aria-label={"Shares held in " + c.ticker}
                      style={{ width: "92px" }}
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
                    />,
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        className="small"
                        aria-pressed={active?.id === c.id}
                        onClick={() => setSelected(c.id)}
                      >
                        Chart
                      </button>
                      <button
                        className="small"
                        aria-label={"Unfollow " + c.ticker}
                        onClick={() => toggle(c.id)}
                      >
                        Remove
                      </button>
                    </div>,
                  ];
                })}
              />
              {active && (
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
      )}
    </>
  );
}

"use client";
import { useWorkspaceStorage } from "./WorkspaceSync";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicCompany } from "../lib/public-types";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import Icon from "./Icon";
import {
  formatLiveQuoteStamp,
  shouldUseLiveQuote,
} from "../lib/live-quotes";
import { useLiveQuotes } from "./IexQuote";
import { PriceChart, price, move, percent } from "./PriceChart";
import { ResearchFeed } from "./ResearchFeed";
import { PublicRecords } from "./PublicRecords";
import {
  computeWatchDiffs,
  deduplicateAnnouncements,
  parseWatchBaseline,
  saveWatchBaseline,
  WATCH_SNAPSHOT_KEY,
  type WatchBaselineSnapshot,
  type WatchSnapshotItem,
} from "../lib/watchlist-monitor";
import { SpotIllustration } from "./SpotIllustration";
import { Table } from "./Records";
import { Issuer } from "./Issuer";
import { StudyModal } from "./StudyModal";
import { GlobalMctsDesk } from "./ValuationModel";
import Interpret from "./Interpret";
import {
  resolveOverviewFeaturedStock,
  type OverviewFeaturedMode,
} from "../lib/overview-featured";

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
      <section className="panel editorial-banner">
        <div>
          <h2>Compare Head-to-Head</h2>
          <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
            Stack any two biopharma stocks side by side across price performance, FDA drug portfolios, shared disease pipelines, and SEC filings.
          </p>
        </div>
        <SpotIllustration name="compare" className="spot-banner" />
      </section>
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
          <h3>Shared conditions ({sharedConditions.length})</h3>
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
        <h2>Query biopharmaceutical evidence</h2>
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
                  <h3>Related clinical studies ({matchingTrials.length})</h3>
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

function UnifiedOverview({
  data,
  follow,
  toggle,
  initialScreenOpen = false,
}: {
  data: Coverage;
  follow: string[];
  toggle: (id: string) => void;
  initialScreenOpen?: boolean;
}) {
  const router = useRouter();
  const storage = useWorkspaceStorage();
  const chartSectionRef = useRef<HTMLDivElement>(null);
  const [modalTrial, setModalTrial] = useState<RegistryTrial | null>(null);

  // Unified search & screener state (shared between top search bar and All Companies directory)
  const [q, setQ] = useState("");
  const [ex, setEx] = useState("");
  const [min, setMin] = useState(0);
  const [clinical, setClinical] = useState(false);
  const [quoted, setQuoted] = useState(false);
  const [order, setOrder] = useState("products");
  const [filtersOpen, setFiltersOpen] = useState(initialScreenOpen);
  const [page, setPage] = useState(0);
  const [presetName, setPresetName] = useState("");
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [overviewMode, setOverviewMode] = useState<OverviewFeaturedMode>("auto");
  const [overviewTicker, setOverviewTicker] = useState("lly");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [featuredMenuOpen, setFeaturedMenuOpen] = useState(false);
  const [featuredSearch, setFeaturedSearch] = useState("");
  const featuredMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setSaved(
        JSON.parse(storage.getItem("seebio-public-screens") || "{}"),
      );
      const savedMode = storage.getItem("seebio-overview-mode");
      if (savedMode === "auto" || savedMode === "custom") {
        setOverviewMode(savedMode);
      }
      const savedTicker = storage.getItem("seebio-overview-ticker");
      if (savedTicker && /^[a-z0-9.-]{1,16}$/i.test(savedTicker)) {
        setOverviewTicker(savedTicker.toLowerCase());
      }
    } catch {}
  }, [storage]);

  useEffect(() => {
    if (!featuredMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        featuredMenuRef.current &&
        !featuredMenuRef.current.contains(e.target as Node)
      ) {
        setFeaturedMenuOpen(false);
      }
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setFeaturedMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [featuredMenuOpen]);

  const followed = data.companies.filter((c) => follow.includes(c.id));
  const totalProducts = data.companies.reduce((n, c) => n + c.drugs.length, 0);
  const conditionCount = new Set(data.trials.flatMap((t) => t.conditions)).size;

  const trialCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of data.trials)
      map.set(t.ticker, (map.get(t.ticker) || 0) + 1);
    return map;
  }, [data.trials]);

  const bellwethers = useMemo(
    () =>
      LEADER_IDS.map((id) => data.companies.find((c) => c.id === id))
        .filter((c): c is PublicCompany =>
          Boolean(c && data.prices[c.id]?.length),
        )
        .slice(0, 6),
    [data.companies, data.prices],
  );

  const featured = useMemo(
    () =>
      resolveOverviewFeaturedStock(
        { mode: overviewMode, customTicker: overviewTicker },
        data.companies,
        data.prices,
        data.momentum,
      ),
    [overviewMode, overviewTicker, data.companies, data.prices, data.momentum],
  );

  const tunerIds = useMemo(() => {
    const base = [
      featured.activeId,
      "lly",
      "jnj",
      "abbv",
      "pfe",
      "amgn",
      "mrna",
      "vrtx",
      "gild",
    ];
    const unique: string[] = [];
    for (const id of base) {
      if (
        id &&
        !unique.includes(id) &&
        data.companies.some((c) => c.id === id && data.prices[c.id]?.length)
      ) {
        unique.push(id);
      }
    }
    return unique.slice(0, 8);
  }, [featured.activeId, data.companies, data.prices]);

  const activeChartId = previewId || featured.activeId;
  const chartCompany =
    data.companies.find((c) => c.id === activeChartId) ||
    featured.company ||
    bellwethers[0] ||
    data.companies[0];

  const featuredCandidates = useMemo(() => {
    const needle = featuredSearch.trim().toLowerCase();
    return data.companies
      .filter(
        (c) =>
          (data.prices[c.id]?.length ?? 0) > 0 &&
          (!needle ||
            (c.ticker + " " + c.name).toLowerCase().includes(needle)),
      )
      .sort(
        (a, b) =>
          Number(b.id === needle || b.ticker.toLowerCase() === needle) -
            Number(a.id === needle || a.ticker.toLowerCase() === needle) ||
          b.drugs.length - a.drugs.length ||
          a.ticker.localeCompare(b.ticker),
      )
      .slice(0, 8);
  }, [data.companies, data.prices, featuredSearch]);

  function applyAutoRecommend() {
    setOverviewMode("auto");
    setPreviewId(null);
    setFeaturedMenuOpen(false);
    try {
      storage.setItem("seebio-overview-mode", "auto");
    } catch {}
  }

  function applyCustomCompany(companyId: string) {
    const nextId = companyId.trim().toLowerCase();
    if (!nextId) return;
    setOverviewMode("custom");
    setOverviewTicker(nextId);
    setPreviewId(null);
    setFeaturedSearch("");
    setFeaturedMenuOpen(false);
    try {
      storage.setItem("seebio-overview-mode", "custom");
      storage.setItem("seebio-overview-ticker", nextId);
    } catch {}
  }

  function enableCustomMode() {
    const fallbackId =
      overviewTicker &&
      data.companies.some((c) => c.id === overviewTicker && data.prices[c.id]?.length)
        ? overviewTicker
        : chartCompany?.id || "lly";
    setOverviewMode("custom");
    setOverviewTicker(fallbackId);
    setPreviewId(null);
    try {
      storage.setItem("seebio-overview-mode", "custom");
      storage.setItem("seebio-overview-ticker", fallbackId);
    } catch {}
  }

  const upcomingCatalysts = useMemo(
    () =>
      data.trials
        .filter(
          (t) =>
            t.certainty === "ESTIMATED" &&
            t.completion &&
            t.completion >= data.asOf,
        )
        .sort((a, b) => (a.completion || "").localeCompare(b.completion || ""))
        .slice(0, 6),
    [data.trials, data.asOf],
  );

  const activeFilterCount =
    (ex ? 1 : 0) + (min > 0 ? 1 : 0) + (clinical ? 1 : 0) + (quoted ? 1 : 0);

  const queryLower = q.trim().toLowerCase();
  const rows = useMemo(
    () =>
      data.companies
        .filter(
          (c) =>
            (
              c.name +
              " " +
              c.ticker +
              " " +
              c.drugs.map((d) => d.name).join(" ")
            )
              .toLowerCase()
              .includes(queryLower) &&
            (!ex || c.exchange === ex) &&
            c.drugs.length >= min &&
            (!clinical || trialCounts.has(c.id)) &&
            (!quoted || data.prices[c.id]?.length),
        )
        .sort(
          (a, b) =>
            Number(b.id === queryLower) - Number(a.id === queryLower) ||
            (order === "products"
              ? b.drugs.length - a.drugs.length ||
                (trialCounts.get(b.id) || 0) - (trialCounts.get(a.id) || 0) ||
                a.ticker.localeCompare(b.ticker)
              : order === "trials"
                ? (trialCounts.get(b.id) || 0) - (trialCounts.get(a.id) || 0) ||
                  b.drugs.length - a.drugs.length ||
                  a.ticker.localeCompare(b.ticker)
                : order === "price"
                  ? (data.prices[b.id]?.at(-1)?.close ?? -1) -
                      (data.prices[a.id]?.at(-1)?.close ?? -1) ||
                    a.ticker.localeCompare(b.ticker)
                  : a.ticker.localeCompare(b.ticker)),
        ),
    [
      data.companies,
      data.prices,
      queryLower,
      ex,
      min,
      clinical,
      quoted,
      order,
      trialCounts,
    ],
  );

  const size = 25;
  const last = Math.max(0, Math.ceil(rows.length / size) - 1);
  const shown = Math.min(page, last);

  function restorePreset(key: string) {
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

  function resetAllFilters() {
    setQ("");
    setEx("");
    setMin(0);
    setClinical(false);
    setQuoted(false);
    setOrder("products");
    setPage(0);
  }

  function focusChart(id: string, scroll = false) {
    setPreviewId(id === featured.activeId ? null : id);
    if (scroll) {
      chartSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "20px", minWidth: 0 }}>
      {/* 1. Top Search & Editorial Hero Banner */}
      <section className="panel dash-hero">
        <div className="dash-hero-copy">
          <div className="dash-hero-title">
            <h1>Overview</h1>
            <span className="emoji-pill">Biopharma Market Desk</span>
          </div>
          <p className="muted" style={{ fontSize: "14px", marginBottom: "14px" }}>
            Track stock momentum, FDA-approved drugs, patent cliffs, and
            clinical pipelines across{" "}
            <strong>{data.companies.length.toLocaleString("en-US")}</strong>{" "}
            biopharma companies in one workspace.
          </p>

          <div className="dash-searchbar">
            <Icon name="search" size={17} />
            <input
              type="search"
              aria-label="Search companies, tickers, or FDA drugs"
              placeholder="Search ticker, company, or FDA drug (e.g. LLY, JNJ, Keytruda)…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
            {q && (
              <button
                type="button"
                className="dash-clear-btn"
                aria-label="Clear search"
                onClick={() => {
                  setQ("");
                  setPage(0);
                }}
              >
                <Icon name="close" size={14} />
              </button>
            )}
            <button
              type="button"
              aria-expanded={filtersOpen}
              className="secondary small screener-toggle"
              data-active={activeFilterCount > 0}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <Icon name="settings" size={16} />
              Screener
              {activeFilterCount > 0 && (
                <span className="badge badge-accent">{activeFilterCount}</span>
              )}
            </button>
          </div>

          {queryLower ? (
            <div className="dash-quickrow">
              <small className="muted">
                {rows.length.toLocaleString("en-US")}{" "}
                {rows.length === 1 ? "match" : "matches"}:
              </small>
              {rows.slice(0, 6).map((c) => (
                <span key={c.id} className="dash-match-pill">
                  <a href={stockLink(c)}>
                    <strong>{c.ticker}</strong> · {c.name.slice(0, 22)}
                    {c.name.length > 22 ? "…" : ""}
                  </a>
                  {data.prices[c.id]?.length ? (
                    <button
                      type="button"
                      title={`Preview ${c.ticker} on chart`}
                      aria-label={`Preview ${c.ticker} on chart`}
                      onClick={() => focusChart(c.id)}
                    >
                      <Icon name="chart" size={14} />
                    </button>
                  ) : null}
                </span>
              ))}
              {rows.length > 0 && (
                <a className="dash-jump" href="#all-companies">
                  See table ↓
                </a>
              )}
            </div>
          ) : (
            <div className="dash-quickrow">
              <small className="muted">Quick switch:</small>
              {tunerIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="chipbtn"
                  aria-pressed={chartCompany?.id === id}
                  onClick={() => focusChart(id)}
                >
                  {id.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="dash-hero-art">
          <SpotIllustration name="market" className="spot-hero" />
        </div>
        {filtersOpen && (
          <div className="screener-drawer">
            <div className="chips">
              <button
                type="button"
                className="chipbtn"
                aria-pressed={min >= 50}
                onClick={() => {
                  setMin(min >= 50 ? 0 : 50);
                  setPage(0);
                }}
              >
                50+ FDA products
              </button>
              <button
                type="button"
                className="chipbtn"
                aria-pressed={clinical}
                onClick={() => {
                  setClinical(!clinical);
                  setPage(0);
                }}
              >
                Has clinical pipeline
              </button>
              <button
                type="button"
                className="chipbtn"
                aria-pressed={quoted}
                onClick={() => {
                  setQuoted(!quoted);
                  setPage(0);
                }}
              >
                Has price history
              </button>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="chipbtn"
                  onClick={resetAllFilters}
                >
                  Reset filters
                </button>
              )}
            </div>
            <div className="screen-fields">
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
                <select
                  value={order}
                  onChange={(e) => setOrder(e.target.value)}
                >
                  <option value="products">FDA products</option>
                  <option value="trials">Clinical trials</option>
                  <option value="price">Latest close</option>
                  <option value="ticker">Ticker A–Z</option>
                </select>
              </label>
              <label>
                Min FDA products
                <input
                  type="number"
                  min={0}
                  value={min}
                  onChange={(e) => {
                    setMin(Math.max(0, +e.target.value));
                    setPage(0);
                  }}
                />
              </label>
            </div>
            <div className="screen-presets">
              <input
                aria-label="Preset name"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Preset name"
              />
              <button
                type="button"
                className="secondary small"
                disabled={!presetName.trim()}
                onClick={() => {
                  const next = {
                    ...saved,
                    [presetName.trim()]: JSON.stringify({
                      q,
                      ex,
                      min,
                      clinical,
                      quoted,
                      order,
                    }),
                  };
                  setSaved(next);
                  storage.setItem(
                    "seebio-public-screens",
                    JSON.stringify(next),
                  );
                  setPresetName("");
                }}
              >
                Save preset
              </button>
              <select
                aria-label="Saved screener presets"
                value=""
                onChange={(e) => restorePreset(e.target.value)}
              >
                <option value="">Load saved preset…</option>
                {Object.keys(saved).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </section>

      {/* 2. Centerpiece Stock Price Chart Stage */}
      {chartCompany && (
        <section className="chart-stage" ref={chartSectionRef}>
          <div className="chart-stage-bar">
            <div className="chart-stage-id">
              <span className="ticker-tag">{chartCompany.ticker}</span>
              <strong>{chartCompany.name}</strong>
              <small className="muted">
                {chartCompany.drugs.length ? chartCompany.drugs.length.toLocaleString("en-US") + " FDA records" : "No FDA match"} ·{" "}
                {trialCounts.get(chartCompany.id) ? trialCounts.get(chartCompany.id) + " indexed trials" : "No trial match"}
              </small>
            </div>
            <div className="chart-stage-actions">
              <button
                type="button"
                className="secondary small"
                aria-pressed={follow.includes(chartCompany.id)}
                onClick={() => toggle(chartCompany.id)}
              >
                {follow.includes(chartCompany.id) ? "✓ Following" : "+ Follow"}
              </button>
              <a className="primary small" href={stockLink(chartCompany)}>
                Open {chartCompany.ticker} Research →
              </a>
            </div>
          </div>
          <PriceChart
            key={chartCompany.id}
            ticker={chartCompany.ticker}
            points={data.prices[chartCompany.id] || []}
            eyebrowExtra={
              <div className="eyebrow-gear-wrap" ref={featuredMenuRef}>
                <button
                  type="button"
                  className="eyebrow-gear-btn"
                  aria-label="Configure featured Overview stock"
                  aria-expanded={featuredMenuOpen}
                  title="Configure featured Overview stock (Auto-recommend vs Custom)"
                  onClick={() => setFeaturedMenuOpen((v) => !v)}
                >
                  <Icon name="gear" size={13} />
                </button>
                {previewId && previewId !== featured.activeId ? (
                  <button
                    type="button"
                    className="eyebrow-reason-pill eyebrow-reason-btn"
                    onClick={() => setPreviewId(null)}
                    title="Return to configured default Overview stock"
                  >
                    Preview · Reset to {featured.company?.ticker || "default"} ↺
                  </button>
                ) : featured.activeMode === "auto" &&
                  !featured.autoPick.isFallback &&
                  featured.autoPick.return1m !== null &&
                  featured.autoPick.return6m !== null ? (
                  <span className="eyebrow-reason-pill">
                    Auto-picked · +{featured.autoPick.return1m.toFixed(1)}% 1M · +
                    {featured.autoPick.return6m.toFixed(1)}% 6M
                  </span>
                ) : featured.activeMode === "custom" ? (
                  <span className="eyebrow-reason-pill">Custom default</span>
                ) : null}

                {featuredMenuOpen && (
                  <div
                    className="overview-stock-popover"
                    role="dialog"
                    aria-label="Overview featured stock preference"
                  >
                    <div className="overview-pop-head">
                      <strong>Featured Overview Stock</strong>
                      <a href="/workspace?view=settings">All settings →</a>
                    </div>
                    <button
                      type="button"
                      className={
                        "overview-mode-opt" +
                        (overviewMode === "auto" ? " overview-mode-active" : "")
                      }
                      onClick={applyAutoRecommend}
                    >
                      <div className="overview-mode-top">
                        <span>Auto-recommend</span>
                        {overviewMode === "auto" && (
                          <span className="badge badge-up">Active</span>
                        )}
                      </div>
                      <small className="muted">
                        Fastest 1M gainer in a positive 6M uptrend
                        {featured.autoPick.ticker &&
                        !featured.autoPick.isFallback &&
                        featured.autoPick.return1m !== null &&
                        featured.autoPick.return6m !== null
                          ? ` · Now: ${featured.autoPick.ticker} (+${featured.autoPick.return1m.toFixed(1)}% 1M · +${featured.autoPick.return6m.toFixed(1)}% 6M)`
                          : ""}
                      </small>
                    </button>

                    <div
                      className={
                        "overview-mode-opt" +
                        (overviewMode === "custom" ? " overview-mode-active" : "")
                      }
                    >
                      <button
                        type="button"
                        className="overview-mode-trigger"
                        onClick={enableCustomMode}
                      >
                        <div className="overview-mode-top">
                          <span>Custom company</span>
                          {overviewMode === "custom" && (
                            <span className="badge badge-accent">
                              {overviewTicker.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <small className="muted">
                          Always open Overview on a specific ticker you choose
                        </small>
                      </button>

                      <div className="overview-custom-picker">
                        <input
                          type="search"
                          aria-label="Search custom Overview ticker"
                          placeholder="Search ticker or company (e.g. LLY, JNJ)…"
                          value={featuredSearch}
                          onChange={(e) => setFeaturedSearch(e.target.value)}
                        />
                        <div className="chips" style={{ gap: "6px" }}>
                          {featuredCandidates.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className="chipbtn"
                              aria-pressed={
                                overviewMode === "custom" && overviewTicker === c.id
                              }
                              title={c.name}
                              onClick={() => applyCustomCompany(c.id)}
                            >
                              {c.ticker}
                            </button>
                          ))}
                          {!featuredCandidates.length && (
                            <small className="muted">No priced matches.</small>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            }
          />
        </section>
      )}

      {/* 3. Six Featured Biopharma Leaders */}
      <div>
        <div className="section-title" style={{ marginTop: "4px" }}>
          <h2>Featured biopharma leaders</h2>
          <a href="#all-companies">
            Browse all {data.companies.length.toLocaleString("en-US")} companies ↓
          </a>
        </div>
        <div className="bellgrid" style={{ marginBottom: 0 }}>
          {bellwethers.map((c) => {
            const hist = data.prices[c.id] || [];
            const p = hist.at(-1);
            const m = move(hist);
            const isFollowed = follow.includes(c.id);
            const isOnChart = chartCompany?.id === c.id;
            const targetUrl = stockLink(c);
            return (
              <article
                className={
                  "bellcard bellcard-link" +
                  (isOnChart ? " bellcard-active" : "")
                }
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
                    <div
                      style={{
                        display: "flex",
                        gap: "6px",
                        alignItems: "center",
                      }}
                    >
                      <span className="ticker-tag">{c.ticker}</span>
                      <span className="badge badge-neutral">{c.exchange}</span>
                    </div>
                    <span className="bellname" title={c.name}>
                      {c.name}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                    <button
                      type="button"
                      className="small icon-pill"
                      title={`Show ${c.ticker} on chart above`}
                      aria-label={`Show ${c.ticker} on chart above`}
                      aria-pressed={isOnChart}
                      onClick={(e) => {
                        e.stopPropagation();
                        focusChart(c.id, true);
                      }}
                    >
                      <Icon name="chart" size={14} />
                    </button>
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
                </div>
                <div className="bellprice">
                  <strong>{p ? price(p.close, p.currency) : "—"}</strong>
                  {deltaBadge(m)}
                </div>
                <div className="bellfoot">
                  <span>{c.drugs.length || "—"} FDA</span>
                  <span>{trialCounts.get(c.id) || "—"} trials</span>
                  <span>{p?.date || "—"}</span>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* 4. Illustrated Coverage Bento Cards */}
      <div className="kpigrid" style={{ marginBottom: 0 }}>
        <a className="kpicard kpicard-illustrated" href="#all-companies">
          <div>
            <span>Covered companies</span>
            <strong>{data.companies.length.toLocaleString("en-US")}</strong>
            <small>Browse directory ↓</small>
          </div>
          <SpotIllustration name="companies" className="spot-card" />
        </a>
        <a className="kpicard kpicard-illustrated" href="/workspace?view=drugs">
          <div>
            <span>FDA drug records</span>
            <strong>{totalProducts.toLocaleString("en-US")}</strong>
            <small>Explore Drugs@FDA →</small>
          </div>
          <SpotIllustration name="drug" className="spot-card" />
        </a>
        <a className="kpicard kpicard-illustrated" href="/workspace?view=trials">
          <div>
            <span>Registered trials</span>
            <strong>{data.trials.length.toLocaleString("en-US")}</strong>
            <small>View clinical studies →</small>
          </div>
          <SpotIllustration name="trials" className="spot-card" />
        </a>
        <a
          className="kpicard kpicard-illustrated"
          href="/workspace?view=diseases"
        >
          <div>
            <span>Tracked conditions</span>
            <strong>{conditionCount.toLocaleString("en-US")}</strong>
            <small>Browse indications →</small>
          </div>
          <SpotIllustration name="disease" className="spot-card" />
        </a>
      </div>

      {/* 5. Watchlist Quick-Follow + Catalysts & Research Updates */}
      <section className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ margin: "0 0 12px" }}>
          <h2>
            {followed.length
              ? `${followed.length} followed ${followed.length === 1 ? "company" : "companies"}`
              : "Quick-follow a company"}
          </h2>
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
              <h2>Upcoming primary completions</h2>
              <small className="muted" style={{ fontSize: "12px" }}>
                ClinicalTrials.gov final endpoint collection dates (distinct from topline readouts)
              </small>
            </div>
            <a href="/workspace?view=catalysts">Full timeline →</a>
          </div>
          <div className="catalyst-list">
            {upcomingCatalysts.map((t) => (
              <div className="catalyst-row" key={t.id}>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      gap: "8px",
                      alignItems: "center",
                    }}
                  >
                    <a
                      className="ticker-tag"
                      href={
                        "/workspace?view=companies&id=" +
                        t.ticker +
                        "&tab=pipeline"
                      }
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
                <span className="badge badge-accent">PCD {t.completion}</span>
              </div>
            ))}
            {!upcomingCatalysts.length && (
              <p className="muted">
                No upcoming estimated primary completions in coverage.
              </p>
            )}
          </div>
        </section>
        <ResearchFeed companies={followed} data={data} />
      </div>

      {/* 6. Integrated All-Companies Directory (formerly separate Companies tab) */}
      <section id="all-companies" className="panel" style={{ margin: 0 }}>
        <div className="section-title" style={{ marginTop: 0 }}>
          <h2>
            All biopharma companies ({rows.length.toLocaleString("en-US")})
          </h2>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <input
              type="search"
              style={{ minWidth: "200px" }}
              aria-label="Filter company directory"
              placeholder="Filter ticker, company, or drug…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
            <select
              aria-label="Filter by exchange"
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
            <select
              aria-label="Sort companies"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            >
              <option value="products">Order: FDA products</option>
              <option value="trials">Order: Clinical trials</option>
              <option value="price">Order: Latest close</option>
              <option value="ticker">Order: Ticker</option>
            </select>
          </div>
        </div>
        <Table
          heads={[
            "Company",
            "Exchange",
            "FDA Drugs",
            "Trials",
            "Latest close",
            "Actions",
          ]}
          rows={rows.slice(shown * size, (shown + 1) * size).map((c) => {
            const hist = data.prices[c.id] || [];
            const p = hist.at(-1);
            const m = move(hist);
            return [
              link(c),
              <span className="badge badge-neutral">{c.exchange}</span>,
              <span className="num">
                {c.drugs.length || "—"}
              </span>,
              <span className="num">{trialCounts.get(c.id) || "—"}</span>,
              p ? (
                <span style={{ whiteSpace: "nowrap" }}>
                  <strong>{price(p.close, p.currency)}</strong> {deltaBadge(m)}
                  <small className="subline">{p.date}</small>
                </span>
              ) : (
                "—"
              ),
              <div style={{ display: "flex", gap: "6px", flexWrap: "nowrap" }}>
                {p && (
                  <button
                    type="button"
                    className="small icon-pill"
                    title={`Load ${c.ticker} on top chart`}
                    aria-label={`Load ${c.ticker} on top chart`}
                    aria-pressed={chartCompany?.id === c.id}
                    onClick={() => focusChart(c.id, true)}
                  >
                    <Icon name="chart" size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className="small"
                  aria-label={
                    (follow.includes(c.id) ? "Unfollow " : "Follow ") + c.ticker
                  }
                  aria-pressed={follow.includes(c.id)}
                  onClick={() => toggle(c.id)}
                >
                  {follow.includes(c.id) ? "✓ Following" : "+ Follow"}
                </button>
              </div>,
            ];
          })}
        />
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            disabled={shown === 0}
            onClick={() => setPage(shown - 1)}
          >
            Previous
          </button>
          <small>
            Page {shown + 1} of {last + 1}
          </small>
          <button
            type="button"
            disabled={shown >= last}
            onClick={() => setPage(shown + 1)}
          >
            Next
          </button>
        </div>
      </section>

      {modalTrial && (
        <StudyModal trial={modalTrial} onClose={() => setModalTrial(null)} />
      )}
    </div>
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
  const storage = useWorkspaceStorage();
  const [selected, setSelected] = useState(""),
    [scope, setScope] = useState("all"),
    [watchTab, setWatchTab] = useState<"monitor" | "milestones" | "changes">(
      view === "alerts" ? "milestones" : "monitor",
    ),
    [units, setUnits] = useState<Record<string, number>>({}),
    [digestEnabled, setDigestEnabled] = useState(false),
    [baselineState, setBaselineState] = useState<{
      status: "unsaved" | "saved" | "corrupted";
      snapshot: WatchBaselineSnapshot | null;
      error: string | null;
    }>({ status: "unsaved", snapshot: null, error: null }),
    [snapshotFeedback, setSnapshotFeedback] = useState<{
      ok: boolean;
      message: string;
    } | null>(null);
  useEffect(() => {
    try {
      setUnits(JSON.parse(storage.getItem("seebio-holdings") || "{}"));
    } catch {}
    try {
      setDigestEnabled(storage.getItem("seebio-digest-optin") === "1");
    } catch {}
    try {
      const parsed = parseWatchBaseline(storage.getItem(WATCH_SNAPSHOT_KEY));
      setBaselineState(parsed);
    } catch {
      setBaselineState({
        status: "corrupted",
        snapshot: null,
        error: "Unable to read stored baseline snapshot.",
      });
    }
    setSnapshotFeedback(null);
  }, [storage]);
  const followed = data.companies.filter((c) => follow.includes(c.id));
  const isWatchlistView =
    !((view === "companies" || view === "overview") && id) &&
    view !== "overview" &&
    view !== "companies" &&
    view !== "screener" &&
    view !== "compare" &&
    view !== "mcts" &&
    view !== "ai" &&
    view !== "opportunity";
  const watchQuoteTickers = useMemo(
    () => (isWatchlistView ? followed.map((c) => c.ticker) : []),
    [isWatchlistView, followed],
  );
  const { quotes: liveQuotes } = useLiveQuotes(
    watchQuoteTickers,
    isWatchlistView && watchTab === "monitor",
  );

  if ((view === "companies" || view === "overview") && id) {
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
  if (view === "overview" || view === "companies" || view === "screener")
    return (
      <UnifiedOverview
        key={view === "screener" ? "screener" : "overview"}
        data={data}
        follow={follow}
        toggle={toggle}
        initialScreenOpen={view === "screener"}
      />
    );
  if (view === "compare") return <Compare data={data} />;
  if (view === "mcts") return <GlobalMctsDesk data={data} />;
  if (view === "ai") return <EvidenceLookup data={data} />;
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
  const valued = holdings.filter((c) => {
    const p = data.prices[c.id]?.at(-1);
    const live = liveQuotes[c.ticker.toUpperCase()];
    return (
      shouldUseLiveQuote(live, p?.date ?? null) || p?.currency === "USD"
    );
  });
  let anyHoldingLive = false;
  const value = valued.reduce((total, c) => {
    const p = data.prices[c.id]?.at(-1);
    const live = liveQuotes[c.ticker.toUpperCase()];
    if (shouldUseLiveQuote(live, p?.date ?? null)) {
      anyHoldingLive = true;
      return total + units[c.id] * live.price;
    }
    return total + units[c.id] * p!.close;
  }, 0);
  const dates = [
    ...new Set(
      valued
        .map((c) => {
          const p = data.prices[c.id]?.at(-1);
          const live = liveQuotes[c.ticker.toUpperCase()];
          return shouldUseLiveQuote(live, p?.date ?? null)
            ? live.sessionDate || p?.date || ""
            : p?.date || "";
        })
        .filter(Boolean),
    ),
  ].sort();

  return (
    <>
      <section className="panel editorial-banner" style={{ marginBottom: "18px" }}>
        <div>
          <h2>Personal Watchlist &amp; Catalyst Radar</h2>
          <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
            Follow your favorite biotech tickers, track share counts, and monitor upcoming clinical readouts &amp; SEC filings in real time.
          </p>
        </div>
        <SpotIllustration name="watchlist" className="spot-banner" />
      </section>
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
        <button
          type="button"
          aria-pressed={watchTab === "changes"}
          onClick={() => setWatchTab("changes")}
        >
          Changes &amp; Digest
        </button>
      </div>

      {watchTab === "changes" ? (
        (() => {
          const snapshotItems = baselineState.snapshot?.items ?? [];
          const currentItems: WatchSnapshotItem[] = deduplicateAnnouncements([
            ...data.trials
              .filter((t) => follow.includes(t.ticker))
              .map((t) => ({
                id: `trial:${t.id}`,
                ticker: t.ticker.toUpperCase(),
                title: t.title,
                date: t.completion || t.date,
                status: t.status,
                kind: "trial" as const,
                sourceUrl: t.source,
              })),
            ...followed.flatMap((c) =>
              c.filings.slice(0, 10).map((f) => {
                // Keep the FULL filing URL (SEC EDGAR accession number sits past char 64!)
                const rawKey = (f.source || `${f.title}|${f.date}`)
                  .trim()
                  .toLowerCase();
                return {
                  id: `filing:${c.id}:${rawKey}`,
                  ticker: c.ticker,
                  title: f.title,
                  date: f.date,
                  status: null,
                  kind: "filing" as const,
                  sourceUrl: f.source,
                };
              }),
            ),
          ]);
          const diffs = computeWatchDiffs(snapshotItems, currentItems);
          const saveDisabled =
            (followed.length === 0 || currentItems.length === 0) &&
            baselineState.status === "saved" &&
            (baselineState.snapshot?.itemCount ?? 0) > 0;
          return (
            <section className="panel">
              <div className="section-title" style={{ marginTop: 0 }}>
                <div>
                  <h2>Watchlist Change Detection &amp; Digest</h2>
                  <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
                    Deduplicated filings &amp; trials ({currentItems.length} tracked across {followed.length} followed companies).{" "}
                    {baselineState.status === "saved" && baselineState.snapshot ? (
                      <>
                        Baseline: <strong>Saved</strong> ({baselineState.snapshot.savedAt} ·{" "}
                        {baselineState.snapshot.companyCount} companies ·{" "}
                        {baselineState.snapshot.itemCount} items · browser-local only).
                      </>
                    ) : baselineState.status === "corrupted" ? (
                      <strong style={{ color: "#b45309" }}>
                        Baseline corrupted: {baselineState.error}
                      </strong>
                    ) : (
                      <strong>Baseline: Not saved yet (browser-local only).</strong>
                    )}
                  </p>
                  {snapshotFeedback && (
                    <p
                      role={snapshotFeedback.ok ? "status" : "alert"}
                      style={{
                        fontSize: "12.5px",
                        margin: "6px 0 0",
                        color: snapshotFeedback.ok ? "#047857" : "#b91c1c",
                      }}
                    >
                      {snapshotFeedback.message}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="secondary small"
                  disabled={saveDisabled}
                  onClick={() => {
                    const result = saveWatchBaseline(
                      storage,
                      followed.map((c) => c.id),
                      currentItems,
                    );
                    if (result.ok) {
                      setBaselineState({
                        status: "saved",
                        snapshot: result.snapshot,
                        error: null,
                      });
                      setSnapshotFeedback({
                        ok: true,
                        message: `Saved baseline: ${result.snapshot.companyCount} companies · ${result.snapshot.itemCount} items at ${result.snapshot.savedAt} (this browser only).`,
                      });
                    } else {
                      setSnapshotFeedback({
                        ok: false,
                        message: result.error,
                      });
                    }
                  }}
                >
                  Save Current Snapshot as Baseline
                </button>
              </div>
              <div
                style={{
                  border: "1px dashed var(--line)",
                  borderRadius: "10px",
                  padding: "10px 12px",
                  marginBottom: "14px",
                  fontSize: "12.5px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <input
                    type="checkbox"
                    checked={digestEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setDigestEnabled(next);
                      try {
                        storage.setItem("seebio-digest-optin", next ? "1" : "0");
                      } catch {}
                    }}
                  />
                  Enable weekly watchlist digest preference
                </label>
                <span className="muted">
                  {digestEnabled
                    ? "Local preference saved — automated email delivery backend is not configured in this environment."
                    : "Unsubscribed (no emails sent)."}
                </span>
              </div>
              {followed.length === 0 ? (
                <p className="muted">Follow one or more companies to monitor changes.</p>
              ) : diffs.length === 0 ? (
                <p className="muted">
                  No date or status changes detected since your last saved baseline snapshot.
                </p>
              ) : (
                <Table
                  heads={["Ticker", "Change", "Event / Filing", "Old → New"]}
                  rows={diffs.slice(0, 80).map((d) => [
                    <strong key={d.id + "-tk"}>{d.ticker}</strong>,
                    <span
                      key={d.id + "-ch"}
                      className={
                        d.changeType === "date_and_status_changed"
                          ? "badge badge-down"
                          : d.changeType === "date_changed"
                            ? "badge badge-accent"
                            : "badge badge-neutral"
                      }
                    >
                      {d.changeType.replaceAll("_", " ")}
                    </span>,
                    <a key={d.id + "-t"} href={d.sourceUrl} target="_blank" rel="noreferrer">
                      {d.title} ↗
                    </a>,
                    <div key={d.id + "-diff"} style={{ display: "grid", gap: "2px", fontSize: "12px" }}>
                      {d.changes.map((c) => (
                        <div key={`${d.id}-${c.field}`}>
                          <strong>{c.field}:</strong>{" "}
                          {c.oldValue ?? "None"} → {c.newValue ?? "None"}
                        </div>
                      ))}
                    </div>,
                  ])}
                />
              )}
            </section>
          );
        })()
      ) : watchTab === "milestones" ? (
        <section className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>
            <h2>Followed study milestones</h2>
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
              <h2>Manage followed companies</h2>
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
              <span className="eyebrow">
                {anyHoldingLive
                  ? "Tracked holdings (USD · live IEX where available)"
                  : "Tracked holdings (USD closes)"}
              </span>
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
                  "Price",
                  "1D change",
                  "As of",
                  "Shares held",
                  "Actions",
                ]}
                rows={cohort.map((c) => {
                  const history = data.prices[c.id] || [],
                    p = history.at(-1);
                  const live = liveQuotes[c.ticker.toUpperCase()];
                  const useLive = shouldUseLiveQuote(live, p?.date ?? null);
                  const stamp = useLive ? formatLiveQuoteStamp(live) : null;
                  return [
                    link(c),
                    useLive
                      ? price(live.price, "USD")
                      : p
                        ? price(p.close, p.currency)
                        : "Unavailable",
                    useLive
                      ? deltaBadge(live.changePct)
                      : deltaBadge(move(history)),
                    stamp ? (
                      <span className="ws-live-inline">
                        {stamp.isLive && (
                          <span className="ws-live-dot" aria-hidden="true" />
                        )}
                        {stamp.label}
                      </span>
                    ) : (
                      p?.date || "—"
                    ),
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
                        storage.setItem(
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

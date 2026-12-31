"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useWorkspaceStorage } from "./WorkspaceSync";
import { useCatalog } from "./Catalog";
import Icon from "./Icon";
import { SettingsHub } from "./ClerkShell";
import StockDesk from "./StockDesk";
import { PublicRecords } from "./PublicRecords";
import { CompanyView } from "./Company";
import {
  DiseaseDetailView,
  DiseaseDirectoryView,
} from "./DiseaseIntelligence";
import { MethodologyView } from "./MethodologyView";
import { GlobalSearchModal } from "./GlobalSearch";
import { HomeView } from "./HomeView";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import { findDiseaseGroup } from "../lib/disease-intel";
import { selectHomeRecentUpdates } from "../lib/home-helpers";
import type { Coverage } from "../lib/coverage-types";
import { Asset, EventRecord, url } from "./Records";

const SIDEBAR_PREF_KEY = "seebio-sidebar-collapsed";

const labels: Record<string, string> = {
  home: "Home",
  overview: "Home",
  companies: "Companies",
  drugs: "Drugs",
  diseases: "Diseases",
  trials: "Clinical Trials",
  catalysts: "Catalysts",
  screener: "Screener",
  opportunity: "Market Opportunity",
  compare: "Compare",
  mcts: "Valuation Lab",
  ai: "AI Research",
  watchlist: "Watchlist",
  alerts: "Alerts",
  methodology: "Methodology",
  sources: "Data Sources",
  settings: "Settings",
  help: "Help",
  about: "About SEEBIO",
  privacy: "Privacy Policy",
  terms: "Terms of Use",
  disclaimers: "Disclaimers",
  contact: "Contact",
};

function useList(key: string) {
  const storage = useWorkspaceStorage();
  const [items, set] = useState<string[]>([]);
  useEffect(() => {
    try {
      const data = JSON.parse(storage.getItem(key) || "[]");
      set(Array.isArray(data) ? data.filter((x) => typeof x === "string") : []);
    } catch {
      set([]);
    }
  }, [key, storage]);
  const toggle = (id: string) => {
    const next = items.includes(id)
      ? items.filter((x) => x !== id)
      : [...items, id];
    storage.setItem(key, JSON.stringify(next));
    set(next);
  };
  return { items, toggle, clear: () => set([]) };
}

function CoverageReport({ data }: { data: Coverage }) {
  const { companies, trials, prices } = data;
  const mostRecent = (dates: string[]) =>
    dates.reduce((a, b) => (a > b ? a : b), "");
  const dates = companies.map((c) => prices[c.id]?.at(-1)?.date || "");
  const latest = mostRecent(dates);
  const sponsors = new Set(trials.map((t) => t.ticker));
  const missing = companies.filter((c) => !c.drugs.length && !sponsors.has(c.id));
  const filings = companies.flatMap((c) => c.filings ?? []);
  const rows = [
    [
      "Daily closes",
      dates.filter((d) => d && d === latest).length,
      "Last session in dataset",
      latest,
    ],
    [
      "FDA applicant matches",
      companies.filter((c) => c.drugs.length).length,
      "Catalog imported",
      data.asOf,
    ],
    [
      "Trial sponsor matches",
      sponsors.size,
      "Latest registry change",
      mostRecent(trials.map((t) => t.date)),
    ],
    [
      "Company filings",
      companies.filter((c) => c.filings?.length).length,
      "Latest filing",
      mostRecent(filings.map((f) => f.date)),
    ],
    [
      "Reported revenue",
      companies.filter((c) => c.financials?.revenueUsd != null).length,
      "Reporting period",
      "Varies by issuer",
    ],
  ];
  return (
    <div className="coverage-report">
      <p>
        Companies covered out of {companies.length} · Dates refer to each source
        independently.
      </p>
      {rows.map(([name, count, label, date]) => (
        <div key={String(name)}>
          <strong>{name}</strong>
          <b>
            {count} / {companies.length}
          </b>
          <small>
            {label} · {date || "Unavailable"}
          </small>
        </div>
      ))}
      <details>
        <summary>
          {missing.length} companies without a matched FDA product or trial
        </summary>
        <p>{missing.map((c) => c.ticker).join(", ")}</p>
      </details>
      <p>
        “No match” or — means no linked record in this sample. It does not
        confirm zero activity. Applicant and subsidiary aliases do not prove
        current commercial ownership.
      </p>
      <p>
        Daily history combines Nasdaq and{" "}
        <a href="https://finance.yahoo.com/">Yahoo Finance</a>. Filings include{" "}
        <a href="https://www.sec.gov/edgar/search/">SEC EDGAR</a>.
      </p>
    </div>
  );
}

function HelpView() {
  const sections: Array<{
    title: string;
    items: Array<{ label: string; desc: string; href: string }>;
  }> = [
    {
      title: "Research modules",
      items: [
        {
          label: "Clinical Trials",
          desc: "Registered protocols, statuses, and primary completion dates.",
          href: url("trials"),
        },
        {
          label: "Diseases",
          desc: "Epidemiology, treatment directions, and competing sponsors.",
          href: url("diseases"),
        },
        {
          label: "Watchlist",
          desc: "Followed companies, share counts, milestones, and change diffs.",
          href: url("watchlist"),
        },
        {
          label: "Compare",
          desc: "Side-by-side equity, product, and pipeline comparison.",
          href: url("compare"),
        },
        {
          label: "Valuation Lab",
          desc: "Pipeline MCTS scenarios, cash runway, and commercial estimates.",
          href: url("mcts"),
        },
      ],
    },
    {
      title: "Documentation & governance",
      items: [
        {
          label: "Methodology",
          desc: "Data quality grades, ownership rules, and model transparency.",
          href: url("methodology"),
        },
        {
          label: "Data Sources",
          desc: "Coverage counts and freshness dates for each public source.",
          href: url("sources"),
        },
        {
          label: "About SEEBIO",
          desc: "Overview of the biopharmaceutical research workspace.",
          href: url("about"),
        },
        {
          label: "Disclaimers",
          desc: "Research-use boundaries and non-advisory disclosures.",
          href: url("disclaimers"),
        },
      ],
    },
  ];
  return (
    <div className="ws-help">
      <p className="ws-help-lead">
        Press <kbd>⌘ K</kbd> (or <kbd>Ctrl K</kbd>) from anywhere to search
        companies, tickers, drugs, and clinical trials.
      </p>
      {sections.map((sec) => (
        <section key={sec.title} className="ws-home-section">
          <h2 className="ws-section-heading">{sec.title}</h2>
          <div className="ws-list">
            {sec.items.map((item) => (
              <a key={item.href} href={item.href} className="ws-help-row">
                <div>
                  <strong>{item.label}</strong>
                  <small>{item.desc}</small>
                </div>
                <Icon name="chevron" size={15} />
              </a>
            ))}
          </div>
        </section>
      ))}
      <div className="ws-help-foot">
        <a href={url("privacy")}>Privacy Policy</a>
        <a href={url("terms")}>Terms of Use</a>
        <a href={url("contact")}>Contact</a>
      </div>
    </div>
  );
}

function Information({ view, data }: { view: string; data: Coverage | null }) {
  if (view === "help") return <HelpView />;
  if (view === "sources")
    return (
      <section className="panel">
        <h2>Research data sources</h2>
        {data && <CoverageReport data={data} />}
        <p>
          US listings are selected by Nasdaq pharmaceutical and
          biological-products industry classifications. FDA references are
          matched to named applicants; references may include discontinued
          products.
        </p>
        <p>
          Trial coverage samples registered studies by matched lead sponsor. The
          watchlist checks the registry for newer records. Daily closes are
          historical observations with dates shown on each chart.
        </p>
        <div className="actions">
          <a href="https://www.nasdaq.com/market-activity/stocks/screener">
            Nasdaq directory
          </a>
          <a href="https://www.accessdata.fda.gov/scripts/cder/daf/">
            Drugs@FDA
          </a>
          <a href="https://clinicaltrials.gov/">ClinicalTrials.gov</a>
          <a href="/coverage.json">Coverage snapshot</a>
        </div>
      </section>
    );
  const paragraphs: Record<string, [string, string][]> = {
    methodology: [
      [
        "Coverage selection",
        "Covered equities are drawn from public Nasdaq pharmaceutical and biological-products classifications and cross-referenced against Drugs@FDA applications and ClinicalTrials.gov sponsor records.",
      ],
    ],
    about: [
      [
        "SEEBIO",
        "A biopharmaceutical research workspace connecting company disclosures, FDA product applications, registered clinical studies, and equity market history.",
      ],
    ],
    privacy: [
      [
        "Workspace storage",
        "Followed stocks, share quantities, saved screener presets, and display preferences are stored locally in this browser. Public research is accessible without an account.",
      ],
    ],
    terms: [
      [
        "Research use",
        "SEEBIO aggregates public regulatory, clinical registry, and historical market data for research workflows. Always verify primary SEC filings, FDA labels, and registry entries independently.",
      ],
    ],
    disclaimers: [
      [
        "Interpretation",
        "SEEBIO provides analytical and data-organization tools. Coverage metrics, clinical milestone schedules, and scenario calculations do not constitute investment or medical advice.",
      ],
    ],
    contact: [
      [
        "Project support",
        "For issues with this installation, contact the workspace maintainer and include the affected route and snapshot date.",
      ],
    ],
  };
  return (
    <div className="panel">
      {(
        paragraphs[view] || [
          ["Page unavailable", "Choose a page from the research navigation."],
        ]
      ).map(([h, p]) => (
        <section key={h}>
          <h3>{h}</h3>
          <p>{p}</p>
        </section>
      ))}
    </div>
  );
}

function AlertsPopover({
  data,
  follow,
  onClose,
}: {
  data: Coverage | null;
  follow: string[];
  onClose: () => void;
}) {
  const updates = useMemo(
    () => (data ? selectHomeRecentUpdates(data, follow, 5) : []),
    [data, follow],
  );
  return (
    <div className="ws-bell-popover" role="dialog" aria-label="Recent updates">
      <div className="ws-popover-head">
        <strong>Recent updates</strong>
        <a href={url("watchlist")} onClick={onClose}>
          Watchlist →
        </a>
      </div>
      {updates.length === 0 ? (
        <p className="ws-search-empty">No recent filings or registry updates.</p>
      ) : (
        <div className="ws-bell-list">
          {updates.map((u) => (
            <a key={u.id} href={u.href} className="ws-bell-item" onClick={onClose}>
              <div className="ws-bell-meta">
                <strong>{u.ticker}</strong>
                <span>{u.kind}</span>
                <small>{u.dateLabel}</small>
              </div>
              <p>{u.title}</p>
            </a>
          ))}
        </div>
      )}
      <div className="ws-popover-foot">
        <a href={url("catalysts")} onClick={onClose}>
          View catalyst calendar ↗
        </a>
      </div>
    </div>
  );
}

export default function Workspace() {
  const storage = useWorkspaceStorage();
  const [data, setData] = useState<Coverage | null>(null),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch("/coverage.json", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [retry]);

  const { entries } = useCatalog();
  const qs = useSearchParams(),
    rawView = qs?.get("view") || "",
    v =
      rawView === "saved"
        ? "watchlist"
        : rawView === "home" || rawView === ""
          ? "home"
          : rawView,
    id = qs?.get("id") || "",
    catalogView = v === "overview" && id ? "companies" : v,
    rec =
      v === "diseases"
        ? undefined
        : entries.find((x) => x.v === catalogView && x.id === id);

  const isHome = (v === "home" || v === "overview") && !id && !rec;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [dense, setDense] = useState(false);
  const heroSearchRef = useRef<HTMLInputElement | null>(null);
  const bellWrapRef = useRef<HTMLDivElement>(null);
  const watch = useList("seebio-watchlist");

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_PREF_KEY) === "1");
    } catch {}
    setDense(storage.getItem("seebio-density") === "compact");
  }, [storage]);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_PREF_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === "k" || e.code === "KeyK")
      ) {
        e.preventDefault();
        if (isHome && heroSearchRef.current) {
          heroSearchRef.current.focus();
          heroSearchRef.current.select();
        } else {
          setSearchModalOpen((x) => !x);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isHome]);

  useEffect(() => {
    if (!bellOpen) return;
    function onDocClick(e: MouseEvent) {
      if (
        bellWrapRef.current &&
        !bellWrapRef.current.contains(e.target as Node)
      ) {
        setBellOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setBellOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [bellOpen]);

  const activeNav = isHome
    ? "home"
    : v === "companies" || v === "screener" || (v === "overview" && Boolean(id))
      ? "companies"
      : v === "alerts"
        ? "watchlist"
        : v;

  const isCompanyDetail =
    ["companies", "overview"].includes(v) && Boolean(id) && !rec;
  const isDiseaseDetail = v === "diseases" && Boolean(id);
  const isCompaniesDirectory = v === "companies" && !id && !rec;
  const isScreener = v === "screener" && !id && !rec;
  const hidePageHeader =
    isHome ||
    isCompanyDetail ||
    isDiseaseDetail ||
    isCompaniesDirectory ||
    isScreener ||
    v === "diseases";

  const title = rec?.n || labels[activeNav] || labels[v] || "Record unavailable";

  const desk = [
    "watchlist",
    "alerts",
    "companies",
    "overview",
    "screener",
    "compare",
    "mcts",
    "ai",
    "opportunity",
  ];
  const directory = ["drugs", "trials", "catalysts", "diseases"];

  let content: React.ReactNode;
  if (rec) {
    content =
      catalogView === "companies" ? (
        <CompanyView id={id} initialTab={qs?.get("tab") || ""} />
      ) : catalogView === "drugs" ? (
        <Asset id={id} />
      ) : (
        <EventRecord id={id} view={catalogView} />
      );
  } else if (isHome) {
    if (!data) {
      content = failed ? (
        <div className="ws-home">
          <div className="ws-error-box">
            Unable to load the research database.{" "}
            <button type="button" onClick={() => setRetry((n) => n + 1)}>
              Retry
            </button>
          </div>
        </div>
      ) : (
        <div className="ws-home">
          <p className="ws-loading" role="status">
            Loading workspace…
          </p>
        </div>
      );
    } else {
      content = (
        <HomeView
          data={data}
          follow={watch.items}
          toggle={watch.toggle}
          searchInputRef={heroSearchRef}
        />
      );
    }
  } else if (desk.includes(v) || directory.includes(v)) {
    if (!data) {
      content = failed ? (
        <div className="panel">
          Unable to load the coverage database.{" "}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <p role="status">Loading research coverage…</p>
      );
    } else if (desk.includes(v)) {
      content = (
        <StockDesk
          key={v}
          data={data}
          view={v}
          id={id}
          tab={qs?.get("tab") || ""}
          follow={watch.items}
          toggle={watch.toggle}
        />
      );
    } else if (v === "diseases") {
      content = id ? (
        <DiseaseDetailView key={id} data={data} diseaseId={id} />
      ) : (
        <DiseaseDirectoryView data={data} />
      );
    } else {
      content = <PublicRecords key={v} view={v} data={data} />;
    }
  } else if (v === "settings") {
    content = (
      <SettingsHub
        data={data}
        dense={dense}
        onClearWatch={watch.clear}
        onToggleDense={(next) => {
          storage.setItem("seebio-density", next ? "compact" : "standard");
          setDense(next);
        }}
      />
    );
  } else if (v === "methodology") {
    content = <MethodologyView />;
  } else {
    content = <Information view={v} data={data} />;
  }

  return (
    <div
      className={
        "ws-shell " +
        (collapsed ? "is-collapsed " : "") +
        (mobileOpen ? "is-mobile-open " : "") +
        (dense ? "dense" : "")
      }
    >
      <WorkspaceSidebar
        activeNav={activeNav}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        watchlistCount={watch.items.length}
        onToggleCollapse={toggleCollapse}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="ws-main">
        <header className={"ws-topbar" + (isHome ? " is-home" : "")}>
          <button
            type="button"
            className="ws-mobile-menu"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Icon name="menu" size={19} />
          </button>

          {!isHome && (
            <>
              <nav className="ws-crumb" aria-label="Breadcrumb">
                <a href="/workspace">Home</a>
                <span aria-hidden="true">/</span>
                {isCompanyDetail ? (
                  <>
                    <a href={url("companies")}>Companies</a>
                    <span aria-hidden="true">/</span>
                    <span>{id.toUpperCase()}</span>
                  </>
                ) : isDiseaseDetail ? (
                  <>
                    <a href={url("diseases")}>Diseases</a>
                    <span aria-hidden="true">/</span>
                    <span>
                      {(data && findDiseaseGroup(data, id)?.name) ||
                        decodeURIComponent(id).replaceAll("-", " ")}
                    </span>
                  </>
                ) : (
                  <span>{labels[activeNav] || labels[v] || "Research"}</span>
                )}
              </nav>

              <button
                type="button"
                className="ws-compact-search"
                onClick={() => setSearchModalOpen(true)}
                aria-label="Search companies, tickers or drugs"
              >
                <Icon name="search" size={15} />
                <span>Search…</span>
                <kbd>⌘ K</kbd>
              </button>
            </>
          )}

          <div className="ws-topbar-right" ref={bellWrapRef}>
            <button
              type="button"
              className="ws-bell-btn"
              aria-label="Recent updates"
              aria-expanded={bellOpen}
              onClick={() => setBellOpen((prev) => !prev)}
            >
              <Icon name="bell" size={19} />
            </button>
            {bellOpen && (
              <AlertsPopover
                data={data}
                follow={watch.items}
                onClose={() => setBellOpen(false)}
              />
            )}
          </div>
        </header>

        <main className={isHome ? "ws-home-main" : "workbody"}>
          {!hidePageHeader && (
            <div className="worktitle">
              <h1>
                {rec && ["companies", "diseases"].includes(v)
                  ? labels[v] + " research"
                  : title}
              </h1>
              {rec && <span className="pill">Illustrative archive</span>}
            </div>
          )}
          {content}
        </main>
      </div>

      {searchModalOpen && (
        <GlobalSearchModal
          data={data}
          watchlistIds={watch.items}
          onClose={() => setSearchModalOpen(false)}
        />
      )}
    </div>
  );
}

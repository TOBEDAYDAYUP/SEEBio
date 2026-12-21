"use client";
import { useWorkspaceStorage } from "./WorkspaceSync";
import { useCatalog } from "./Catalog";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import Icon from "./Icon";
import { HeaderAuthControls, SettingsHub } from "./ClerkShell";
import StockDesk, { stockLink } from "./StockDesk";
import { PublicRecords } from "./PublicRecords";
import { ThemeQuickSwitch } from "./Theme";
import type { Coverage } from "../lib/coverage-types";

import { CompanyView } from "./Company";
import {
  DiseaseDetailView,
  DiseaseDirectoryView,
} from "./DiseaseIntelligence";
import { MethodologyView } from "./MethodologyView";
import { findDiseaseGroup } from "../lib/disease-intel";
import { Asset, EventRecord, url } from "./Records";
const groups = [
  ["Research", ["overview", "drugs", "trials", "diseases", "catalysts"]],
  ["Analysis", ["compare", "mcts"]],
  ["Portfolio", ["watchlist"]],
] as const;
const footViews = ["methodology", "sources", "settings"] as const;
const labels: Record<string, string> = {
  overview: "Overview",
  companies: "Overview",
  drugs: "Drugs",
  diseases: "Diseases",
  trials: "Clinical Trials",
  catalysts: "Catalysts",
  screener: "Stock Screener",
  opportunity: "Market Opportunity",
  compare: "Compare",
  mcts: "Valuation",
  ai: "AI Research",
  watchlist: "Watchlist",

  alerts: "Alerts",
  methodology: "Methodology",
  sources: "Data Sources",
  settings: "Settings",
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
  }, [key]);
  const toggle = (id: string) => {
    const next = items.includes(id)
      ? items.filter((x) => x !== id)
      : [...items, id];
    storage.setItem(key, JSON.stringify(next));
    set(next);
  };
  return { items, toggle, clear: () => set([]) };
}
function Search({ close, data }: { close: () => void; data: Coverage | null }) {
  const [q, set] = useState(""),
    ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const query = q.toLowerCase().trim();
  const matches = (data?.companies || [])
    .filter((c) =>
      [c.ticker, c.name, ...c.drugs.map((p) => p.name)].some((t) =>
        t.toLowerCase().includes(query),
      ),
    )
    .sort((a, b) => Number(b.id === query) - Number(a.id === query))
    .slice(0, 14)
    .map((c) => ({
      id: c.id,
      n: c.name,
      sub: c.ticker,
      v: "companies",
      href: stockLink(
        c,
        query && c.drugs.some((d) => d.name.toLowerCase().includes(query))
          ? "products"
          : "overview",
      ),
    }));
  if (query && matches.length < 14)
    for (const t of data?.trials || []) {
      if (
        [t.id, t.title, ...t.conditions, ...t.interventions].some((v) =>
          v.toLowerCase().includes(query),
        )
      )
        matches.push({
          id: t.id,
          n: t.title,
          sub: t.id,
          v: "trials",
          href: t.source,
        });
      if (matches.length >= 14) break;
    }
  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogbar">
        <Icon name="search" />
        <input
          autoFocus
          placeholder="Search by company, ticker, asset, or indication…"
          value={q}
          onChange={(e) => set(e.target.value)}
          aria-label="Global search"
        />
        <button onClick={close} aria-label="Close search">
          <Icon name="close" />
        </button>
      </div>
      <div className="searchresults">
        {matches.map((x) => (
          <a key={x.v + x.id} href={x.href}>
            <Icon name={x.v} />
            <span>
              {x.n}
              <small>{x.sub}</small>
            </span>
            <em>{labels[x.v]}</em>
          </a>
        ))}
        {!matches.length && <p>No matching research records.</p>}
      </div>
    </dialog>
  );
}
function CoverageReport({ data }: { data: Coverage }) {
  const { companies, trials, prices } = data;
  const mostRecent = (dates: string[]) => dates.reduce((a,b) => a > b ? a : b, "");
  const dates = companies.map(c => prices[c.id]?.at(-1)?.date || "");
  const latest = mostRecent(dates);
  const sponsors = new Set(trials.map(t => t.ticker));
  const missing = companies.filter(c => !c.drugs.length && !sponsors.has(c.id));
  const filings = companies.flatMap(c => c.filings ?? []);
  const rows = [
    ["Daily closes", dates.filter(d => d && d === latest).length, "Last session in dataset", latest],
    ["FDA applicant matches", companies.filter(c => c.drugs.length).length, "Catalog imported", data.asOf],
    ["Trial sponsor matches", sponsors.size, "Latest registry change", mostRecent(trials.map(t => t.date))],
    ["Company filings", companies.filter(c => c.filings?.length).length, "Latest filing", mostRecent(filings.map(f => f.date))],
    ["Reported revenue", companies.filter(c => c.financials?.revenueUsd != null).length, "Reporting period", "Varies by issuer"],
  ];
  return (
    <div className="coverage-report">
      <p>Companies covered out of {companies.length} · Dates refer to each source independently.</p>
      {rows.map(([name,count,label,date]) => (
        <div key={name}><strong>{name}</strong><b>{count} / {companies.length}</b>
          <small>{label} · {date || "Unavailable"}</small></div>
      ))}
      <details>
        <summary>{missing.length} companies without a matched FDA product or trial</summary>
        <p>{missing.map(c => c.ticker).join(", ")}</p>
      </details>
      <p>“No match” or — means no linked record in this sample. It does not confirm zero activity.
        Applicant and subsidiary aliases do not prove current commercial ownership.</p>
      <p>Daily history combines Nasdaq and <a href="https://finance.yahoo.com/">Yahoo Finance</a>.
        Filings include <a href="https://www.sec.gov/edgar/search/">SEC EDGAR</a>.</p>
    </div>
  );
}

function Information({ view, data }: { view: string; data: Coverage | null }) {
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
      [
        "Scenario & opportunity modeling",
        "Annual gross commercial opportunity equals eligible patients × treatment penetration × annual price per patient. Outputs reflect user-supplied assumptions rather than audited revenue forecasts.",
      ],
      [
        "Clinical milestones",
        "Estimated primary completion dates and recruitment statuses are imported from ClinicalTrials.gov records with explicit certainty labels.",
      ],
      [
        "Quantitative valuation research lab",
        "SEEBIO includes an offline Monte Carlo biotech decision-tree research engine evaluating MCTS/PUCT versus static rNPV policies under cost inflation and delay regimes.",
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
export default function Workspace() {
  const storage = useWorkspaceStorage();
  const [data, setData] = useState<Coverage | null>(null),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch(
      "/coverage.json",
      { signal: controller.signal },
    )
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
    v =
      qs?.get("view") === "saved" ? "watchlist" : qs?.get("view") || "overview",
    id = qs?.get("id") || "",
    catalogView = v === "overview" && id ? "companies" : v,
    rec =
      v === "diseases"
        ? undefined
        : entries.find((x) => x.v === catalogView && x.id === id);
  const [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(false);
  const watch = useList("seebio-watchlist");
  const [dense, setDense] = useState(false);
  useEffect(() => {
    setDense(storage.getItem("seebio-density") === "compact");
    const f = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === "k" || e.code === "KeyK")
      ) {
        e.preventDefault();
        setSearch((x) => !x);
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  const navKey = ["companies", "screener"].includes(v)
    ? "overview"
    : v === "alerts"
      ? "watchlist"
      : v;
  const isCompanyDetail =
    ["companies", "overview"].includes(v) && Boolean(id) && !rec;
  const isDiseaseDetail = v === "diseases" && Boolean(id);
  const isOverviewHome =
    ["overview", "companies", "screener"].includes(v) && !id && !rec;
  const hidePageHeader =
    isCompanyDetail || isDiseaseDetail || isOverviewHome || v === "diseases";
  const title = rec?.n || labels[navKey] || labels[v] || "Record unavailable";
  let content: React.ReactNode;
  const desk = [
    "overview",
    "watchlist",
    "alerts",
    "companies",
    "screener",
    "compare",
    "mcts",
    "ai",
    "opportunity",
  ];
  const directory = ["drugs", "trials", "catalysts", "diseases"];
  if (rec)
    content =
      catalogView === "companies" ? (
        <CompanyView id={id} initialTab={qs?.get("tab") || ""} />
      ) : catalogView === "drugs" ? (
        <Asset id={id} />
      ) : (
        <EventRecord id={id} view={catalogView} />
      );
  else if (desk.includes(v) || directory.includes(v) || v === "alerts") {
    if (!data)
      content = failed ? (
        <div className="panel">
          Unable to load the coverage database.{" "}
          <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
        </div>
      ) : (
        <p role="status">Loading research coverage…</p>
      );
    else if (desk.includes(v))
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
    else if (v === "diseases")
      content = id ? (
        <DiseaseDetailView key={id} data={data} diseaseId={id} />
      ) : (
        <DiseaseDirectoryView data={data} />
      );
    else content = <PublicRecords key={v} view={v} data={data} />;
  } else if (v === "settings")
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
  else if (v === "methodology") content = <MethodologyView />;
  else content = <Information view={v} data={data} />;
  return (
    <div
      className={
        "workspace " +
        (collapsed ? "narrow " : "") +
        (mobile ? "mobile-open " : "") +
        (dense ? "dense" : "")
      }
    >
      {mobile && (
        <button
          className="scrim"
          aria-label="Close menu"
          onClick={() => setMobile(false)}
        />
      )}
      <aside>
        <a href="/" className="sidelogo">
          <img
            src={"/brand/" + (collapsed ? "dna" : "logo") + ".svg"}
            alt="SEEBIO"
          />
        </a>
        <div className="sidenav">
          {groups.map(([g, items]) => (
            <section key={g}>
              <h4>{g}</h4>
              {items.map((k) => (
                <a
                  key={k}
                  title={labels[k]}
                  href={url(k)}
                  className={navKey === k ? "active" : ""}
                  aria-current={navKey === k ? "page" : undefined}
                >
                  <Icon name={k} />
                  <span>{labels[k]}</span>
                  {k === "watchlist" && watch.items.length > 0 && (
                    <b className="nav-badge">{watch.items.length}</b>
                  )}
                </a>
              ))}
            </section>
          ))}
        </div>
        <div className="sidefoot">
          {footViews.map((k) => (
            <a
              key={k}
              title={labels[k]}
              href={url(k)}
              className={navKey === k ? "active" : ""}
              aria-current={navKey === k ? "page" : undefined}
            >
              <Icon name={k} />
              <span>{labels[k]}</span>
            </a>
          ))}
          <button
            className="collapse"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed(!collapsed)}
          >
            <Icon name="panel" />
            <span>{collapsed ? "Expand" : "Collapse sidebar"}</span>
          </button>
        </div>
      </aside>
      <div className="maincol">
        <header className="workhead">
          <button
            className="mobileMenu"
            onClick={() => setMobile(!mobile)}
            aria-label="Open navigation"
          >
            <Icon name="menu" />
          </button>
          <span className="workcrumb">
            <a href={url("overview")}>Workspace</a>{" "}
            <b aria-hidden="true">→</b>{" "}
            {isCompanyDetail ? (
              <>
                <a href={url("overview")}>Overview</a>
                <b aria-hidden="true">→</b>
                <span>{id.toUpperCase()}</span>
              </>
            ) : isDiseaseDetail ? (
              <>
                <a href={url("diseases")}>Diseases</a>
                <b aria-hidden="true">→</b>
                <span>
                  {(data && findDiseaseGroup(data, id)?.name) ||
                    decodeURIComponent(id).replaceAll("-", " ")}
                </span>
              </>
            ) : (
              labels[navKey] || labels[v] || "Overview"
            )}
          </span>
          <button className="searchtrigger" onClick={() => setSearch(true)}>
            <Icon name="search" size={16} /> Search research <kbd>⌘ K</kbd>
          </button>
          <ThemeQuickSwitch />
          <a href={url("settings")} title="Settings" aria-label="Settings">
            <Icon name="settings" />
          </a>
          <HeaderAuthControls variant="workspace" />
        </header>
        <main className="workbody">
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
      {search && <Search data={data} close={() => setSearch(false)} />}
    </div>
  );
}

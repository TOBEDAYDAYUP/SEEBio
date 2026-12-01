"use client";
import { useCatalog } from "./Catalog";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { score, factorNames } from "../lib/research";
import Icon from "./Icon";
import Overview from "./Overview";
import Notes from "./Notes";
import Interpret from "./Interpret";
import { CompanyView } from "./Company";
import { DiseaseView, Opportunity } from "./Disease";
import { Dir, Asset, EventRecord, Table, A, url } from "./Records";
const groups = [
  [
    "Research",
    ["overview", "companies", "drugs", "diseases", "trials", "catalysts"],
  ],
  ["Analysis", ["screener", "opportunity", "compare", "ai"]],
  ["Personal workspace", ["watchlist", "saved", "alerts"]],
  ["Platform", ["methodology", "sources", "settings"]],
] as const;
const labels: Record<string, string> = {
  overview: "Overview",
  companies: "Companies",
  drugs: "Drugs",
  diseases: "Diseases",
  trials: "Clinical Trials",
  catalysts: "Catalysts",
  screener: "Stock Screener",
  opportunity: "Market Opportunity",
  compare: "Compare",
  ai: "AI Research",
  watchlist: "Watchlist",
  saved: "Saved Research",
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
  const [items, set] = useState<string[]>([]);
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "[]");
      set(Array.isArray(data) ? data.filter((x) => typeof x === "string") : []);
    } catch {
      set([]);
    }
  }, [key]);
  const toggle = (id: string) => {
    const next = items.includes(id)
      ? items.filter((x) => x !== id)
      : [...items, id];
    localStorage.setItem(key, JSON.stringify(next));
    set(next);
  };
  return { items, toggle };
}
function Search({ close }: { close: () => void }) {
  const { entries } = useCatalog();
  const [q, set] = useState(""),
    ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const matches = entries
    .filter((x) => (x.n + " " + x.sub).toLowerCase().includes(q.toLowerCase()))
    .slice(0, 14);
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
          <a key={x.v + x.id} href={url(x.v, x.id)}>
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
function Compare() {
  const { companies } = useCatalog();
  const [a, setA] = useState(companies[0].id),
    [b, setB] = useState(companies[1].id);
  const ca = companies.find((c) => c.id === a)!,
    cb = companies.find((c) => c.id === b)!;
  return (
    <>
      <div className="toolbar">
        {[
          [a, setA, b],
          [b, setB, a],
        ].map(([value, set, other], i) => (
          <select
            key={i}
            aria-label={"Comparison company " + (i + 1)}
            value={value as string}
            onChange={(e) => (set as (s: string) => void)(e.target.value)}
          >
            {companies
              .filter((x) => x.id !== other)
              .map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        ))}
      </div>
      <Table
        heads={["Metric", ca.name, cb.name]}
        rows={[
          [
            "Research profile",
            <A v="companies" id={a}>
              {ca.ticker}
            </A>,
            <A v="companies" id={b}>
              {cb.ticker}
            </A>,
          ],
          ...(["cap", "revenue", "rd", "earnings"] as const).map((k, i) => [
            ["Market cap", "Annual revenue", "R&D expense", "Net income"][i],
            "$" + ca[k] + "B",
            "$" + cb[k] + "B",
          ]),
          ["Fundamental score", score(ca), score(cb)],
          ...factorNames.map((n, i) => [n, ca.factors[i], cb.factors[i]]),
        ]}
      />
    </>
  );
}
function Research() {
  const { entries, companies } = useCatalog();
  const [q, setQ] = useState(""),
    [answer, setAnswer] = useState("");
  const matches = entries.filter(
    (x) =>
      answer.toLowerCase().includes(x.n.toLowerCase()) ||
      answer.toLowerCase().includes(x.sub.toLowerCase()),
  );
  return (
    <div className="panel">
      <span className="eyebrow">Evidence lookup</span>
      <h2>Explore the research snapshot</h2>
      <p>
        Local search retrieves matching evidence from the demo dataset.
        Generative interpretation requires a configured provider.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAnswer(q.trim());
        }}
        className="toolbar"
      >
        <input
          required
          aria-label="Research question"
          placeholder="What is ASTR’s financial profile?"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="primary">Find evidence</button>
      </form>
      {answer && (
        <>
          <h3>Evidence for “{answer}”</h3>
          <Interpret key={answer} question={answer} />
          {matches.map((x) => (
            <p key={x.v + x.id}>
              <A v={x.v} id={x.id}>
                {x.n}
              </A>{" "}
              · {x.sub}
              {x.v === "companies" &&
                " · Annual revenue $" +
                  companies.find((c) => c.id === x.id)?.revenue +
                  "B"}
            </p>
          ))}
          {!matches.length && (
            <p>
              No matching evidence. Include a company name, ticker, drug, or
              disease.
            </p>
          )}
        </>
      )}
    </div>
  );
}
function Information({ view }: { view: string }) {
  const { provenance } = useCatalog();
  if (view === "sources")
    return (
      <div className="panel">
        <span className="eyebrow">Provenance register</span>
        <h2>Demonstration snapshot</h2>
        <p>{provenance.description}</p>
        <p>
          Snapshot {provenance.asOf} · Model version {provenance.version}
        </p>
        <a href="/api/research">Inspect source records (JSON)</a>
        <h3>Public reference portals</h3>
        <p>
          These portals are available for independent research. The demo records
          have no corresponding public filings or trial registrations.
        </p>
        <div className="actions">
          {[
            ["SEC EDGAR", "https://www.sec.gov/edgar/search/"],
            ["ClinicalTrials.gov", "https://clinicaltrials.gov/"],
            ["Drugs@FDA", "https://www.accessdata.fda.gov/scripts/cder/daf/"],
          ].map(([n, u]) => (
            <a key={u} href={u}>
              {n}
            </a>
          ))}
        </div>
      </div>
    );
  const paragraphs: Record<string, [string, string][]> = {
    methodology: [
      [
        "Fundamental score",
        "The model takes the arithmetic mean of six illustrative factor scores, each weighted one sixth. Open a company profile to inspect the inputs and coverage.",
      ],
      [
        "Population forecasts",
        "The disease model uses a linear trend or compound growth. Low and high scenarios apply half and one-and-a-half times the base growth assumption. The range expresses scenario sensitivity.",
      ],
      [
        "Commercial opportunity",
        "Annual gross opportunity equals projected population × eligibility × penetration × annual price. Realized sales also depend on access, discounts, treatment duration, and competition.",
      ],
      [
        "Clinical milestones",
        "Recruitment status, results publication, regulatory decisions and commercial launch are distinct events. Estimated dates carry an explicit certainty label.",
      ],
    ],
    about: [
      [
        "SEEBIO",
        "A biopharmaceutical research workspace connecting company fundamentals, drug development and disease demand.",
      ],
    ],
    privacy: [
      [
        "Workspace storage",
        "Watchlists, saved research and alert selections are stored in this browser. Opening the public demonstration requires no personal information.",
      ],
    ],
    terms: [
      [
        "Research use",
        "This demonstration is provided for educational research. All fictional records and model outputs must be independently verified before use in a real decision.",
      ],
    ],
    disclaimers: [
      [
        "Interpretation",
        "SEEBIO provides research tools. Scores, scenario values and fictional study records do not constitute investment or treatment advice.",
      ],
    ],
    contact: [
      [
        "Project support",
        "For issues with this installation, contact the administrator who provided your workspace. Include the affected research page and the snapshot date.",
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
  const { entries, catalysts, provenance } = useCatalog();
  const qs = useSearchParams(),
    v = qs?.get("view") || "overview",
    id = qs?.get("id") || "",
    rec = entries.find((x) => x.v === v && x.id === id);
  const [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(false);
  const saved = useList("seebio-saved"),
    watch = useList("seebio-watchlist"),
    alerts = useList("seebio-alerts");
  const [dense, setDense] = useState(false);
  useEffect(() => {
    setDense(localStorage.getItem("seebio-density") === "compact");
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
  const token = v + "/" + id,
    title = rec?.n || labels[v] || "Record unavailable";
  let content: React.ReactNode;
  if (id && !rec && v !== "opportunity")
    content = (
      <p>
        Research record unavailable. <a href={url(v)}>Return to directory</a>
      </p>
    );
  else if (rec)
    content =
      v === "companies" ? (
        <CompanyView id={id} initialTab={qs?.get("tab") || ""} />
      ) : v === "drugs" ? (
        <Asset id={id} />
      ) : v === "diseases" ? (
        <DiseaseView id={id} />
      ) : (
        <EventRecord id={id} view={v} />
      );
  else if (v === "overview") content = <Overview />;
  else if (
    [
      "companies",
      "drugs",
      "diseases",
      "trials",
      "catalysts",
      "screener",
      "watchlist",
    ].includes(v)
  )
    content = (
      <>
        {v === "watchlist" && (
          <p className="muted">
            Follow companies using the watchlist control on a company profile.
          </p>
        )}
        <Dir
          key={v}
          view={v}
          ids={v === "watchlist" ? watch.items : undefined}
        />
      </>
    );
  else if (v === "compare") content = <Compare />;
  else if (v === "opportunity")
    content = <Opportunity initialDisease={id || undefined} />;
  else if (v === "ai") content = <Research />;
  else if (v === "saved")
    content = (
      <>
        <Notes />
        <div className="panel">
          {saved.items.length === 0 ? (
            <p>Save a research record from its detail page to find it here.</p>
          ) : (
            saved.items.map((k) => {
              const x = entries.find((e) => e.v + "/" + e.id === k);
              return (
                x && (
                  <div className="listitem" key={k}>
                    <A v={x.v} id={x.id}>
                      {x.n}
                    </A>
                    <button onClick={() => saved.toggle(k)}>Remove</button>
                  </div>
                )
              );
            })
          )}
        </div>
      </>
    );
  else if (v === "alerts")
    content = (
      <div className="panel">
        <h3>Catalyst reminders</h3>
        <p>Select events to follow in this browser.</p>
        {catalysts.map((e) => (
          <label className="listitem" key={e.id}>
            <span>
              {e.date} · {e.title}
            </span>
            <input
              type="checkbox"
              checked={alerts.items.includes(e.id)}
              onChange={() => alerts.toggle(e.id)}
            />
          </label>
        ))}
      </div>
    );
  else if (v === "settings")
    content = (
      <div className="panel">
        <h3>Workspace preferences</h3>
        <label className="listitem">
          Compact table rows
          <input
            type="checkbox"
            checked={dense}
            onChange={(e) => {
              setDense(e.target.checked);
              localStorage.setItem(
                "seebio-density",
                e.target.checked ? "compact" : "standard",
              );
            }}
          />
        </label>
        <p>Data mode · Demonstration</p>
        <a href="/sign-in">Account access</a>
      </div>
    );
  else content = <Information view={v} />;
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
        {groups.map(([g, items]) => (
          <section key={g}>
            <h4>{g}</h4>
            {items.map((k) => (
              <a
                key={k}
                title={labels[k]}
                href={url(k)}
                className={v === k ? "active" : ""}
                aria-current={v === k ? "page" : undefined}
              >
                <Icon name={k} />
                <span>{labels[k]}</span>
              </a>
            ))}
          </section>
        ))}
        <button className="collapse" onClick={() => setCollapsed(!collapsed)}>
          <Icon name="panel" />
          <span>Collapse sidebar</span>
        </button>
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
          <span>
            Workspace <b>/</b> {labels[v]}
          </span>
          <button className="searchtrigger" onClick={() => setSearch(true)}>
            <Icon name="search" size={16} /> Search research <kbd>⌘ K</kbd>
          </button>
          <a href={url("ai")} title="AI Research">
            <Icon name="ai" />
          </a>
          <a href={url("alerts")} title="Notifications">
            <Icon name="alerts" />
          </a>
          <a href={url("settings")} title="Profile and settings">
            <Icon name="user" />
          </a>
        </header>
        <main className="workbody">
          <div className="worktitle">
            <div>
              <span className="kicker">
                <i />
                {rec ? labels[v] : "Research workspace"}
              </span>
              <h1>
                {rec && ["companies", "diseases"].includes(v)
                  ? labels[v] + " research"
                  : title}
              </h1>
            </div>
            {rec ? (
              <button onClick={() => saved.toggle(token)}>
                <Icon name="saved" />
                {saved.items.includes(token) ? "Saved" : "Save research"}
              </button>
            ) : (
              <span className="pill">Demo dataset</span>
            )}
          </div>
          <div className="dateline">
            <i className="dot" /> Demonstration data · Snapshot{" "}
            {new Date(provenance.asOf + "T12:00:00Z").toLocaleDateString(
              "en-US",
              { dateStyle: "long", timeZone: "UTC" },
            )}
          </div>
          {content}
        </main>
      </div>
      {search && <Search close={() => setSearch(false)} />}
    </div>
  );
}

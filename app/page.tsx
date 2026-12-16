import Icon from "../components/Icon";
import { MarketPreview } from "../components/MarketPreview";
import { ThemeQuickSwitch } from "../components/Theme";
const features = [
  [
    "companies",
    "Company intelligence",
    "Connect stock prices, product references, registered studies, and company disclosures.",
  ],
  [
    "drugs",
    "Drug & pipeline intelligence",
    "Review FDA product applications and study-specific development stages.",
  ],
  [
    "diseases",
    "Disease & market intelligence",
    "Explore registered conditions and model demand in each company’s market opportunity tab.",
  ],
  [
    "compare",
    "Competitive landscape",
    "Compare therapies and companies across shared indications.",
  ],
  [
    "catalysts",
    "Study milestones",
    "Track expected primary completion dates for registered clinical studies.",
  ],
  [
    "mcts",
    "MCTS & rNPV valuation",
    "Simulate capital-constrained R&D decision trees alongside automated product market models.",
  ],
];
const href = (v: string) => "/workspace?view=" + v;

import { readCoverage } from "../lib/coverage";
export default async function Home() {
  const snapshot = await readCoverage();
  const featured =
    snapshot.companies.find((c) => c.id === "lly") || snapshot.companies[0];
  return (
    <main className="landing">
      <header className="publichead">
        <a href="/" aria-label="SEEBIO home">
          <img className="logo" src="/brand/logo.svg" alt="SEEBIO" />
        </a>
        <nav>
          <a href="#platform">Platform</a>
          <a href={href("overview")}>Research</a>
          <a href={href("methodology")}>Methodology</a>
          <a href={href("sources")}>Data Sources</a>
        </nav>
        <div>
          <ThemeQuickSwitch />
          <a className="signin" href="/sign-in">
            Sign In
          </a>
          <a className="primary small" href="/workspace">
            Launch Platform
          </a>
        </div>
      </header>
      <section className="herowrap">
        <div className="hero">
          <div className="herocopy">
            <span className="kicker">
              <i />
              Biopharmaceutical intelligence
            </span>
            <h1>
              See beyond
              <br />
              the <em>stock.</em>
            </h1>
            <p>
              Understand the science, clinical pipeline, and market opportunity
              behind biopharmaceutical companies.
            </p>
            <div className="actions">
              <a className="primary" href="/workspace">
                Explore SEEBIO
              </a>
              <a
                className="secondary"
                href={href("companies") + "&id=" + featured.id}
              >
                <Icon name="play" size={15} />
                View Company Research
              </a>
            </div>
          </div>
          <div className="heroart">
            <img src="/brand/cell-field.svg" alt="" className="cells" />
            <MarketPreview
              ticker={featured.ticker}
              name={featured.name}
              products={featured.drugs.length}
              trials={
                snapshot.trials.filter((t) => t.ticker === featured.id).length
              }
              points={snapshot.prices[featured.id] || []}
            />
          </div>
        </div>
      </section>
      <div className="coverage">
        <div className="coverage-inner">
          <span className="eyebrow">Research coverage</span>
          {[
            ["companies", snapshot.companies.length.toLocaleString("en-US"), "Companies"],
            [
              "drugs",
              snapshot.companies
                .reduce((n, c) => n + c.drugs.length, 0)
                .toLocaleString("en-US"),
              "FDA product references",
            ],
            [
              "diseases",
              new Set(
                snapshot.trials.flatMap((t) => t.conditions),
              ).size.toLocaleString("en-US"),
              "Study conditions",
            ],
            ["trials", snapshot.trials.length.toLocaleString("en-US"), "Clinical trials"],
          ].map(([icon, n, label]) => (
            <a href={href(icon)} key={label}>
              <Icon name={icon} />
              <strong>{n}</strong> {label}
            </a>
          ))}
          <small className="public-pill">
            <i className="dot" /> Public sources
          </small>
        </div>
      </div>
      <section className="landsection" id="platform">
        <span className="kicker">
          <i />
          The platform
        </span>
        <h2>One connected research workspace.</h2>
        <div className="features">
          {features.map(([v, n, s]) => (
            <a key={v} href={href(v)}>
              <span className="tile-icon">
                <Icon name={v} size={22} />
              </span>
              <h3>{n}</h3>
              <p>{s}</p>
            </a>
          ))}
        </div>
      </section>
      <section className="workflow">
        <div className="landsection">
          <span className="kicker">
            <i />
            Research workflow
          </span>
          <h2>From clinical evidence to financial analysis.</h2>
          <div className="flow">
            {[
              ["Companies", "companies"],
              ["Drug assets", "drugs"],
              ["Clinical evidence", "trials"],
              ["Patient population", "diseases"],
              ["Opportunity", "opportunity"],
              ["Financials", "companies&id=" + featured.id + "&tab=filings"],
            ].map(([n, v], i) => (
              <a href={href(v)} key={n}>
                <small>0{i + 1}</small>
                <span>{n}</span>
              </a>
            ))}
          </div>
          <p className="muted">
            Each record identifies its source and data status. Forecasts include
            their inputs, formulas, and scenario assumptions.
          </p>
        </div>
      </section>
      <footer>
        <div className="footbrand">
          <img className="logo" src="/brand/logo.svg" alt="SEEBIO" />
          <small className="muted">
            Public Nasdaq, Drugs@FDA &amp; ClinicalTrials.gov data · For research use only
          </small>
        </div>
        <div className="footlinks">
          {[
            "About",
            "Platform",
            "Methodology",
            "Data Sources",
            "Terms of Use",
            "Privacy Policy",
            "Disclaimers",
            "Contact",
          ].map((n, i) => (
            <a
              key={n}
              href={href(
                [
                  "about",
                  "overview",
                  "methodology",
                  "sources",
                  "terms",
                  "privacy",
                  "disclaimers",
                  "contact",
                ][i],
              )}
            >
              {n}
            </a>
          ))}
        </div>
      </footer>
    </main>
  );
}

import Icon from "../components/Icon";
import Preview from "../components/Preview";
const features = [
  [
    "companies",
    "Company intelligence",
    "Explore company fundamentals, product revenue, and the portfolios behind them.",
  ],
  [
    "trials",
    "Drug & pipeline intelligence",
    "Follow each asset from clinical development to its approved indications.",
  ],
  [
    "diseases",
    "Disease & market intelligence",
    "Model patient populations and explore ten-year demand scenarios.",
  ],
  [
    "compare",
    "Competitive landscape",
    "Compare therapies and companies across shared indications.",
  ],
  [
    "catalysts",
    "Catalyst tracking",
    "Follow clinical readouts, regulatory reviews, and upcoming milestones.",
  ],
  [
    "ai",
    "AI research",
    "Explore evidence and trace each research answer back to its inputs.",
  ],
];
const href = (v: string) => "/workspace?view=" + v;
import { Catalog } from "../components/Catalog";
import { researchProvider } from "../lib/provider";
export default async function Home() {
  const snapshot = await researchProvider.getSnapshot();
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
                href={href("companies") + "&id=asterion"}
              >
                <Icon name="play" size={15} />
                View Research Demo
              </a>
            </div>
          </div>
          <div className="heroart">
            <img src="/brand/cell-field.svg" alt="" className="cells" />
            <Catalog snapshot={snapshot}>
              <Preview />
            </Catalog>
          </div>
        </div>
      </section>
      <div className="coverage">
        <div className="coverage-inner">
          <span className="eyebrow">Research coverage</span>
          {[
            ["companies", String(snapshot.companies.length), "Companies"],
            ["drugs", String(snapshot.drugs.length), "Drug assets"],
            ["diseases", String(snapshot.diseases.length), "Indications"],
            ["trials", String(snapshot.trials.length), "Clinical trials"],
          ].map(([icon, n, label]) => (
            <a href={href(icon)} key={label}>
              <Icon name={icon} />
              <strong>{n}</strong> {label}
            </a>
          ))}
          <small>
            <i className="dot" /> Demo dataset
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
              ["Financials", "companies&id=asterion&tab=financials"],
            ].map(([n, v], i) => (
              <a href={href(v)} key={n}>
                {n}
                {i < 5 && <Icon name="chevron" size={14} />}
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
        <img className="logo" src="/brand/logo.svg" alt="SEEBIO" />
        <div>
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

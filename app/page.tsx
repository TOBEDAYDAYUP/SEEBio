import Icon from "../components/Icon";
import { BioParticles } from "../components/BioParticles";
import { MarketPreview } from "../components/MarketPreview";
import {
  SpotIllustration,
  type IllustrationName,
} from "../components/SpotIllustration";
import { ThemeQuickSwitch } from "../components/Theme";

const features: [string, IllustrationName, string, string][] = [
  [
    "overview",
    "pulse-radio",
    "Market & company dashboard",
    "Track interactive stock charts, leaderboards, FDA product portfolios, and all 670 companies in one desk.",
  ],
  [
    "drugs",
    "capsule-lab",
    "Drug & patent intelligence",
    "Inspect approved FDA therapies, active ingredients, and patent-cliff expiration timelines.",
  ],
  [
    "diseases",
    "bio-atlas",
    "Disease & market landscape",
    "Explore registered conditions and model patient demand across therapeutic areas.",
  ],
  [
    "compare",
    "peer-scales",
    "Competitive landscape",
    "Compare biopharma leaders side by side across stock performance, drugs, and clinical overlap.",
  ],
  [
    "catalysts",
    "clinical-cassette",
    "Clinical trial milestones",
    "Track upcoming primary completion dates and full protocol details from ClinicalTrials.gov.",
  ],
  [
    "mcts",
    "treasure-calc",
    "Drug & pipeline valuation",
    "Estimate 10-year drug values, patent-cliff exposure, and 1,000-scenario clinical pipeline outcomes.",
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
        <BioParticles />
        <div className="hero">
          <div className="herocopy">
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
            ["overview", "companies", snapshot.companies.length.toLocaleString("en-US"), "Companies"],
            [
              "drugs",
              "drugs",
              snapshot.companies
                .reduce((n, c) => n + c.drugs.length, 0)
                .toLocaleString("en-US"),
              "FDA product references",
            ],
            [
              "diseases",
              "diseases",
              new Set(
                snapshot.trials.flatMap((t) => t.conditions),
              ).size.toLocaleString("en-US"),
              "Study conditions",
            ],
            ["trials", "trials", snapshot.trials.length.toLocaleString("en-US"), "Clinical trials"],
          ].map(([target, icon, n, label]) => (
            <a href={href(target)} key={label}>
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
        <h2>One connected research workspace.</h2>
        <div className="features">
          {features.map(([v, art, n, s]) => (
            <a key={v} href={href(v)} className="feature-tile">
              <SpotIllustration name={art} className="spot-tile" />
              <h3>{n}</h3>
              <p>{s}</p>
            </a>
          ))}
        </div>
      </section>
      <section className="workflow">
        <div className="landsection">
          <h2>From clinical evidence to financial analysis.</h2>
          <div className="flow">
            {[
              ["Companies", "overview"],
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

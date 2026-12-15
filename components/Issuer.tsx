"use client";

import Link from "next/link";
import { useState } from "react";
import type { PublicCompany } from "../lib/public-types";
import type { ClosePoint, RegistryTrial } from "../lib/coverage-types";
import { PriceChart } from "./PriceChart";
import styles from "./Issuer.module.css";

const tabs = [
  ["overview", "Overview"],
  ["products", "Products"],
  ["pipeline", "Clinical pipeline"],
  ["filings", "Financials & filings"],
  ["markets", "Market opportunity"],
] as const;

type IssuerProps = {
  company: PublicCompany;
  trials: RegistryTrial[];
  prices: ClosePoint[];
  tab: string;
  followed: boolean;
  toggle: () => void;
};

function issuerLink(id: string, tab: string) {
  return "/workspace?" + new URLSearchParams({ view: "companies", id, tab });
}
function sourceName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Primary source";
  }
}
function displayStatus(value: string) {
  if (!value || value === "NA") return "Unspecified";
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/phase\s*(\d)/gi, "Phase $1")
    .replace(/^\w/, (c) => c.toUpperCase());
}
function Source({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  if (!/^https?:\/\//i.test(href)) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function Products({ company }: { company: PublicCompany }) {
  return (
    <section className={"panel " + styles.card}>
      <div className="eyebrow">Drugs@FDA</div>
      <h2>Product references</h2>
      {company.drugs.length ? (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Drug or asset</th>
                <th>Named FDA applicant</th>
              </tr>
            </thead>
            <tbody>
              {company.drugs.map((d) => (
                <tr key={d.name + d.source}>
                  <td>
                    <Source href={d.source}>{d.name}</Source>
                  </td>
                  <td>{d.applicant}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          Product-level references are unavailable in this company snapshot.
        </p>
      )}
      <small>
        Each reference links a product and application to its recorded FDA
        applicant. Current sales, active marketing and regional rights require
        separate evidence.
      </small>
    </section>
  );
}

function Pipeline({ trials }: { trials: RegistryTrial[] }) {
  const [q, setQ] = useState("");
  const [phase, setPhase] = useState("All phases");
  const needle = q.trim().toLowerCase();
  const records = trials.filter(
    (t) =>
      (phase === "All phases" || t.phase === phase) &&
      [t.id, t.title, t.sponsor, t.status, ...t.interventions, ...t.conditions]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
  return (
    <section className={"panel " + styles.card}>
      <div className="eyebrow">ClinicalTrials.gov</div>
      <h2>Registered clinical studies</h2>
      {trials.length > 0 && (
        <div className="toolbar">
          <input
            type="search"
            aria-label="Filter company studies"
            placeholder="Search drug, condition or NCT ID"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            aria-label="Company trial phase"
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
          >
            <option>All phases</option>
            {[...new Set(trials.map((t) => t.phase))].sort().map((p) => (
              <option key={p} value={p}>
                {displayStatus(p)}
              </option>
            ))}
          </select>
          <small>
            {records.length} {records.length === 1 ? "study" : "studies"}
          </small>
        </div>
      )}
      {records.length ? (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Study</th>
                <th>Registered interventions</th>
                <th>Conditions</th>
                <th>Phase / status</th>
                <th>Completion</th>
              </tr>
            </thead>
            <tbody>
              {records.map((t) => (
                <tr key={t.id}>
                  <td>
                    <Source href={t.source}>{t.id}</Source>
                    <div className={styles.studyTitle}>{t.title}</div>
                    <small>
                      {t.sponsor} · Updated {t.date}
                    </small>
                  </td>
                  <td>{t.interventions.join(", ") || "Unspecified"}</td>
                  <td>{t.conditions.join(", ") || "Unspecified"}</td>
                  <td>
                    {displayStatus(t.phase)}
                    <small>{displayStatus(t.status)}</small>
                  </td>
                  <td>
                    {t.completion || "Unscheduled"}
                    {t.certainty && <small>{displayStatus(t.certainty)}</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          {trials.length
            ? "No studies match these filters."
            : "No registry records are linked to this issuer in the current snapshot."}
        </p>
      )}
      <small>
        Each phase belongs to its registered study. Completion dates refer to
        the registry milestone. Results may appear separately.
      </small>
    </section>
  );
}

function Filings({ company }: { company: PublicCompany }) {
  const filings = [...(company.filings ?? [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  return (
    <section className={"panel " + styles.card}>
      <div className="eyebrow">Financial evidence</div>
      <h2>Financial statements & filings</h2>
      {filings.length > 0 ? (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Filing date</th>
                <th>Document</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {filings.map((f) => (
                <tr key={f.source + f.date}>
                  <td>{f.date}</td>
                  <td>
                    <Source href={f.source}>{f.title}</Source>
                  </td>
                  <td>{sourceName(f.source)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Individual filings have yet to be indexed for this issuer.</p>
      )}
      <p>
        Open
        the original filing to review statements, reporting periods and
        currencies.
      </p>
      <Source
        href={
          "https://www.sec.gov/edgar/search/#/q=" +
          encodeURIComponent('"' + company.name + '"')
        }
      >
        Search SEC EDGAR for {company.name}
      </Source>
    </section>
  );
}

function Scenario({
  company,
  trials,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
}) {
  const product = company.drugs[0];
  const first = product
    ? "product:0"
    : trials[0]
      ? "trial:" + trials[0].id
      : "custom";
  const [context, setContext] = useState(first);
  const [asset, setAsset] = useState(
    !product && trials[0]?.interventions.length === 1
      ? trials[0].interventions[0]
      : "",
  );
  const [indication, setIndication] = useState(
    !product && trials[0]?.conditions.length === 1
      ? trials[0].conditions[0]
      : "",
  );
  const [patients, setPatients] = useState("");
  const [price, setPrice] = useState("");
  const [share, setShare] = useState("");
  const study = context.startsWith("trial:")
    ? trials.find((t) => t.id === context.slice(6))
    : undefined;
  const drug = context.startsWith("product:")
    ? company.drugs[Number(context.slice(8))]
    : undefined;
  const reference = study?.source ?? drug?.source;
  const assetName = drug?.name ?? asset.trim();
  const eligible = Number(patients),
    annualPrice = Number(price),
    fraction = Number(share) / 100;
  const computed = eligible * fraction * annualPrice;
  const valid =
    assetName.length > 0 &&
    indication.trim().length > 0 &&
    patients !== "" &&
    price !== "" &&
    share !== "" &&
    Number.isSafeInteger(eligible) &&
    eligible >= 0 &&
    Number.isFinite(annualPrice) &&
    annualPrice >= 0 &&
    Number.isFinite(fraction) &&
    fraction >= 0 &&
    fraction <= 1 &&
    Number.isFinite(computed);
  function switchContext(value: string) {
    const selected = value.startsWith("trial:")
      ? trials.find((t) => t.id === value.slice(6))
      : undefined;
    setContext(value);
    setAsset(
      selected?.interventions.length === 1 ? selected.interventions[0] : "",
    );
    setIndication(
      selected?.conditions.length === 1 ? selected.conditions[0] : "",
    );
    setPatients("");
    setPrice("");
    setShare("");
  }
  return (
    <section className={"panel " + styles.card}>
      <div className="eyebrow">User-defined scenario · USD</div>
      <h2>Market opportunity</h2>
      <p>
        Estimate annual gross opportunity for an asset and indication linked to{" "}
        {company.name}. Supply an eligible patient count for your chosen
        geography and treatment setting.
      </p>
      <div className={styles.form}>
        <label>
          Research context
          <select
            value={context}
            onChange={(e) => switchContext(e.target.value)}
          >
            {company.drugs.length > 0 && (
              <optgroup label="Company products">
                {company.drugs.map((p, i) => (
                  <option value={"product:" + i} key={p.name + p.source}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            {trials.length > 0 && (
              <optgroup label="Registered studies">
                {trials.map((t) => (
                  <option value={"trial:" + t.id} key={t.id}>
                    {t.id} · {t.title}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="custom">Enter a research hypothesis</option>
          </select>
        </label>
        {!drug && (
          <label>
            Asset or intervention
            <input
              value={asset}
              onChange={(e) => setAsset(e.target.value)}
              list="issuer-interventions"
              placeholder="Enter the asset name"
            />
            <datalist id="issuer-interventions">
              {study?.interventions.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
        )}
        <label>
          Indication / patient subgroup
          <input
            value={indication}
            onChange={(e) => setIndication(e.target.value)}
            list="issuer-indications"
            placeholder="Enter the target population"
          />
          <datalist id="issuer-indications">
            {study?.conditions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <label>
          Eligible patients
          <input
            type="number"
            min="0"
            step="1"
            placeholder="Patients"
            value={patients}
            onChange={(e) => setPatients(e.target.value)}
          />
        </label>
        <label>
          Treatment penetration (%)
          <input
            type="number"
            min="0"
            max="100"
            step="any"
            placeholder="0–100"
            value={share}
            onChange={(e) => setShare(e.target.value)}
          />
        </label>
        <label>
          Annual price per treated patient (USD)
          <input
            type="number"
            min="0"
            step="any"
            placeholder="USD per patient-year"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      {reference && (
        <small>
          Research context from{" "}
          <Source href={reference}>{study?.id ?? drug?.name}</Source>.
          Population, penetration and price are user assumptions.
        </small>
      )}
      <div className={styles.result} aria-live="polite">
        <span>Annual gross opportunity</span>
        <strong>
          {valid
            ? Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
                maximumFractionDigits: 0,
              }).format(computed)
            : "—"}
        </strong>
        <small>
          {valid
            ? assetName +
              " · " +
              indication +
              " · " +
              Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(
                eligible * fraction,
              ) +
              " modeled treated patients"
            : "Enter an asset, indication and valid scenario inputs to calculate the result."}
        </small>
      </div>
      <details>
        <summary>Calculation and limitations</summary>
        <p>
          Eligible patients × treatment penetration × annual price per patient.
          This one-year scenario excludes rebates, treatment discontinuation,
          geographic rights and timing. A registry entry alone does not
          establish an approved indication or commercial ownership.
        </p>
      </details>
    </section>
  );
}

export function Issuer({
  company,
  trials,
  prices,
  tab,
  followed,
  toggle,
}: IssuerProps) {
  const key = tab.trim().toLowerCase();
  const aliases: Record<string, string> = {
    financials: "filings",
    opportunity: "markets",
    "market-opportunity": "markets",
    clinical: "pipeline",
    trials: "pipeline",
  };
  const selected =
    tabs.find(([id]) => id === (aliases[key] ?? key))?.[0] ?? "overview";
  const scoped = trials.filter(
    (t) =>
      t.ticker.toLowerCase() === company.ticker.toLowerCase() ||
      t.ticker === company.id,
  );
  const updated = [...scoped].sort((a, b) => b.date.localeCompare(a.date))[0];
  return (
    <article className={styles.issuer}>
      <Link className={styles.back} href="/workspace?view=companies">
        ‹ Companies
      </Link>
      <header className={styles.header}>
        <div>
          <div className="eyebrow">
            {company.exchange} · {company.ticker}
          </div>
          <h1>{company.name}</h1>
          <Source href={company.source}>
            Issuer source · {sourceName(company.source)}
          </Source>
        </div>
        <button aria-pressed={followed} onClick={toggle}>
          {followed ? "✓ Following" : "+ Follow company"}
        </button>
      </header>
      <nav className={styles.tabs} aria-label="Company research sections">
        {tabs.map(([id, label]) => (
          <Link
            key={id}
            scroll={false}
            href={issuerLink(company.id, id)}
            aria-current={selected === id ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {selected === "overview" && (
        <div className={styles.stack}>
          {company.profile && <section className={"panel " + styles.card}>
            <div className="eyebrow">{[company.profile.industry, company.profile.region].filter(Boolean).join(" · ")}</div>
            <h2>Company profile</h2>
            <p>{company.profile.description}</p><Source href={company.profile.source}>Nasdaq company profile</Source>
          </section>}
          <div className={styles.metrics}>
            {[
              ["products", "Referenced products", company.drugs.length],
              ["pipeline", "Linked clinical studies", scoped.length],
              ["filings", "Indexed filings", company.filings?.length ?? 0],
            ].map(([id, label, value]) => (
              <Link
                key={id}
                className="panel"
                href={issuerLink(company.id, String(id))}
              >
                <span>{label}</span>
                <strong>{value}</strong>
              </Link>
            ))}
          </div>
          <PriceChart points={prices} ticker={company.ticker} />
          {company.filings[0] && <section className={"panel " + styles.card}>
            <div className="eyebrow">Latest indexed disclosure · {company.filings[0].date}</div>
            <h2><Source href={company.filings[0].source}>{company.filings[0].title}</Source></h2>
          </section>}
          {updated && (
            <section className={"panel " + styles.card}>
              <div className="eyebrow">
                Latest registry update · {updated.date}
              </div>
              <h2>{updated.title}</h2>
              <p>{updated.conditions.join(" · ")}</p>
              <Source href={updated.source}>
                {updated.id} · {displayStatus(updated.phase)} ·{" "}
                {displayStatus(updated.status)}
              </Source>
            </section>
          )}
        </div>
      )}
      {selected === "products" && <Products company={company} />}
      {selected === "pipeline" && <Pipeline key={company.id} trials={scoped} />}
      {selected === "filings" && <Filings company={company} />}
      {selected === "markets" && (
        <Scenario key={company.id} company={company} trials={scoped} />
      )}
    </article>
  );
}
export default Issuer;

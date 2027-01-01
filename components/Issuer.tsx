"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicCompany } from "../lib/public-types";
import type { ClosePoint, RegistryTrial } from "../lib/coverage-types";
import {
  formatQualityUsd,
  matchesHorizon,
  modelCompanyProducts,
  type HorizonFilter,
  type ModeledProduct,
} from "../lib/valuation";
import {
  countActiveTrials,
  extractConciseLead,
  extractFocusAreas,
  formatSectorLabel,
  formatShortDatePreservePrecision,
  selectCompanyMilestones,
} from "../lib/company-overview";
import {
  formatLiveQuoteStamp,
  shouldUseLiveQuote,
} from "../lib/live-quotes";
import { CompanyMark } from "./CompanyMark";
import Icon from "./Icon";
import { useLiveQuote } from "./IexQuote";
import { PriceChart, move, percent, price } from "./PriceChart";
import dynamic from "next/dynamic";
import { ProductModal } from "./ProductModal";
const ProductRevenuePanel = dynamic(
  () => import("./ProductRevenuePanel").then((m) => m.ProductRevenuePanel),
  { ssr: false, loading: () => <p className="muted" role="status">Loading product revenue intelligence…</p> },
);
import { SpotIllustration } from "./SpotIllustration";
import { StudyModal } from "./StudyModal";
import { TrialHistoryPanel } from "./TrialHistoryPanel";
import { CompanyValuationDesk } from "./ValuationModel";
import styles from "./Issuer.module.css";

const tabs = [
  ["overview", "Overview"],
  ["products", "Products"],
  ["pipeline", "Pipeline"],
  ["filings", "Filings"],
  ["markets", "Valuation & Forecast"],
] as const;

type IssuerProps = {
  company: PublicCompany;
  trials: RegistryTrial[];
  prices: ClosePoint[];
  asOf?: string;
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
function compactUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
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

const PRODUCT_HORIZONS: [HorizonFilter, string][] = [
  ["all", "All"],
  ["exp1", "Expiring ≤ 1Y"],
  ["exp5", "Expiring ≤ 5Y"],
  ["exp10", "Expiring ≤ 10Y"],
  ["protected", "Active Protection"],
  ["active", "Active Rx"],
];

function Products({
  company,
  trials,
  asOf,
  onModelProduct,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  onModelProduct: (drugName: string) => void;
}) {
  const qs = useSearchParams();
  const initialDrug = qs?.get("drug") || "";
  const [q, setQ] = useState(initialDrug);
  useEffect(() => {
    if (initialDrug) setQ(initialDrug);
  }, [initialDrug]);
  const [horizon, setHorizon] = useState<HorizonFilter>("all");
  const [sort, setSort] = useState("approved_desc");
  const [page, setPage] = useState(0);
  const [activeProduct, setActiveProduct] = useState<ModeledProduct | null>(
    null,
  );

  const modeled = useMemo(
    () => modelCompanyProducts(company, asOf),
    [company, asOf],
  );

  const horizonCounts = useMemo(() => {
    const m: Record<HorizonFilter, number> = {
      all: modeled.length,
      exp1: 0,
      exp5: 0,
      exp10: 0,
      protected: 0,
      active: 0,
    };
    for (const item of modeled) {
      if (matchesHorizon(item.drug, "exp1", asOf)) m.exp1++;
      if (matchesHorizon(item.drug, "exp5", asOf)) m.exp5++;
      if (matchesHorizon(item.drug, "exp10", asOf)) m.exp10++;
      if (matchesHorizon(item.drug, "protected", asOf)) m.protected++;
      if (matchesHorizon(item.drug, "active", asOf)) m.active++;
    }
    return m;
  }, [modeled, asOf]);

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = modeled.filter(
      (item) =>
        matchesHorizon(item.drug, horizon, asOf) &&
        `${item.drug.name} ${item.drug.applicant} ${item.drug.ingredient || ""} ${item.drug.form || ""}`
          .toLowerCase()
          .includes(needle),
    );
    return list.sort((a, b) => {
      if (sort === "approved_desc") {
        return (
          (b.drug.approvalDate || "").localeCompare(
            a.drug.approvalDate || "",
          ) || a.drug.name.localeCompare(b.drug.name)
        );
      }
      if (sort === "approved_asc") {
        return (
          (a.drug.approvalDate || "9999").localeCompare(
            b.drug.approvalDate || "9999",
          ) || a.drug.name.localeCompare(b.drug.name)
        );
      }
      if (sort === "expiry_asc") {
        return (
          (a.drug.protectionExpiry || "9999-12-31").localeCompare(
            b.drug.protectionExpiry || "9999-12-31",
          ) || a.drug.name.localeCompare(b.drug.name)
        );
      }
      if (sort === "expiry_desc") {
        return (
          (b.drug.protectionExpiry || "").localeCompare(
            a.drug.protectionExpiry || "",
          ) || a.drug.name.localeCompare(b.drug.name)
        );
      }
      if (sort === "sales_desc") {
        return (
          b.estSalesUsd - a.estSalesUsd ||
          a.drug.name.localeCompare(b.drug.name)
        );
      }
      if (sort === "margin_desc") {
        return (
          b.estMarginPct - a.estMarginPct ||
          b.estSalesUsd - a.estSalesUsd ||
          a.drug.name.localeCompare(b.drug.name)
        );
      }
      if (sort === "dcf_desc") {
        return (
          b.estDcfUsd - a.estDcfUsd || a.drug.name.localeCompare(b.drug.name)
        );
      }
      return a.drug.name.localeCompare(b.drug.name);
    });
  }, [modeled, horizon, asOf, needle, sort]);

  const size = 25;
  const last = Math.max(0, Math.ceil(filtered.length / size) - 1);
  const p = Math.min(page, last);
  const shown = filtered.slice(p * size, (p + 1) * size);

  return (
    <section className={"panel " + styles.card}>
      <h2>Approved Drugs &amp; Patent Protection</h2>
      <div style={{ marginBottom: 14 }}>
        <ProductRevenuePanel ticker={company.ticker} compact />
      </div>
      {company.drugs.length > 0 && (
        <>
          <div className="toolbar">
            <input
              type="search"
              style={{ minWidth: "220px", flex: "1 1 240px", maxWidth: "360px" }}
              aria-label="Filter company products"
              placeholder="Filter by product, ingredient, or applicant"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
            <select
              aria-label="Sort products"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(0);
              }}
            >
              <option value="approved_desc">Approval: Newest → Oldest</option>
              <option value="approved_asc">Approval: Oldest → Newest</option>
              <option value="expiry_asc">Patent Expiry: Soonest → Latest</option>
              <option value="expiry_desc">Patent Expiry: Latest → Soonest</option>
              <option value="sales_desc">Est. Sales: High → Low</option>
              <option value="margin_desc">Est. Margin: High → Low</option>
              <option value="dcf_desc">Est. 10Y Value: High → Low</option>
              <option value="name">Name: A → Z</option>
            </select>
            <small>
              <strong>{filtered.length.toLocaleString("en-US")}</strong> of{" "}
              {company.drugs.length.toLocaleString("en-US")} products
            </small>
          </div>
          <div className="chips" style={{ marginBottom: "14px" }}>
            {PRODUCT_HORIZONS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="chipbtn"
                aria-pressed={horizon === key}
                onClick={() => {
                  setHorizon(key);
                  setPage(0);
                }}
              >
                {label} ({horizonCounts[key].toLocaleString("en-US")})
              </button>
            ))}
          </div>
        </>
      )}
      {shown.length ? (
        <>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Product &amp; Ingredient</th>
                  <th>Approved</th>
                  <th>Patent / Exclusivity</th>
                  <th className="num">Est. Sales</th>
                  <th className="num">Est. Margin</th>
                  <th className="num">Est. 10Y Value</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => {
                  const d = item.drug;
                  const rem = item.remainingProtectionYears;
                  return (
                    <tr
                      key={item.key}
                      className="clickable-row"
                      onClick={() => setActiveProduct(item)}
                    >
                      <td className="col-asset">
                        <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="text-link-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveProduct(item);
                            }}
                          >
                            <strong>{d.name}</strong>
                          </button>
                          {(d.regulatoryPathway || d.applType) && (
                            <span className="badge badge-neutral">
                              {d.regulatoryPathway || d.applType}
                            </span>
                          )}
                          {d.referenceProduct && (
                            <span className="badge badge-accent">
                              Ref: {d.referenceProduct}
                            </span>
                          )}
                          {d.status && (
                            <span
                              className={
                                d.status === "Discontinued"
                                  ? "badge badge-neutral"
                                  : "badge badge-up"
                              }
                            >
                              {d.status}
                            </span>
                          )}
                        </div>
                        <small className="subline">
                          {d.ingredient ? `${d.ingredient} · ` : ""}
                          <span onClick={(e) => e.stopPropagation()}>
                            <Source href={d.source}>FDA #{d.application} ↗</Source>
                          </span>
                        </small>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {d.approvalDate || "—"}
                      </td>
                      <td>
                        {d.protectionExpiry ? (
                          <div>
                            <span
                              className={
                                rem !== null && rem >= 0 && rem <= 5
                                  ? "badge badge-down"
                                  : rem !== null && rem > 5
                                    ? "badge badge-accent"
                                    : "badge badge-neutral"
                              }
                            >
                              {d.protectionExpiry}
                            </span>
                            <small className="subline">
                              {rem !== null
                                ? rem >= 0
                                  ? `${rem.toFixed(1)}y left`
                                  : "Expired"
                                : ""}{" "}
                              {d.protectionKind ? `· ${d.protectionKind}` : ""}
                            </small>
                            {d.orphanExclusivityExpiry && (
                              <small className="subline" style={{ color: "var(--accent-ink)" }}>
                                Orphan: {d.orphanExclusivityExpiry}
                              </small>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="badge badge-neutral">Unverified</span>
                            {d.protectionKind && (
                              <small className="subline">{d.protectionKind}</small>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="num">
                        {item.qualityGrade !== "E" && item.estSalesUsd > 0 ? (
                          <div>
                            <strong>
                              {formatQualityUsd(
                                item.estSalesUsd,
                                item.qualityGrade,
                                item.salesRangeLowUsd,
                                item.salesRangeHighUsd,
                              )}
                            </strong>
                            <small className="subline">{item.qualityLabel}</small>
                          </div>
                        ) : (
                          <div>
                            <span className="muted">N/A</span>
                            <small className="subline">Grade E</small>
                          </div>
                        )}
                      </td>
                      <td className="num">
                        {item.qualityGrade !== "E" && item.estSalesUsd > 0
                          ? `${item.estMarginPct.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="num">
                        <div style={{ display: "inline-grid", gap: "4px", justifyItems: "end" }}>
                          <strong>
                            {formatQualityUsd(
                              item.estDcfUsd,
                              item.qualityGrade,
                              item.dcfRangeLowUsd,
                              item.dcfRangeHighUsd,
                            )}
                          </strong>
                          <button
                            type="button"
                            className="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              onModelProduct(d.name);
                            }}
                          >
                            Forecast →
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {last > 0 && (
            <div className="toolbar">
              <button disabled={!p} onClick={() => setPage(p - 1)}>
                Previous
              </button>
              <small>
                Page {p + 1} of {last + 1}
              </small>
              <button disabled={p >= last} onClick={() => setPage(p + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      ) : (
        <p>
          {company.drugs.length
            ? "No product references match these filters."
            : "Product-level references are unavailable in this company snapshot."}
        </p>
      )}
      <small>
        Click any drug row to inspect patent protection, active ingredient, and related clinical trials. Approval dates come from Drugs@FDA; patent expiries from the FDA Orange Book (plus 12-year biologic exclusivity).
      </small>
      {activeProduct && (
        <ProductModal
          company={company}
          drug={activeProduct.drug}
          modeled={activeProduct}
          trials={trials}
          asOf={asOf}
          onClose={() => setActiveProduct(null)}
          onCustomizeForecast={(name) => onModelProduct(name)}
        />
      )}
    </section>
  );
}

function Pipeline({ trials }: { trials: RegistryTrial[] }) {
  const qs = useSearchParams();
  const initialTrial = (qs?.get("trial") || "").trim();
  const [q, setQ] = useState(initialTrial);
  const [phase, setPhase] = useState("All phases");
  const [activeStudy, setActiveStudy] = useState<RegistryTrial | null>(null);
  const autoOpenedRef = useRef<string>("");

  useEffect(() => {
    if (!initialTrial) return;
    setQ(initialTrial);
    if (autoOpenedRef.current !== initialTrial) {
      const exact = trials.find(
        (t) => t.id.toLowerCase() === initialTrial.toLowerCase(),
      );
      if (exact) {
        autoOpenedRef.current = initialTrial;
        setActiveStudy(exact);
      }
    }
  }, [initialTrial, trials]);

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
      <h2>Registered clinical studies</h2>
      {trials.length > 0 && (
        <div className="toolbar">
          <input
            type="search"
            style={{ minWidth: "220px", flex: "1 1 240px", maxWidth: "360px" }}
            aria-label="Filter company studies"
            placeholder="Search drug, condition, or NCT ID"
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
                <th>Interventions</th>
                <th>Conditions</th>
                <th>Stage</th>
                <th>Completion</th>
              </tr>
            </thead>
            <tbody>
              {records.map((t) => (
                <tr key={t.id}>
                  <td className="col-asset">
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => setActiveStudy(t)}
                    >
                      {t.id} · {t.title}
                    </button>
                    <small>
                      {t.sponsor} · Updated {t.date} ·{" "}
                      <button
                        type="button"
                        className="text-link-btn"
                        style={{ fontSize: "inherit" }}
                        onClick={() => setActiveStudy(t)}
                      >
                        Protocol details →
                      </button>
                    </small>
                    <TrialHistoryPanel nctId={t.id} />
                  </td>
                  <td>{t.interventions.join(", ") || "Unspecified"}</td>
                  <td>{t.conditions.join(", ") || "Unspecified"}</td>
                  <td>
                    <span className="badge badge-accent">
                      {displayStatus(t.phase)}
                    </span>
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
        Click any study to inspect its ClinicalTrials.gov protocol summary, arms, primary endpoints, and eligibility criteria.
      </small>
      {activeStudy && (
        <StudyModal trial={activeStudy} onClose={() => setActiveStudy(null)} />
      )}
    </section>
  );
}

function filingForm(title: string) {
  const m = title.match(/\b(10-K|10-Q|8-K|20-F|6-K|DEF\s*14A|S-1|S-3|424B\d*)\b/i);
  return m ? m[1].toUpperCase() : "Filing";
}

function Filings({ company }: { company: PublicCompany }) {
  const filings = [...(company.filings ?? [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const f = company.financials;
  return (
    <section className={"panel " + styles.card}>
      <div className="editorial-inline">
        <div>
          <h2>Financial statements &amp; SEC filings</h2>
          <p className="muted" style={{ fontSize: "13px", marginBottom: 0 }}>
            Official SEC EDGAR financial summaries and indexed company disclosures.
          </p>
        </div>
        <SpotIllustration name="filings" className="spot-mini" />
      </div>
      {f && (
        <div className="kpigrid" style={{ marginBottom: "18px" }}>
          <div className="kpicard">
            <span>Revenue ({f.period})</span>
            <strong>{compactUsd(f.revenueUsd)}</strong>
            <small>
              <Source href={f.source}>SEC XBRL ↗</Source>
            </small>
          </div>
          <div className="kpicard">
            <span>Operating income</span>
            <strong>{compactUsd(f.operatingIncomeUsd)}</strong>
            <small>
              {f.revenueUsd && f.operatingIncomeUsd != null
                ? `${((f.operatingIncomeUsd / f.revenueUsd) * 100).toFixed(1)}% op margin`
                : f.period}
            </small>
          </div>
          <div className="kpicard">
            <span>R&amp;D expense</span>
            <strong>{compactUsd(f.rdUsd)}</strong>
            <small>
              {f.revenueUsd && f.rdUsd != null
                ? `${((f.rdUsd / f.revenueUsd) * 100).toFixed(1)}% of sales`
                : f.period}
            </small>
          </div>
          <div className="kpicard">
            <span>Cash &amp; equivalents</span>
            <strong>{compactUsd(f.cashUsd)}</strong>
            <small>{f.cashDate || f.period}</small>
          </div>
        </div>
      )}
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
              {filings.map((item) => (
                <tr key={item.source + item.date}>
                  <td style={{ whiteSpace: "nowrap" }}>{item.date}</td>
                  <td>
                    <span
                      className="badge badge-neutral"
                      style={{ marginRight: "8px" }}
                    >
                      {filingForm(item.title)}
                    </span>
                    <Source href={item.source}>{item.title}</Source>
                  </td>
                  <td>{sourceName(item.source)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Individual filings have yet to be indexed for this issuer.</p>
      )}
      <p>
        Open the original filing to review complete footnotes, segment revenue, and accounting policies.
      </p>
      <Source
        href={
          "https://www.sec.gov/edgar/search/#/q=" +
          encodeURIComponent('"' + company.name + '"')
        }
      >
        Search SEC EDGAR for {company.name} ↗
      </Source>
    </section>
  );
}

export function Issuer({
  company,
  trials,
  prices,
  asOf = new Date().toISOString().slice(0, 10),
  tab,
  followed,
  toggle,
}: IssuerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryAsset = searchParams?.get("asset") || "";
  const [focusAsset, setFocusAsset] = useState(queryAsset);
  const [activeTabOverride, setActiveTabOverride] = useState<string | null>(
    null,
  );
  const [aboutExpanded, setAboutExpanded] = useState(false);
  useEffect(() => {
    if (queryAsset) setFocusAsset(queryAsset);
  }, [queryAsset]);
  useEffect(() => {
    setActiveTabOverride(null);
  }, [tab]);
  useEffect(() => {
    setAboutExpanded(false);
  }, [company.id]);
  const key = (activeTabOverride ?? tab).trim().toLowerCase();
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
  const activeTrialCount = useMemo(() => countActiveTrials(scoped), [scoped]);
  const focusAreas = useMemo(() => extractFocusAreas(scoped, 4), [scoped]);
  const milestones = useMemo(
    () => selectCompanyMilestones(company.id, scoped, asOf, 4),
    [company.id, scoped, asOf],
  );
  const recentFilings = useMemo(
    () =>
      [...(company.filings ?? [])]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 4),
    [company.filings],
  );
  const keyProducts = useMemo(() => {
    const seen = new Set<string>();
    const out: typeof company.drugs = [];
    const sorted = [...company.drugs].sort((a, b) =>
      (b.approvalDate || "").localeCompare(a.approvalDate || ""),
    );
    for (const d of sorted) {
      const k = d.name.trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(d);
      if (out.length >= 4) break;
    }
    return out;
  }, [company.drugs]);
  const sectorLabel = formatSectorLabel(company.profile?.industry);
  const aboutSummary = useMemo(
    () => extractConciseLead(company.profile?.description, 155),
    [company.profile?.description],
  );
  const refYear = Number((asOf || "2026").slice(0, 4)) || 2026;
  const fin = company.financials;
  const latestClose = prices.at(-1);
  const dailyMove = move(prices);
  const { quote: liveQuote } = useLiveQuote(company.ticker);
  const useLive = shouldUseLiveQuote(liveQuote, latestClose?.date ?? null);
  const liveStamp = useLive ? formatLiveQuoteStamp(liveQuote) : null;
  const shownPrice = useLive
    ? price(liveQuote.price, "USD")
    : latestClose
      ? price(latestClose.close, latestClose.currency)
      : null;
  const shownMove = useLive ? liveQuote.changePct : dailyMove;
  const tabCounts: Record<string, number | undefined> = {
    products: company.drugs.length,
    pipeline: scoped.length,
    filings: company.filings?.length ?? 0,
  };
  return (
    <article className={styles.issuer}>
      <header className={styles.header}>
        <div className={styles.headerIdentity}>
          <CompanyMark ticker={company.ticker} size={42} />
          <div className={styles.headerCopy}>
            <div className={styles.headerMeta}>
              <span className={styles.metaTicker}>{company.ticker}</span>
              {company.exchange && (
                <>
                  <span className={styles.metaDot} aria-hidden="true">·</span>
                  <span>{company.exchange}</span>
                </>
              )}
              {company.profile?.region && (
                <>
                  <span className={styles.metaDot} aria-hidden="true">·</span>
                  <span>{company.profile.region}</span>
                </>
              )}
              <span className={styles.metaDot} aria-hidden="true">·</span>
              <Source href={company.source}>
                {sourceName(company.source)} ↗
              </Source>
            </div>
            <h1>{company.name}</h1>
          </div>
        </div>
        <div className={styles.headerRight}>
          {selected !== "overview" && shownPrice && (
            <div className={styles.priceQuote}>
              <strong>{shownPrice}</strong>
              <small>
                <span
                  className={
                    shownMove == null
                      ? "badge badge-neutral"
                      : shownMove >= 0
                        ? "badge badge-up"
                        : "badge badge-down"
                  }
                >
                  {percent(shownMove)}
                </span>{" "}
                <span className="muted ws-live-inline">
                  {liveStamp ? (
                    <>
                      {liveStamp.isLive && (
                        <span className="ws-live-dot" aria-hidden="true" />
                      )}
                      {liveStamp.label}
                    </>
                  ) : (
                    latestClose?.date
                  )}
                </span>
              </small>
            </div>
          )}
          <button
            className={followed ? "secondary small" : "primary small"}
            aria-pressed={followed}
            onClick={toggle}
          >
            {followed ? "✓ Following" : "+ Follow"}
          </button>
        </div>
      </header>
      <nav className={styles.tabs} aria-label="Company research sections">
        {tabs.map(([id, label]) => (
          <Link
            key={id}
            scroll={false}
            href={issuerLink(company.id, id)}
            aria-current={selected === id ? "page" : undefined}
            onClick={() => setActiveTabOverride(id)}
          >
            <span>{label}</span>
            {tabCounts[id] !== undefined && <b>{tabCounts[id]}</b>}
          </Link>
        ))}
      </nav>
      {selected === "overview" && (
        <div className={styles.overviewFlow}>
          <PriceChart points={prices} ticker={company.ticker} />

          {/* Open hairline key snapshot (replaces 3 giant empty counting boxes) */}
          <div className={styles.keyStrip} aria-label="Key financial and portfolio snapshot">
            <div className={styles.keyCell}>
              <span>Revenue</span>
              <strong>{compactUsd(fin?.revenueUsd)}</strong>
              <small>{fin?.period || "SEC"}</small>
            </div>
            <div className={styles.keyCell}>
              <span>Cash</span>
              <strong>{compactUsd(fin?.cashAvailableUsd ?? fin?.cashUsd)}</strong>
              <small>{fin?.cashDate || fin?.period || "SEC"}</small>
            </div>
            <div className={styles.keyCell}>
              <span>R&amp;D spend</span>
              <strong>{compactUsd(fin?.rdUsd)}</strong>
              <small>
                {fin?.revenueUsd && fin?.rdUsd != null && fin.revenueUsd > 0
                  ? `${((fin.rdUsd / fin.revenueUsd) * 100).toFixed(0)}% of sales`
                  : fin?.period || "SEC"}
              </small>
            </div>
            <Link
              className={styles.keyCellLink}
              href={issuerLink(company.id, "products")}
              onClick={() => setActiveTabOverride("products")}
            >
              <span>FDA products</span>
              <strong>{company.drugs.length}</strong>
              <small>View list →</small>
            </Link>
            <Link
              className={styles.keyCellLink}
              href={issuerLink(company.id, "pipeline")}
              onClick={() => setActiveTabOverride("pipeline")}
            >
              <span>Active trials</span>
              <strong>{activeTrialCount}</strong>
              <small>{scoped.length} total →</small>
            </Link>
          </div>

          {/* Concise At-a-Glance About (open editorial, no wall of text) */}
          {(sectorLabel || focusAreas.length > 0 || keyProducts.length > 0 || aboutSummary.lead) && (
            <section className={styles.openSection} aria-labelledby="co-about-heading">
              <div className={styles.sectionHead}>
                <h2 id="co-about-heading" className={styles.sectionHeading}>
                  About
                </h2>
                {company.profile?.source && (
                  <span className={styles.sectionLink}>
                    <Source href={company.profile.source}>
                      Nasdaq profile ↗
                    </Source>
                  </span>
                )}
              </div>

              {(sectorLabel || focusAreas.length > 0 || keyProducts.length > 0) && (
                <div className={styles.factGrid}>
                  {sectorLabel && (
                    <div className={styles.factRow}>
                      <span className={styles.factLabel}>Sector</span>
                      <span className={styles.factValue}>{sectorLabel}</span>
                    </div>
                  )}
                  {focusAreas.length > 0 && (
                    <div className={styles.factRow}>
                      <span className={styles.factLabel}>Focus areas</span>
                      <div className={styles.tagList}>
                        {focusAreas.map((area) => (
                          <span key={area} className={styles.quietTag}>
                            {area}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {keyProducts.length > 0 && (
                    <div className={styles.factRow}>
                      <span className={styles.factLabel}>Recent products</span>
                      <div className={styles.tagList}>
                        {keyProducts.map((d) => (
                          <Link
                            key={d.application + d.name}
                            href={
                              "/workspace?" +
                              new URLSearchParams({
                                view: "companies",
                                id: company.id,
                                tab: "products",
                                drug: d.name,
                              }).toString()
                            }
                            onClick={() => setActiveTabOverride("products")}
                            className={styles.productChip}
                          >
                            {d.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {aboutSummary.lead && (
                <div className={styles.aboutCopyWrap}>
                  <p className={styles.aboutLead}>
                    {aboutExpanded && company.profile?.description
                      ? company.profile.description.trim().replace(/\s+/g, " ")
                      : aboutSummary.lead}
                  </p>
                  {aboutSummary.hasMore && (
                    <button
                      type="button"
                      className={styles.expandBtn}
                      aria-expanded={aboutExpanded}
                      onClick={() => setAboutExpanded((v) => !v)}
                    >
                      {aboutExpanded ? "Show less" : "Read more"}
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Clinical pipeline (open hairline list matching Home Upcoming catalysts) */}
          {milestones.length > 0 && (
            <section className={styles.openSection} aria-labelledby="co-pipeline-heading">
              <div className={styles.sectionHead}>
                <h2 id="co-pipeline-heading" className={styles.sectionHeading}>
                  Clinical pipeline
                </h2>
                <Link
                  className={styles.sectionLink}
                  href={issuerLink(company.id, "pipeline")}
                  onClick={() => setActiveTabOverride("pipeline")}
                >
                  <span>View all {scoped.length}</span>
                  <Icon name="arrowUpRight" size={14} />
                </Link>
              </div>
              <div className={styles.openList} role="list">
                {milestones.map((m) => (
                  <Link
                    key={m.id}
                    role="listitem"
                    href={m.href}
                    className={styles.openRow}
                    onClick={() => setActiveTabOverride("pipeline")}
                  >
                    <span className={styles.rowDate}>{m.dateLabel}</span>
                    <span className={styles.rowCopy}>
                      <span className={styles.rowTitle}>{m.title}</span>
                      <small className={styles.rowMeta}>
                        {m.phaseLabel}
                        {m.primaryAsset ? ` · ${m.primaryAsset}` : ""}
                        {m.condition ? ` · ${m.condition}` : ""}
                      </small>
                    </span>
                    <span className={styles.rowCode}>{m.id}</span>
                    <span className={styles.rowArrow} aria-hidden="true">
                      <Icon name="chevron" size={15} />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Recent SEC filings (open hairline list replacing empty Form 6-K box) */}
          {recentFilings.length > 0 && (
            <section className={styles.openSection} aria-labelledby="co-filings-heading">
              <div className={styles.sectionHead}>
                <h2 id="co-filings-heading" className={styles.sectionHeading}>
                  Recent filings
                </h2>
                <Link
                  className={styles.sectionLink}
                  href={issuerLink(company.id, "filings")}
                  onClick={() => setActiveTabOverride("filings")}
                >
                  <span>View all {company.filings.length}</span>
                  <Icon name="arrowUpRight" size={14} />
                </Link>
              </div>
              <div className={styles.openList} role="list">
                {recentFilings.map((item) => (
                  <a
                    key={item.source + item.date}
                    role="listitem"
                    href={item.source}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.openRow}
                  >
                    <span className={styles.rowDate}>
                      {formatShortDatePreservePrecision(item.date, refYear)}
                    </span>
                    <span className={styles.rowCopy}>
                      <span className={styles.rowTitle}>{item.title}</span>
                      <small className={styles.rowMeta}>
                        {filingForm(item.title)}
                      </small>
                    </span>
                    <span className={styles.rowCode}>{sourceName(item.source)}</span>
                    <span className={styles.rowArrow} aria-hidden="true">
                      <Icon name="arrowUpRight" size={14} />
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
      {selected === "products" && (
        <Products
          company={company}
          trials={scoped}
          asOf={asOf}
          onModelProduct={(name) => {
            setFocusAsset(name);
            setActiveTabOverride("markets");
            router.replace(issuerLink(company.id, "markets"), { scroll: false });
          }}
        />
      )}
      {selected === "pipeline" && <Pipeline key={company.id} trials={scoped} />}
      {selected === "filings" && <Filings company={company} />}
      {selected === "markets" && (
        <CompanyValuationDesk
          key={company.id}
          company={company}
          trials={scoped}
          asOf={asOf}
          initialAsset={focusAsset}
          marketPrice={prices.at(-1)?.close ?? null}
          marketPriceDate={prices.at(-1)?.date ?? null}
        />
      )}
    </article>
  );
}
export default Issuer;

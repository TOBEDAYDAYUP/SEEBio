"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Coverage, RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany, PublicDrug } from "../lib/public-types";
import {
  buildCatalystTimeline,
  CATALYST_KIND_META,
  sliceGroupItems,
  type CatalystDateKind,
} from "../lib/catalysts";
import {
  buildVersionedExportEnvelope,
  serializeCsv,
} from "../lib/export-api";
import { computeCashRunway } from "../lib/biotech-finance";
import { assessCashFreshness } from "../lib/valuation";
import {
  matchesHorizon,
  remainingYears,
  type HorizonFilter,
} from "../lib/valuation";
import { ProductModal } from "./ProductModal";
import { Table } from "./Records";
import { SpotIllustration, type IllustrationName } from "./SpotIllustration";
import { StudyModal } from "./StudyModal";
import { stockLink } from "./StockDesk";

function statusClass(status: string) {
  if (/RECRUITING|ACTIVE/i.test(status) && !/NOT_RECRUITING/i.test(status))
    return "badge badge-up";
  return "badge badge-neutral";
}
function formatLabel(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

const HORIZONS: [HorizonFilter, string][] = [
  ["all", "All"],
  ["exp1", "Expiring ≤ 1Y"],
  ["exp5", "Expiring ≤ 5Y"],
  ["exp10", "Expiring ≤ 10Y"],
  ["protected", "Active Protection"],
  ["active", "Active Rx"],
];

export function PublicRecords({
  data,
  view,
}: {
  data: Coverage;
  view: string;
}) {
  const router = useRouter();
  const qs = useSearchParams();
  const initialQuery = qs?.get("q") || "";
  const [q, set] = useState(initialQuery),
    [horizon, setHorizon] = useState<HorizonFilter>("all"),
    [catFilter, setCatFilter] = useState<CatalystDateKind | "all">("all"),
    [phaseFilter, setPhaseFilter] = useState("all"),
    [timeframeFilter, setTimeframeFilter] = useState("all"),
    [runwayFilter, setRunwayFilter] = useState("all"),
    [hideInferred, setHideInferred] = useState(false),
    [groupByTicker, setGroupByTicker] = useState(false),
    [expandedLimits, setExpandedLimits] = useState<Record<string, number>>({}),
    [sort, setSort] = useState("approved_desc"),
    [page, setPage] = useState(0),
    [selectedTrial, setSelectedTrial] = useState<RegistryTrial | null>(null),
    [selectedDrug, setSelectedDrug] = useState<{
      company: PublicCompany;
      drug: PublicDrug;
    } | null>(null);
  useEffect(() => {
    if (initialQuery) {
      set(initialQuery);
      setPage(0);
    }
  }, [initialQuery]);
  const catalysts = useMemo(
    () => (view === "catalysts" ? buildCatalystTimeline(data) : []),
    [data, view],
  );
  const catCounts = useMemo(() => {
    const counts: Record<CatalystDateKind | "all", number> = {
      all: catalysts.length,
      primary_completion: 0,
      expected_readout: 0,
      company_guided: 0,
      regulatory_decision: 0,
      actual_results: 0,
      suspended: 0,
    };
    for (const c of catalysts) counts[c.kind]++;
    return counts;
  }, [catalysts]);
  const text = q.trim().toLowerCase();
  const companyLink = (id: string, tab: string) => {
    const c = data.companies.find((x) => x.id === id);
    if (!c) return <span className="ticker-tag">{id.toUpperCase()}</span>;
    return (
      <a className="ticker-tag" href={stockLink(c, tab)}>
        {c.ticker}
      </a>
    );
  };
  const matches = (...s: (string | null | undefined)[]) =>
    s.filter(Boolean).join(" ").toLowerCase().includes(text);
  let heads: string[], rows: React.ReactNode[][];
  let exportCatalysts: Record<string, unknown>[] = [];
  if (view === "drugs") {
    heads = [
      "Product",
      "Listing",
      "Type / Status",
      "Approved",
      "Patent / Exclusivity",
      "Source",
    ];
    const items = data.companies
      .flatMap((c) =>
        c.drugs
          .filter(
            (p) =>
              matches(p.name, p.ingredient, c.ticker, c.name, p.applicant) &&
              matchesHorizon(p, horizon, data.asOf),
          )
          .map((p) => ({ c, p })),
      )
      .sort((a, b) => {
        if (sort === "approved_desc") {
          return (
            (b.p.approvalDate || "").localeCompare(a.p.approvalDate || "") ||
            a.p.name.localeCompare(b.p.name)
          );
        }
        if (sort === "expiry_asc") {
          const ax = a.p.protectionExpiry || "9999-12-31";
          const bx = b.p.protectionExpiry || "9999-12-31";
          return ax.localeCompare(bx) || a.p.name.localeCompare(b.p.name);
        }
        return a.p.name.localeCompare(b.p.name);
      });

    rows = items.map(({ c, p }) => {
      const rem = remainingYears(p.protectionExpiry, data.asOf);
      return [
        <div className="col-asset">
          <button
            type="button"
            className="text-link-btn"
            onClick={() => setSelectedDrug({ company: c, drug: p })}
          >
            <strong>{p.name}</strong>
          </button>
          {p.ingredient && <small className="subline">{p.ingredient}</small>}
        </div>,
        companyLink(c.id, "products"),
        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
          {(p.regulatoryPathway || p.applType) && (
            <span className="badge badge-neutral">
              {p.regulatoryPathway || p.applType}
            </span>
          )}
          {p.referenceProduct && (
            <span className="badge badge-accent">Ref: {p.referenceProduct}</span>
          )}
          {p.status && (
            <span
              className={
                p.status === "Discontinued"
                  ? "badge badge-neutral"
                  : "badge badge-up"
              }
            >
              {p.status}
            </span>
          )}
        </div>,
        <span style={{ whiteSpace: "nowrap" }}>{p.approvalDate || "—"}</span>,
        p.protectionExpiry ? (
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
              {p.protectionExpiry}
            </span>
            <small className="subline">
              {rem !== null
                ? rem >= 0
                  ? `${rem.toFixed(1)}y left`
                  : "Expired"
                : ""}{" "}
              {p.protectionKind ? `· ${p.protectionKind}` : ""}
            </small>
            {p.orphanExclusivityExpiry && (
              <small className="subline" style={{ color: "var(--accent-ink)" }}>
                Orphan: {p.orphanExclusivityExpiry}
              </small>
            )}
          </div>
        ) : (
          <div>
            <span className="badge badge-neutral">Unverified</span>
            {p.protectionKind && (
              <small className="subline">{p.protectionKind}</small>
            )}
          </div>
        ),
        <a
          style={{ whiteSpace: "nowrap" }}
          href={p.source}
          target="_blank"
          rel="noreferrer"
        >
          Drugs@FDA ↗
        </a>,
      ];
    });
  } else if (view === "diseases") {
    heads = ["Registered condition", "Linked stocks", "Studies"];
    const conditions = new Map<string, { ids: Set<string>; n: number }>();
    for (const t of data.trials)
      for (const name of new Set(t.conditions)) {
        const item = conditions.get(name) || { ids: new Set<string>(), n: 0 };
        item.ids.add(t.ticker);
        item.n++;
        conditions.set(name, item);
      }
    rows = [...conditions]
      .filter(([name, s]) => matches(name, ...s.ids))
      .sort((a, b) => b[1].n - a[1].n)
      .map(([name, s]) => [
        <strong>{name}</strong>,
        <span className="chips">
          {[...s.ids].slice(0, 8).map((id) => (
            <span key={id}>{companyLink(id, "pipeline")}</span>
          ))}
          {s.ids.size > 8 && (
            <small className="muted">+{s.ids.size - 8} more</small>
          )}
        </span>,
        s.n,
      ]);
  } else if (view === "catalysts") {
    heads = [
      "Milestone / Event",
      "Listing",
      "Date Type",
      "Date / Est. Window",
      "Provenance",
    ];
    const companyById = new Map(data.companies.map((c) => [c.id, c]));
    const asOfMs = Date.parse(data.asOf + "T00:00:00Z");
    const getRunwayTag = (companyId: string) => {
      const comp = companyById.get(companyId);
      const fin = comp?.financials;
      if (!fin || fin.cashUsd === null || fin.cashUsd === undefined) {
        return "missing_cash";
      }
      const fresh = assessCashFreshness(fin.cashDate, data.asOf);
      if (fresh.isStale) return "stale_cash";
      // R08 & Round 3 Task 2: Exclude annual_div4 proxies AND stale standalone quarters from runway filter
      const verifiedOcfQ =
        fin.ocfMethod === "annual_div4" ||
        fin.ocfMethod === "annual_div4_proxy" ||
        fin.ocfMethod === "stale_standalone_ocf" ||
        fin.ocfIsStale === true
          ? null
          : fin.ocfQUsd;
      const r = computeCashRunway({
        cashUsd: fin.cashUsd,
        shortTermInvUsd: fin.shortTermInvUsd,
        includeShortTermInv: true,
        restrictedCashUsd: fin.restrictedCashUsd,
        restrictedCashDate: fin.restrictedCashDate,
        cashBasis: fin.cashBasis,
        cashBasisUncertain: fin.cashBasisUncertain,
        ocfLatestQUsd: verifiedOcfQ,
        ocfQPeriod: fin.ocfQPeriod,
        ocfIsStale: fin.ocfIsStale === true || fin.ocfMethod === "stale_standalone_ocf",
        ocfStaleQPeriod: fin.ocfStaleQPeriod,
        asOf: data.asOf,
        cashDate: fin.cashDate,
        ocfAnnualProxyUsd: fin.ocfAnnualProxyUsd,
      });
      if (r.status === "tight") return "tight_runway";
      return r.status;
    };
    const filteredCats = catalysts
      .filter((ev) => {
        if (hideInferred && ev.kind === "expected_readout") return false;
        if (catFilter !== "all" && ev.kind !== catFilter) return false;
        if (phaseFilter !== "all") {
          const ph = ev.trial?.phase || "";
          if (!ph.toUpperCase().includes(phaseFilter)) return false;
        }
        if (timeframeFilter !== "all") {
          const evMs = Date.parse(ev.sortDate.slice(0, 10) + "T00:00:00Z");
          const diffDays = Number.isFinite(evMs)
            ? (evMs - asOfMs) / 86_400_000
            : NaN;
          if (timeframeFilter === "past" && !(diffDays < 0)) return false;
          if (
            timeframeFilter === "90d" &&
            !(diffDays >= 0 && diffDays <= 90)
          )
            return false;
          if (
            timeframeFilter === "180d" &&
            !(diffDays >= 0 && diffDays <= 180)
          )
            return false;
          if (
            timeframeFilter === "365d" &&
            !(diffDays >= 0 && diffDays <= 365)
          )
            return false;
        }
        if (runwayFilter !== "all") {
          if (getRunwayTag(ev.companyId) !== runwayFilter) return false;
        }
        return matches(
          ev.title,
          ev.subtitle,
          ev.ticker,
          ev.provenance,
          ...(ev.trial?.conditions || []),
        );
      })
      .sort((a, b) => {
        if (
          (a.kind === "regulatory_decision" || a.kind === "actual_results" || a.kind === "company_guided") &&
          (b.kind === "regulatory_decision" || b.kind === "actual_results" || b.kind === "company_guided")
        ) {
          return b.sortDate.localeCompare(a.sortDate);
        }
        return a.sortDate.localeCompare(b.sortDate);
      });
    exportCatalysts = filteredCats.map((ev) => ({
      id: ev.id,
      ticker: ev.ticker,
      kind: ev.kind,
      provenance: ev.provenance,
      date: ev.date,
      disclosureDate: ev.disclosureDate,
      targetDate: ev.targetDate,
      primaryCompletionDate: ev.primaryCompletionDate,
      readoutWindowLabel: ev.readoutWindowLabel,
      title: ev.title,
      sourceUrl: ev.sourceUrl,
    }));
    let groupedCompanyCount = 0;
    if (groupByTicker) {
      heads = ["Listing / Ticker", "Events", "Next / Latest", "Cash Status", "Trials & Milestones"];
      const byTk = new Map<string, typeof filteredCats>();
      for (const ev of filteredCats) {
        const list = byTk.get(ev.companyId) || [];
        list.push(ev);
        byTk.set(ev.companyId, list);
      }
      groupedCompanyCount = byTk.size;
      rows = [...byTk.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([cid, list]) => {
          const rTag = getRunwayTag(cid);
          const visibleLimit = expandedLimits[cid] ?? 12;
          const sliced = sliceGroupItems(list, visibleLimit, 25, 12);
          const { visibleItems, remaining } = sliced;
          return [
            companyLink(cid, "pipeline"),
            <strong>{list.length}</strong>,
            list[0]?.date || "—",
            <span
              className={
                rTag === "tight_runway" || rTag === "stale_cash"
                  ? "badge badge-down"
                  : "badge badge-neutral"
              }
            >
              {rTag.replaceAll("_", " ")}
            </span>,
            <details>
              <summary style={{ cursor: "pointer", fontSize: "12.5px" }}>
                Expand {list.length} milestone{list.length > 1 ? "s" : ""}
              </summary>
              <div style={{ display: "grid", gap: "4px", marginTop: "6px", fontSize: "12px" }}>
                {visibleItems.map((ev) => (
                  <div key={ev.id}>
                    <strong>{ev.date}</strong> · {CATALYST_KIND_META[ev.kind].shortLabel} —{" "}
                    {ev.trial ? (
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => setSelectedTrial(ev.trial!)}
                      >
                        {ev.title}
                      </button>
                    ) : (
                      ev.title
                    )}
                  </div>
                ))}
                {(sliced.canExpand || sliced.canCollapse) && (
                  <div
                    style={{
                      display: "flex",
                      gap: "8px",
                      alignItems: "center",
                      flexWrap: "wrap",
                      marginTop: "6px",
                    }}
                  >
                    <small className="muted">
                      Showing {sliced.visibleCount} of {sliced.totalCount}
                      {remaining > 0 ? ` · ${remaining} remaining` : ""}
                    </small>
                    {sliced.canExpand && (
                      <>
                        <button
                          type="button"
                          className="secondary small"
                          onClick={() =>
                            setExpandedLimits((prev) => ({
                              ...prev,
                              [cid]: sliced.nextLimit,
                            }))
                          }
                        >
                          Show more (+{Math.min(25, remaining)})
                        </button>
                        <button
                          type="button"
                          className="secondary small"
                          onClick={() =>
                            setExpandedLimits((prev) => ({
                              ...prev,
                              [cid]: sliced.totalCount,
                            }))
                          }
                        >
                          Show all ({sliced.totalCount})
                        </button>
                      </>
                    )}
                    {sliced.canCollapse && (
                      <button
                        type="button"
                        className="secondary small"
                        onClick={() =>
                          setExpandedLimits((prev) => ({ ...prev, [cid]: 12 }))
                        }
                      >
                        Collapse to 12
                      </button>
                    )}
                  </div>
                )}
              </div>
            </details>,
          ];
        });
    } else {
      rows = filteredCats.map((ev) => {
        const meta = CATALYST_KIND_META[ev.kind];
        const rTag = getRunwayTag(ev.companyId);
        return [
          <div className="col-asset">
            {ev.trial ? (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setSelectedTrial(ev.trial!)}
              >
                {ev.title}
              </button>
            ) : (
              <a href={ev.sourceUrl} target="_blank" rel="noreferrer">
                <strong>{ev.title}</strong> ↗
              </a>
            )}
            <small className="subline">
              {ev.subtitle}
              {rTag === "tight_runway" ? " · Tight runway" : rTag === "stale_cash" ? " · Stale cash" : ""}
            </small>
          </div>,
          companyLink(ev.companyId, ev.trial ? "pipeline" : "products"),
          <div>
            <span className={meta.badgeClass}>{meta.shortLabel}</span>
          </div>,
          <div style={{ whiteSpace: "nowrap" }}>
            <strong>{ev.date}</strong>
            {ev.kind === "primary_completion" && ev.readoutWindowLabel && (
              <small className="subline muted">
                Readout: {ev.readoutWindowLabel}
              </small>
            )}
          </div>,
          <small className="muted" style={{ whiteSpace: "nowrap" }}>
            {ev.provenance}
          </small>,
        ];
      });
    }
  } else {
    heads = [
      "Study",
      "Listing",
      "Conditions",
      "Registry update",
      "Status",
    ];
    rows = data.trials
      .filter((t) =>
        matches(
          t.id,
          t.title,
          t.ticker,
          ...t.conditions,
          ...t.interventions,
        ),
      )
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((t) => [
        <div className="col-asset">
          <button
            type="button"
            className="text-link-btn"
            onClick={() => setSelectedTrial(t)}
          >
            {t.title}
          </button>
          <small className="subline">
            {t.id} · {formatLabel(t.phase || "NA")}
          </small>
        </div>,
        companyLink(t.ticker, "pipeline"),
        t.conditions.slice(0, 3).join(", ") || "Unspecified",
        t.date,
        <span className={statusClass(t.status)}>{formatLabel(t.status)}</span>,
      ]);
  }
  const banners: Record<
    string,
    { title: string; copy: string; art: IllustrationName }
  > = {
    drugs: {
      title: "💊 Approved FDA Drugs & Patent Protection",
      copy: "Click any drug name to inspect active ingredients, Orange Book patent expiry countdowns, estimated 10-year value, and related clinical trials.",
      art: "drug",
    },
    trials: {
      title: "🧬 Registered Clinical Trials",
      copy: "Browse active interventional studies across covered biopharma companies. Click any trial title to view full protocol arms, endpoints, and eligibility.",
      art: "trials",
    },
    diseases: {
      title: "🩺 Disease & Indication Landscape",
      copy: "Explore conditions actively targeted across clinical pipelines and jump directly into the sponsors competing in each disease area.",
      art: "disease",
    },
    catalysts: {
      title: "🗓️ Clinical Milestones & Catalyst Timeline",
      copy: "Strictly separates ClinicalTrials.gov Primary Completion Dates (last endpoint data collection) from model-inferred Expected Data Readout windows, SEC-disclosed Company-Guided events, FDA Regulatory Decisions, and Actual Completed studies.",
      art: "milestones",
    },
  };
  const banner = banners[view];
  const last = Math.max(0, Math.ceil(rows.length / 30) - 1),
    p = Math.min(page, last);
  return (
    <>
      {banner && (
        <section className="panel editorial-banner" style={{ marginBottom: "18px" }}>
          <div>
            <h2>{banner.title}</h2>
            <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
              {banner.copy}
            </p>
          </div>
          <SpotIllustration name={banner.art} className="spot-banner" />
        </section>
      )}
      <div className="toolbar record-filters">
        <input
          aria-label="Search records"
          placeholder="Search drug, ingredient, NCT ID, condition or ticker"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            setPage(0);
            setExpandedLimits({});
          }}
        />
        {view === "drugs" && (
          <select
            aria-label="Sort drugs"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(0);
            }}
          >
            <option value="approved_desc">Approval: Newest → Oldest</option>
            <option value="expiry_asc">Patent Expiry: Soonest → Latest</option>
            <option value="name">Product Name: A → Z</option>
          </select>
        )}
        <small>
          {view === "catalysts" && groupByTicker
            ? `${rows.length.toLocaleString("en-US")} companies · ${exportCatalysts.length.toLocaleString("en-US")} events`
            : `${rows.length.toLocaleString("en-US")} records`}
        </small>
      </div>
      {view === "drugs" && (
        <div className="chips" style={{ marginBottom: "14px" }}>
          {HORIZONS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              className="chipbtn"
              aria-pressed={horizon === k}
              onClick={() => {
                setHorizon(k);
                setPage(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {view === "catalysts" && (
        <>
          <div className="chips" style={{ marginBottom: "10px" }}>
            {(
              [
                ["all", "All Milestones"],
                ["primary_completion", "Primary Completion (CT.gov)"],
                ["expected_readout", "Est. Readout (Inferred)"],
                ["company_guided", "Company-Guided (SEC)"],
                ["regulatory_decision", "FDA Approvals"],
                ["actual_results", "Actual Completed"],
                ["suspended", "Suspended (Paused)"],
              ] as [CatalystDateKind | "all", string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className="chipbtn"
                aria-pressed={catFilter === k}
                onClick={() => {
                  setCatFilter(k);
                  setPage(0);
                  setExpandedLimits({});
                }}
              >
                {label} ({catCounts[k].toLocaleString("en-US")})
              </button>
            ))}
          </div>
          <div
            className="toolbar"
            style={{ marginBottom: "12px", fontSize: "12.5px" }}
          >
            <select
              aria-label="Filter by phase"
              value={phaseFilter}
              onChange={(e) => {
                setPhaseFilter(e.target.value);
                setPage(0);
                setExpandedLimits({});
              }}
            >
              <option value="all">All Phases</option>
              <option value="PHASE3">Phase 3</option>
              <option value="PHASE2">Phase 2</option>
              <option value="PHASE1">Phase 1</option>
              <option value="PHASE4">Phase 4</option>
            </select>
            <select
              aria-label="Filter by timeframe"
              value={timeframeFilter}
              onChange={(e) => {
                setTimeframeFilter(e.target.value);
                setPage(0);
                setExpandedLimits({});
              }}
            >
              <option value="all">All Dates</option>
              <option value="90d">Next 90 days</option>
              <option value="180d">Next 180 days</option>
              <option value="365d">Next 12 months</option>
              <option value="past">Historical / Past</option>
            </select>
            <select
              aria-label="Filter by cash status"
              value={runwayFilter}
              onChange={(e) => {
                setRunwayFilter(e.target.value);
                setPage(0);
                setExpandedLimits({});
              }}
            >
              <option value="all">All Cash States</option>
              <option value="tight_runway">Tight Runway (&lt;12m)</option>
              <option value="stale_cash">Stale Cash (&gt;180d)</option>
              <option value="stale_ocf">Stale OCF (&gt;180d)</option>
              <option value="missing_cash">Missing Cash</option>
            </select>
            <label style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <input
                type="checkbox"
                checked={hideInferred}
                onChange={(e) => {
                  setHideInferred(e.target.checked);
                  setPage(0);
                  setExpandedLimits({});
                }}
              />
              Hide model-inferred readouts
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              <input
                type="checkbox"
                checked={groupByTicker}
                onChange={(e) => {
                  setGroupByTicker(e.target.checked);
                  setPage(0);
                  setExpandedLimits({});
                }}
              />
              Group by ticker
            </label>
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                const headers = [
                  "id",
                  "ticker",
                  "kind",
                  "provenance",
                  "date",
                  "disclosureDate",
                  "targetDate",
                  "primaryCompletionDate",
                  "readoutWindowLabel",
                  "title",
                  "sourceUrl",
                ];
                const blob = new Blob(
                  [serializeCsv(headers, exportCatalysts)],
                  { type: "text/csv;charset=utf-8" },
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `seebio-catalysts-${data.asOf}-${exportCatalysts.length}rows.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Export CSV ({exportCatalysts.length})
            </button>
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                const env = buildVersionedExportEnvelope(
                  "catalysts",
                  data.asOf,
                  exportCatalysts,
                  {
                    q: q || null,
                    catFilter,
                    phaseFilter,
                    timeframeFilter,
                    runwayFilter,
                    hideInferred,
                  },
                );
                const blob = new Blob([JSON.stringify(env, null, 2)], {
                  type: "application/json;charset=utf-8",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `seebio-catalysts-${data.asOf}-${exportCatalysts.length}rows.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Export JSON ({exportCatalysts.length})
            </button>
            <small className="muted">
              PDUFA dates: source-verified only (none auto-inferred).
            </small>
          </div>
        </>
      )}
      <Table heads={heads} rows={rows.slice(p * 30, p * 30 + 30)} />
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
      {selectedTrial && (
        <StudyModal
          trial={selectedTrial}
          onClose={() => setSelectedTrial(null)}
        />
      )}
      {selectedDrug && (
        <ProductModal
          company={selectedDrug.company}
          drug={selectedDrug.drug}
          trials={data.trials.filter(
            (t) => t.ticker === selectedDrug.company.id,
          )}
          asOf={data.asOf}
          onClose={() => setSelectedDrug(null)}
          onCustomizeForecast={(drugName) =>
            router.push(
              `/workspace?view=companies&id=${encodeURIComponent(selectedDrug.company.id)}&tab=markets&asset=${encodeURIComponent(drugName)}`,
            )
          }
        />
      )}
    </>
  );
}

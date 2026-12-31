"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ClosePoint, Coverage } from "../lib/coverage-types";
import { buildCatalystTimeline } from "../lib/catalysts";
import { companyResearchUrl } from "../lib/global-search";
import {
  buildSparklinePath,
  formatCompanyDisplayName,
  formatWatchlistMarketMeta,
  getGreetingHeadline,
  selectHomeCatalysts,
  selectHomeRecentUpdates,
  shouldHandleRowKeyActivation,
  summarizeWatchlistQuote,
} from "../lib/home-helpers";
import {
  formatLiveQuoteStamp,
  shouldUseLiveQuote,
} from "../lib/live-quotes";
import { useAccountSummary } from "./ClerkShell";
import { CompanyMark } from "./CompanyMark";
import { HeroGlobalSearch } from "./GlobalSearch";
import Icon from "./Icon";
import { useLiveQuotes } from "./IexQuote";
import { MolecularArt } from "./MolecularArt";
import { price } from "./PriceChart";

const HISTORY_CACHE = new Map<string, ClosePoint[]>();

async function fetchTickerHistory(
  companyId: string,
  signal: AbortSignal,
): Promise<ClosePoint[]> {
  const key = companyId.toLowerCase();
  const cached = HISTORY_CACHE.get(key);
  if (cached) return cached;
  const endpoint =
    process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1"
      ? `/history/${encodeURIComponent(key)}.json`
      : `/api/history/${encodeURIComponent(key)}`;
  const res = await fetch(endpoint, { signal });
  if (!res.ok) throw new Error("History unavailable");
  const json = await res.json();
  const currency = typeof json.currency === "string" ? json.currency : "USD";
  const source = typeof json.source === "string" ? json.source : "";
  const rows: ClosePoint[] = Array.isArray(json.bars)
    ? json.bars.map(
        (b: [string, number | null, number | null, number | null, number, number | null]) => ({
          date: String(b[0]),
          open: b[1],
          high: b[2],
          low: b[3],
          close: Number(b[4]),
          volume: b[5],
          currency,
          source,
        }),
      )
    : Array.isArray(json.closes)
      ? json.closes.map((c: [string, number]) => ({
          date: String(c[0]),
          close: Number(c[1]),
          currency,
          source,
        }))
      : [];
  if (rows.length > 0) HISTORY_CACHE.set(key, rows);
  return rows;
}

function WatchSparkline({ points }: { points: ClosePoint[] | undefined }) {
  const spark = useMemo(() => buildSparklinePath(points, 152, 34, 30), [points]);
  if (!spark) return <span className="ws-spark-empty" aria-hidden="true" />;
  return (
    <svg
      className={"ws-spark " + (spark.direction === "down" ? "is-down" : "is-up")}
      viewBox="0 0 152 34"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Recent ${spark.count}-session close trend from ${spark.startDate} to ${spark.endDate}`}
    >
      <path d={spark.pathD} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function HomeView({
  data,
  follow,
  toggle,
  searchInputRef,
}: {
  data: Coverage;
  follow: string[];
  toggle: (id: string) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const router = useRouter();
  const account = useAccountSummary();
  const [greeting, setGreeting] = useState("Good morning.");
  const [todayIso, setTodayIso] = useState(data.asOf);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [historyMap, setHistoryMap] = useState<Record<string, ClosePoint[]>>({});
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const now = new Date();
    setGreeting(getGreetingHeadline(now.getHours(), account.firstName));
    const localIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setTodayIso(localIso);
    setNowMs(now.getTime());
  }, [account.firstName]);

  useEffect(() => {
    if (addOpen) addInputRef.current?.focus();
  }, [addOpen]);

  const followedCompanies = useMemo(() => {
    const byId = new Map(data.companies.map((c) => [c.id, c]));
    return follow
      .map((id) => byId.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [data.companies, follow]);

  const visibleWatchlist = followedCompanies.slice(0, 6);
  const watchIdsKey = visibleWatchlist.map((c) => c.id).join(",");
  const watchTickers = useMemo(
    () => visibleWatchlist.map((c) => c.ticker),
    [visibleWatchlist],
  );
  const { quotes: liveQuotes } = useLiveQuotes(watchTickers);

  useEffect(() => {
    if (Object.keys(liveQuotes).length > 0) {
      setNowMs(Date.now());
    }
  }, [liveQuotes]);

  useEffect(() => {
    if (!watchIdsKey) return;
    const ids = watchIdsKey.split(",").filter(Boolean);
    const controller = new AbortController();
    Promise.allSettled(
      ids.map(async (id) => {
        const pts = await fetchTickerHistory(id, controller.signal);
        return [id, pts] as const;
      }),
    ).then((settled) => {
      if (controller.signal.aborted) return;
      const updates: Record<string, ClosePoint[]> = {};
      for (const res of settled) {
        if (res.status === "fulfilled" && res.value[1].length) {
          updates[res.value[0]] = res.value[1];
        }
      }
      if (Object.keys(updates).length) {
        setHistoryMap((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => controller.abort();
  }, [watchIdsKey]);

  const pickerMatches = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    const followedSet = new Set(follow);
    return data.companies
      .filter(
        (c) =>
          !followedSet.has(c.id) &&
          (!q || `${c.ticker} ${c.name}`.toLowerCase().includes(q)),
      )
      .sort(
        (a, b) =>
          (q && b.ticker.toLowerCase() === q ? 1 : 0) -
            (q && a.ticker.toLowerCase() === q ? 1 : 0) ||
          b.drugs.length - a.drugs.length ||
          a.ticker.localeCompare(b.ticker),
      )
      .slice(0, 6);
  }, [data.companies, follow, addQuery]);

  const catalysts = useMemo(
    () => selectHomeCatalysts(buildCatalystTimeline(data), follow, data.asOf, 5),
    [data, follow],
  );

  const recentUpdates = useMemo(
    () => selectHomeRecentUpdates(data, follow, 4),
    [data, follow],
  );

  const marketMeta = useMemo(() => {
    let latest = "";
    let maxSparkSessions = 0;
    const targetList = visibleWatchlist.length ? visibleWatchlist : data.companies;
    for (const c of targetList) {
      const pts = historyMap[c.id] || data.prices[c.id] || [];
      const d = pts.at(-1)?.date || "";
      if (d > latest) latest = d;
    }
    for (const c of visibleWatchlist) {
      const pts = historyMap[c.id] || data.prices[c.id] || [];
      const validCount = pts.filter(
        (p) =>
          typeof p.close === "number" &&
          Number.isFinite(p.close) &&
          p.close > 0 &&
          Boolean(p.date),
      ).length;
      if (validCount >= 5) {
        maxSparkSessions = Math.max(maxSparkSessions, Math.min(30, validCount));
      }
    }
    if (!latest) {
      return {
        latestDate: null,
        isStale: false,
        sparkSessions: null as number | null,
      };
    }
    const diffDays = Math.round(
      (Date.parse(todayIso + "T12:00:00Z") - Date.parse(latest + "T12:00:00Z")) /
        86_400_000,
    );
    return {
      latestDate: latest,
      isStale: Number.isFinite(diffDays) && diffDays > 4,
      sparkSessions: maxSparkSessions >= 5 ? maxSparkSessions : null,
    };
  }, [visibleWatchlist, data.companies, data.prices, historyMap, todayIso]);

  const activeLiveStamp = useMemo(() => {
    if (nowMs === null) return null;
    let newest: (typeof liveQuotes)[string] | null = null;
    for (const c of visibleWatchlist) {
      const pts = historyMap[c.id] || data.prices[c.id];
      const histDate = pts?.at(-1)?.date ?? null;
      const live = liveQuotes[c.ticker.toUpperCase()];
      if (!shouldUseLiveQuote(live, histDate)) continue;
      if (!newest || Date.parse(live.time) > Date.parse(newest.time)) {
        newest = live;
      }
    }
    if (!newest) return null;
    const stamp = formatLiveQuoteStamp(newest, nowMs);
    return {
      isLive: stamp.isLive,
      shortTime: stamp.shortTime,
      sessionDate: newest.sessionDate,
      isStale: stamp.freshness === "stale",
    };
  }, [visibleWatchlist, liveQuotes, historyMap, data.prices, nowMs]);

  const marketMetaLabel = formatWatchlistMarketMeta({
    latestDate: marketMeta.latestDate,
    isStale: marketMeta.isStale,
    sparkSessions: marketMeta.sparkSessions,
    hasSparklines: visibleWatchlist.length > 0 && marketMeta.sparkSessions !== null,
    liveStamp: activeLiveStamp,
  });

  return (
    <div className="ws-home">
      {/* A. Personalized Greeting + subtle scientifically valid molecular artwork */}
      <section className="ws-greeting-row">
        <div className="ws-greeting-copy">
          <h1 className="ws-greeting-title" suppressHydrationWarning>
            {greeting}
          </h1>
        </div>
        <MolecularArt />
      </section>

      {/* B. Hero Global Search */}
      <section className="ws-home-search-section" aria-label="Global search">
        <HeroGlobalSearch
          data={data}
          watchlistIds={follow}
          inputRef={searchInputRef}
        />
      </section>

      {/* C. My Watchlist */}
      <section className="ws-home-section" aria-labelledby="ws-watchlist-heading">
        <div className="ws-section-head has-sub">
          <h2 id="ws-watchlist-heading" className="ws-section-heading">
            My watchlist
          </h2>
          <div className="ws-section-actions">
            <button
              type="button"
              className="ws-inline-action"
              aria-label="Add company to watchlist"
              aria-expanded={addOpen}
              onClick={() => setAddOpen((v) => !v)}
            >
              <Icon name="plus" size={14} />
              <span>Add</span>
            </button>
            <a href="/workspace?view=watchlist" className="ws-view-all">
              <span>View all</span>
              <Icon name="arrowUpRight" size={14} />
            </a>
          </div>
        </div>
        <p className="ws-section-sub" data-testid="watchlist-market-meta">
          {activeLiveStamp?.isLive && (
            <span className="ws-live-dot" aria-hidden="true" />
          )}
          {marketMetaLabel}
        </p>

        {addOpen && (
          <div className="ws-watch-adder">
            <div className="ws-watch-adder-bar">
              <Icon name="search" size={15} />
              <input
                ref={addInputRef}
                type="text"
                aria-label="Add company to watchlist"
                placeholder="Type a ticker or company name to follow…"
                value={addQuery}
                onChange={(e) => setAddQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setAddOpen(false);
                    setAddQuery("");
                  } else if (e.key === "Enter" && pickerMatches[0]) {
                    e.preventDefault();
                    toggle(pickerMatches[0].id);
                    setAddQuery("");
                  }
                }}
              />
              <button
                type="button"
                className="ws-icon-btn"
                aria-label="Close add menu"
                onClick={() => {
                  setAddOpen(false);
                  setAddQuery("");
                }}
              >
                <Icon name="close" size={15} />
              </button>
            </div>
            <div className="ws-watch-adder-chips">
              {pickerMatches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="ws-adder-chip"
                  title={c.name}
                  aria-label={`Add ${c.ticker}, ${c.name} to watchlist`}
                  onClick={() => {
                    toggle(c.id);
                    setAddQuery("");
                  }}
                >
                  <Icon name="plus" size={12} />
                  <strong>{c.ticker}</strong>
                  <span>{formatCompanyDisplayName(c.name)}</span>
                </button>
              ))}
              {!pickerMatches.length && (
                <span className="ws-muted-small">No unfollowed matches.</span>
              )}
            </div>
          </div>
        )}

        {visibleWatchlist.length === 0 ? (
          <div className="ws-watch-empty">
            <p>
              Follow biopharmaceutical companies to track recent price history,
              daily changes, and upcoming milestones here.
            </p>
            <div className="ws-watch-adder-chips">
              {pickerMatches.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="ws-adder-chip"
                  title={c.name}
                  aria-label={`Add ${c.ticker}, ${c.name} to watchlist`}
                  onClick={() => toggle(c.id)}
                >
                  <Icon name="plus" size={12} />
                  <strong>{c.ticker}</strong>
                  <span>{formatCompanyDisplayName(c.name)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="ws-list" role="list">
            {visibleWatchlist.map((c) => {
              const pts = historyMap[c.id] || data.prices[c.id];
              const q = summarizeWatchlistQuote(pts, todayIso);
              const live = liveQuotes[c.ticker.toUpperCase()];
              const useLive = shouldUseLiveQuote(live, q.latestDate);
              const href = companyResearchUrl(c.id, "overview");
              const displayPct = useLive ? live.changePct : q.change1dPct;
              const pctText =
                displayPct === null
                  ? "—"
                  : `${displayPct > 0 ? "+" : displayPct < 0 ? "−" : ""}${Math.abs(displayPct).toFixed(2)}%`;
              const changeTitle = useLive
                ? `Alpaca IEX · ${nowMs !== null ? formatLiveQuoteStamp(live, nowMs).shortTime : live.time}${live.prevClose !== null ? ` · Prev close $${live.prevClose.toFixed(2)}` : ""}`
                : q.latestDate
                  ? `1D close change as of ${q.latestDate}${q.isStale ? " (delayed historical close)" : ""}`
                  : "Market data unavailable";
              return (
                <div
                  key={c.id}
                  role="listitem"
                  className="ws-watch-row"
                  aria-label={`${c.ticker}, ${c.name}`}
                  tabIndex={0}
                  onClick={() => router.push(href)}
                  onKeyDown={(e) => {
                    if (!shouldHandleRowKeyActivation(e)) return;
                    e.preventDefault();
                    router.push(href);
                  }}
                >
                  <CompanyMark ticker={c.ticker} size={30} />
                  <div className="ws-watch-id">
                    <strong className="ws-watch-ticker">{c.ticker}</strong>
                    <span className="ws-watch-name" title={c.name}>
                      {formatCompanyDisplayName(c.name)}
                    </span>
                  </div>
                  <div className="ws-watch-spark">
                    <WatchSparkline points={pts} />
                  </div>
                  <div className="ws-watch-price">
                    {useLive
                      ? price(live.price, "USD")
                      : q.latestPrice !== null
                        ? price(q.latestPrice, q.currency)
                        : "—"}
                  </div>
                  <div
                    className={
                      "ws-watch-change " +
                      (displayPct === null
                        ? "is-flat"
                        : displayPct >= 0
                          ? "is-up"
                          : "is-down")
                    }
                    title={changeTitle}
                  >
                    {pctText}
                  </div>
                  <button
                    type="button"
                    className="ws-watch-remove"
                    aria-label={`Remove ${c.ticker} from watchlist`}
                    title={`Remove ${c.ticker}`}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(c.id);
                    }}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
            {followedCompanies.length > visibleWatchlist.length && (
              <div className="ws-watch-more">
                <a href="/workspace?view=watchlist">
                  +{followedCompanies.length - visibleWatchlist.length} more in Watchlist →
                </a>
              </div>
            )}
          </div>
        )}
      </section>

      {/* D. Upcoming Catalysts */}
      <section className="ws-home-section" aria-labelledby="ws-catalysts-heading">
        <div className="ws-section-head">
          <h2 id="ws-catalysts-heading" className="ws-section-heading">
            Upcoming catalysts
          </h2>
          <a href="/workspace?view=catalysts" className="ws-view-all">
            <span>View calendar</span>
            <Icon name="arrowUpRight" size={14} />
          </a>
        </div>

        {catalysts.length === 0 ? (
          <p className="ws-empty-line">
            No upcoming registered catalysts in the current snapshot.
          </p>
        ) : (
          <div className="ws-list" role="list">
            {catalysts.map((row) => (
              <a
                key={row.id}
                role="listitem"
                href={row.href}
                className="ws-cat-row"
                title={`${row.provenance} · ${row.rawDate}`}
              >
                <span className="ws-cat-date">{row.dateLabel}</span>
                <span className="ws-cat-title">{row.detailLabel}</span>
                <span className="ws-cat-ticker">{row.ticker}</span>
                <span className="ws-cat-arrow" aria-hidden="true">
                  <Icon name="chevron" size={15} />
                </span>
              </a>
            ))}
          </div>
        )}
      </section>

      {/* E. Recent Updates (real filings, FDA approvals, registry updates) */}
      {recentUpdates.length > 0 && (
        <section className="ws-home-section" aria-labelledby="ws-updates-heading">
          <div className="ws-section-head">
            <h2 id="ws-updates-heading" className="ws-section-heading">
              Recent updates
            </h2>
            <a href="/workspace?view=sources" className="ws-view-all">
              <span>Sources</span>
              <Icon name="arrowUpRight" size={14} />
            </a>
          </div>
          <div className="ws-list" role="list">
            {recentUpdates.map((upd) => (
              <a
                key={upd.id}
                role="listitem"
                href={upd.href}
                className="ws-update-row"
              >
                <span className="ws-cat-date">{upd.dateLabel}</span>
                <span className="ws-update-copy">
                  <span className="ws-update-title">{upd.title}</span>
                  <small className="ws-update-kind">{upd.kind}</small>
                </span>
                <span className="ws-cat-ticker">{upd.ticker}</span>
                <span className="ws-cat-arrow" aria-hidden="true">
                  <Icon name="chevron" size={15} />
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* F. Calm Data Provenance Footnote */}
      <footer className="ws-home-footnote">
        <span>
          Public data as of {data.asOf} · ClinicalTrials.gov, Drugs@FDA &amp; SEC EDGAR
        </span>
      </footer>
    </div>
  );
}

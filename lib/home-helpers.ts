import type { CatalystEntry } from "./catalysts";
import type { ClosePoint, Coverage } from "./coverage-types";

const MONTHS_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const MONTHS_TITLE = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const NON_DRUG_TERMS = new Set([
  "placebo",
  "saline",
  "normal saline",
  "sodium chloride",
  "standard of care",
  "soc",
  "best supportive care",
  "dexamethasone",
  "prednisone",
]);

/**
 * Local-time greeting headline using the authenticated user's preferred name
 * with a natural guest fallback. Never hardcodes a user name.
 */
export function getGreetingHeadline(
  hour: number,
  preferredName?: string | null,
): string {
  const safeHour = Number.isFinite(hour) ? ((Math.floor(hour) % 24) + 24) % 24 : 9;
  const salutation =
    safeHour >= 5 && safeHour < 12
      ? "Good morning"
      : safeHour >= 12 && safeHour < 18
        ? "Good afternoon"
        : "Good evening";
  const trimmed = (preferredName || "").trim();
  const firstToken = trimmed.split(/\s+/)[0]?.replace(/[^a-zA-ZÀ-ÿ0-9'-]/g, "") || "";
  return firstToken ? `${salutation}, ${firstToken}.` : `${salutation}.`;
}

export type WatchlistQuoteSummary = {
  latestPrice: number | null;
  latestDate: string | null;
  change1dPct: number | null;
  currency: string;
  isStale: boolean;
  staleDays: number | null;
};

function daysBetweenIso(fromIso: string, toIso: string): number | null {
  const a = Date.parse(fromIso.slice(0, 10) + "T12:00:00Z");
  const b = Date.parse(toIso.slice(0, 10) + "T12:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

/**
 * Summarizes the latest genuine closing price without substituting missing prices with 0.
 * Flags data older than 4 calendar days so stale closes are never presented as live.
 */
export function summarizeWatchlistQuote(
  points: ClosePoint[] | undefined,
  todayIso: string,
): WatchlistQuoteSummary {
  const valid = (points || []).filter(
    (p) => typeof p.close === "number" && Number.isFinite(p.close) && p.close > 0 && Boolean(p.date),
  );
  if (!valid.length) {
    return {
      latestPrice: null,
      latestDate: null,
      change1dPct: null,
      currency: "USD",
      isStale: false,
      staleDays: null,
    };
  }
  const latest = valid[valid.length - 1];
  const prev = valid.length >= 2 ? valid[valid.length - 2] : null;
  const change1dPct =
    prev && prev.close > 0 ? (latest.close / prev.close - 1) * 100 : null;
  const staleDays = daysBetweenIso(latest.date, todayIso);
  return {
    latestPrice: latest.close,
    latestDate: latest.date,
    change1dPct: Number.isFinite(change1dPct) ? change1dPct : null,
    currency: latest.currency || "USD",
    isStale: staleDays !== null && staleDays > 4,
    staleDays,
  };
}

export type SparklinePath = {
  pathD: string;
  direction: "up" | "down" | "flat";
  startDate: string;
  endDate: string;
  count: number;
};

/**
 * Generates an SVG polyline path strictly from genuine historical closes.
 * Returns null if fewer than 5 valid observations exist so no chart is fabricated.
 */
export function buildSparklinePath(
  points: ClosePoint[] | undefined,
  width = 148,
  height = 36,
  maxPoints = 30,
): SparklinePath | null {
  const valid = (points || []).filter(
    (p) => typeof p.close === "number" && Number.isFinite(p.close) && p.close > 0 && Boolean(p.date),
  );
  if (valid.length < 5) return null;

  const slice = valid.slice(-maxPoints);
  const closes = slice.map((p) => p.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const padX = 2;
  const padY = 4;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);
  const span = max - min;

  const coords = slice.map((p, i) => {
    const x = padX + (i / (slice.length - 1)) * innerW;
    const y =
      span > 0
        ? padY + (1 - (p.close - min) / span) * innerH
        : padY + innerH / 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const first = slice[0].close;
  const last = slice[slice.length - 1].close;
  const direction = last > first ? "up" : last < first ? "down" : "flat";

  return {
    pathD: "M " + coords.join(" L "),
    direction,
    startDate: slice[0].date,
    endDate: slice[slice.length - 1].date,
    count: slice.length,
  };
}

/**
 * Formats catalyst dates strictly preserving original precision.
 * Never invents an exact calendar day for month, quarter, half, or window estimates.
 */
export function formatCatalystDateShort(
  dateStr: string,
  referenceYear = 2026,
): string {
  const raw = (dateStr || "").trim();
  if (!raw) return "TBD";

  // Exact YYYY-MM-DD
  const exact = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (exact) {
    const yr = Number(exact[1]);
    const mo = Number(exact[2]) - 1;
    const day = Number(exact[3]);
    const label = `${MONTHS_SHORT[mo] || exact[2]} ${day}`;
    return yr > referenceYear + 1 ? `${label}, ${yr}` : label;
  }

  // Month-level YYYY-MM (never invent a day)
  const monthOnly = raw.match(/^(\d{4})-(\d{2})$/);
  if (monthOnly) {
    const yr = monthOnly[1];
    const mo = Number(monthOnly[2]) - 1;
    return `${MONTHS_SHORT[mo] || monthOnly[2]} ${yr}`;
  }

  // Quarter or half-year (preserve verbatim)
  if (/^(Q[1-4]|[12]H)\s+20\d{2}$/i.test(raw)) {
    return raw.toUpperCase();
  }

  // Inferred readout window e.g. "2027-03 – 2027-05 (Est. +2–4m)"
  const win = raw.match(/^(\d{4})-(\d{2})\s*[–-]\s*(\d{4})-(\d{2})/);
  if (win) {
    const m1 = MONTHS_SHORT[Number(win[2]) - 1] || win[2];
    const m2 = MONTHS_SHORT[Number(win[4]) - 1] || win[4];
    const yr2 = win[3].slice(2);
    return win[1] === win[3]
      ? `${m1}–${m2} ${yr2}`
      : `${m1} ${win[1].slice(2)}–${m2} ${yr2}`;
  }

  return raw;
}

export type HomeCatalystRow = {
  id: string;
  dateLabel: string;
  rawDate: string;
  sortDate: string;
  category: string;
  drugName: string | null;
  detailLabel: string;
  ticker: string;
  companyId: string;
  href: string;
  sourceUrl: string;
  provenance: CatalystEntry["provenance"];
  datePrecision: "exact_day" | "month" | "quarter_half" | "inferred_window";
  isWatchlist: boolean;
};

function inferEventCategory(entry: CatalystEntry): string {
  if (entry.kind === "company_guided") {
    if (/\bpdufa\b/i.test(entry.title)) return "PDUFA target";
    if (/\bfda\s+(?:decision|approval)\b/i.test(entry.title)) return "FDA decision target";
    return "SEC-guided milestone";
  }
  if (entry.kind === "expected_readout") {
    const phase = entry.trial?.phase || "";
    if (/PHASE\s*3/i.test(phase)) return "Phase 3 est. readout";
    if (/PHASE\s*2/i.test(phase)) return "Phase 2 est. readout";
    return "Est. data readout";
  }
  const phase = entry.trial?.phase || "";
  if (/PHASE\s*3/i.test(phase)) return "Phase 3 primary completion";
  if (/PHASE\s*2/i.test(phase)) return "Phase 2 primary completion";
  if (/PHASE\s*1/i.test(phase)) return "Phase 1 primary completion";
  return "Clinical trial milestone";
}

function extractDrugLabel(entry: CatalystEntry): string | null {
  const sel = entry.trial?.ownershipAudit?.selected?.name;
  if (sel && !NON_DRUG_TERMS.has(sel.toLowerCase().trim())) return sel.trim();
  for (const raw of entry.trial?.interventions || []) {
    const cleaned = raw.trim();
    if (cleaned && !NON_DRUG_TERMS.has(cleaned.toLowerCase())) {
      return cleaned.length > 36 ? cleaned.slice(0, 35) + "…" : cleaned;
    }
  }
  return null;
}

function classifyDatePrecision(
  entry: CatalystEntry,
): HomeCatalystRow["datePrecision"] {
  if (entry.kind === "expected_readout") return "inferred_window";
  if (/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return "exact_day";
  if (/^\d{4}-\d{2}$/.test(entry.date)) return "month";
  return "quarter_half";
}

/**
 * Selects upcoming chronological catalysts prioritizing the user's watchlist
 * while allowing discovery of upcoming Phase 2/3 & guided milestones across coverage.
 * Strictly excludes suspended and terminated/withdrawn trials.
 */
export function selectHomeCatalysts(
  entries: CatalystEntry[],
  watchlistIds: string[],
  asOf: string,
  limit = 5,
): HomeCatalystRow[] {
  const watchSet = new Set(watchlistIds.map((x) => x.toLowerCase()));
  const refYear = Number((asOf || "2026").slice(0, 4)) || 2026;
  const all = entries;

  const primary = all.filter(
    (e) => e.kind === "primary_completion" || e.kind === "company_guided",
  );
  const seenTrialIds = new Set(
    primary.filter((e) => e.trial).map((e) => e.trial!.id),
  );
  const fallbackReadouts = all.filter(
    (e) => e.kind === "expected_readout" && e.trial && !seenTrialIds.has(e.trial.id),
  );

  const candidates = [...primary, ...fallbackReadouts].map((e) => {
    const category = inferEventCategory(e);
    const drugName = extractDrugLabel(e);
    const isWatchlist = watchSet.has(e.companyId.toLowerCase());
    const phaseRank =
      e.kind === "company_guided"
        ? 0
        : /PHASE\s*3/i.test(e.trial?.phase || "")
          ? 1
          : /PHASE\s*2/i.test(e.trial?.phase || "")
            ? 2
            : 3;
    const detailLabel = drugName ? `${category} — ${drugName}` : category;
    const tab = e.kind === "company_guided" ? "filings" : "pipeline";
    const linkParams = new URLSearchParams({
      view: "companies",
      id: e.companyId,
      tab,
    });
    if (tab === "pipeline" && e.trial?.id) {
      linkParams.set("trial", e.trial.id);
    }
    return {
      row: {
        id: e.id,
        dateLabel: formatCatalystDateShort(e.date, refYear),
        rawDate: e.date,
        sortDate: e.sortDate,
        category,
        drugName,
        detailLabel,
        ticker: e.ticker,
        companyId: e.companyId,
        href: "/workspace?" + linkParams.toString(),
        sourceUrl: e.sourceUrl,
        provenance: e.provenance,
        datePrecision: classifyDatePrecision(e),
        isWatchlist,
      } satisfies HomeCatalystRow,
      phaseRank,
    };
  });

  // Sort watchlist entries first (chronologically), then broader upcoming milestones
  // prioritizing late-stage / guided dates chronologically.
  candidates.sort((a, b) => {
    if (a.row.isWatchlist !== b.row.isWatchlist) {
      return a.row.isWatchlist ? -1 : 1;
    }
    const cmpDate = a.row.sortDate.localeCompare(b.row.sortDate);
    if (cmpDate !== 0) return cmpDate;
    return a.phaseRank - b.phaseRank || a.row.ticker.localeCompare(b.row.ticker);
  });

  // Ensure diversity across companies when browsing non-watchlist discovery items
  const picked: HomeCatalystRow[] = [];
  const usedKeys = new Set<string>();
  const deferred: HomeCatalystRow[] = [];
  for (const { row } of candidates) {
    if (picked.length >= limit) break;
    const key = row.companyId + ":" + row.rawDate;
    if (!row.isWatchlist && usedKeys.has(key)) {
      deferred.push(row);
      continue;
    }
    usedKeys.add(key);
    picked.push(row);
  }
  for (const row of deferred) {
    if (picked.length >= limit) break;
    picked.push(row);
  }
  return picked;
}

export type HomeUpdateRow = {
  id: string;
  dateLabel: string;
  rawDate: string;
  kind: "SEC filing" | "FDA approval" | "Registry update";
  title: string;
  ticker: string;
  companyId: string;
  href: string;
  sourceUrl: string;
  isWatchlist: boolean;
};

/**
 * Selects real recent SEC filings, FDA approvals, and trial registry updates.
 * Prioritizes followed companies first; deduplicates strictly by source URL.
 */
export function selectHomeRecentUpdates(
  data: Coverage,
  watchlistIds: string[],
  limit = 4,
): HomeUpdateRow[] {
  const watchSet = new Set(watchlistIds.map((x) => x.toLowerCase()));
  const refYear = Number((data.asOf || "2026").slice(0, 4)) || 2026;
  const rows: HomeUpdateRow[] = [];

  for (const c of data.companies) {
    const isWatchlist = watchSet.has(c.id.toLowerCase());
    for (const f of c.filings.slice(0, 3)) {
      if (!f.date || !f.title) continue;
      rows.push({
        id: `upd-sec:${c.id}:${f.date}:${f.title.slice(0, 24)}`,
        dateLabel: formatCatalystDateShort(f.date, refYear),
        rawDate: f.date,
        kind: "SEC filing",
        title: f.title,
        ticker: c.ticker,
        companyId: c.id,
        href:
          "/workspace?" +
          new URLSearchParams({ view: "companies", id: c.id, tab: "filings" }).toString(),
        sourceUrl: f.source,
        isWatchlist,
      });
    }
    for (const d of c.drugs) {
      if (!d.approvalDate || d.approvalDate > data.asOf) continue;
      if (d.approvalDate < `${refYear - 1}-01-01`) continue;
      rows.push({
        id: `upd-fda:${c.id}:${d.application}:${d.name}`,
        dateLabel: formatCatalystDateShort(d.approvalDate, refYear),
        rawDate: d.approvalDate,
        kind: "FDA approval",
        title: `${d.name}${d.regulatoryPathway ? ` (${d.regulatoryPathway})` : ""}`,
        ticker: c.ticker,
        companyId: c.id,
        href:
          "/workspace?" +
          new URLSearchParams({
            view: "companies",
            id: c.id,
            tab: "products",
            drug: d.name,
          }).toString(),
        sourceUrl: d.source,
        isWatchlist,
      });
    }
  }

  for (const t of data.trials) {
    if (!t.date || !t.title) continue;
    rows.push({
      id: `upd-tri:${t.id}`,
      dateLabel: formatCatalystDateShort(t.date, refYear),
      rawDate: t.date,
      kind: "Registry update",
      title: t.title,
      ticker: t.ticker.toUpperCase(),
      companyId: t.ticker,
      href:
        "/workspace?" +
        new URLSearchParams({
          view: "companies",
          id: t.ticker,
          tab: "pipeline",
          trial: t.id,
        }).toString(),
      sourceUrl: t.source,
      isWatchlist: watchSet.has(t.ticker.toLowerCase()),
    });
  }

  rows.sort((a, b) => {
    if (a.isWatchlist !== b.isWatchlist) return a.isWatchlist ? -1 : 1;
    return b.rawDate.localeCompare(a.rawDate) || a.ticker.localeCompare(b.ticker);
  });

  const seen = new Set<string>();
  const out: HomeUpdateRow[] = [];
  for (const r of rows) {
    if (out.length >= limit) break;
    if (seen.has(r.sourceUrl)) continue;
    seen.add(r.sourceUrl);
    out.push(r);
  }
  return out;
}

/**
 * Formats an ISO YYYY-MM-DD date as e.g. "Dec 21, 2026" without timezone drift.
 */
export function formatIsoDateReadable(isoDate: string): string {
  const raw = (isoDate || "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return raw;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = MONTHS_TITLE[monthIdx];
  if (!month || !Number.isFinite(day) || day < 1 || day > 31) return raw;
  return `${month} ${day}, ${year}`;
}

/**
 * Formats an ISO YYYY-MM-DD date as e.g. "Dec 21" without timezone drift.
 */
function formatIsoMonthDay(isoDate: string): string {
  const raw = (isoDate || "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return raw;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = MONTHS_TITLE[monthIdx];
  if (!month || !Number.isFinite(day) || day < 1 || day > 31) return raw;
  return `${month} ${day}`;
}

/**
 * Formats the concise watchlist market-context caption shown directly under
 * "My watchlist" so users see that sparkline period and 1D change differ.
 * Never hardcodes dates, session counts, or freshness labels.
 */
export function formatWatchlistMarketMeta(options: {
  latestDate: string | null;
  isStale: boolean;
  sparkSessions?: number | null;
  hasSparklines?: boolean;
  liveStamp?: {
    isLive: boolean;
    shortTime: string;
    sessionDate: string | null;
    isStale?: boolean;
  } | null;
}): string {
  if (options.liveStamp) {
    const segments: string[] = [];
    if (
      options.hasSparklines !== false &&
      typeof options.sparkSessions === "number" &&
      Number.isFinite(options.sparkSessions) &&
      options.sparkSessions >= 5
    ) {
      const sparkSuffix =
        options.latestDate &&
        options.liveStamp.sessionDate &&
        options.latestDate < options.liveStamp.sessionDate
          ? ` (to ${formatIsoMonthDay(options.latestDate)})`
          : "";
      segments.push(`${Math.floor(options.sparkSessions)}-session trend${sparkSuffix}`);
    }
    segments.push("1D change");
    if (options.liveStamp.isLive) {
      segments.push(`Live IEX · ${options.liveStamp.shortTime}`);
    } else {
      segments.push(
        `IEX ${options.liveStamp.shortTime}${options.liveStamp.isStale ? " · Delayed" : ""}`,
      );
    }
    return segments.join(" · ");
  }

  if (!options.latestDate) return "Market closes unavailable";
  const segments: string[] = [];
  if (
    options.hasSparklines !== false &&
    typeof options.sparkSessions === "number" &&
    Number.isFinite(options.sparkSessions) &&
    options.sparkSessions >= 5
  ) {
    segments.push(`${Math.floor(options.sparkSessions)}-session trend`);
  }
  segments.push("1D change");
  segments.push(`Close ${formatIsoDateReadable(options.latestDate)}`);
  if (options.isStale) {
    segments.push("Delayed");
  }
  return segments.join(" · ");
}

function isUsableCompanyDisplayName(name: string): boolean {
  const compact = name.replace(/\s+/g, "");
  return compact.length >= 2 && !/^(?:the|a|an)$/i.test(name.trim());
}

/**
 * Generic corporate legal-suffix normalization for compact list/mobile display.
 * Contains no hardcoded per-company exceptions; callers preserve the full legal
 * name in accessible attributes (`title`, `aria-label`) and company detail pages.
 */
export function formatCompanyDisplayName(legalName: string): string {
  const original = (legalName || "").trim().replace(/\s+/g, " ");
  if (!original) return "";

  let current = original;
  for (let pass = 0; pass < 4; pass++) {
    const prev = current;

    const withoutEntity = current
      .replace(
        /(?:,\s*|\s+)(?:Public\s+Limited\s+Company|Incorporated|Inc\.?|Corporation|Corp\.?|Limited|Ltd\.?|P\.?L\.?C\.?|N\.?V\.?|S\.?A\.?|S\.?p\.?A\.?|A\/S|L\.?L\.?C\.?|L\.?P\.?|GmbH|K\.?K\.?)\s*$/i,
        "",
      )
      .replace(/[,\s]+$/g, "")
      .trim();
    if (withoutEntity !== current && isUsableCompanyDisplayName(withoutEntity)) {
      current = withoutEntity;
    }

    const withoutShortEu = current
      .replace(/(?:,\s*|\s+)(?:SE|AG|NV|SA|LP|AB)\.?\s*$/, "")
      .replace(/[,\s]+$/g, "")
      .trim();
    if (withoutShortEu !== current && isUsableCompanyDisplayName(withoutShortEu)) {
      current = withoutShortEu;
    }

    if (/&\s+Company$/i.test(current)) {
      const contracted = current.replace(/&\s+Company$/i, "& Co.").trim();
      if (isUsableCompanyDisplayName(contracted)) current = contracted;
    } else if (/(?:,\s*|\s+)and\s+Company$/i.test(current)) {
      const stripped = current
        .replace(/(?:,\s*|\s+)and\s+Company$/i, "")
        .replace(/[,\s]+$/g, "")
        .trim();
      if (isUsableCompanyDisplayName(stripped)) current = stripped;
    } else if (/(?:,\s*|\s+)Company$/i.test(current)) {
      const stripped = current
        .replace(/(?:,\s*|\s+)Company$/i, "")
        .replace(/[,\s]+$/g, "")
        .trim();
      if (isUsableCompanyDisplayName(stripped)) current = stripped;
    } else if (
      /(?:,\s*|\s+)Co\.?$/i.test(current) &&
      !/(?:&|and)\s+Co\.?$/i.test(current)
    ) {
      const stripped = current
        .replace(/(?:,\s*|\s+)Co\.?$/i, "")
        .replace(/[,\s]+$/g, "")
        .trim();
      if (isUsableCompanyDisplayName(stripped)) current = stripped;
    }

    current = current.replace(/[,\s]+$/g, "").trim();
    if (current === prev) break;
  }

  return isUsableCompanyDisplayName(current) ? current : original;
}

/**
 * Ensures keyboard Enter/Space row activation only fires when focus is on
 * the row container itself — never when activating nested child buttons.
 */
export function shouldHandleRowKeyActivation(event: {
  key: string;
  target: unknown;
  currentTarget: unknown;
}): boolean {
  return (
    event.target === event.currentTarget &&
    (event.key === "Enter" || event.key === " ")
  );
}

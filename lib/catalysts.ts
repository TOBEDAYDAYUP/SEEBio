import type { Coverage, RegistryTrial } from "./coverage-types";

export type CatalystDateKind =
  | "primary_completion"
  | "expected_readout"
  | "company_guided"
  | "regulatory_decision"
  | "actual_results"
  | "suspended";

export type CatalystProvenance =
  | "ClinicalTrials.gov Registry"
  | "Model-Inferred Window"
  | "SEC Filing / Company Disclosure"
  | "FDA Official Approval";

export const CATALYST_KIND_META: Record<
  CatalystDateKind,
  {
    kind: CatalystDateKind;
    label: string;
    shortLabel: string;
    badgeClass: string;
    description: string;
  }
> = {
  primary_completion: {
    kind: "primary_completion",
    label: "Primary Completion Date",
    shortLabel: "Primary Completion",
    badgeClass: "badge badge-accent",
    description:
      "ClinicalTrials.gov date when final data for the primary outcome measure is collected — NOT the sponsor press release date. Excludes terminated/withdrawn/suspended trials.",
  },
  expected_readout: {
    kind: "expected_readout",
    label: "Expected Data Readout",
    shortLabel: "Est. Readout (Inferred)",
    badgeClass: "badge badge-neutral",
    description:
      "Model-inferred topline announcement window after Primary Completion (+2–4 mo for Phase 2/3, +1–3 mo for Phase 1) for database lock and unblinding. Not a company commitment.",
  },
  company_guided: {
    kind: "company_guided",
    label: "Company-Guided Catalyst",
    shortLabel: "SEC / Guided",
    badgeClass: "badge badge-accent",
    description:
      "SEC filing (8-K / 10-K / 10-Q) that explicitly states a future target milestone date or quarter (e.g., Q2 2027, 2H 2027, YYYY-MM-DD). Vague status updates are excluded.",
  },
  regulatory_decision: {
    kind: "regulatory_decision",
    label: "Regulatory Decision Date",
    shortLabel: "FDA Approval",
    badgeClass: "badge badge-up",
    description: "Official FDA Drugs@FDA approval decision date.",
  },
  actual_results: {
    kind: "actual_results",
    label: "Actual Primary Completion / Results",
    shortLabel: "Actual Completed",
    badgeClass: "badge badge-neutral",
    description:
      "ClinicalTrials.gov ACTUAL primary completion date on a completed study. Verify sponsor press releases or CT.gov Results tab for public readout.",
  },
  suspended: {
    kind: "suspended",
    label: "Suspended Study (Paused)",
    shortLabel: "Suspended",
    badgeClass: "badge badge-down",
    description:
      "Study is temporarily paused/suspended on ClinicalTrials.gov. Excluded from active upcoming catalyst reminders.",
  },
};

export type CatalystEntry = {
  id: string;
  ticker: string;
  companyId: string;
  title: string;
  subtitle: string;
  kind: CatalystDateKind;
  provenance: CatalystProvenance;
  date: string;
  sortDate: string;
  disclosureDate: string | null;
  targetDate: string | null;
  primaryCompletionDate: string | null;
  readoutWindowLabel: string | null;
  readoutStartIso: string | null;
  readoutEndIso: string | null;
  sourceUrl: string;
  trial?: RegistryTrial;
};

const INACTIVE_EXCLUDED_STATUSES = new Set([
  "TERMINATED",
  "WITHDRAWN",
  "COMPLETED",
  "APPROVED_FOR_MARKETING",
  "NO_LONGER_AVAILABLE",
]);

function addDaysIso(isoDate: string, days: number): string | null {
  const ms = Date.parse(isoDate + "T12:00:00Z");
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Shift a catalyst ISO date once by `delayMonths` (mean Gregorian month 30.4375 days).
 * Unified with Cash Runway headroom and once-per-program MCTS / Static rNPV delay semantics.
 */
export function shiftIsoByMonths(
  isoDate: string | null | undefined,
  delayMonths: number,
): string | null {
  if (!isoDate || !Number.isFinite(delayMonths)) return null;
  const base = isoDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base)) return null;
  if (delayMonths <= 0) return base;
  return addDaysIso(base, Math.round(delayMonths * 30.4375));
}

/**
 * Infer an approximate topline readout window after ClinicalTrials.gov
 * Primary Completion Date (strictly labeled Model-Inferred Window).
 */
export function inferReadoutWindow(
  primaryCompletionIso: string,
  phase: string,
): { windowLabel: string; startIso: string; endIso: string } | null {
  const isLate = /PHASE\s*[23]/i.test(phase);
  const startDays = isLate ? 60 : 30;
  const endDays = isLate ? 120 : 90;
  const startIso = addDaysIso(primaryCompletionIso, startDays);
  const endIso = addDaysIso(primaryCompletionIso, endDays);
  if (!startIso || !endIso) return null;
  return {
    windowLabel: `${startIso.slice(0, 7)} – ${endIso.slice(0, 7)} (Est. +${isLate ? "2–4" : "1–3"}m)`,
    startIso,
    endIso,
  };
}

const CATALYST_FILING_RE =
  /\b(pdufa|topline|top-line|readout|phase\s*[123]\b|pivotal|bla\b|nda\b|fda\s+decision|fda\s+approval)\b/i;

const MONTH_MAP: Record<string, string> = {
  jan: "01", january: "01",
  feb: "02", february: "02",
  mar: "03", march: "03",
  apr: "04", april: "04",
  may: "05",
  jun: "06", june: "06",
  jul: "07", july: "07",
  aug: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", october: "10",
  nov: "11", november: "11",
  dec: "12", december: "12",
};

/**
 * Extract an explicit future target date/quarter/half from disclosure text.
 * Returns null if no explicit future date is stated (prevents vague "Phase 3 update" false alerts).
 */
export function extractExplicitFutureTarget(
  text: string,
  asOfIso: string,
): string | null {
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch && isoMatch[1] >= asOfIso) return isoMatch[1];

  const qMatch = text.match(/\bQ([1-4])\s*(20\d{2})\b/i);
  if (qMatch) {
    const qEndMonth = ["03", "06", "09", "12"][Number(qMatch[1]) - 1];
    const qEnd = `${qMatch[2]}-${qEndMonth}-28`;
    if (qEnd >= asOfIso) return `Q${qMatch[1]} ${qMatch[2]}`;
  }

  const hMatch = text.match(/\b([12])H\s*(20\d{2})\b/i) || text.match(/\bH([12])\s*(20\d{2})\b/i);
  if (hMatch) {
    const half = hMatch[1];
    const yr = hMatch[2];
    const hEnd = half === "1" ? `${yr}-06-30` : `${yr}-12-31`;
    if (hEnd >= asOfIso) return `${half}H ${yr}`;
  }

  const mMatch = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i,
  );
  if (mMatch) {
    const mm = MONTH_MAP[mMatch[1].toLowerCase()];
    const endIso = `${mMatch[2]}-${mm}-28`;
    if (mm && endIso >= asOfIso) return `${mMatch[2]}-${mm}`;
  }
  return null;
}

export function buildCatalystTimeline(data: Coverage): CatalystEntry[] {
  const out: CatalystEntry[] = [];
  const asOf = data.asOf;
  const companyMap = new Map(data.companies.map((c) => [c.id, c]));

  for (const t of data.trials) {
    const statusUpper = (t.status || "").toUpperCase();

    // Suspended studies are isolated in their own paused bucket — never in upcoming reminders
    if (statusUpper === "SUSPENDED") {
      out.push({
        id: `susp:${t.id}`,
        ticker: t.ticker.toUpperCase(),
        companyId: t.ticker,
        title: t.title,
        subtitle: `${t.id} · Paused/Suspended on ClinicalTrials.gov`,
        kind: "suspended",
        provenance: "ClinicalTrials.gov Registry",
        date: t.completion || t.date,
        sortDate: t.date,
        disclosureDate: t.date,
        targetDate: null,
        primaryCompletionDate: t.completion,
        readoutWindowLabel: null,
        readoutStartIso: null,
        readoutEndIso: null,
        sourceUrl: t.source,
        trial: t,
      });
      continue;
    }

    // Strictly exclude TERMINATED / WITHDRAWN / inactive trials from future reminders
    if (
      t.certainty === "ESTIMATED" &&
      t.completion &&
      t.completion >= asOf &&
      !INACTIVE_EXCLUDED_STATUSES.has(statusUpper)
    ) {
      const inferred = inferReadoutWindow(t.completion, t.phase || "");
      const condText =
        t.conditions.slice(0, 2).join(", ") || "Unspecified condition";
      out.push({
        id: `pcd:${t.id}`,
        ticker: t.ticker.toUpperCase(),
        companyId: t.ticker,
        title: t.title,
        subtitle: `${t.id} · ${condText}`,
        kind: "primary_completion",
        provenance: "ClinicalTrials.gov Registry",
        date: t.completion,
        sortDate: t.completion,
        disclosureDate: t.date,
        targetDate: t.completion,
        primaryCompletionDate: t.completion,
        readoutWindowLabel: inferred?.windowLabel ?? null,
        readoutStartIso: inferred?.startIso ?? null,
        readoutEndIso: inferred?.endIso ?? null,
        sourceUrl: t.source,
        trial: t,
      });
      if (inferred) {
        out.push({
          id: `readout:${t.id}`,
          ticker: t.ticker.toUpperCase(),
          companyId: t.ticker,
          title: t.title,
          subtitle: `${t.id} · Rule-based window after ${t.completion} primary completion`,
          kind: "expected_readout",
          provenance: "Model-Inferred Window",
          date: inferred.windowLabel,
          sortDate: inferred.startIso,
          disclosureDate: t.date,
          targetDate: null,
          primaryCompletionDate: t.completion,
          readoutWindowLabel: inferred.windowLabel,
          readoutStartIso: inferred.startIso,
          readoutEndIso: inferred.endIso,
          sourceUrl: t.source,
          trial: t,
        });
      }
    } else if (
      t.certainty === "ACTUAL" &&
      t.completion &&
      statusUpper === "COMPLETED"
    ) {
      const ageDays =
        (Date.parse(asOf + "T12:00:00Z") -
          Date.parse(t.completion + "T12:00:00Z")) /
        86_400_000;
      if (Number.isFinite(ageDays) && ageDays >= -30 && ageDays <= 1095) {
        out.push({
          id: `actual:${t.id}`,
          ticker: t.ticker.toUpperCase(),
          companyId: t.ticker,
          title: t.title,
          subtitle: `${t.id} · Completed — check CT.gov Results & sponsor PR`,
          kind: "actual_results",
          provenance: "ClinicalTrials.gov Registry",
          date: t.completion,
          sortDate: t.completion,
          disclosureDate: t.date,
          targetDate: t.completion,
          primaryCompletionDate: t.completion,
          readoutWindowLabel: null,
          readoutStartIso: null,
          readoutEndIso: null,
          sourceUrl: t.source,
          trial: t,
        });
      }
    }
  }

  // 2. Official FDA Regulatory Decision Dates (recent approvals within last 18 months)
  const cutoff18m = addDaysIso(asOf, -548) || "2025-01-01";
  for (const c of data.companies) {
    for (const d of c.drugs) {
      if (d.approvalDate && d.approvalDate >= cutoff18m && d.approvalDate <= asOf) {
        const pathway = d.regulatoryPathway || d.applType || "FDA";
        out.push({
          id: `fda:${c.id}:${d.application}:${d.name}`,
          ticker: c.ticker,
          companyId: c.id,
          title: `${d.name}${d.referenceProduct ? ` (Ref: ${d.referenceProduct})` : ""}`,
          subtitle: `${pathway} · Appl #${d.application}${d.ingredient ? ` · ${d.ingredient}` : ""}`,
          kind: "regulatory_decision",
          provenance: "FDA Official Approval",
          date: d.approvalDate,
          sortDate: d.approvalDate,
          disclosureDate: d.approvalDate,
          targetDate: d.approvalDate,
          primaryCompletionDate: null,
          readoutWindowLabel: null,
          readoutStartIso: null,
          readoutEndIso: null,
          sourceUrl: d.source,
        });
      }
    }

    // 3. Company-Guided SEC Catalysts: ONLY emit when text explicitly states a future date/quarter
    for (const f of c.filings) {
      if (!CATALYST_FILING_RE.test(f.title)) continue;
      const explicitTarget = extractExplicitFutureTarget(f.title, asOf);
      if (!explicitTarget) continue;
      out.push({
        id: `sec:${c.id}:${f.date}:${f.title.slice(0, 32)}`,
        ticker: c.ticker,
        companyId: c.id,
        title: f.title,
        subtitle: `${companyMap.get(c.id)?.name || c.ticker} · Disclosed ${f.date}`,
        kind: "company_guided",
        provenance: "SEC Filing / Company Disclosure",
        date: explicitTarget,
        sortDate: /^\d{4}-\d{2}-\d{2}$/.test(explicitTarget)
          ? explicitTarget
          : f.date,
        disclosureDate: f.date,
        targetDate: explicitTarget,
        primaryCompletionDate: null,
        readoutWindowLabel: null,
        readoutStartIso: null,
        readoutEndIso: null,
        sourceUrl: f.source,
      });
    }
  }

  return out;
}

/**
 * Pure helper for R04 grouped catalyst pagination/expansion.
 * Keeps initial view capped at 12 while guaranteeing full access to all items.
 */
export function sliceGroupItems<T>(
  items: T[],
  limit = 12,
  step = 25,
  defaultLimit = 12,
): {
  visibleItems: T[];
  visibleCount: number;
  totalCount: number;
  remaining: number;
  canExpand: boolean;
  canCollapse: boolean;
  nextLimit: number;
} {
  const totalCount = items.length;
  const safeLimit = Math.max(defaultLimit, Math.floor(limit));
  const visibleItems = items.slice(0, safeLimit);
  const visibleCount = visibleItems.length;
  const remaining = Math.max(0, totalCount - visibleCount);
  return {
    visibleItems,
    visibleCount,
    totalCount,
    remaining,
    canExpand: remaining > 0,
    canCollapse: safeLimit > defaultLimit && totalCount > defaultLimit,
    nextLimit: Math.min(totalCount, safeLimit + step),
  };
}

import type { RegistryTrial } from "./coverage-types";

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

const ACRONYMS = new Set([
  "DNA",
  "RNA",
  "MRNA",
  "SIRNA",
  "AI",
  "ML",
  "US",
  "UK",
  "EU",
  "FDA",
  "IV",
  "CNS",
  "ADC",
  "CAR",
  "GLP",
]);

const GENERIC_CONDITIONS = new Set([
  "healthy",
  "healthy volunteers",
  "healthy volunteer",
  "healthy subjects",
  "healthy adults",
  "healthy participants",
  "normal",
  "none",
  "not applicable",
  "pharmacokinetics",
]);

const NON_ASSET_INTERVENTIONS = new Set([
  "placebo",
  "saline",
  "normal saline",
  "sodium chloride",
  "standard of care",
  "soc",
  "best supportive care",
]);

const INACTIVE_STATUSES = new Set([
  "COMPLETED",
  "TERMINATED",
  "WITHDRAWN",
  "SUSPENDED",
  "UNKNOWN",
]);

function titleCaseToken(word: string): string {
  const upper = word.toUpperCase();
  if (ACRONYMS.has(upper) || upper === "R&D") return upper;
  if (/^[A-Z0-9-]+\d/.test(word)) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Normalizes shouty ALL-CAPS Nasdaq industry labels into calm editorial text.
 */
export function formatSectorLabel(raw: string | undefined | null): string | null {
  const cleaned = (raw || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return null;
  const parts = cleaned
    .split(/\s*[:;/]\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) =>
      segment
        .split(/\s+/)
        .map((w) => {
          const lower = w.toLowerCase();
          if (lower === "and" || lower === "of" || lower === "for" || lower === "in") {
            return lower;
          }
          return titleCaseToken(w);
        })
        .join(" "),
    );
  if (!parts.length) return null;
  // Ensure first char of first part is capitalized
  parts[0] = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  return parts.join(" · ");
}

/**
 * Extracts at most one concise sentence (or word-bounded preview) so Overview
 * never displays a wall of corporate PR prose.
 */
export function extractConciseLead(
  description: string | undefined | null,
  maxChars = 155,
): { lead: string; hasMore: boolean } {
  const normalized = (description || "").trim().replace(/\s+/g, " ");
  if (!normalized) return { lead: "", hasMore: false };

  // Split at first sentence terminator followed by whitespace + capital/digit
  const sentMatch = normalized.match(/^(.+?[.!?])(?:\s+(?=[A-Z0-9"'(])|$)/);
  const firstSentence = sentMatch ? sentMatch[1].trim() : normalized;

  if (firstSentence.length <= maxChars) {
    return {
      lead: firstSentence,
      hasMore: normalized.length > firstSentence.length + 1,
    };
  }

  // Word-bounded trim when the first sentence itself is too long
  const cut = firstSentence.slice(0, maxChars - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const shortened = (lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut)
    .replace(/[,;:\s-]+$/, "")
    .trim();
  return {
    lead: shortened + "…",
    hasMore: true,
  };
}

/**
 * Returns top real clinical focus conditions across a company's trials,
 * excluding generic non-disease entries like "Healthy Volunteers".
 */
export function extractFocusAreas(
  trials: RegistryTrial[],
  limit = 4,
): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const t of trials) {
    const seenInTrial = new Set<string>();
    for (const raw of t.conditions || []) {
      const label = (raw || "").trim().replace(/\s+/g, " ");
      const key = label.toLowerCase();
      if (!label || GENERIC_CONDITIONS.has(key) || seenInTrial.has(key)) continue;
      seenInTrial.add(key);
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { label, count: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((x) => x.label);
}

/**
 * Counts trials that are still active/ongoing (excludes completed, terminated,
 * withdrawn, suspended, and unknown statuses).
 */
export function countActiveTrials(trials: RegistryTrial[]): number {
  let n = 0;
  for (const t of trials) {
    const st = (t.status || "").trim().toUpperCase();
    if (st && !INACTIVE_STATUSES.has(st)) n += 1;
  }
  return n;
}

/**
 * Formats an ISO/partial date while strictly preserving original precision.
 */
export function formatShortDatePreservePrecision(
  dateStr: string | null | undefined,
  referenceYear = 2026,
): string {
  const raw = (dateStr || "").trim();
  if (!raw) return "TBD";
  const exact = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (exact) {
    const yr = Number(exact[1]);
    const mo = Number(exact[2]) - 1;
    const day = Number(exact[3]);
    const label = `${MONTHS_SHORT[mo] || exact[2]} ${day}`;
    return yr > referenceYear + 1 || yr < referenceYear - 1
      ? `${label}, ${yr}`
      : label;
  }
  const monthOnly = raw.match(/^(\d{4})-(\d{2})$/);
  if (monthOnly) {
    const mo = Number(monthOnly[2]) - 1;
    return `${MONTHS_SHORT[mo] || monthOnly[2]} ${monthOnly[1]}`;
  }
  if (/^(Q[1-4]|[12]H)\s+20\d{2}$/i.test(raw)) return raw.toUpperCase();
  return raw;
}

export type CompanyMilestoneRow = {
  id: string;
  dateLabel: string;
  rawDate: string;
  phaseLabel: string;
  title: string;
  primaryAsset: string | null;
  condition: string | null;
  href: string;
};

function formatPhase(phase: string | null | undefined): string {
  if (!phase || phase === "NA") return "Clinical";
  return phase
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/phase\s*(\d)/gi, "Phase $1")
    .replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Selects up to `limit` active clinical pipeline milestones for a company Overview.
 * Excludes completed, terminated, withdrawn, and suspended trials.
 */
export function selectCompanyMilestones(
  companyId: string,
  trials: RegistryTrial[],
  asOf: string,
  limit = 4,
): CompanyMilestoneRow[] {
  const refYear = Number((asOf || "2026").slice(0, 4)) || 2026;
  const active = trials.filter((t) => {
    const st = (t.status || "").trim().toUpperCase();
    return Boolean(st) && !INACTIVE_STATUSES.has(st);
  });

  const upcoming = active
    .filter((t) => Boolean(t.completion) && (t.completion as string) >= asOf)
    .sort((a, b) => (a.completion || "").localeCompare(b.completion || ""));
  const pool =
    upcoming.length > 0
      ? upcoming
      : [...active].sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  return pool.slice(0, limit).map((t) => {
    const rawDate = t.completion && t.completion >= asOf ? t.completion : t.date;
    const primaryAsset =
      t.ownershipAudit?.selected?.name ||
      (t.interventions || []).find((x) => {
        const clean = x.trim().toLowerCase();
        return clean && !NON_ASSET_INTERVENTIONS.has(clean) && !clean.startsWith("placebo");
      }) ||
      null;
    const condition =
      (t.conditions || []).find(
        (c) => c.trim() && !GENERIC_CONDITIONS.has(c.trim().toLowerCase()),
      ) || null;
    const params = new URLSearchParams({
      view: "companies",
      id: companyId,
      tab: "pipeline",
      trial: t.id,
    });
    return {
      id: t.id,
      dateLabel: formatShortDatePreservePrecision(rawDate, refYear),
      rawDate: rawDate || "",
      phaseLabel: formatPhase(t.phase),
      title: t.title,
      primaryAsset: primaryAsset ? primaryAsset.trim() : null,
      condition: condition ? condition.trim() : null,
      href: "/workspace?" + params.toString(),
    };
  });
}

import type { Coverage, RegistryTrial } from "./coverage-types";

export type CatalystDateKind =
  | "primary_completion"
  | "expected_readout"
  | "company_guided"
  | "regulatory_decision"
  | "actual_results";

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
      "ClinicalTrials.gov date when final data for the primary outcome measure is collected — NOT the sponsor press release date.",
  },
  expected_readout: {
    kind: "expected_readout",
    label: "Expected Data Readout",
    shortLabel: "Est. Readout",
    badgeClass: "badge badge-neutral",
    description:
      "Model-inferred topline announcement window after Primary Completion (+2–4 mo for Phase 2/3, +1–3 mo for Phase 1) for database lock and unblinding.",
  },
  company_guided: {
    kind: "company_guided",
    label: "Company-Guided Catalyst",
    shortLabel: "SEC / Guided",
    badgeClass: "badge badge-accent",
    description:
      "Event disclosed in an SEC filing (8-K / 10-K / 10-Q) referencing clinical readouts, PDUFA, BLA, NDA, or FDA milestones.",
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
  primaryCompletionDate: string | null;
  readoutWindowLabel: string | null;
  readoutStartIso: string | null;
  readoutEndIso: string | null;
  sourceUrl: string;
  trial?: RegistryTrial;
};

function addDaysIso(isoDate: string, days: number): string | null {
  const ms = Date.parse(isoDate + "T12:00:00Z");
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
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
  /\b(pdufa|topline|top-line|readout|phase\s*[123]\b|pivotal|clinical\s+trial|fda\s+approval|complete\s+response|crl|bla\b|nda\b|data\s+announcement)\b/i;

export function buildCatalystTimeline(data: Coverage): CatalystEntry[] {
  const out: CatalystEntry[] = [];
  const asOf = data.asOf;
  const companyMap = new Map(data.companies.map((c) => [c.id, c]));

  // 1. Upcoming Estimated Primary Completion Dates + paired Expected Data Readout Window
  for (const t of data.trials) {
    if (
      t.certainty === "ESTIMATED" &&
      t.completion &&
      t.completion >= asOf
    ) {
      const inferred = inferReadoutWindow(t.completion, t.phase || "");
      const condText = t.conditions.slice(0, 2).join(", ") || "Unspecified condition";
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
          subtitle: `${t.id} · Inferred after ${t.completion} primary completion`,
          kind: "expected_readout",
          provenance: "Model-Inferred Window",
          date: inferred.windowLabel,
          sortDate: inferred.startIso,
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
      t.status === "COMPLETED"
    ) {
      // Only surface reasonably recent completed studies (within ~3 years)
      const ageDays = (Date.parse(asOf + "T12:00:00Z") - Date.parse(t.completion + "T12:00:00Z")) / 86_400_000;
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
          primaryCompletionDate: null,
          readoutWindowLabel: null,
          readoutStartIso: null,
          readoutEndIso: null,
          sourceUrl: d.source,
        });
      }
    }

    // 3. Company-Guided / Disclosed SEC Catalysts (strictly honest — only matching filings!)
    for (const f of c.filings) {
      if (CATALYST_FILING_RE.test(f.title)) {
        out.push({
          id: `sec:${c.id}:${f.date}:${f.title.slice(0, 32)}`,
          ticker: c.ticker,
          companyId: c.id,
          title: f.title,
          subtitle: `${companyMap.get(c.id)?.name || c.ticker} · Disclosed SEC filing`,
          kind: "company_guided",
          provenance: "SEC Filing / Company Disclosure",
          date: f.date,
          sortDate: f.date,
          primaryCompletionDate: null,
          readoutWindowLabel: null,
          readoutStartIso: null,
          readoutEndIso: null,
          sourceUrl: f.source,
        });
      }
    }
  }

  return out;
}

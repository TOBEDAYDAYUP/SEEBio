export type TrialDiffSeverity =
  | "Informational"
  | "Minor"
  | "Moderate"
  | "Material"
  | "Critical"
  | "Requires Review";

export type TrialSnapshotInput = {
  nctId: string;
  ticker?: string | null;
  versionHash: string;
  status?: string | null;
  phase?: string | null;
  enrollment?: number | null;
  primaryCompletionDate?: string | null;
  sponsor?: string | null;
  collaborators?: string[];
};

export type TrialDiffRecord = {
  nctId: string;
  ticker: string | null;
  fromVersionHash: string;
  toVersionHash: string;
  fieldName: string;
  previousValue: string | null;
  currentValue: string | null;
  dateShiftDays: number | null;
  severity: TrialDiffSeverity;
  observedFact: string;
  possibleInterpretations: string[];
  financialRelevance: string;
  uncertaintyNote: string;
  detectedAt: string;
};

const NON_CAUSAL_NOTE =
  "Registry updates reflect factual record changes only. Delays, enrollment increases, or site changes do not by themselves establish efficacy failure or success.";

function parseIsoMs(s?: string | null): number | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const ms = Date.parse(s.slice(0, 10) + "T00:00:00Z");
  return Number.isFinite(ms) ? ms : null;
}

export function diffTrialSnapshots(
  prev: TrialSnapshotInput,
  curr: TrialSnapshotInput,
  detectedAt: string,
): TrialDiffRecord[] {
  if (prev.versionHash === curr.versionHash) return [];
  const diffs: TrialDiffRecord[] = [];

  const push = (
    fieldName: string,
    previousValue: string | null,
    currentValue: string | null,
    severity: TrialDiffSeverity,
    possibleInterpretations: string[],
    financialRelevance: string,
    dateShiftDays: number | null = null,
  ) => {
    if (previousValue === currentValue) return;
    diffs.push({
      nctId: curr.nctId,
      ticker: curr.ticker ?? prev.ticker ?? null,
      fromVersionHash: prev.versionHash,
      toVersionHash: curr.versionHash,
      fieldName,
      previousValue,
      currentValue,
      dateShiftDays,
      severity,
      observedFact: `${fieldName} changed from ${previousValue ?? "null"} to ${currentValue ?? "null"}.`,
      possibleInterpretations,
      financialRelevance,
      uncertaintyNote: NON_CAUSAL_NOTE,
      detectedAt,
    });
  };

  const oldSt = (prev.status ?? "").toUpperCase();
  const newSt = (curr.status ?? "").toUpperCase();
  if (oldSt !== newSt) {
    if (["SUSPENDED", "TERMINATED", "WITHDRAWN"].includes(newSt)) {
      push(
        "status",
        oldSt || null,
        newSt || null,
        "Critical",
        ["Safety or futility pause", "Commercial reprioritization", "Funding or enrollment constraints"],
        "Potential program halt or discontinuation; review cash burn allocation and catalyst timeline.",
      );
    } else if (newSt === "COMPLETED") {
      push(
        "status",
        oldSt || null,
        newSt || null,
        "Material",
        ["Data collection finished", "Pending topline results announcement"],
        "Monitor official IR/SEC disclosures for results (completion does not imply positive efficacy).",
      );
    } else {
      push(
        "status",
        oldSt || null,
        newSt || null,
        "Moderate",
        ["Operational recruitment update", "Protocol transition"],
        "Review enrollment pacing and expected catalyst date.",
      );
    }
  }

  if ((prev.primaryCompletionDate ?? null) !== (curr.primaryCompletionDate ?? null)) {
    const a = parseIsoMs(prev.primaryCompletionDate);
    const b = parseIsoMs(curr.primaryCompletionDate);
    const shift = a !== null && b !== null ? Math.round((b - a) / 86_400_000) : null;
    const absShift = shift !== null ? Math.abs(shift) : 0;
    const sev: TrialDiffSeverity =
      absShift >= 180
        ? "Material"
        : absShift >= 60
          ? "Moderate"
          : absShift >= 1
            ? "Minor"
            : "Requires Review";
    push(
      "primaryCompletionDate",
      prev.primaryCompletionDate ?? null,
      curr.primaryCompletionDate ?? null,
      sev,
      shift !== null && shift > 0
        ? ["Slower enrollment or event accrual", "Protocol amendment", "Administrative schedule refresh"]
        : ["Accelerated enrollment", "Event-driven timing pulled forward", "Precision refinement"],
      shift !== null
        ? `Primary completion shifted by ${shift > 0 ? "+" : ""}${shift}d; evaluate cash runway headroom and R&D cost impact.`
        : "Date format or precision changed; review manually.",
      shift,
    );
  }

  if ((prev.enrollment ?? null) !== (curr.enrollment ?? null)) {
    const oldE = prev.enrollment ?? null;
    const newE = curr.enrollment ?? null;
    const pct =
      oldE !== null && newE !== null && oldE > 0
        ? ((newE - oldE) / oldE) * 100
        : null;
    const sev: TrialDiffSeverity = pct !== null && Math.abs(pct) >= 25 ? "Moderate" : "Minor";
    push(
      "enrollment",
      oldE === null ? null : String(oldE),
      newE === null ? null : String(newE),
      sev,
      ["Sample-size re-estimation", "Added cohort or arm", "Updated actual vs target count"],
      pct !== null
        ? `Enrollment changed by ${pct > 0 ? "+" : ""}${pct.toFixed(1)}%; may affect trial cost and timeline.`
        : "Enrollment updated.",
    );
  }

  if ((prev.phase ?? null) !== (curr.phase ?? null)) {
    push(
      "phase",
      prev.phase ?? null,
      curr.phase ?? null,
      "Material",
      ["Phase reclassification or seamless expansion"],
      "Affects applicable historical PoS benchmark.",
    );
  }

  if ((prev.sponsor ?? null) !== (curr.sponsor ?? null)) {
    push(
      "sponsor",
      prev.sponsor ?? null,
      curr.sponsor ?? null,
      "Material",
      ["Asset acquisition or licensing transfer", "Subsidiary reassignment"],
      "Re-verify economic rights before attributing trial value.",
    );
  }

  const prevCols = JSON.stringify([...(prev.collaborators ?? [])].sort());
  const currCols = JSON.stringify([...(curr.collaborators ?? [])].sort());
  if (prevCols !== currCols) {
    push(
      "collaborators",
      prevCols,
      currCols,
      "Moderate",
      ["New partner or academic collaborator", "Partnership conclusion"],
      "Check SEC filings for cost/profit sharing implications.",
    );
  }

  return diffs;
}

"use client";

import { useEffect, useState } from "react";

type TrialDiff = {
  diff_id: string;
  field_name: string;
  previous_value: string | null;
  current_value: string | null;
  date_shift_days: number | null;
  severity: string;
  observed_fact: string;
  uncertainty_note: string;
  detected_at: string;
};

type TrialVersion = {
  version_id: string;
  captured_at: string;
  source_updated_at: string | null;
  status: string | null;
  phase: string | null;
  primary_completion_date: string | null;
};

export function TrialHistoryPanel({ nctId }: { nctId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [versions, setVersions] = useState<TrialVersion[]>([]);
  const [diffs, setDiffs] = useState<TrialDiff[]>([]);

  useEffect(() => {
    if (!open || !nctId) return;
    const ctrl = new AbortController();
    setLoading(true);
    setLoadError(null);
    fetch(`/api/v1/trials/${encodeURIComponent(nctId)}/changes`, { signal: ctrl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (ctrl.signal.aborted) return;
        setDiffs(Array.isArray(d?.data) ? d.data : []);
        setVersions(Array.isArray(d?.filters?.versions) ? d.filters.versions : []);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load trial history.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [open, nctId]);

  return (
    <details
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      style={{ marginTop: "6px", fontSize: "12px" }}
    >
      <summary style={{ cursor: "pointer", color: "var(--muted)" }}>
        Registry change history ({nctId})
      </summary>
      <div style={{ marginTop: "6px", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }}>
        {loading && <span className="muted">Loading snapshots…</span>}
        {!loading && loadError && <span style={{ color: "#991b1b" }}>Could not load snapshot history ({loadError}).</span>}
        {!loading && !loadError && diffs.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: "16px", display: "grid", gap: "4px" }}>
            {diffs.map((df) => (
              <li key={df.diff_id}>
                <strong>{df.field_name}</strong>: {df.previous_value || "—"} → {df.current_value || "—"}
                {df.date_shift_days != null ? ` (${df.date_shift_days > 0 ? "+" : ""}${df.date_shift_days}d)` : ""}
                <div className="muted" style={{ fontSize: "11px" }}>{df.uncertainty_note}</div>
              </li>
            ))}
          </ul>
        )}
        {!loading && !loadError && diffs.length === 0 && (
          <span className="muted">
            {versions.length} snapshot{versions.length === 1 ? "" : "s"} captured since PIT tracking began ({versions[0]?.source_updated_at || "date N/A"}). No field changes recorded between snapshots yet.
          </span>
        )}
      </div>
    </details>
  );
}

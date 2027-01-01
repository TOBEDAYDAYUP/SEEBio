"use client";

import type { RequestStatus } from "../lib/api-fetch";

export function DataStateBanner({
  status,
  label,
  error,
  lastUpdatedAt,
  sourceFreshness,
  onRetry,
}: {
  status: RequestStatus;
  label: string;
  error?: string | null;
  lastUpdatedAt?: string | null;
  sourceFreshness?: string | null;
  onRetry?: () => void;
}) {
  if (status === "IDLE" || status === "LOADING") {
    return (
      <section className="panel" role="status" style={{ padding: "16px", fontSize: "13px" }}>
        Loading {label}…
      </section>
    );
  }
  if (status === "ERROR") {
    return (
      <section
        className="panel"
        role="alert"
        data-testid="data-state-error"
        style={{
          padding: "16px",
          fontSize: "13px",
          borderColor: "#dc2626",
          background: "#fef2f2",
          color: "#991b1b",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <strong>Unable to load {label}.</strong>{" "}
          <span>{error || "Please try again."}</span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            data-testid="data-state-retry"
            style={{
              padding: "5px 12px",
              borderRadius: "6px",
              border: "1px solid #991b1b",
              background: "#fff",
              color: "#991b1b",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Retry
          </button>
        )}
      </section>
    );
  }
  if (status === "EMPTY") {
    return (
      <section className="panel" data-testid="data-state-empty" style={{ padding: "16px", fontSize: "13px" }}>
        <span className="muted">No data available for {label}.</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            style={{ marginLeft: "10px", padding: "3px 10px", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--surface)", fontSize: "12px", cursor: "pointer" }}
          >
            Refresh
          </button>
        )}
      </section>
    );
  }
  if (status === "STALE" || status === "PARTIAL") {
    return (
      <div
        role="status"
        style={{
          padding: "8px 12px",
          borderRadius: "6px",
          border: "1px solid #fde68a",
          background: "#fffbeb",
          color: "#92400e",
          fontSize: "12px",
        }}
      >
        <strong>{status === "STALE" ? "Stale data:" : "Partial data:"}</strong> {label}
        {sourceFreshness ? ` (as of ${sourceFreshness})` : ""}
        {lastUpdatedAt ? ` · fetched ${lastUpdatedAt.slice(11, 19)} UTC` : ""}
      </div>
    );
  }
  return null;
}

"use client";

import { useEffect, useState } from "react";

type ImpliedResult = {
  feasibilityStatus: string;
  impliedPos: number | null;
  rawImpliedPos: number | null;
  identifiabilityNote: string;
  diagnostic: string;
  upsideFromCurrentUsd: number | null;
  downsideFromCurrentUsd: number | null;
  disclosure: string;
};

type ImpliedResponse = {
  result?: ImpliedResult;
  error?: string;
};

function fmtUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

export function ImpliedPosPanel({
  ticker,
  marketCapUsd,
  cashUsd,
  debtUsd,
}: {
  ticker: string;
  marketCapUsd: number | null;
  cashUsd: number | null;
  debtUsd: number | null;
}) {
  const defaultMktCapM = marketCapUsd != null ? Math.round(marketCapUsd / 1e6) : 1200;
  const defaultOtherNavM =
    cashUsd != null ? Math.round((cashUsd - (debtUsd ?? 0)) / 1e6) : 300;
  const [mktCapM, setMktCapM] = useState(defaultMktCapM);
  const [otherNavM, setOtherNavM] = useState(defaultOtherNavM);
  const [successValM, setSuccessValM] = useState(Math.max(1000, Math.round(defaultMktCapM * 1.4)));
  const [failureValM, setFailureValM] = useState(0);
  const [programCount, setProgramCount] = useState(1);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<ImpliedResult | null>(null);

  useEffect(() => {
    setMktCapM(defaultMktCapM);
    setOtherNavM(defaultOtherNavM);
  }, [ticker, defaultMktCapM, defaultOtherNavM]);

  async function solve() {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/v1/scenarios/implied-probability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marketCapUsd: mktCapM * 1e6,
          otherNetAssetValueUsd: otherNavM * 1e6,
          targetSuccessValueUsd: successValM * 1e6,
          targetFailureValueUsd: failureValM * 1e6,
          activeClinicalProgramCount: Math.max(1, Math.floor(programCount || 1)),
        }),
      });
      const json = (await r.json()) as ImpliedResponse;
      if (!r.ok || !json.result) {
        setErr(json.error || `HTTP ${r.status}`);
        setRes(null);
      } else {
        setRes(json.result);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  const pct = res?.impliedPos != null ? res.impliedPos * 100 : null;
  const rawPct = res?.rawImpliedPos != null ? res.rawImpliedPos * 100 : null;

  return (
    <details className="vf-section" style={{ padding: "18px 20px", border: "1px solid var(--line)", borderRadius: "10px", background: "var(--surface)" }}>
      <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "15px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <span>Implied Clinical Success Probability (Reverse rNPV)</span>
        <span className="muted" style={{ fontSize: "12px", fontWeight: 400 }}>
          {pct != null ? `${pct.toFixed(1)}% implied` : res ? res.feasibilityStatus : "User assumption calculator"}
        </span>
      </summary>

      <div style={{ marginTop: "14px", display: "grid", gap: "14px" }}>
        <p className="muted" style={{ margin: 0, fontSize: "12.5px" }}>
          Solve what conditional probability of success reconciles current equity value with your asset payoffs. Never silently clamped to 0% or 100%. Labeled <strong>USER_ASSUMPTION</strong>.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: "10px" }}>
          {[
            ["Market cap ($M)", mktCapM, setMktCapM],
            ["Other net asset value ($M)", otherNavM, setOtherNavM],
            ["Target success value ($M)", successValM, setSuccessValM],
            ["Target failure value ($M)", failureValM, setFailureValM],
            ["Active clinical programs", programCount, setProgramCount],
          ].map(([label, val, setter]) => (
            <label key={String(label)} style={{ fontSize: "11.5px", display: "grid", gap: "4px" }}>
              {String(label)}
              <input
                type="number"
                value={Number(val)}
                onChange={(e) => (setter as (n: number) => void)(Number(e.target.value) || 0)}
                style={{ padding: "6px 8px", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--bg)", fontVariantNumeric: "tabular-nums" }}
              />
            </label>
          ))}
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={solve} disabled={loading}>
            {loading ? "Solving…" : "Calculate implied probability"}
          </button>
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              setMktCapM(defaultMktCapM);
              setOtherNavM(defaultOtherNavM);
              setSuccessValM(Math.max(1000, Math.round(defaultMktCapM * 1.4)));
              setFailureValM(0);
              setProgramCount(1);
              setRes(null);
              setErr(null);
            }}
          >
            Reset
          </button>
          <span className="badge badge-neutral">USER_ASSUMPTION</span>
        </div>

        {err && <p className="badge badge-down" role="alert" style={{ margin: 0, width: "fit-content" }}>{err}</p>}

        {res && (
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: "12px", display: "grid", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: "14px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "26px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {pct != null ? `${pct.toFixed(1)}%` : rawPct != null ? `${rawPct.toFixed(1)}% (raw)` : "N/A"}
              </span>
              <span className={`badge ${res.feasibilityStatus === "feasible" ? "badge-up" : "badge-down"}`}>
                {res.feasibilityStatus}
              </span>
              <span className="muted" style={{ fontSize: "12px" }}>
                Upside: {fmtUsd(res.upsideFromCurrentUsd)} · Downside: {fmtUsd(res.downsideFromCurrentUsd)}
              </span>
            </div>
            {pct != null && (
              <div style={{ width: "100%", maxWidth: "460px", height: "8px", borderRadius: "999px", background: "var(--line)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${Math.max(0, Math.min(100, pct))}%`,
                    height: "100%",
                    background: "var(--forest, #245B45)",
                  }}
                />
              </div>
            )}
            <p className="muted" style={{ margin: 0, fontSize: "12.5px" }}>{res.diagnostic}</p>
            <p className="muted" style={{ margin: 0, fontSize: "11.5px" }}>{res.identifiabilityNote}</p>
          </div>
        )}
      </div>
    </details>
  );
}

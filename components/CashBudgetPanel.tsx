"use client";

import { useEffect, useMemo, useState } from "react";

type ScheduleRow = {
  quarterIndex: number;
  quarterLabel: string;
  endDateIso: string;
  openingCashUsd: number;
  operatingCashFlowUsd: number;
  debtServiceUsd: number;
  plannedFinancingUsd: number;
  closingCashUsd: number;
  belowFloor: boolean;
  exhausted: boolean;
};

type BudgetScenario = {
  scenario: string;
  status: string;
  burnModeUsed?: string;
  baselineQuarterlyOcfUsd?: number | null;
  effectiveQuarterlyOcfUsd?: number | null;
  minCashFloorUsd?: number;
  startingLiquidityUsd?: number | null;
  exhaustionQuarterIndex?: number | null;
  exhaustionDateIso?: string | null;
  firstBelowFloorQuarterIndex?: number | null;
  schedule?: ScheduleRow[];
};

type CatalystCoverage = {
  catalystId: string;
  title: string;
  date: string;
  monthsUntilCatalyst: number | null;
  status?: string;
  projectedCashAtCatalystUsd?: number | null;
};

type CashRunwayApiPayload = {
  data?: Array<{
    ticker: string;
    name: string;
    provenance: {
      cashDate: string | null;
      cashFiledDate: string | null;
      cashFilingAccn: string | null;
      cashBasis: string | null;
      ocfMethod: string | null;
      ocfQPeriod: string | null;
      ocfIsStale: boolean;
    };
    scenarios: {
      base: BudgetScenario;
      bear: BudgetScenario;
      bull: BudgetScenario;
    };
    catalystCoverage: {
      base: CatalystCoverage[];
      bearPlus6mDelay: CatalystCoverage[];
    };
  }>;
};

function fmtUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 1 : 0,
  }).format(v);
}

export function CashBudgetPanel({ ticker }: { ticker: string }) {
  const [burnMode, setBurnMode] = useState<"latest_quarter" | "trailing_4q_avg" | "conservative_max_burn">("latest_quarter");
  const [minFloorM, setMinFloorM] = useState(0);
  const [activeCase, setActiveCase] = useState<"base" | "bear" | "bull">("base");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<CashRunwayApiPayload | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch(
      `/api/v1/companies/${encodeURIComponent(ticker)}/cash-runway?burnMode=${burnMode}&minCashFloorM=${minFloorM}`,
      { signal: ctrl.signal },
    )
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: CashRunwayApiPayload) => setPayload(d))
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "Failed to load cash budget");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [ticker, burnMode, minFloorM]);

  const row = payload?.data?.[0] ?? null;
  const scen = row?.scenarios[activeCase] ?? null;
  const schedule = scen?.schedule ?? [];
  const runwayLabel =
    scen?.exhaustionQuarterIndex != null
      ? `${(scen.exhaustionQuarterIndex * 3).toFixed(0)} mo (${scen.exhaustionDateIso || ""})`
      : scen?.status === "ok" && (scen.effectiveQuarterlyOcfUsd ?? 0) >= 0
        ? "Self-funded"
        : scen?.status === "ok"
          ? "> 36 mo"
          : scen?.status || "Expand";

  const svg = useMemo(() => {
    if (!schedule.length) return null;
    const w = 680;
    const h = 160;
    const padL = 64;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const vals = schedule.map((p) => p.closingCashUsd);
    const maxV = Math.max(1, ...vals, minFloorM * 1e6);
    const minV = Math.min(0, ...vals);
    const span = Math.max(1, maxV - minV);
    const x = (i: number) => padL + (i / Math.max(1, schedule.length - 1)) * (w - padL - padR);
    const y = (v: number) => padT + (1 - (v - minV) / span) * (h - padT - padB);
    const lineD = schedule.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.closingCashUsd).toFixed(1)}`).join(" ");
    return { w, h, padL, padR, padT, padB, maxV, x, y, lineD, zeroY: y(0), floorY: y(minFloorM * 1e6) };
  }, [schedule, minFloorM]);

  return (
    <details className="vf-section" style={{ padding: "18px 20px", border: "1px solid var(--line)", borderRadius: "10px", background: "var(--surface)" }}>
      <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "15px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <span>Forward Cash Budget &amp; Catalyst Funding Timeline</span>
        <span className="muted" style={{ fontSize: "12px", fontWeight: 400 }}>
          {loading ? "Loading…" : `${runwayLabel} (${activeCase})`}
        </span>
      </summary>

      <div style={{ marginTop: "16px", display: "grid", gap: "14px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "end" }}>
            <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
              Burn basis
              <select value={burnMode} onChange={(e) => setBurnMode(e.target.value as typeof burnMode)} style={{ padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--bg)" }}>
                <option value="latest_quarter">Latest standalone quarter</option>
                <option value="trailing_4q_avg">Trailing 4Q average</option>
                <option value="conservative_max_burn">Conservative (higher burn)</option>
              </select>
            </label>
            <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
              Min cash buffer ($M)
              <input
                type="number"
                min={0}
                step={10}
                value={minFloorM}
                onChange={(e) => setMinFloorM(Math.max(0, Number(e.target.value) || 0))}
                style={{ width: "110px", padding: "6px 10px", borderRadius: "6px", border: "1px solid var(--line)", background: "var(--bg)", fontVariantNumeric: "tabular-nums" }}
              />
            </label>
            <div className="chips">
              {(["base", "bear", "bull"] as const).map((c) => (
                <button key={c} type="button" className="chipbtn" aria-pressed={activeCase === c} onClick={() => setActiveCase(c)}>
                  {c[0].toUpperCase() + c.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              setBurnMode("latest_quarter");
              setMinFloorM(0);
              setActiveCase("base");
            }}
          >
            Reset
          </button>
        </div>

        {loading && <p className="muted" role="status" style={{ margin: 0 }}>Loading verified cash runway projection…</p>}
        {error && <p className="badge badge-down" role="alert" style={{ margin: 0, width: "fit-content" }}>Unable to load cash budget: {error}</p>}

        {!loading && !error && row && scen && (
          <>
            {row.provenance.ocfIsStale && (
              <p className="muted" style={{ margin: 0, fontSize: "12.5px", color: "var(--down)" }}>
                Stale operating cash flow ({row.provenance.ocfQPeriod || "date unavailable"}). Projections are suppressed rather than extrapolated from outdated filings.
              </p>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px", borderTop: "1px solid var(--line)", paddingTop: "12px" }}>
              <div>
                <div className="muted" style={{ fontSize: "11.5px" }}>Starting Liquidity</div>
                <div style={{ fontSize: "19px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                  {fmtUsd(scen.startingLiquidityUsd)}
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: "11.5px" }}>Quarterly Operating CF</div>
                <div style={{ fontSize: "19px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                  {fmtUsd(scen.effectiveQuarterlyOcfUsd)}
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: "11.5px" }}>Projected Runway</div>
                <div style={{ fontSize: "15px", fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>
                  {runwayLabel}
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: "11.5px" }}>Filing Basis</div>
                <div style={{ fontSize: "13px" }}>
                  {row.provenance.cashDate || "—"} · {row.provenance.ocfMethod || "—"}
                </div>
              </div>
            </div>

            {svg ? (
              <div style={{ overflowX: "auto" }}>
                <svg viewBox={`0 0 ${svg.w} ${svg.h}`} width="100%" style={{ maxWidth: "740px", height: "auto", display: "block" }} role="img" aria-label="12-quarter forward cash budget curve">
                  <line x1={svg.padL} x2={svg.w - svg.padR} y1={svg.zeroY} y2={svg.zeroY} stroke="var(--line)" strokeWidth="1" />
                  {minFloorM > 0 && (
                    <line x1={svg.padL} x2={svg.w - svg.padR} y1={svg.floorY} y2={svg.floorY} stroke="#b96d4a" strokeDasharray="4 4" strokeWidth="1" />
                  )}
                  <path d={svg.lineD} fill="none" stroke="var(--forest, #245B45)" strokeWidth="2" />
                  {schedule.map((p, i) => (
                    <g key={p.endDateIso}>
                      <circle cx={svg.x(i)} cy={svg.y(p.closingCashUsd)} r={3} fill={p.exhausted ? "#b42318" : p.belowFloor ? "#b96d4a" : "var(--forest, #245B45)"} />
                      {(i === 0 || i === Math.floor(schedule.length / 2) || i === schedule.length - 1) && (
                        <text x={svg.x(i)} y={svg.h - 6} textAnchor="middle" fontSize="10" fill="var(--muted)">{p.endDateIso.slice(0, 7)}</text>
                      )}
                    </g>
                  ))}
                  <text x={svg.padL - 6} y={svg.padT + 8} textAnchor="end" fontSize="10" fill="var(--muted)">{fmtUsd(svg.maxV)}</text>
                  <text x={svg.padL - 6} y={svg.zeroY + 3} textAnchor="end" fontSize="10" fill="var(--muted)">$0</text>
                </svg>
              </div>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: "13px" }}>
                Cash trajectory unavailable ({scen.status}). Requires fresh unrestricted cash and verified standalone quarterly OCF.
              </p>
            )}

            {row.catalystCoverage.base.length > 0 && (
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Upcoming Milestone</th>
                      <th>Date</th>
                      <th className="num">Projected Cash</th>
                      <th>Coverage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {row.catalystCoverage.base.map((c) => (
                      <tr key={c.catalystId}>
                        <td style={{ maxWidth: "360px" }}>{c.title}</td>
                        <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{c.date}</td>
                        <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>{fmtUsd(c.projectedCashAtCatalystUsd)}</td>
                        <td>
                          <span className={`badge ${String(c.status || "").toLowerCase().includes("funded") ? "badge-up" : "badge-neutral"}`}>
                            {c.status || "Pending"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}

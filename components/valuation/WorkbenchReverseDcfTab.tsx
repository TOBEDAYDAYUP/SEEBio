"use client";

import { formatCompactUsd, formatPerShare } from "../../lib/formatters";

export function WorkbenchReverseDcfTab({
  pxRef,
  marketCloseDate,
  reverseDcfMulti,
  fallbackImpliedGrowthPct,
  fallbackNote,
  gapAttribution,
}: {
  pxRef: number | null | undefined;
  marketCloseDate: string | null;
  reverseDcfMulti?: {
    impliedRevenueGrowthPct: number | null;
    impliedOperatingMarginPct: number | null;
    impliedTerminalGrowthPct: number | null;
    impliedYear5FcfUsd: number | null;
    impliedCommercialPerformanceNote: string;
  };
  fallbackImpliedGrowthPct: number | null | undefined;
  fallbackNote?: string;
  gapAttribution?: {
    rawGapPctVsModel: number | null;
    keyDrivers: string[];
    missingAssets: string[];
    structuralUncertainty: string[];
    disclaimer: string;
  } | null;
}) {
  return (
    <div style={{ display: "grid", gap: "12px", fontSize: "13px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px", paddingBottom: "10px", borderBottom: "1px solid var(--line)" }}>
        <div>
          <div className="muted small">Market-Implied 5Y Growth</div>
          <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {reverseDcfMulti?.impliedRevenueGrowthPct !== null && reverseDcfMulti?.impliedRevenueGrowthPct !== undefined
              ? `${reverseDcfMulti.impliedRevenueGrowthPct.toFixed(2)}%`
              : fallbackImpliedGrowthPct !== null && fallbackImpliedGrowthPct !== undefined
                ? `${fallbackImpliedGrowthPct.toFixed(2)}%`
                : "N/A"}
          </div>
        </div>
        <div>
          <div className="muted small">Implied EBIT Margin</div>
          <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {reverseDcfMulti?.impliedOperatingMarginPct !== null && reverseDcfMulti?.impliedOperatingMarginPct !== undefined
              ? `${reverseDcfMulti.impliedOperatingMarginPct.toFixed(1)}%`
              : "N/A"}
          </div>
        </div>
        <div>
          <div className="muted small">Implied Terminal g</div>
          <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {reverseDcfMulti?.impliedTerminalGrowthPct !== null && reverseDcfMulti?.impliedTerminalGrowthPct !== undefined
              ? `${reverseDcfMulti.impliedTerminalGrowthPct.toFixed(2)}%`
              : "N/A"}
          </div>
        </div>
        <div>
          <div className="muted small">Implied Year-5 FCF</div>
          <div style={{ fontSize: "16px", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {formatCompactUsd(reverseDcfMulti?.impliedYear5FcfUsd)}
          </div>
        </div>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Reference Market Close: <strong>{formatPerShare(pxRef)}</strong> ({marketCloseDate || "latest"}).{" "}
        {reverseDcfMulti?.impliedCommercialPerformanceNote || fallbackNote || "Reverse DCF is strictly diagnostic — NEVER fed back into forward DCF assumptions."}
      </p>
      {gapAttribution && (
        <div style={{ display: "grid", gap: "8px", padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)" }}>
          <strong>Valuation Gap Attribution (Diagnostic Only — NOT a target price or rating)</strong>
          <div><strong>Key Drivers:</strong> {gapAttribution.keyDrivers.join(" · ")}</div>
          <div><strong>Missing / Unmodeled Assets:</strong> {gapAttribution.missingAssets.join(" · ")}</div>
          <div><strong>Structural Uncertainty:</strong> {gapAttribution.structuralUncertainty.join(" · ")}</div>
          <small className="muted">{gapAttribution.disclaimer}</small>
        </div>
      )}
    </div>
  );
}

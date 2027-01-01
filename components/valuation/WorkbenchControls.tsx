"use client";

import type {
  CashFlowMode,
  CompanyValuationClass,
  TerminalValueMode,
} from "../../lib/institutional-valuation";
import type { GrowthEditMode, GrowthEditorState } from "../../lib/workbench-growth";

export function WorkbenchControls({
  modelClass,
  eligibleClasses,
  onModelClassChange,
  cfMode,
  onCfModeChange,
  termMode,
  onTermModeChange,
  growthState,
  onGrowthStateChange,
  effectiveRates,
  marginDeltaPct,
  onMarginDeltaPctChange,
  waccInputPct,
  waccOverridden,
  onWaccChange,
  termGPct,
  onTermGPctChange,
  raiseM,
  onRaiseMChange,
}: {
  modelClass: CompanyValuationClass;
  eligibleClasses: CompanyValuationClass[];
  onModelClassChange: (v: CompanyValuationClass) => void;
  cfMode: CashFlowMode;
  onCfModeChange: (v: CashFlowMode) => void;
  termMode: TerminalValueMode;
  onTermModeChange: (v: TerminalValueMode) => void;
  growthState: GrowthEditorState;
  onGrowthStateChange: (s: GrowthEditorState) => void;
  effectiveRates: number[];
  marginDeltaPct: number;
  onMarginDeltaPctChange: (v: number) => void;
  waccInputPct: number;
  waccOverridden: boolean;
  onWaccChange: (v: number) => void;
  termGPct: number;
  onTermGPctChange: (v: number) => void;
  raiseM: number;
  onRaiseMChange: (v: number) => void;
}) {
  const inputStyle = {
    padding: "4px 6px",
    border: "1px solid var(--line)",
    borderRadius: "6px",
    background: "var(--surface)",
    fontSize: "11.5px",
  };

  return (
    <div style={{ display: "grid", gap: "10px", padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)", fontSize: "11.5px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(136px, 1fr))", gap: "10px" }}>
        <label style={{ display: "grid", gap: "3px" }}>
          Model Class
          <select value={modelClass} onChange={(e) => onModelClassChange(e.target.value as CompanyValuationClass)} style={inputStyle}>
            {eligibleClasses.map((cls) => (
              <option key={cls} value={cls}>{cls.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Cash Flow / Rate
          <select value={cfMode} onChange={(e) => onCfModeChange(e.target.value as CashFlowMode)} style={inputStyle}>
            <option value="FCFF">FCFF @ WACC</option>
            <option value="FCFE">FCFE @ Cost of Equity</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Terminal Mode
          <select value={termMode} onChange={(e) => onTermModeChange(e.target.value as TerminalValueMode)} style={inputStyle}>
            <option value="GORDON_GROWTH">Gordon Growth</option>
            <option value="EXIT_MULTIPLE">Exit Multiple</option>
            <option value="EXPLICIT_PRODUCT_RUNOFF">Product Run-Off</option>
            <option value="NO_TERMINAL_VALUE">No Terminal Value</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Growth Forecast Mode
          <select
            data-testid="growth-mode-select"
            value={growthState.mode}
            onChange={(e) =>
              onGrowthStateChange({
                ...growthState,
                mode: e.target.value as GrowthEditMode,
              })
            }
            style={inputStyle}
          >
            <option value="ORIGINAL_FORECAST">Original Forecast (Per-Year)</option>
            <option value="PARALLEL_ADJUSTMENT">Parallel Shift (pp)</option>
            <option value="INDIVIDUAL_YEAR">Edit Each Year</option>
            <option value="UNIFORM_OVERRIDE">Uniform Override</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Margin Δ (pp)
          <input type="number" step="0.5" value={marginDeltaPct} onChange={(e) => onMarginDeltaPctChange(Number(e.target.value) || 0)} style={inputStyle} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          WACC (%){waccOverridden ? " *" : ""}
          <input type="number" step="0.25" min="1" max="30" value={waccInputPct} onChange={(e) => onWaccChange(Number(e.target.value) || 8)} style={inputStyle} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Terminal g (%)
          <input type="number" step="0.25" min="-5" max="15" value={termGPct} onChange={(e) => onTermGPctChange(Number(e.target.value) || 0)} style={inputStyle} />
        </label>
        <label style={{ display: "grid", gap: "3px" }}>
          Equity Raise ($M)
          <input type="number" step="50" min="0" value={raiseM} onChange={(e) => onRaiseMChange(Math.max(0, Number(e.target.value) || 0))} style={inputStyle} />
        </label>
      </div>

      {/* Active Per-Year Growth Rate Editor / Readout */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", borderTop: "1px solid var(--line)", paddingTop: "8px" }}>
        {growthState.mode === "ORIGINAL_FORECAST" && (
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }} data-testid="growth-original-readout">
            <span className="muted">Per-year revenue growth:</span>
            {effectiveRates.map((r, i) => (
              <span key={i} className="badge badge-neutral" style={{ fontVariantNumeric: "tabular-nums" }}>
                Y{i + 1}: {(r * 100).toFixed(2)}%
              </span>
            ))}
          </div>
        )}
        {growthState.mode === "PARALLEL_ADJUSTMENT" && (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              Shift all years (pp):
              <input
                type="number"
                step="0.5"
                data-testid="growth-parallel-input"
                value={growthState.parallelDeltaPp}
                onChange={(e) =>
                  onGrowthStateChange({
                    ...growthState,
                    parallelDeltaPp: Number(e.target.value) || 0,
                  })
                }
                style={{ ...inputStyle, width: "76px" }}
              />
            </label>
            <span className="muted" style={{ fontVariantNumeric: "tabular-nums" }}>
              Result: {effectiveRates.map((r, i) => `Y${i + 1} ${(r * 100).toFixed(2)}%`).join(" · ")}
            </span>
          </div>
        )}
        {growthState.mode === "INDIVIDUAL_YEAR" && (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            {growthState.individualRatesPct.map((pctVal, i) => (
              <label key={i} style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                Y{i + 1} (%)
                <input
                  type="number"
                  step="0.25"
                  data-testid={`growth-year-${i + 1}`}
                  value={pctVal}
                  onChange={(e) => {
                    const next = [...growthState.individualRatesPct];
                    next[i] = Number(e.target.value) || 0;
                    onGrowthStateChange({ ...growthState, individualRatesPct: next });
                  }}
                  style={{ ...inputStyle, width: "72px", fontVariantNumeric: "tabular-nums" }}
                />
              </label>
            ))}
          </div>
        )}
        {growthState.mode === "UNIFORM_OVERRIDE" && (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              Uniform Override (% / yr):
              <input
                type="number"
                step="0.5"
                data-testid="growth-uniform-input"
                value={growthState.uniformRatePct}
                onChange={(e) =>
                  onGrowthStateChange({
                    ...growthState,
                    uniformRatePct: Number(e.target.value) || 0,
                  })
                }
                style={{ ...inputStyle, width: "78px" }}
              />
            </label>
            <span className="muted">Overrides original per-year trajectory across all {effectiveRates.length} years.</span>
          </div>
        )}
      </div>
    </div>
  );
}

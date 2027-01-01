"use client";

import type { CorporateDcfOutput } from "../../lib/institutional-valuation";
import { formatCompactUsd, formatPct, formatPerShare } from "../../lib/formatters";

export function WorkbenchSensitivityTab({
  dcfBear,
  dcfBase,
  dcfBull,
}: {
  dcfBear: CorporateDcfOutput | null;
  dcfBase: CorporateDcfOutput;
  dcfBull: CorporateDcfOutput | null;
}) {
  return (
    <div style={{ display: "grid", gap: "12px" }}>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Scenario</th>
              <th className="num">Explicit PV</th>
              <th className="num">Terminal PV</th>
              <th className="num">Operating EV</th>
              <th className="num">Raw Equity</th>
              <th className="num">Diluted $/sh</th>
            </tr>
          </thead>
          <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
            {[
              ["Bear", dcfBear],
              ["Base (Active)", dcfBase],
              ["Bull", dcfBull],
            ].map(([lbl, sc]) => {
              const s = sc as CorporateDcfOutput | null;
              return (
                <tr key={String(lbl)}>
                  <td><strong>{String(lbl)}</strong></td>
                  <td className="num">{formatCompactUsd(s?.explicitCashFlowPvUsd)}</td>
                  <td className="num">{formatCompactUsd(s?.terminal.discountedTerminalValueUsd)}</td>
                  <td className="num">{formatCompactUsd(s?.enterpriseValueUsd)}</td>
                  <td className="num">{formatCompactUsd(s?.rawResidualEquityUsd)}</td>
                  <td className="num"><strong>{formatPerShare(s?.dilutedPerShareRawUsd)}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>
                WACC \{" "}
                {dcfBase.sensitivityMatrix[0]?.[0]?.axis2Type === "EXIT_MULTIPLE"
                  ? "Exit EV/EBITDA"
                  : dcfBase.sensitivityMatrix[0]?.[0]?.axis2Type === "RUNOFF_EROSION"
                    ? "Erosion Rate"
                    : dcfBase.sensitivityMatrix[0]?.[0]?.axis2Type === "NONE"
                      ? "No TV"
                      : "Term g"}
              </th>
              {dcfBase.sensitivityMatrix[0]?.map((cell, ci) => (
                <th key={ci} className="num">
                  {cell.axis2Type === "EXIT_MULTIPLE"
                    ? `${cell.axis2Value.toFixed(1)}x`
                    : cell.axis2Type === "NONE"
                      ? "—"
                      : formatPct(cell.axis2Value, 2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
            {dcfBase.sensitivityMatrix.map((row, ri) => (
              <tr key={ri}>
                <td><strong>{formatPct(row[0]?.wacc, 2)}</strong></td>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className="num"
                    style={ri === 2 && ci === 2 ? { fontWeight: 700, background: "rgba(120,156,137,0.14)" } : undefined}
                  >
                    {cell.valid ? formatPerShare(cell.perShareUsd) : "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Center cell (highlighted) uses the exact same core evaluator as the main model ({formatPerShare(dcfBase.sensitivityMatrix[2]?.[2]?.perShareUsd)} vs main {formatPerShare(dcfBase.dilutedPerShareRawUsd)}) · TV Mode: <strong>{dcfBase.terminal.mode}</strong> · Reinvestment: <strong>{dcfBase.terminal.reinvestmentMode ?? "N/A"}</strong> ({dcfBase.terminal.reinvestmentRatePct !== null ? `${dcfBase.terminal.reinvestmentRatePct.toFixed(1)}%` : "—"}).
      </p>
    </div>
  );
}

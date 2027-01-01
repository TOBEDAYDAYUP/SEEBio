"use client";

import type { CashFlowMode, CorporateDcfOutput } from "../../lib/institutional-valuation";
import { formatCompactUsd } from "../../lib/formatters";

export function WorkbenchDcfTab({
  dcfBase,
  cfMode,
}: {
  dcfBase: CorporateDcfOutput;
  cfMode: CashFlowMode;
}) {
  return (
    <div style={{ display: "grid", gap: "12px" }}>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th className="num">Year</th>
              <th className="num">Revenue</th>
              <th className="num">EBIT</th>
              <th className="num">NOPAT</th>
              <th className="num">+ D&amp;A</th>
              <th className="num">- CapEx</th>
              <th className="num">- ΔNWC</th>
              <th className="num">{cfMode}</th>
              <th className="num">PV</th>
            </tr>
          </thead>
          <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
            {dcfBase.years.map((y) => (
              <tr key={y.year}>
                <td>Year {y.year}</td>
                <td className="num">{formatCompactUsd(y.revenueUsd)}</td>
                <td className="num">{formatCompactUsd(y.ebitUsd)}</td>
                <td className="num">{formatCompactUsd(y.nopatUsd)}</td>
                <td className="num">{formatCompactUsd(y.daUsd)}</td>
                <td className="num">{formatCompactUsd(-y.capexUsd)}</td>
                <td className="num">{formatCompactUsd(-y.deltaNwcUsd)}</td>
                <td className="num"><strong>{formatCompactUsd(y.cashFlowUsd)}</strong></td>
                <td className="num">{formatCompactUsd(y.presentValueUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>OCF → FCFF Reconciliation</th>
              <th className="num">Amount</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
            {dcfBase.ocfToFcffReconciliation.map((r) => (
              <tr key={r.line}>
                <td>{r.line}</td>
                <td className="num">{formatCompactUsd(r.amountUsd)}</td>
                <td className="muted" style={{ fontSize: "11.5px" }}>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

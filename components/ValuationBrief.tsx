"use client";
import { useMemo, useState } from "react";
import type { RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";
import {
  computeCashRunway,
  computeFinancingDilution,
  computePerShareBridge,
  monthsBetweenIso,
  type FinancingInstrument,
} from "../lib/biotech-finance";
import { buildCatalystTimeline } from "../lib/catalysts";
import type { CompanyValuationSummary } from "../lib/valuation";

function usd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "N/A";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

type DilutionSnapshot = {
  id: string;
  label: string;
  instrument: FinancingInstrument;
  raiseM: number;
  discountPct: number;
  feePct: number;
  newSharesM: number;
  dilutionPct: number;
  perShareUsd: number | null;
};

export function ValuationBrief({
  company,
  trials,
  asOf,
  mcts,
  marketPrice,
  marketPriceDate,
}: {
  company: PublicCompany;
  trials: RegistryTrial[];
  asOf: string;
  mcts: CompanyValuationSummary;
  marketPrice?: number | null;
  marketPriceDate?: string | null;
}) {
  const fin = company.financials;
  const [includeSti, setIncludeSti] = useState(
    Boolean(fin?.shortTermInvUsd && fin.shortTermInvUsd > 0),
  );
  const [completedFinancingM, setCompletedFinancingM] = useState(0);
  const [restrictedOverrideM, setRestrictedOverrideM] = useState(
    fin?.restrictedCashUsd ? Number((fin.restrictedCashUsd / 1e6).toFixed(1)) : 0,
  );

  // Financing & Dilution simulator (P1-08)
  const [instrument, setInstrument] =
    useState<FinancingInstrument>("equity_follow_on");
  const [raiseM, setRaiseM] = useState(0);
  const [sharePriceInput, setSharePriceInput] = useState(
    marketPrice && marketPrice > 0 ? Number(marketPrice.toFixed(2)) : 10,
  );
  const [discountPct, setDiscountPct] = useState(10);
  const [feePct, setFeePct] = useState(5);
  const [shelfCapM, setShelfCapM] = useState(0);
  const [shelfAvailM, setShelfAvailM] = useState(0);
  const [delayMonths, setDelayMonths] = useState(0);
  const [costIncreasePct, setCostIncreasePct] = useState(0);
  const [snapshots, setSnapshots] = useState<DilutionSnapshot[]>([]);

  // Per-Share Bridge overrides (P1-09)
  const [debtOverrideM, setDebtOverrideM] = useState(
    fin?.totalDebtUsd ? Number((fin.totalDebtUsd / 1e6).toFixed(1)) : 0,
  );
  const [hqOverheadM, setHqOverheadM] = useState(0);
  const [currencyMismatch, setCurrencyMismatch] = useState(false);

  // Next active catalyst window (strictly excluding suspended/withdrawn/terminated)
  const nextCatalyst = useMemo(() => {
    const timeline = buildCatalystTimeline({
      asOf,
      companies: [company],
      trials,
      prices: {},
    });
    const upcoming = timeline
      .filter(
        (ev) =>
          (ev.kind === "expected_readout" ||
            ev.kind === "primary_completion" ||
            ev.kind === "company_guided") &&
          ev.sortDate >= asOf,
      )
      .sort((a, b) => a.sortDate.localeCompare(b.sortDate));
    return upcoming[0] ?? null;
  }, [asOf, company, trials]);

  const winStartMo = nextCatalyst
    ? monthsBetweenIso(asOf, nextCatalyst.readoutStartIso || nextCatalyst.date)
    : null;
  const winEndMo = nextCatalyst
    ? monthsBetweenIso(asOf, nextCatalyst.readoutEndIso || nextCatalyst.date)
    : null;

  const runway = useMemo(
    () =>
      computeCashRunway({
        cashUsd: fin?.cashUsd ?? null,
        shortTermInvUsd: fin?.shortTermInvUsd ?? null,
        includeShortTermInv: includeSti,
        restrictedCashUsd: restrictedOverrideM * 1e6,
        completedFinancingUsd: completedFinancingM * 1e6,
        ocfLatestQUsd: fin?.ocfQUsd ?? null,
        ocf4QAvgUsd: fin?.ocf4qAvgUsd ?? null,
        nextWindowStartMonths: winStartMo,
        nextWindowEndMonths: winEndMo,
        cashStale: mcts.budgetBreakdown?.cashStale ?? false,
      }),
    [
      fin,
      includeSti,
      restrictedOverrideM,
      completedFinancingM,
      winStartMo,
      winEndMo,
      mcts.budgetBreakdown?.cashStale,
    ],
  );

  const existingShares = fin?.sharesOutstanding ?? 0;
  const dilution = useMemo(
    () =>
      computeFinancingDilution({
        existingShares,
        sharePrice: sharePriceInput,
        raiseAmountUsd: raiseM * 1e6,
        discountPct,
        feePct,
        instrument,
        delayMonths,
        costIncreasePct,
        shelfCapacityUsd: shelfCapM > 0 ? shelfCapM * 1e6 : null,
        shelfAvailableUsd: shelfAvailM > 0 ? shelfAvailM * 1e6 : null,
      }),
    [
      existingShares,
      sharePriceInput,
      raiseM,
      discountPct,
      feePct,
      instrument,
      delayMonths,
      costIncreasePct,
      shelfCapM,
      shelfAvailM,
    ],
  );

  const bridgeBase = useMemo(
    () =>
      computePerShareBridge({
        valuationDate: asOf,
        marketedPvUsd: mcts.commercialDcfUsd,
        riskAdjustedPipelineUsd: mcts.pipelineMctsMeanUsd,
        netCashUsd: runway.effectiveLiquidityUsd,
        debtUsd: debtOverrideM * 1e6,
        unallocatedHqUsd: hqOverheadM * 1e6,
        dilutedShares: existingShares > 0 ? existingShares : null,
        currencyMismatch,
      }),
    [
      asOf,
      mcts.commercialDcfUsd,
      mcts.pipelineMctsMeanUsd,
      runway.effectiveLiquidityUsd,
      debtOverrideM,
      hqOverheadM,
      existingShares,
      currencyMismatch,
    ],
  );

  const bridgePost = useMemo(
    () =>
      computePerShareBridge({
        valuationDate: asOf,
        marketedPvUsd: mcts.commercialDcfUsd,
        riskAdjustedPipelineUsd:
          mcts.pipelineMctsMeanUsd !== null
            ? mcts.pipelineMctsMeanUsd * (1 - costIncreasePct / 100)
            : null,
        netCashUsd:
          runway.effectiveLiquidityUsd !== null
            ? runway.effectiveLiquidityUsd + dilution.netCashProceedsUsd
            : null,
        debtUsd: debtOverrideM * 1e6 + dilution.debtAddedUsd,
        unallocatedHqUsd: hqOverheadM * 1e6,
        dilutedShares:
          dilution.valid && dilution.postShares > 0
            ? dilution.postShares
            : existingShares > 0
              ? existingShares
              : null,
        currencyMismatch,
      }),
    [
      asOf,
      mcts.commercialDcfUsd,
      mcts.pipelineMctsMeanUsd,
      costIncreasePct,
      runway.effectiveLiquidityUsd,
      dilution,
      debtOverrideM,
      hqOverheadM,
      existingShares,
      currencyMismatch,
    ],
  );

  const runwayBadge = {
    covered: "badge badge-up",
    tight: "badge badge-down",
    net_inflow: "badge badge-up",
    unknown: "badge badge-neutral",
    stale_cash: "badge badge-down",
    unavailable_cash: "badge badge-neutral",
  }[runway.status];

  const runwayLabel =
    runway.status === "net_inflow"
      ? "Cash-Generating (Net Inflow)"
      : runway.status === "unknown"
        ? "Unknown (Missing OCF)"
        : runway.status === "stale_cash"
          ? "Paused (Stale Cash >180d)"
          : runway.status === "unavailable_cash"
            ? "Unavailable Cash"
            : runway.runwayMonthsLatest !== null
              ? `${runway.runwayMonthsLatest.toFixed(1)} mo`
              : "N/A";

  const saveSnapshot = () => {
    setSnapshots((prev) => [
      {
        id: String(Date.now()),
        label: `${instrument.replaceAll("_", " ")} $${raiseM}M`,
        instrument,
        raiseM,
        discountPct,
        feePct,
        newSharesM: dilution.newShares / 1e6,
        dilutionPct: dilution.dilutionPct,
        perShareUsd: bridgePost.perShareUsd,
      },
      ...prev.slice(0, 4),
    ]);
  };

  return (
    <section
      className="panel"
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: "16px",
      }}
    >
      <div className="section-title" style={{ marginTop: 0, marginBottom: 0 }}>
        <div>
          <h2>Investor Research Brief — Cash → Catalyst &amp; Dilution → Value</h2>
          <p className="muted" style={{ fontSize: "13px", margin: "4px 0 0" }}>
            Shared valuation date: <strong>{asOf}</strong>
            {fin?.cashDate ? ` · SEC cash period end: ${fin.cashDate}` : ""}
            {fin?.cashFiledDate ? ` (filed ${fin.cashFiledDate})` : ""}
            {fin?.ocfMethod ? ` · OCF method: ${fin.ocfMethod}` : ""}
          </p>
        </div>
        <span className="badge badge-neutral">Scenario Valuation</span>
      </div>

      {/* 1. CASH RUNWAY */}
      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: "12px",
          padding: "14px",
        }}
      >
        <div className="section-title" style={{ margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px" }}>
            1. Cash Runway &amp; Burn Rate
          </h3>
          <span className={runwayBadge}>{runwayLabel}</span>
        </div>
        <div className="kpigrid" style={{ marginBottom: "10px" }}>
          <div className="kpicard">
            <span>Effective Liquidity</span>
            <strong>{usd(runway.effectiveLiquidityUsd)}</strong>
            <small>
              Cash {usd(fin?.cashUsd)}
              {includeSti && fin?.shortTermInvUsd
                ? ` + STI ${usd(fin.shortTermInvUsd)}`
                : ""}
              {restrictedOverrideM > 0 ? ` − Restr. $${restrictedOverrideM}M` : ""}
              {completedFinancingM > 0 ? ` + Fin. $${completedFinancingM}M` : ""}
            </small>
          </div>
          <div className="kpicard">
            <span>Latest Standalone Q OCF</span>
            <strong>{usd(fin?.ocfQUsd)}</strong>
            <small>
              {fin?.ocfQPeriod || "Period N/A"}
              {fin?.ocf4qAvgUsd !== null && fin?.ocf4qAvgUsd !== undefined
                ? ` · 4Q avg ${usd(fin.ocf4qAvgUsd)}`
                : ""}
            </small>
          </div>
          <div className="kpicard">
            <span>Next Active Catalyst</span>
            <strong>{nextCatalyst ? nextCatalyst.date : "None indexed"}</strong>
            <small>
              {nextCatalyst
                ? `${nextCatalyst.ticker} · ${nextCatalyst.kind.replaceAll("_", " ")}`
                : "No active future readout/completion"}
            </small>
          </div>
          <div className="kpicard">
            <span>Headroom to Catalyst Window</span>
            <strong>
              {runway.headroomToStartMonths !== null
                ? `${runway.headroomToStartMonths.toFixed(1)} mo`
                : "N/A"}
            </strong>
            <small>
              {runway.headroomToEndMonths !== null &&
              runway.headroomToEndMonths !== runway.headroomToStartMonths
                ? `End of window: ${runway.headroomToEndMonths.toFixed(1)} mo`
                : runway.note}
            </small>
          </div>
        </div>
        <div className="toolbar" style={{ marginBottom: 0, fontSize: "12.5px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <input
              type="checkbox"
              checked={includeSti}
              disabled={!fin?.shortTermInvUsd}
              onChange={(e) => setIncludeSti(e.target.checked)}
            />
            Include Short-Term Investments (
            {fin?.shortTermInvUsd ? usd(fin.shortTermInvUsd) : "N/A"})
          </label>
          <label>
            Restricted cash ($M)
            <input
              type="number"
              min="0"
              step="1"
              style={{ width: "90px" }}
              value={restrictedOverrideM}
              onChange={(e) =>
                setRestrictedOverrideM(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
          <label>
            Completed post-period financing ($M)
            <input
              type="number"
              min="0"
              step="1"
              style={{ width: "90px" }}
              value={completedFinancingM}
              onChange={(e) =>
                setCompletedFinancingM(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
        </div>
      </div>

      {/* 2. FINANCING & DILUTION */}
      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: "12px",
          padding: "14px",
        }}
      >
        <div className="section-title" style={{ margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px" }}>
            2. Financing &amp; Dilution Scenario
          </h3>
          <button type="button" className="secondary small" onClick={saveSnapshot}>
            Save Scenario Snapshot
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "10px",
            marginBottom: "10px",
          }}
        >
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Instrument
            <select
              value={instrument}
              onChange={(e) =>
                setInstrument(e.target.value as FinancingInstrument)
              }
            >
              <option value="equity_follow_on">Equity Follow-On</option>
              <option value="atm">ATM Facility</option>
              <option value="convertible">Convertible Note</option>
            </select>
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Planned raise ($M)
            <input
              type="number"
              min="0"
              step="5"
              value={raiseM}
              onChange={(e) => setRaiseM(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Ref. share price ($)
            <input
              type="number"
              min="0.01"
              step="0.25"
              value={sharePriceInput}
              onChange={(e) =>
                setSharePriceInput(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Discount / Conv. prem. (%)
            <input
              type="number"
              min="0"
              max="80"
              step="1"
              value={discountPct}
              onChange={(e) =>
                setDiscountPct(Math.max(0, Math.min(80, Number(e.target.value) || 0)))
              }
            />
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Fees (%)
            <input
              type="number"
              min="0"
              max="25"
              step="0.5"
              value={feePct}
              onChange={(e) =>
                setFeePct(Math.max(0, Math.min(25, Number(e.target.value) || 0)))
              }
            />
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Shelf capacity / avail. ($M)
            <div style={{ display: "flex", gap: "4px" }}>
              <input
                type="number"
                min="0"
                placeholder="Cap"
                value={shelfCapM || ""}
                onChange={(e) =>
                  setShelfCapM(Math.max(0, Number(e.target.value) || 0))
                }
              />
              <input
                type="number"
                min="0"
                placeholder="Avail"
                value={shelfAvailM || ""}
                onChange={(e) =>
                  setShelfAvailM(Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
          </label>
          <label style={{ fontSize: "12px", display: "grid", gap: "4px" }}>
            Trial delay (mo) / cost (+%)
            <div style={{ display: "flex", gap: "4px" }}>
              <input
                type="number"
                min="0"
                placeholder="Mo"
                value={delayMonths || ""}
                onChange={(e) =>
                  setDelayMonths(Math.max(0, Number(e.target.value) || 0))
                }
              />
              <input
                type="number"
                min="0"
                placeholder="+%"
                value={costIncreasePct || ""}
                onChange={(e) =>
                  setCostIncreasePct(Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
          </label>
        </div>
        <div className="muted" style={{ fontSize: "12.5px" }}>
          Existing shares:{" "}
          <strong>
            {existingShares > 0
              ? `${(existingShares / 1e6).toFixed(2)}M (${fin?.sharesKind || "SEC"})`
              : "Unavailable"}
          </strong>{" "}
          · New shares:{" "}
          <strong>{(dilution.newShares / 1e6).toFixed(2)}M</strong> (+
          {dilution.dilutionPct.toFixed(1)}%) · Ownership change:{" "}
          <strong>{dilution.ownershipChangePct.toFixed(2)}%</strong> · Net cash
          proceeds: <strong>{usd(dilution.netCashProceedsUsd)}</strong>
          {dilution.debtAddedUsd > 0
            ? ` · Debt added: ${usd(dilution.debtAddedUsd)}`
            : ""}
          {dilution.shelfWarning && (
            <span className="badge badge-down" style={{ marginLeft: "8px" }}>
              {dilution.shelfWarning}
            </span>
          )}
        </div>
        {snapshots.length > 0 && (
          <div className="tablewrap" style={{ marginTop: "10px", marginBottom: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Snapshot</th>
                  <th className="num">New Shares</th>
                  <th className="num">Dilution</th>
                  <th className="num">Post Scenario $/sh</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((s) => (
                  <tr key={s.id}>
                    <td>{s.label}</td>
                    <td className="num">+{s.newSharesM.toFixed(2)}M</td>
                    <td className="num">+{s.dilutionPct.toFixed(1)}%</td>
                    <td className="num">
                      {s.perShareUsd !== null ? `$${s.perShareUsd.toFixed(2)}` : "Suppressed"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. PER-SHARE EQUITY BRIDGE */}
      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: "12px",
          padding: "14px",
        }}
      >
        <div className="section-title" style={{ margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: "14px" }}>
            3. Per-Share Equity Bridge (Scenario Valuation)
          </h3>
          <span className="badge badge-neutral">
            Not a Target Price · As of {asOf}
          </span>
        </div>
        <div className="tablewrap" style={{ marginBottom: "10px" }}>
          <table>
            <thead>
              <tr>
                <th>Bridge Component</th>
                <th className="num">Base Scenario</th>
                <th className="num">Post-Financing / Stress</th>
                <th>Status / Change</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Approved Drugs Asset PV (10Y Est.)</td>
                <td className="num">{usd(bridgeBase.components.marketedPvUsd)}</td>
                <td className="num">{usd(bridgePost.components.marketedPvUsd)}</td>
                <td className="muted">Unchanged</td>
              </tr>
              <tr>
                <td>+ Risk-Adjusted Pipeline (MCTS)</td>
                <td className="num">
                  {mcts.pipelineMctsMeanUsd !== null
                    ? usd(bridgeBase.components.riskAdjustedPipelineUsd)
                    : "N/A"}
                </td>
                <td className="num">
                  {mcts.pipelineMctsMeanUsd !== null
                    ? usd(bridgePost.components.riskAdjustedPipelineUsd)
                    : "N/A"}
                </td>
                <td className="muted">
                  {costIncreasePct > 0 ? `Cost stress -${costIncreasePct}%` : "Unchanged"}
                </td>
              </tr>
              <tr>
                <td>+ Effective Liquidity (Cash ± Adj.)</td>
                <td className="num">{usd(bridgeBase.components.netCashUsd)}</td>
                <td className="num">{usd(bridgePost.components.netCashUsd)}</td>
                <td className="muted">
                  {dilution.netCashProceedsUsd > 0
                    ? `+${usd(dilution.netCashProceedsUsd)} net proceeds`
                    : "Unchanged"}
                </td>
              </tr>
              <tr>
                <td>− Total Debt</td>
                <td className="num">−{usd(bridgeBase.components.debtUsd)}</td>
                <td className="num">−{usd(bridgePost.components.debtUsd)}</td>
                <td className="muted">
                  {dilution.debtAddedUsd > 0 ? `+${usd(dilution.debtAddedUsd)} conv.` : "Editable"}
                </td>
              </tr>
              <tr>
                <td>− Unallocated HQ Overhead</td>
                <td className="num">−{usd(bridgeBase.components.unallocatedHqUsd)}</td>
                <td className="num">−{usd(bridgePost.components.unallocatedHqUsd)}</td>
                <td className="muted">Editable</td>
              </tr>
              <tr>
                <td>
                  <strong>Scenario Valuation / Share</strong>
                </td>
                <td className="num">
                  <strong>
                    {bridgeBase.status === "ok" && bridgeBase.perShareUsd !== null
                      ? `$${bridgeBase.perShareUsd.toFixed(2)}`
                      : "Suppressed"}
                  </strong>
                </td>
                <td className="num">
                  <strong>
                    {bridgePost.status === "ok" && bridgePost.perShareUsd !== null
                      ? `$${bridgePost.perShareUsd.toFixed(2)}`
                      : "Suppressed"}
                  </strong>
                </td>
                <td className="muted">
                  {marketPrice
                    ? `Market close: $${marketPrice.toFixed(2)}${marketPriceDate ? ` (${marketPriceDate})` : ""}`
                    : "Market close N/A"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        {bridgeBase.status === "suppressed" && (
          <p className="muted" style={{ fontSize: "12.5px", color: "#b45309", margin: "0 0 8px" }}>
            Per-share value suppressed: {bridgeBase.suppressionReasons.join(" ")}
          </p>
        )}
        <div className="toolbar" style={{ marginBottom: 0, fontSize: "12px" }}>
          <label>
            Debt ($M)
            <input
              type="number"
              min="0"
              style={{ width: "100px" }}
              value={debtOverrideM}
              onChange={(e) =>
                setDebtOverrideM(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
          <label>
            Unallocated HQ ($M)
            <input
              type="number"
              min="0"
              style={{ width: "100px" }}
              value={hqOverheadM}
              onChange={(e) =>
                setHqOverheadM(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <input
              type="checkbox"
              checked={currencyMismatch}
              onChange={(e) => setCurrencyMismatch(e.target.checked)}
            />
            Flag currency mismatch (suppress $/sh)
          </label>
        </div>
      </div>
    </section>
  );
}

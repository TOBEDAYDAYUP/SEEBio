"use client";

import { useEffect, useMemo, useState } from "react";
import { buildYear1WaterfallSteps, type ForecastModeKey, type ProductLifecycleRecord, type ProductRevenueObservation, type RegulatoryEntityMapping, type RevenueReconciliationRow } from "../lib/revenue-forecast";

type ApiPayload = {
  ticker: string;
  name: string;
  available: boolean;
  commercialProducts: Array<{
    productId: string;
    brandName: string;
    activeIngredient: string | null;
    isBiologic: number | null;
    firstSeenPeriod: string | null;
    lastSeenPeriod: string | null;
  }>;
  observations: ProductRevenueObservation[];
  regions: Array<{
    reportingPeriod: string;
    fiscalYear: number;
    geographicRegion: string;
    usdEquivalent: number | null;
    sourceUrl: string | null;
  }>;
  restatements: Array<{
    brandName: string;
    reportingPeriod: string;
    priorValueUsd: number | null;
    revisedValueUsd: number | null;
    deltaPct: number | null;
    revisedAccn: string | null;
  }>;
  reconciliations: RevenueReconciliationRow[];
  lifecycleRecords: ProductLifecycleRecord[];
  regulatoryMappings: RegulatoryEntityMapping[];
  patentCliff: {
    latestFiscalYear: number;
    totalReportedRevenueUsd: number;
    revenueAtRiskByYear: Record<string, number>;
    revenueAtRisk2026To2030Usd: number;
    pctCompanyRevenueExposed2026To2030: number | null;
    unknownProtectionRevenueUsd: number;
    unknownProtectionPct: number | null;
    concentration: { topProduct: string | null; top1Pct: number; top3Pct: number; hhi: number };
    knownCompetitionCount: number;
  } | null;
  revenueForecast: {
    baseFiscalYear: number;
    baseRevenueUsd: number;
    selectedDcfMode: ForecastModeKey;
    scenarios: {
      HISTORICAL_TREND_SCENARIO: {
        confidence: string;
        rawHistoricalCagrPct: number;
        historicalWindow: string;
        baseGrowthRates5Y: number[];
        assumptions: string[];
      };
      MANAGEMENT_GUIDANCE_SCENARIO: {
        status: string;
        guidance?: { excerpt?: string; sourceUrl?: string | null; lowUsd?: number | null; highUsd?: number | null };
        baseGrowthRates5Y: number[] | null;
      };
      PRODUCT_LEVEL_SCENARIO: {
        status: string;
        confidence: string;
        productCoveragePct: number;
        productsModeled: number;
        baseGrowthRates5Y: number[];
        year1Waterfall: {
          priorYearRevenueUsd: number;
          existingProductGrowthUsd: number;
          expectedCommercialErosionUsd: number;
          confirmedLaunchContributionsUsd: number;
          licensingAndAllianceChangeUsd: number;
          otherUnallocatedChangeUsd: number;
          forecastYear1RevenueUsd: number;
        };
        topProductContributions: Array<{
          brandName: string;
          baseSalesUsd: number;
          year1SalesUsd: number;
          year5SalesUsd: number;
          modeledInitialGrowthPct: number;
          effectiveLoeYear: number | null;
          modality: string;
        }>;
        assumptions: string[];
      };
    };
  } | null;
};

const PALETTE = ["#245B45", "#4E7F69", "#789C89", "#A2BBA9", "#8E9286", "#C8CBC2"];

function fmtUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "UNKNOWN";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

import { useApiResource } from "./useApiResource";
import { DataStateBanner } from "./DataStateBanner";

export function ProductRevenuePanel({
  ticker,
  compact = false,
}: {
  ticker: string;
  compact?: boolean;
}) {
  const revUrl = `/api/v1/companies/${encodeURIComponent(ticker)}/product-revenues`;
  const req = useApiResource<{ data?: ApiPayload[] }>(revUrl, { timeoutMs: 12_000, maxRetries: 1 });
  const data = req.status === "SUCCESS" && req.data?.data?.[0] ? req.data.data[0] : null;
  const loading = req.status === "LOADING" || req.status === "IDLE";
  const [forecastMode, setForecastMode] = useState<ForecastModeKey>("PRODUCT_LEVEL_SCENARIO");
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);

  useEffect(() => {
    setSelectedProduct(null);
    if (data?.revenueForecast?.selectedDcfMode) {
      setForecastMode(data.revenueForecast.selectedDcfMode);
    }
  }, [ticker, data?.revenueForecast?.selectedDcfMode]);

  const annualSeries = useMemo(() => {
    if (!data) return { years: [] as number[], topBrands: [] as string[], matrix: [] as Array<{ year: number; total: number; values: Record<string, number>; unallocated: number }> };
    const ann = data.observations.filter(
      (o) => o.periodType === "ANNUAL" && o.geographicRegion === "GLOBAL" && !o.productId.startsWith("stream:") && (o.revenueType === "DIRECT_PRODUCT_SALES" || o.revenueType === "NET_PRODUCT_REVENUE") && (o.usdEquivalent ?? 0) > 0,
    );
    const yrs = [...new Set(ann.map((o) => o.fiscalYear))].sort((a, b) => a - b);
    const totalsByBrand = new Map<string, number>();
    for (const o of ann) totalsByBrand.set(o.brandName, (totalsByBrand.get(o.brandName) ?? 0) + (o.usdEquivalent ?? 0));
    const topBrands = [...totalsByBrand.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
    const matrix = yrs.map((yr) => {
      const recon = data.reconciliations.find((r) => r.fiscalYear === yr);
      const values: Record<string, number> = {};
      let sumKnown = 0;
      for (const b of topBrands) {
        const hit = ann.find((o) => o.fiscalYear === yr && o.brandName === b);
        const val = hit?.usdEquivalent ?? 0;
        values[b] = val;
        sumKnown += val;
      }
      const otherProd = Math.max(0, (recon?.recognizedProductRevenueUsd ?? sumKnown) - sumKnown);
      const unalloc = recon?.unallocatedRevenueUsd ?? 0;
      const tot = recon?.totalReportedRevenueUsd ?? sumKnown + unalloc;
      return { year: yr, total: tot, values: { ...values, "Other Disclosed": otherProd } as Record<string, number>, unallocated: unalloc };
    });
    return { years: yrs, topBrands: [...topBrands, "Other Disclosed"], matrix };
  }, [data]);

  if (req.status === "ERROR") {
    return (
      <DataStateBanner
        status="ERROR"
        label={`SEC product-level revenue intelligence for ${ticker}`}
        error={req.error}
        onRetry={req.retry}
      />
    );
  }
  if (loading) {
    return <p className="muted small" style={{ padding: "12px 0" }}>Loading SEC product-level revenue intelligence…</p>;
  }
  if (!data || (!data.observations.length && !data.reconciliations.length)) {
    return (
      <div style={{ padding: "12px 0", borderTop: "1px solid var(--border)" }}>
        <p className="muted small" style={{ margin: 0 }}>
          No SEC product-level revenue breakdown indexed yet for <strong>{ticker}</strong> (preserved as unallocated revenue — never fabricated).
        </p>
      </div>
    );
  }

  const latestRecon = [...data.reconciliations].sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
  const cliff = data.patentCliff;
  const maxBar = Math.max(1, ...annualSeries.matrix.map((m) => m.total));
  const wfData = data.revenueForecast?.scenarios.PRODUCT_LEVEL_SCENARIO.year1Waterfall;
  const wfSteps = wfData ? buildYear1WaterfallSteps(wfData) : [];
  const wfMax = Math.max(1, ...wfSteps.map((s) => Math.abs(s.amountUsd)), wfData ? wfData.forecastYear1RevenueUsd : 1);

  const activeLife = selectedProduct
    ? data.lifecycleRecords.find((l) => l.brandName.toLowerCase() === selectedProduct.toLowerCase())
    : null;
  const activeObs = selectedProduct
    ? data.observations.filter((o) => o.brandName.toLowerCase() === selectedProduct.toLowerCase() && o.geographicRegion === "GLOBAL").slice(0, 12)
    : [];

  return (
    <div style={{ display: "grid", gap: compact ? 14 : 22, paddingTop: 12 }}>
      {/* KPI strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 14, borderBottom: "1px solid var(--border)", paddingBottom: 14 }}>
        <div>
          <div className="muted small">Latest Reported Rev ({latestRecon?.reportingPeriod ?? "—"})</div>
          <div style={{ fontSize: "1.25rem", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmtUsd(latestRecon?.totalReportedRevenueUsd)}</div>
        </div>
        <div>
          <div className="muted small">Product Rev Coverage</div>
          <div style={{ fontSize: "1.25rem", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {latestRecon?.productRevenueCoveragePct !== null && latestRecon?.productRevenueCoveragePct !== undefined
              ? `${latestRecon.productRevenueCoveragePct.toFixed(1)}%`
              : "0.0%"}
          </div>
          <div className="muted" style={{ fontSize: 11 }}>{latestRecon?.productCount ?? 0} disclosed products</div>
        </div>
        <div>
          <div className="muted small">Unallocated Revenue</div>
          <div style={{ fontSize: "1.25rem", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmtUsd(latestRecon?.unallocatedRevenueUsd)}</div>
          <div className="muted" style={{ fontSize: 11 }}>Never forced onto drugs</div>
        </div>
        {cliff && (
          <div>
            <div className="muted small">Top-1 / Top-3 Concentration</div>
            <div style={{ fontSize: "1.25rem", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              {cliff.concentration.top1Pct.toFixed(1)}% / {cliff.concentration.top3Pct.toFixed(1)}%
            </div>
            <div className="muted" style={{ fontSize: 11 }}>{cliff.concentration.topProduct || "—"}</div>
          </div>
        )}
        {cliff && (
          <div>
            <div className="muted small">2026–2030 LOE Exposure</div>
            <div style={{ fontSize: "1.25rem", fontWeight: 600, fontVariantNumeric: "tabular-nums", color: (cliff.pctCompanyRevenueExposed2026To2030 ?? 0) > 25 ? "var(--down, #a33327)" : undefined }}>
              {cliff.pctCompanyRevenueExposed2026To2030 !== null ? `${cliff.pctCompanyRevenueExposed2026To2030.toFixed(1)}%` : "—"}
            </div>
            <div className="muted" style={{ fontSize: 11 }}>Unknown prot.: {cliff.unknownProtectionPct?.toFixed(1) ?? "—"}%</div>
          </div>
        )}
      </div>

      {/* Stacked Bar Chart: Historical Product Sales + Unallocated Revenue */}
      {annualSeries.matrix.length > 0 && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: "0.95rem" }}>Historical Product Sales vs Unallocated Revenue (SEC 10-K/20-F)</strong>
            <span className="muted small">Status: {latestRecon?.reconciliationStatus}</span>
          </div>
          <svg viewBox="0 0 640 190" style={{ width: "100%", height: "auto", maxHeight: 200 }} role="img" aria-label={`${ticker} stacked product revenue chart`}>
            {annualSeries.matrix.map((col, ci) => {
              const barW = Math.min(58, Math.floor(480 / Math.max(1, annualSeries.matrix.length)));
              const gap = 24;
              const startX = 70 + ci * (barW + gap);
              let yCursor = 152;
              const segs = [...annualSeries.topBrands.map((b, bi) => ({ name: b, v: col.values[b] ?? 0, color: PALETTE[bi % PALETTE.length] })), { name: "Unallocated", v: col.unallocated, color: "#E2E4DE" }];
              return (
                <g key={col.year}>
                  {segs.map((s) => {
                    if (s.v <= 0) return null;
                    const h = Math.max(1, (s.v / maxBar) * 124);
                    yCursor -= h;
                    return <rect key={s.name} x={startX} y={yCursor} width={barW} height={h} fill={s.color} rx={1}><title>{`${col.year} ${s.name}: ${fmtUsd(s.v)}`}</title></rect>;
                  })}
                  <text x={startX + barW / 2} y={170} textAnchor="middle" fontSize="11" fill="#5b5d58">{col.year}</text>
                  <text x={startX + barW / 2} y={Math.max(14, yCursor - 5)} textAnchor="middle" fontSize="10" fill="#20211F">{fmtUsd(col.total)}</text>
                </g>
              );
            })}
          </svg>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 11, color: "var(--muted)" }}>
            {annualSeries.topBrands.map((b, i) => (
              <span key={b} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: PALETTE[i % PALETTE.length], display: "inline-block" }} />
                {b}
              </span>
            ))}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 9, height: 9, borderRadius: 2, background: "#E2E4DE", display: "inline-block" }} />
              Unallocated Reported Revenue
            </span>
          </div>
        </div>
      )}

      {/* Patent Cliff Timeline */}
      {!compact && cliff && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
          <strong style={{ fontSize: "0.95rem" }}>Patent Cliff — Revenue at Risk by Year (2026–2035)</strong>
          <p className="muted small" style={{ margin: "2px 0 8px" }}>
            Separates patent expiry, regulatory exclusivity, legal settlements, and expected/actual competitive entry. Unknown protection stays explicitly unallocated ({fmtUsd(cliff.unknownProtectionRevenueUsd)}).
          </p>
          <svg viewBox="0 0 640 120" style={{ width: "100%", height: "auto", maxHeight: 130 }} role="img" aria-label={`${ticker} patent cliff exposure`}>
            {(() => {
              const yrs = Object.keys(cliff.revenueAtRiskByYear).sort();
              const mx = Math.max(1, ...yrs.map((y) => cliff.revenueAtRiskByYear[y]));
              return yrs.map((yr, i) => {
                const v = cliff.revenueAtRiskByYear[yr];
                const h = (v / mx) * 70;
                const x = 40 + i * 58;
                return (
                  <g key={yr}>
                    <rect x={x} y={86 - h} width={36} height={Math.max(v > 0 ? 2 : 0, h)} fill={Number(yr) <= 2030 ? "#B25C4E" : "#789C89"} rx={2}>
                      <title>{`${yr}: ${fmtUsd(v)}`}</title>
                    </rect>
                    {v > 0 && <text x={x + 18} y={Math.max(12, 82 - h)} textAnchor="middle" fontSize="9.5" fill="#20211F">{fmtUsd(v)}</text>}
                    <text x={x + 18} y={104} textAnchor="middle" fontSize="10.5" fill="#5b5d58">{yr}</text>
                  </g>
                );
              });
            })()}
          </svg>
        </div>
      )}

      {/* Product Ranking & Lifecycle Table */}
      {data.lifecycleRecords.length > 0 && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14, overflowX: "auto" }}>
          <strong style={{ fontSize: "0.95rem" }}>Product Ranking, Growth & Commercial Lifecycle (Click row for SEC evidence)</strong>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8, fontSize: 12.5 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)", color: "var(--muted)" }}>
                <th style={{ padding: "6px 8px" }}>Product</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Latest Sales</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>YoY</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Share</th>
                <th style={{ padding: "6px 8px" }}>Patent Exp.</th>
                <th style={{ padding: "6px 8px" }}>Expected / Actual Entry</th>
                <th style={{ padding: "6px 8px" }}>Status / Confidence</th>
              </tr>
            </thead>
            <tbody>
              {data.lifecycleRecords.slice(0, compact ? 8 : 20).map((lr) => (
                <tr
                  key={lr.lifecycleId}
                  onClick={() => setSelectedProduct(selectedProduct === lr.brandName ? null : lr.brandName)}
                  style={{ borderBottom: "1px solid var(--border)", cursor: "pointer", background: selectedProduct === lr.brandName ? "rgba(120,156,137,0.10)" : undefined }}
                >
                  <td style={{ padding: "6px 8px", fontWeight: 500 }}>{lr.brandName}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtUsd(lr.latestAnnualSalesUsd)}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                    {lr.historicalYoyGrowthPct !== null ? `${lr.historicalYoyGrowthPct >= 0 ? "+" : ""}${lr.historicalYoyGrowthPct.toFixed(1)}%` : "—"}
                  </td>
                  <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                    {lr.revenueSharePct !== null ? `${lr.revenueSharePct.toFixed(1)}%` : "—"}
                  </td>
                  <td style={{ padding: "6px 8px", fontVariantNumeric: "tabular-nums" }}>{lr.patentExpiry || "UNKNOWN"}</td>
                  <td style={{ padding: "6px 8px", fontVariantNumeric: "tabular-nums" }}>{lr.actualCompetitiveEntry || lr.expectedCompetitiveEntry || "UNKNOWN"}</td>
                  <td style={{ padding: "6px 8px", fontSize: 11 }}>{lr.commercialErosionStatus.replaceAll("_", " ")} · <span className="muted">{lr.evidenceConfidence}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Drill-down Source Evidence Drawer */}
      {selectedProduct && (
        <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface, #fff)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <strong>{selectedProduct} — SEC Filing Provenance & Regulatory Role</strong>
            <button type="button" className="btn-link" onClick={() => setSelectedProduct(null)}>Close</button>
          </div>
          {activeLife && (
            <p className="muted small" style={{ margin: "0 0 8px" }}>
              FDA Appl: {activeLife.applicationNumber || "—"} ({activeLife.regulatoryPathway || "—"}) · Legal settlement: {activeLife.legalSettlementDate || "Not disclosed"} · Competition: {activeLife.knownCompetition || "None indexed"} · Regional rights: {activeLife.geographicRightsSummary || "UNKNOWN"}
            </p>
          )}
          <div style={{ display: "grid", gap: 4, fontSize: 12 }}>
            {activeObs.map((o) => (
              <div key={o.observationId} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderBottom: "1px dashed var(--border)", paddingBottom: 3 }}>
                <span><strong>{o.reportingPeriod}</strong> · {o.revenueType} · {o.originalCurrency} ({o.originalUnit})</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {fmtUsd(o.usdEquivalent)} · {o.sourceUrl ? <a href={o.sourceUrl} target="_blank" rel="noreferrer">{o.accessionNumber || "SEC"}</a> : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3-Mode Forecast + Year-1 Revenue Waterfall */}
      {!compact && data.revenueForecast && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
            <strong style={{ fontSize: "0.95rem" }}>Company-Specific Revenue Forecast (3 Modes)</strong>
            <div style={{ display: "flex", gap: 6 }}>
              {(["PRODUCT_LEVEL_SCENARIO", "HISTORICAL_TREND_SCENARIO", "MANAGEMENT_GUIDANCE_SCENARIO"] as ForecastModeKey[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setForecastMode(m)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: "1px solid var(--border)",
                    fontSize: 11.5,
                    cursor: "pointer",
                    background: forecastMode === m ? "#245B45" : "transparent",
                    color: forecastMode === m ? "#fff" : "inherit",
                  }}
                >
                  {m === "PRODUCT_LEVEL_SCENARIO" ? "Product-Level" : m === "HISTORICAL_TREND_SCENARIO" ? "Historical Trend" : "Mgmt Guidance"}
                </button>
              ))}
            </div>
          </div>

          {forecastMode === "MANAGEMENT_GUIDANCE_SCENARIO" && data.revenueForecast.scenarios.MANAGEMENT_GUIDANCE_SCENARIO.status !== "AVAILABLE" ? (
            <p className="muted small">
              Official FY2026/FY2027 revenue guidance is <strong>NOT_DISCLOSED</strong> in cached SEC filings (never fabricated). Switch to Product-Level or Historical Trend.
            </p>
          ) : (
            <div style={{ fontSize: 12.5 }}>
              <p className="muted small" style={{ marginTop: 0 }}>
                5Y Annual Growth Path:{" "}
                <strong>
                  {(
                    (forecastMode === "PRODUCT_LEVEL_SCENARIO"
                      ? data.revenueForecast.scenarios.PRODUCT_LEVEL_SCENARIO.baseGrowthRates5Y
                      : forecastMode === "HISTORICAL_TREND_SCENARIO"
                        ? data.revenueForecast.scenarios.HISTORICAL_TREND_SCENARIO.baseGrowthRates5Y
                        : data.revenueForecast.scenarios.MANAGEMENT_GUIDANCE_SCENARIO.baseGrowthRates5Y) ?? []
                  )
                    .map((g, i) => `Y${i + 1}: ${(g * 100).toFixed(1)}%`)
                    .join(" · ")}
                </strong>
              </p>
              {forecastMode === "PRODUCT_LEVEL_SCENARIO" && wfSteps.length > 0 && (
                <svg viewBox="0 0 680 155" style={{ width: "100%", height: "auto", maxHeight: 165 }} role="img" aria-label={`${ticker} year 1 revenue waterfall`}>
                  {(() => {
                    let running = 0;
                    return wfSteps.map((st, idx) => {
                      const x = 18 + idx * 94;
                      const isAbs = st.kind === "start" || st.kind === "total";
                      const y0 = isAbs ? 0 : running;
                      const y1 = isAbs ? st.amountUsd : running + st.amountUsd;
                      if (!isAbs) running += st.amountUsd;
                      else running = st.amountUsd;
                      const top = 115 - (Math.max(y0, y1) / wfMax) * 90;
                      const bot = 115 - (Math.min(y0, y1) / wfMax) * 90;
                      const fill = st.kind === "start" ? "#8E9286" : st.kind === "total" ? "#245B45" : st.amountUsd < 0 ? "#B25C4E" : "#789C89";
                      return (
                        <g key={st.label}>
                          <rect x={x} y={top} width={66} height={Math.max(2, bot - top)} fill={fill} rx={2} />
                          <text x={x + 33} y={Math.max(12, top - 4)} textAnchor="middle" fontSize="9.5" fill="#20211F">{fmtUsd(st.amountUsd)}</text>
                          <text x={x + 33} y={136} textAnchor="middle" fontSize="9.5" fill="#5b5d58">{st.label}</text>
                        </g>
                      );
                    });
                  })()}
                </svg>
              )}
            </div>
          )}
        </div>
      )}

      {/* Geographic Revenue & Regulatory Entity Mapping Summary */}
      {!compact && data.regions.length > 0 && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
          <strong style={{ fontSize: "0.95rem" }}>Geographic Revenue Breakdown ({latestRecon?.reportingPeriod})</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 8, fontSize: 12.5 }}>
            {data.regions
              .filter((r) => r.fiscalYear === latestRecon?.fiscalYear)
              .slice(0, 6)
              .map((r) => (
                <div key={`${r.reportingPeriod}-${r.geographicRegion}`}>
                  <div className="muted small">{r.geographicRegion}</div>
                  <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmtUsd(r.usdEquivalent)}</div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

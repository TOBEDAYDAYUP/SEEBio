"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ALL_CANONICAL_REGIONS,
  computeRegionalWaterfall,
  resolveTerritories,
  type CanonicalRegion,
  type RegionalRightSpec,
  type RegionalSalesInputs,
} from "../lib/regional-economics";

type ApiRight = {
  rightId: string;
  agreementId: string;
  drugId: string;
  indicationId: string;
  territoryId: string;
  territoryCode: string;
  territoryDisplay: string;
  rightsHolder: string;
  counterparty: string | null;
  interestType: string;
  revenueBasis: string | null;
  costBasis: string | null;
  exclusivity: string | null;
  effectiveDate: string | null;
  terminationDate: string | null;
  precedenceRank: number;
  reportingCurrency: string;
  sourceDocument: string | null;
  sourceSection: string | null;
  evidence: string | null;
  verificationStatus: string;
  confidence: number | null;
  profitSharePct: number | null;
  costSharePct: number | null;
  royaltyTiers: Array<{
    salesFloorUsd: number;
    salesCeilingUsd: number | null;
    rateLowPct: number | null;
    rateHighPct: number | null;
    rateLabel: string | null;
    disclosureStatus: string;
  }>;
  sourceUrl: string | null;
  milestones: Array<{
    milestoneType: string;
    direction: string;
    amountUsd: number | null;
    description: string | null;
    disclosureStatus: string;
  }>;
};

function fmtUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "UNKNOWN";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 1 : 0,
  }).format(v);
}

const REGION_LABELS: Record<CanonicalRegion, string> = {
  US: "United States",
  CA: "Canada",
  EU: "European Union",
  UK: "United Kingdom",
  OTHER_EUROPE: "Other Europe",
  CN: "China",
  HK_MO_TW: "HK / MO / TW",
  JP: "Japan",
  ROW: "Rest of World",
};

export function RegionalEconomicsPanel({
  ticker,
  drugFilter,
  asOf = "2026-12-31",
  compact = false,
}: {
  ticker: string;
  drugFilter?: string | null;
  asOf?: string;
  compact?: boolean;
}) {
  const [rights, setRights] = useState<ApiRight[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDrug, setSelectedDrug] = useState<string>(drugFilter || "");
  const [selectedRegion, setSelectedRegion] = useState<CanonicalRegion | "ALL">("ALL");
  const [usGrossM, setUsGrossM] = useState(1000);
  const [exUsGrossM, setExUsGrossM] = useState(500);
  const [gtnPct, setGtnPct] = useState(20);
  const [cogsPct, setCogsPct] = useState(10);
  const [commExM, setCommExM] = useState(220);
  const [sharedDevM, setSharedDevM] = useState(100);
  const [showEvidence, setShowEvidence] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    fetch(`/api/v1/companies/${encodeURIComponent(ticker)}/regional-economics?as_of=${encodeURIComponent(asOf)}`, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const row = json?.data?.[0];
        const loaded: ApiRight[] = Array.isArray(row?.rights) ? row.rights : [];
        setRights(loaded);
        if (drugFilter) {
          const match = loaded.find((x) =>
            x.drugId.toLowerCase().includes(drugFilter.toLowerCase()) ||
            drugFilter.toLowerCase().includes(x.drugId.toLowerCase()),
          );
          setSelectedDrug(match ? match.drugId : loaded[0]?.drugId || "");
        } else if (loaded.length > 0) {
          setSelectedDrug((prev) => (prev && loaded.some((x) => x.drugId === prev) ? prev : loaded[0].drugId));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [ticker, drugFilter, asOf]);

  const drugs = useMemo(() => [...new Set(rights.map((r) => r.drugId))], [rights]);
  const activeRights = useMemo(
    () => rights.filter((r) => (selectedDrug ? r.drugId === selectedDrug : true)),
    [rights, selectedDrug],
  );

  const specs: RegionalRightSpec[] = useMemo(
    () =>
      activeRights.map((r) => ({
        rightId: r.rightId,
        agreementId: r.agreementId,
        drugId: r.drugId,
        indicationId: r.indicationId,
        territoryCode: r.territoryCode,
        rightsHolder: r.rightsHolder,
        counterparty: r.counterparty,
        interestType: (r.interestType as RegionalRightSpec["interestType"]) || "unknown",
        profitSharePct: r.profitSharePct,
        profitBasis: r.revenueBasis,
        costSharePct: r.costSharePct,
        costCategory: r.costBasis,
        royaltyTiers: r.royaltyTiers.map((t) => ({
          salesFloorUsd: t.salesFloorUsd,
          salesCeilingUsd: t.salesCeilingUsd,
          rateLowPct: t.rateLowPct,
          rateHighPct: t.rateHighPct,
          rateLabel: t.rateLabel,
          disclosureStatus: (t.disclosureStatus as RegionalRightSpec["disclosureStatus"]) || "UNKNOWN",
        })),
        effectiveDate: r.effectiveDate,
        terminationDate: r.terminationDate,
        precedenceRank: r.precedenceRank,
        exclusivity: r.exclusivity,
        reportingCurrency: r.reportingCurrency,
        sourceUrl: r.sourceUrl,
        sourceSection: r.sourceSection,
        verificationStatus:
          r.verificationStatus === "VERIFIED" || r.verificationStatus === "PARTIAL" || r.verificationStatus === "TERMINATED"
            ? r.verificationStatus
            : "UNVERIFIED",
        disclosureStatus: r.verificationStatus === "VERIFIED" ? "CONTRACT_DISCLOSED" : "ESTIMATED_RANGE",
      })),
    [activeRights],
  );

  const waterfall = useMemo(() => {
    if (!specs.length) return null;
    const resolution = resolveTerritories({
      drugId: selectedDrug || specs[0].drugId,
      asOf,
      rights: specs,
    });
    const exUsShareRegions: CanonicalRegion[] = ["CA", "EU", "UK", "OTHER_EUROPE", "CN", "HK_MO_TW", "JP", "ROW"];
    const perExUs = (exUsGrossM * 1e6) / exUsShareRegions.length;
    const salesByRegion: Partial<Record<CanonicalRegion, RegionalSalesInputs>> = {
      US: {
        grossSalesUsd: usGrossM * 1e6,
        grossToNetPct: gtnPct,
        cogsPctOfNet: cogsPct,
        commercialExpenseUsd: commExM * 1e6,
        sharedDevExpenseUsd: sharedDevM * 1e6,
        isUserAssumption: true,
      },
    };
    for (const reg of exUsShareRegions) {
      salesByRegion[reg] = {
        grossSalesUsd: perExUs,
        grossToNetPct: 0,
        cogsPctOfNet: cogsPct,
        commercialExpenseUsd: 0,
        sharedDevExpenseUsd: 0,
        isUserAssumption: true,
      };
    }
    return computeRegionalWaterfall({ resolution, salesByRegion });
  }, [specs, selectedDrug, asOf, usGrossM, exUsGrossM, gtnPct, cogsPct, commExM, sharedDevM]);

  if (loading) {
    return <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>Loading regional economic rights…</p>;
  }

  if (!rights.length) {
    return (
      <div style={{ borderTop: compact ? "1px solid var(--line)" : undefined, paddingTop: compact ? "12px" : 0 }}>
        <h3 style={{ fontSize: "13.5px", margin: "0 0 4px" }}>Regional Economic Rights &amp; Territory Waterfall</h3>
        <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>
          No verified multi-territory contract indexed yet for <strong>{ticker}</strong>. Uncovered markets remain <strong>UNKNOWN</strong> (never assumed 100%).
        </p>
      </div>
    );
  }

  const visibleRegions = waterfall
    ? waterfall.byRegion.filter((r) => selectedRegion === "ALL" || r.region === selectedRegion)
    : [];

  return (
    <div style={{ borderTop: compact ? "1px solid var(--line)" : undefined, paddingTop: compact ? "14px" : 0, display: "grid", gap: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h3 style={{ fontSize: "14px", margin: 0 }}>Regional Economic Rights &amp; Waterfall</h3>
          <p className="muted" style={{ fontSize: "11.5px", margin: "2px 0 0" }}>
            50% Profit Sharing ≠ 50% Net Sales · Uncovered territories stay <strong>UNKNOWN</strong>
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <select
            aria-label="Select drug for regional rights"
            value={selectedDrug}
            onChange={(e) => setSelectedDrug(e.target.value)}
            style={{ padding: "4px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)", fontSize: "12px" }}
          >
            {drugs.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            aria-label="Select territory"
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value as CanonicalRegion | "ALL")}
            style={{ padding: "4px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)", fontSize: "12px" }}
          >
            <option value="ALL">All 9 Territories</option>
            {ALL_CANONICAL_REGIONS.map((reg) => (
              <option key={reg} value={reg}>{REGION_LABELS[reg]}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowEvidence((v) => !v)}
            style={{ padding: "4px 10px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--surface)", fontSize: "12px", cursor: "pointer" }}
          >
            {showEvidence ? "Hide SEC Evidence" : "Agreement Evidence Drawer"}
          </button>
        </div>
      </div>

      {/* Interactive Waterfall Assumption Inputs */}
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "end", fontSize: "11.5px" }}>
        <label style={{ display: "grid", gap: "3px" }}>US Gross ($M)<input type="number" min={0} value={usGrossM} onChange={(e) => setUsGrossM(Math.max(0, Number(e.target.value) || 0))} style={{ width: "86px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
        <label style={{ display: "grid", gap: "3px" }}>Ex-US Gross ($M)<input type="number" min={0} value={exUsGrossM} onChange={(e) => setExUsGrossM(Math.max(0, Number(e.target.value) || 0))} style={{ width: "92px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
        <label style={{ display: "grid", gap: "3px" }}>US GTN (%)<input type="number" min={0} max={90} value={gtnPct} onChange={(e) => setGtnPct(Math.max(0, Math.min(90, Number(e.target.value) || 0)))} style={{ width: "70px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
        <label style={{ display: "grid", gap: "3px" }}>COGS (%)<input type="number" min={0} max={90} value={cogsPct} onChange={(e) => setCogsPct(Math.max(0, Math.min(90, Number(e.target.value) || 0)))} style={{ width: "68px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
        <label style={{ display: "grid", gap: "3px" }}>US Comm ($M)<input type="number" min={0} value={commExM} onChange={(e) => setCommExM(Math.max(0, Number(e.target.value) || 0))} style={{ width: "84px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
        <label style={{ display: "grid", gap: "3px" }}>Shared Dev ($M)<input type="number" min={0} value={sharedDevM} onChange={(e) => setSharedDevM(Math.max(0, Number(e.target.value) || 0))} style={{ width: "88px", padding: "4px 6px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
      </div>

      {/* Legacy Scalar vs Regional Model Comparison Banner */}
      {waterfall && (
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "12.5px", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)", fontVariantNumeric: "tabular-nums" }}>
          <span><strong>Classification:</strong> {waterfall.valuationClassification.replace(/_/g, " ")}</span>
          <span><strong>Regional Benefit:</strong> {fmtUsd(waterfall.knownEconomicBenefitLowUsd)} – {fmtUsd(waterfall.knownEconomicBenefitHighUsd)}</span>
          <span><strong>Unknown Exposure:</strong> {fmtUsd(waterfall.unknownExposureNetSalesUsd)} net sales</span>
          <span><strong>Legacy Scalar (50% Global Net):</strong> {fmtUsd(((usGrossM * (1 - gtnPct / 100) + exUsGrossM) * 1e6) * 0.5)} <em>(comparison only — overstates royalties/costs)</em></span>
        </div>
      )}

      {/* Regional Breakdown Table */}
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Territory</th>
              <th>Structure</th>
              <th className="num">Net Sales</th>
              <th className="num">Eligible Profit</th>
              <th className="num">Company Benefit</th>
              <th>Status / Unknowns</th>
            </tr>
          </thead>
          <tbody>
            {visibleRegions.map((row) => (
              <tr key={row.region}>
                <td style={{ whiteSpace: "nowrap" }}>{REGION_LABELS[row.region]}</td>
                <td>{row.interestType.replace(/_/g, " ")}</td>
                <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>{fmtUsd(row.netSalesUsd)}</td>
                <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>{row.eligibleProfitUsd !== null ? fmtUsd(row.eligibleProfitUsd) : "—"}</td>
                <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {row.netPreTaxBenefitLowUsd === null
                    ? "UNKNOWN"
                    : row.netPreTaxBenefitLowUsd === row.netPreTaxBenefitHighUsd
                      ? fmtUsd(row.netPreTaxBenefitLowUsd)
                      : `${fmtUsd(row.netPreTaxBenefitLowUsd)} – ${fmtUsd(row.netPreTaxBenefitHighUsd)}`}
                </td>
                <td style={{ fontSize: "11.5px" }}>
                  <span className={`badge ${row.disclosureStatus === "CONTRACT_DISCLOSED" ? "badge-up" : "badge-neutral"}`}>
                    {row.disclosureStatus.replace(/_/g, " ")}
                  </span>
                  {row.unknownTerms.length > 0 && (
                    <span className="muted" style={{ marginLeft: "6px" }}>{row.unknownTerms[0]}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Expandable Agreement Evidence Drawer */}
      {showEvidence && (
        <div style={{ display: "grid", gap: "8px", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: "8px", background: "var(--bg)", fontSize: "12px" }}>
          <strong>Contract Evidence &amp; Royalty Tiers ({activeRights.length} regional record{activeRights.length === 1 ? "" : "s"})</strong>
          {activeRights.map((r) => (
            <div key={r.rightId} style={{ borderTop: "1px solid var(--line)", paddingTop: "8px" }}>
              <div>
                <strong>{r.territoryDisplay}</strong> · {r.interestType.replace(/_/g, " ")} · Counterparty: {r.counterparty || "—"}
                {r.profitSharePct !== null && ` · Profit Share: ${r.profitSharePct}%`}
                {r.costSharePct !== null && ` · Cost Share: ${r.costSharePct}%`}
                {" · "}
                <span className={`badge ${r.verificationStatus === "VERIFIED" ? "badge-up" : "badge-neutral"}`}>{r.verificationStatus}</span>
              </div>
              {r.royaltyTiers.length > 0 && (
                <div className="muted" style={{ marginTop: "2px" }}>
                  Royalty Tiers: {r.royaltyTiers.map((t) => `${t.rateLabel || `${t.rateLowPct}%–${t.rateHighPct}%`} (${t.disclosureStatus})`).join("; ")}
                </div>
              )}
              {r.milestones.length > 0 && (
                <div className="muted" style={{ marginTop: "2px" }}>
                  Milestones: {r.milestones.map((m) => `${m.milestoneType} ${m.direction} ${fmtUsd(m.amountUsd)} (${m.disclosureStatus})`).join("; ")}
                </div>
              )}
              <div className="muted" style={{ marginTop: "2px" }}>
                {r.evidence}
                {r.sourceUrl && (
                  <>
                    {" "}
                    <a href={r.sourceUrl} target="_blank" rel="noreferrer">SEC Filing ↗</a>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_CANONICAL_REGIONS,
  computeRegionalWaterfall,
  formatDisclosureLabel,
  matchDrugRegionalRights,
  resolveTerritories,
  type CanonicalRegion,
  type DrugRightsMatchStatus,
  type DrugRightsQuery,
  type RegionalRightSpec,
  type RegionalSalesInputs,
} from "../lib/regional-economics";

type ApiRight = {
  rightId: string;
  agreementId: string;
  drugId: string;
  canonicalDrugId?: string;
  drugAliases?: string[];
  activeIngredients?: string[];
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
  profitDisclosure?: string | null;
  costSharePct: number | null;
  costDisclosure?: string | null;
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

const MATCH_BADGE: Record<DrugRightsMatchStatus, { label: string; cls: string }> = {
  VERIFIED_RIGHTS: { label: "Verified Rights", cls: "badge-up" },
  UNVERIFIED_RIGHTS: { label: "Unverified Rights", cls: "badge-neutral" },
  EXPIRED_RIGHTS: { label: "Expired Rights", cls: "badge-down" },
  UNKNOWN_RIGHTS: { label: "Unknown Rights", cls: "badge-neutral" },
  AMBIGUOUS_MATCH: { label: "Ambiguous Match", cls: "badge-down" },
  NO_MATCH: { label: "No Match", cls: "badge-neutral" },
};

function toSpec(r: ApiRight, ticker: string): RegionalRightSpec {
  const rawDisc = (
    r.profitDisclosure ||
    r.royaltyTiers[0]?.disclosureStatus ||
    r.costDisclosure ||
    ""
  ).toUpperCase();
  const disclosureStatus: RegionalRightSpec["disclosureStatus"] =
    rawDisc === "CONTRACT_DISCLOSED" ||
    rawDisc === "COMPANY_REPORTED" ||
    rawDisc === "HISTORICAL" ||
    rawDisc === "ESTIMATED_RANGE" ||
    rawDisc === "UNKNOWN"
      ? rawDisc
      : r.interestType === "unknown"
        ? "UNKNOWN"
        : r.verificationStatus === "VERIFIED"
          ? "CONTRACT_DISCLOSED"
          : "UNKNOWN";

  return {
    rightId: r.rightId,
    agreementId: r.agreementId,
    companyId: ticker,
    drugId: r.drugId,
    canonicalDrugId: r.canonicalDrugId,
    drugAliases: r.drugAliases,
    activeIngredients: r.activeIngredients,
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
      r.verificationStatus === "VERIFIED" ||
      r.verificationStatus === "PARTIAL" ||
      r.verificationStatus === "TERMINATED"
        ? r.verificationStatus
        : "UNVERIFIED",
    disclosureStatus,
  };
}

export function RegionalEconomicsPanel({
  ticker,
  drugFilter,
  drugQuery,
  asOf = "2026-12-31",
  compact = false,
}: {
  ticker: string;
  drugFilter?: string | null;
  drugQuery?: DrugRightsQuery | null;
  asOf?: string;
  compact?: boolean;
}) {
  const [rights, setRights] = useState<ApiRight[]>([]);
  const [loadedForTicker, setLoadedForTicker] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [selectedDrug, setSelectedDrug] = useState<string>("");
  const [selectedRegion, setSelectedRegion] = useState<CanonicalRegion | "ALL">("ALL");
  const [usGrossM, setUsGrossM] = useState(1000);
  const [exUsGrossM, setExUsGrossM] = useState(500);
  const [gtnPct, setGtnPct] = useState(20);
  const [cogsPct, setCogsPct] = useState(10);
  const [commExM, setCommExM] = useState(220);
  const [sharedDevM, setSharedDevM] = useState(100);
  const [showEvidence, setShowEvidence] = useState(false);

  // Monotonic sequence ID prevents out-of-order async responses overwriting newer company state.
  const requestSeqRef = useRef(0);

  // Stable key for drugQuery prop
  const effectiveQuery: DrugRightsQuery | null = useMemo(() => {
    if (drugQuery) return drugQuery;
    if (drugFilter && drugFilter.trim()) {
      return {
        companyId: ticker,
        drugName: drugFilter.trim(),
        aliases: [drugFilter.trim()],
      };
    }
    return null;
  }, [drugQuery, drugFilter, ticker]);

  const queryKey = useMemo(() => JSON.stringify(effectiveQuery ?? null), [effectiveQuery]);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    const ctrl = new AbortController();
    // Immediately invalidate previous company's cached rows (no stale cross-company flash!).
    setRights([]);
    setSelectedDrug("");
    setLoadedForTicker("");
    setShowEvidence(false);
    setLoading(true);

    fetch(
      `/api/v1/companies/${encodeURIComponent(ticker)}/regional-economics?as_of=${encodeURIComponent(asOf)}`,
      { signal: ctrl.signal },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (seq !== requestSeqRef.current || ctrl.signal.aborted) return;
        const row = json?.data?.[0];
        const loaded: ApiRight[] = Array.isArray(row?.rights) ? row.rights : [];
        setRights(loaded);
        setLoadedForTicker(ticker.toUpperCase());
        if (!effectiveQuery && loaded.length > 0) {
          setSelectedDrug(loaded[0].drugId);
        }
      })
      .catch((err) => {
        if (seq !== requestSeqRef.current || ctrl.signal.aborted) return;
        console.warn("[RegionalEconomicsPanel] Load failed:", err instanceof Error ? err.message : String(err));
        setRights([]);
        setLoadedForTicker(ticker.toUpperCase());
      })
      .finally(() => {
        if (seq === requestSeqRef.current && !ctrl.signal.aborted) {
          setLoading(false);
        }
      });

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, asOf, queryKey]);

  const isStaleCompany = loadedForTicker !== ticker.toUpperCase();

  const allSpecs = useMemo(
    () => (isStaleCompany ? [] : rights.map((r) => toSpec(r, ticker))),
    [rights, ticker, isStaleCompany],
  );

  // Strict matching when drugQuery / drugFilter is locked (NEVER falls back to another drug!).
  const matchResult = useMemo(() => {
    if (!effectiveQuery || isStaleCompany) return null;
    return matchDrugRegionalRights({
      query: { ...effectiveQuery, companyId: ticker },
      asOf,
      rights: allSpecs,
    });
  }, [effectiveQuery, allSpecs, ticker, asOf, isStaleCompany]);

  const drugs = useMemo(
    () => [...new Set(rights.map((r) => r.drugId))],
    [rights],
  );

  const activeSpecs: RegionalRightSpec[] = useMemo(() => {
    if (isStaleCompany) return [];
    if (effectiveQuery) {
      return matchResult?.matchedRights ?? [];
    }
    return allSpecs.filter((r) => (selectedDrug ? r.drugId === selectedDrug : true));
  }, [effectiveQuery, matchResult, allSpecs, selectedDrug, isStaleCompany]);

  const activeApiRights: ApiRight[] = useMemo(() => {
    const ids = new Set(activeSpecs.map((s) => s.rightId));
    return rights.filter((r) => ids.has(r.rightId));
  }, [rights, activeSpecs]);

  const waterfall = useMemo(() => {
    if (!activeSpecs.length) return null;
    if (matchResult && (matchResult.status === "NO_MATCH" || matchResult.status === "AMBIGUOUS_MATCH" || matchResult.status === "EXPIRED_RIGHTS")) {
      return null;
    }
    const targetDrugId = matchResult?.matchedDrugId || selectedDrug || activeSpecs[0].drugId;
    const resolution = resolveTerritories({
      drugId: targetDrugId,
      indicationId: effectiveQuery?.indication ?? "ALL",
      asOf,
      rights: activeSpecs,
    });
    const exUsShareRegions: CanonicalRegion[] = [
      "CA",
      "EU",
      "UK",
      "OTHER_EUROPE",
      "CN",
      "HK_MO_TW",
      "JP",
      "ROW",
    ];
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
  }, [activeSpecs, matchResult, selectedDrug, effectiveQuery?.indication, asOf, usGrossM, exUsGrossM, gtnPct, cogsPct, commExM, sharedDevM]);

  if (loading || isStaleCompany) {
    return (
      <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>
        Loading regional economic rights…
      </p>
    );
  }

  // Strict locked-drug empty / error / expired / ambiguous state (R6-02 / R5-OPEN-009)
  if (effectiveQuery && matchResult && (matchResult.status === "NO_MATCH" || matchResult.status === "AMBIGUOUS_MATCH" || matchResult.status === "EXPIRED_RIGHTS")) {
    const mb = MATCH_BADGE[matchResult.status];
    return (
      <div
        style={{
          borderTop: compact ? "1px solid var(--line)" : undefined,
          paddingTop: compact ? "12px" : 0,
          display: "grid",
          gap: "6px",
        }}
        data-testid="regional-rights-status"
        data-match-status={matchResult.status}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <h3 style={{ fontSize: "13.5px", margin: 0 }}>Regional Economic Rights &amp; Territory Waterfall</h3>
          <span className={`badge ${mb.cls}`}>{mb.label}</span>
        </div>
        <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>
          {matchResult.message}
        </p>
      </div>
    );
  }

  if (!rights.length) {
    return (
      <div
        style={{ borderTop: compact ? "1px solid var(--line)" : undefined, paddingTop: compact ? "12px" : 0 }}
        data-testid="regional-rights-status"
        data-match-status="NO_MATCH"
      >
        <h3 style={{ fontSize: "13.5px", margin: "0 0 4px" }}>Regional Economic Rights &amp; Territory Waterfall</h3>
        <p className="muted" style={{ fontSize: "12.5px", margin: 0 }}>
          {effectiveQuery
            ? "No verified economic rights available for this drug."
            : `No verified multi-territory contract indexed yet for ${ticker}. Uncovered markets remain UNKNOWN (never assumed 100%).`}
        </p>
      </div>
    );
  }

  const visibleRegions = waterfall
    ? waterfall.byRegion.filter((r) => selectedRegion === "ALL" || r.region === selectedRegion)
    : [];

  return (
    <div
      style={{
        borderTop: compact ? "1px solid var(--line)" : undefined,
        paddingTop: compact ? "14px" : 0,
        display: "grid",
        gap: "12px",
      }}
      data-testid="regional-rights-status"
      data-match-status={matchResult?.status || "VERIFIED_RIGHTS"}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h3 style={{ fontSize: "14px", margin: 0 }}>Regional Economic Rights &amp; Waterfall</h3>
            {matchResult && (
              <span className={`badge ${MATCH_BADGE[matchResult.status].cls}`}>
                {MATCH_BADGE[matchResult.status].label}
              </span>
            )}
          </div>
          <p className="muted" style={{ fontSize: "11.5px", margin: "2px 0 0" }}>
            {matchResult
              ? `${matchResult.message} · 50% Profit Sharing ≠ 50% Net Sales`
              : "50% Profit Sharing ≠ 50% Net Sales · Uncovered territories stay UNKNOWN"}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {!effectiveQuery && (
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
          )}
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

      {/* Regional Breakdown Table — Side-by-Side Contract Provenance vs Sales Input (R5-OPEN-010) */}
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Territory</th>
              <th>Structure</th>
              <th className="num">Net Sales</th>
              <th className="num">Eligible Profit</th>
              <th className="num">Company Benefit</th>
              <th>Contract Basis / Sales Input</th>
            </tr>
          </thead>
          <tbody>
            {visibleRegions.map((row) => {
              const contractBadgeCls =
                row.contractDisclosureStatus === "CONTRACT_DISCLOSED" ||
                row.contractDisclosureStatus === "COMPANY_REPORTED"
                  ? "badge-up"
                  : row.contractDisclosureStatus === "ESTIMATED_RANGE"
                    ? "badge-accent"
                    : "badge-neutral";
              return (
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
                    <span style={{ display: "inline-flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
                      <span className={`badge ${contractBadgeCls}`}>
                        {formatDisclosureLabel(row.contractDisclosureStatus)}
                      </span>
                      {row.salesInputStatus === "USER_ASSUMPTION" && (
                        <span className="badge badge-neutral">User Assumption</span>
                      )}
                    </span>
                    {row.unknownTerms.length > 0 && (
                      <span className="muted" style={{ marginLeft: "6px" }}>{row.unknownTerms[0]}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Expandable Agreement Evidence Drawer */}
      {showEvidence && (
        <div style={{ display: "grid", gap: "8px", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: "8px", background: "var(--bg)", fontSize: "12px" }}>
          <strong>Contract Evidence &amp; Royalty Tiers ({activeApiRights.length} regional record{activeApiRights.length === 1 ? "" : "s"})</strong>
          {activeApiRights.map((r) => (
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
                  Royalty Tiers: {r.royaltyTiers.map((t) => `${t.rateLabel || `${t.rateLowPct}%–${t.rateHighPct}%`} (${formatDisclosureLabel(t.disclosureStatus as RegionalRightSpec["disclosureStatus"])})`).join("; ")}
                </div>
              )}
              {r.milestones.length > 0 && (
                <div className="muted" style={{ marginTop: "2px" }}>
                  Milestones: {r.milestones.map((m) => `${m.milestoneType} ${m.direction} ${fmtUsd(m.amountUsd)} (${formatDisclosureLabel(m.disclosureStatus as RegionalRightSpec["disclosureStatus"])})`).join("; ")}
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

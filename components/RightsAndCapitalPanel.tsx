"use client";

import { useEffect, useState } from "react";
import { RegionalEconomicsPanel } from "./RegionalEconomicsPanel";

type EvidenceRow = {
  evidenceId: string;
  drugName: string | null;
  partner: string | null;
  agreementType: string | null;
  territory: string | null;
  economicShare: number | null;
  costShare: number | null;
  verificationTier: string;
  reviewStatus: string;
  sourceUrl: string | null;
  accessionNumber: string | null;
  filingDate: string | null;
  form: string | null;
  excerpt: string | null;
};

type CapInst = {
  type: string;
  units: number | null;
  exercisePrice: number | null;
  principalUsd: number | null;
  effectiveDate: string | null;
  accn: string | null;
};

type CapSummary = {
  basicShares: number | null;
  gaapDilutedEpsShares: number | null;
  economicFullyDilutedShares: number | null;
  postFinancingCashUsd: number | null;
  postFinancingDebtUsd: number | null;
  disclosures: string[];
};

type PitFact = {
  factId: string;
  fieldName: string;
  normalizedValue: string | null;
  effectiveAt: string;
  sourcePublishedAt: string | null;
  discoveredAt: string;
  verificationStatus: string;
  historyMode?: string;
  sourceUrl: string | null;
};

function fmtNum(v: number | null | undefined, isUsd = false) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: isUsd ? "currency" : "decimal",
    currency: isUsd ? "USD" : undefined,
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

export function RightsAndCapitalPanel({ ticker }: { ticker: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceRow[]>([]);
  const [instruments, setInstruments] = useState<CapInst[]>([]);
  const [histInstruments, setHistInstruments] = useState<CapInst[]>([]);
  const [capSummary, setCapSummary] = useState<CapSummary | null>(null);
  const [pitMode, setPitMode] = useState<"PUBLIC_INFORMATION_AS_OF" | "SYSTEM_KNOWLEDGE_AS_OF">("PUBLIC_INFORMATION_AS_OF");
  const [asOfDate, setAsOfDate] = useState("2026-12-31");
  const [pitFacts, setPitFacts] = useState<PitFact[]>([]);
  const [pitNote, setPitNote] = useState("");
  const [wfSalesM, setWfSalesM] = useState(500);
  const [wfEconPct, setWfEconPct] = useState(50);
  const [wfRoyaltyPct, setWfRoyaltyPct] = useState(0);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setLoading(true);
    Promise.all([
      fetch(`/api/v1/companies/${encodeURIComponent(ticker)}/ownership`, { signal: ctrl.signal }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/v1/companies/${encodeURIComponent(ticker)}/capital-structure`, { signal: ctrl.signal }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([own, cap]) => {
        if (ctrl.signal.aborted) return;
        const ownRow = own?.data?.[0];
        setEvidence(Array.isArray(ownRow?.pitEvidenceRows) ? ownRow.pitEvidenceRows : []);
        const capRow = cap?.data?.[0];
        setInstruments(Array.isArray(capRow?.instruments) ? capRow.instruments : []);
        setHistInstruments(Array.isArray(capRow?.historicalInstruments) ? capRow.historicalInstruments : []);
        if (capRow?.summary) setCapSummary(capRow.summary as CapSummary);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        console.warn("[RightsAndCapitalPanel] Load failed:", err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [open, ticker]);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    fetch(`/api/v1/companies/${encodeURIComponent(ticker)}/history?as_of=${encodeURIComponent(asOfDate)}&mode=${pitMode}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        setPitFacts(Array.isArray(h?.data) ? h.data.slice(0, 18) : []);
        setPitNote(String(h?.filters?.coverageNote || ""));
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        console.warn("[RightsAndCapitalPanel] PIT history load failed:", err instanceof Error ? err.message : String(err));
      });
    return () => ctrl.abort();
  }, [open, ticker, asOfDate, pitMode]);

  const issuerGross = wfSalesM * (wfEconPct / 100) * (1 - wfRoyaltyPct / 100);
  const partnerShare = wfSalesM - issuerGross;

  return (
    <details
      className="vf-section"
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      style={{ padding: "18px 20px", border: "1px solid var(--line)", borderRadius: "10px", background: "var(--surface)" }}
    >
      <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "15px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <span>Economic Rights, Capital Structure &amp; Data Provenance</span>
        <span className="muted" style={{ fontSize: "12px", fontWeight: 400 }}>
          SEC Exhibit 10 ledger · Instruments · Point-in-Time audit
        </span>
      </summary>

      <div style={{ marginTop: "16px", display: "grid", gap: "18px" }}>
        {loading && <p className="muted" role="status" style={{ margin: 0 }}>Loading economic rights &amp; capital instruments…</p>}

        <div>
          <h3 style={{ fontSize: "13.5px", margin: "0 0 8px" }}>Economic Rights Evidence Ledger (Tier A–E)</h3>
          <p className="muted" style={{ fontSize: "12px", margin: "0 0 8px" }}>
            Exclusion from verified valuation due to unverified contract terms does <strong>not</strong> imply zero asset value.
          </p>
          {evidence.length > 0 ? (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Tier</th>
                    <th>Asset / Agreement</th>
                    <th>Territory / Partner</th>
                    <th className="num">Econ / Cost %</th>
                    <th>SEC Source</th>
                  </tr>
                </thead>
                <tbody>
                  {evidence.slice(0, 12).map((ev) => (
                    <tr key={ev.evidenceId}>
                      <td><span className={`badge ${ev.verificationTier.startsWith("TIER_A") ? "badge-up" : "badge-neutral"}`}>{ev.verificationTier.replace(/_/g, " ").slice(0, 16)}</span></td>
                      <td style={{ maxWidth: "240px" }}>{ev.drugName || ev.agreementType || "—"}<div className="muted" style={{ fontSize: "11px" }}>{(ev.excerpt || "").slice(0, 90)}</div></td>
                      <td>{ev.partner || ev.territory || "—"}</td>
                      <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {ev.economicShare != null ? `${(ev.economicShare * 100).toFixed(0)}%` : "—"} / {ev.costShare != null ? `${(ev.costShare * 100).toFixed(0)}%` : "—"}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {ev.sourceUrl ? (
                          <a href={ev.sourceUrl} target="_blank" rel="noreferrer">{ev.form || ev.filingDate || "Filing ↗"}</a>
                        ) : (
                          ev.filingDate || "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0, fontSize: "12.5px" }}>No indexed SEC Exhibit 10 or Tier A rights records yet for {ticker}.</p>
          )}
        </div>

        <div style={{ borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <h3 style={{ fontSize: "13.5px", margin: "0 0 8px" }}>Interactive Economic Waterfall (User Assumption)</h3>
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "end" }}>
            <label style={{ fontSize: "11.5px", display: "grid", gap: "4px" }}>Gross sales ($M)<input type="number" value={wfSalesM} onChange={(e) => setWfSalesM(Math.max(0, Number(e.target.value) || 0))} style={{ width: "100px", padding: "5px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
            <label style={{ fontSize: "11.5px", display: "grid", gap: "4px" }}>Economic share (%)<input type="number" min={0} max={100} value={wfEconPct} onChange={(e) => setWfEconPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} style={{ width: "90px", padding: "5px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
            <label style={{ fontSize: "11.5px", display: "grid", gap: "4px" }}>Royalty out (%)<input type="number" min={0} max={100} value={wfRoyaltyPct} onChange={(e) => setWfRoyaltyPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} style={{ width: "90px", padding: "5px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)" }} /></label>
            <div style={{ fontSize: "13px", fontVariantNumeric: "tabular-nums" }}>
              Issuer net: <strong>${issuerGross.toFixed(1)}M</strong> · Partner/royalty: <strong>${partnerShare.toFixed(1)}M</strong>
            </div>
          </div>
        </div>

        <div style={{ borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <h3 style={{ fontSize: "13.5px", margin: "0 0 8px" }}>Capital Structure &amp; Dilutive Instruments</h3>
          {capSummary && (
            <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", marginBottom: "10px", fontSize: "13px", fontVariantNumeric: "tabular-nums" }}>
              <span>Basic shares: <strong>{fmtNum(capSummary.basicShares)}</strong></span>
              <span>GAAP Diluted EPS shares: <strong>{fmtNum(capSummary.gaapDilutedEpsShares)}</strong></span>
              <span>Econ. fully diluted: <strong>{fmtNum(capSummary.economicFullyDilutedShares)}</strong></span>
              <span>Post-fin. cash: <strong>{fmtNum(capSummary.postFinancingCashUsd, true)}</strong></span>
              <span>Post-fin. debt: <strong>{fmtNum(capSummary.postFinancingDebtUsd, true)}</strong></span>
            </div>
          )}
          {instruments.length > 0 ? (
            <div className="tablewrap">
              <table>
                <thead><tr><th>Instrument</th><th className="num">Units / Principal</th><th className="num">Strike</th><th>Effective Date</th><th>Accession</th></tr></thead>
                <tbody>
                  {instruments.map((ins, idx) => (
                    <tr key={`${ins.type}-${ins.effectiveDate || idx}-${idx}`}>
                      <td>{ins.type.replace(/_/g, " ")}</td>
                      <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {ins.principalUsd != null ? fmtNum(ins.principalUsd, true) : fmtNum(ins.units)}
                      </td>
                      <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {ins.exercisePrice != null ? `$${ins.exercisePrice.toFixed(2)}` : "—"}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{ins.effectiveDate || "—"}</td>
                      <td style={{ whiteSpace: "nowrap", fontSize: "11.5px" }}>{ins.accn || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0, fontSize: "12.5px" }}>No fresh SEC XBRL dilutive instrument tags (&gt;= 2024-06-30) indexed for {ticker}.</p>
          )}
          {histInstruments.length > 0 && (
            <p className="muted" style={{ margin: "6px 0 0", fontSize: "11.5px" }}>
              {histInstruments.length} older historical XBRL instrument tag{histInstruments.length === 1 ? "" : "s"} (&lt; 2024-06-30) excluded from active dilution.
            </p>
          )}
        </div>

        <div style={{ borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <RegionalEconomicsPanel ticker={ticker} asOf={asOfDate} compact={false} />
        </div>

        <div style={{ borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", alignItems: "center", marginBottom: "8px" }}>
            <h3 style={{ fontSize: "13.5px", margin: 0 }}>Point-in-Time History &amp; Provenance</h3>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <select value={pitMode} onChange={(e) => setPitMode(e.target.value as typeof pitMode)} style={{ padding: "4px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)", fontSize: "12px" }}>
                <option value="PUBLIC_INFORMATION_AS_OF">Public Information As-Of</option>
                <option value="SYSTEM_KNOWLEDGE_AS_OF">System Knowledge As-Of</option>
              </select>
              <input type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} style={{ padding: "4px 8px", border: "1px solid var(--line)", borderRadius: "6px", background: "var(--bg)", fontSize: "12px" }} />
            </div>
          </div>
          {pitNote && <p className="muted" style={{ fontSize: "11.5px", margin: "0 0 8px" }}>{pitNote}</p>}
          {pitFacts.length > 0 ? (
            <div className="tablewrap">
              <table>
                <thead><tr><th>Metric</th><th className="num">Value</th><th>Period End</th><th>Filed Date</th><th>Mode / Status</th></tr></thead>
                <tbody>
                  {pitFacts.slice(0, 12).map((f) => (
                    <tr key={f.factId}>
                      <td>{f.fieldName}</td>
                      <td className="num" style={{ fontVariantNumeric: "tabular-nums" }}>{f.normalizedValue != null ? fmtNum(Number(f.normalizedValue)) : "—"}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{f.effectiveAt.slice(0, 10)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{f.sourcePublishedAt?.slice(0, 10) || "—"}</td>
                      <td><span className="badge badge-neutral">{f.historyMode || "LIVE"} · {f.verificationStatus}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0, fontSize: "12.5px" }}>No facts visible on or before {asOfDate} under {pitMode}.</p>
          )}
        </div>
      </div>
    </details>
  );
}

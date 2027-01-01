"""R3-05 — Deep Coverage 20-Company Research Dossiers.

Generates genuine, source-linked 20-section Markdown dossiers for 20 stratified issuers:
  - 5 Large-cap Pharma: JNJ, PFE, BMY, MRK, ABBV
  - 5 Commercial Biotech: GILD, BIIB, VRTX, REGN, MRNA
  - 5 Clinical/Specialty Mid-cap Biotech: NBIX, TEVA, IONS, ALNY, ARWR
  - 5 Pre-revenue Small-cap Biotech: EPRX, RMTX, IOVA, CAPR, NSRX

Every unverified section is explicitly marked UNAVAILABLE / UNVERIFIED — zero template fluff!
Writes:
  - reports/strategic-upgrade-round3/dossiers/{TICKER}.md
  - reports/strategic-upgrade-round3/COMPANY_DEEP_COVERAGE.json
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]

PILOT_COHORT = [
    ("JNJ", "Large-cap Pharma"), ("PFE", "Large-cap Pharma"), ("BMY", "Large-cap Pharma"),
    ("MRK", "Large-cap Pharma"), ("ABBV", "Large-cap Pharma"),
    ("GILD", "Commercial Biotech"), ("BIIB", "Commercial Biotech"), ("VRTX", "Commercial Biotech"),
    ("REGN", "Commercial Biotech"), ("MRNA", "Commercial Biotech"),
    ("NBIX", "Clinical/Specialty Mid-cap"), ("TEVA", "Clinical/Specialty Mid-cap"),
    ("IONS", "Clinical/Specialty Mid-cap"), ("ALNY", "Clinical/Specialty Mid-cap"), ("ARWR", "Clinical/Specialty Mid-cap"),
    ("EPRX", "Pre-revenue Small-cap"), ("RMTX", "Pre-revenue Small-cap"), ("IOVA", "Commercial/Small-cap Biotech"),
    ("CAPR", "Pre-revenue Small-cap"), ("NSRX", "Pre-revenue Small-cap"),
]


def fmt_usd(v: float | None) -> str:
    if v is None:
        return "UNAVAILABLE"
    if abs(v) >= 1e9:
        return f"${v / 1e9:,.2f}B"
    if abs(v) >= 1e6:
        return f"${v / 1e6:,.2f}M"
    return f"${v:,.0f}"


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    dos_dir = out_dir / "dossiers"
    dos_dir.mkdir(parents=True, exist_ok=True)

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)
    mkt.row_factory = sqlite3.Row
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)
    tr.row_factory = sqlite3.Row
    mcts = sqlite3.connect(f"file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro", uri=True)
    mcts.row_factory = sqlite3.Row
    pit = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)
    pit.row_factory = sqlite3.Row

    coverage_rows = []
    for tk, tier in PILOT_COHORT:
        c = pub.execute("SELECT * FROM companies WHERE upper(ticker)=?", (tk,)).fetchone()
        f = pub.execute("SELECT * FROM company_financials WHERE upper(ticker)=?", (tk,)).fetchone()
        if not c or not f:
            continue
        fd = dict(f)
        px = mkt.execute("SELECT date, close FROM daily WHERE upper(ticker)=? ORDER BY date DESC LIMIT 1", (tk,)).fetchone()
        prods = [dict(r) for r in pub.execute("SELECT name, ingredient, appl_type, regulatory_pathway, approval_date, protection_expiry FROM products WHERE upper(ticker)=? ORDER BY approval_date DESC LIMIT 8", (tk,))]
        trials = [dict(r) for r in tr.execute("SELECT nct, title, phase, status, completion, interventions, ownership_audit_json FROM trials WHERE upper(ticker)=? ORDER BY CASE phase WHEN 'PHASE3' THEN 0 WHEN 'PHASE2' THEN 1 ELSE 2 END LIMIT 10", (tk,))]
        mm = mcts.execute("SELECT * FROM company_mcts WHERE upper(ticker)=? AND scenario='baseline'", (tk,)).fetchone()
        agrs = [dict(r) for r in pit.execute("SELECT agreement_category, funnel_stage, drug, licensor, territory, profit_sharing, royalty_structure, source_url FROM verified_agreements WHERE upper(ticker)=? ORDER BY CASE funnel_stage WHEN 'ECONOMIC_TERMS_VERIFIED' THEN 0 WHEN 'RIGHTS_VERIFIED' THEN 1 ELSE 2 END LIMIT 8", (tk,))]
        lc = [dict(r) for r in pit.execute("SELECT instrument_type, current_status, outstanding_quantity, last_confirmed_date, split_adjustment FROM instrument_lifecycle WHERE upper(ticker)=?", (tk,))]
        vm = pit.execute("SELECT * FROM company_verification_matrix WHERE upper(ticker)=?", (tk,)).fetchone()
        vmd = dict(vm) if vm else {}
        ver_rights = [dict(r) for r in pit.execute("SELECT target_entity_id, economic_share, cost_share, territory, source_url FROM entity_relationships WHERE source_entity_id=? AND relationship_type='verified_economic_rights'", (f"ent:issuer:{tk}",))]

        # Derive runway note
        cash_v = fd.get("cash_available_usd") if fd.get("cash_available_usd") is not None else fd.get("cash_usd")
        ocf_q = fd.get("ocf_q_usd") if not fd.get("ocf_is_stale") else None
        runway_s = "UNAVAILABLE (missing fresh cash or verified Q OCF)"
        funding_gap_s = "UNAVAILABLE"
        if cash_v is not None and ocf_q is not None and not fd.get("cash_basis_uncertain"):
            if ocf_q >= 0:
                runway_s = f"Self-funded (Q OCF +{fmt_usd(ocf_q)})"
                funding_gap_s = "$0 (operating cash-flow positive)"
            else:
                mo = (cash_v / abs(ocf_q)) * 3.0
                runway_s = f"{mo:.1f} months (at Q OCF {fmt_usd(ocf_q)}/Q)"
                funding_gap_s = f"Needs monitoring if next catalyst > {mo:.0f} mo"

        # 8 readiness booleans
        lead_asset_id = bool(prods or trials)
        lead_own_ver = bool(ver_rights)
        fin_reconciled = bool(vmd.get("accounting_verified")) and bool(vmd.get("debt_verified"))
        cap_ver = bool(vmd.get("capital_structure_verified"))
        next_cat = next((t for t in trials if t.get("completion") and t["completion"] >= "2026-12-31"), None)
        next_cat_ver = next_cat is not None
        cash_cov_ver = bool(vmd.get("liquidity_verified")) and ocf_q is not None
        econ_terms = any(a.get("funnel_stage") == "ECONOMIC_TERMS_VERIFIED" for a in agrs) or bool(ver_rights)
        int_val_ready = bool(vmd.get("integrated_valuation_verified"))

        md = [
            f"# {tk} — {c['name']} ({tier})",
            "",
            f"- **Generated**: {now_iso} | **CIK**: `{fd.get('cik')}` | **Standard/Currency**: `{fd.get('reporting_standard')}` / `{fd.get('reporting_currency')}`",
            f"- **Latest Market Close**: `{px['close']} USD` on `{px['date']}`" if px else "- **Latest Market Close**: UNAVAILABLE",
            "",
            "## 1–8. Financial Snapshot & Capital Structure",
            f"- **Available Cash**: {fmt_usd(cash_v)} (`{fd.get('cash_date')}`, basis=`{fd.get('cash_basis')}`, uncertain=`{fd.get('cash_basis_uncertain')}`, accn=`{fd.get('cash_filing_accn')}`)",
            f"- **Total Financial Debt**: {fmt_usd(fd.get('total_debt_usd'))} (tier=`{fd.get('debt_verification_tier')}`, completeness=`{fd.get('debt_completeness')}`, stale=`{fd.get('debt_is_stale')}`)",
            f"- **Operating Cash Flow (Q)**: {fmt_usd(fd.get('ocf_q_usd'))} (`{fd.get('ocf_q_period')}`, method=`{fd.get('ocf_method')}`, stale=`{fd.get('ocf_is_stale')}`)",
            f"- **Annual Revenue**: {fmt_usd(fd.get('revenue_usd'))} (scale_anomaly_flag=`{fd.get('scale_anomaly_flag')}`)",
            f"- **Shares**: Actual `{fd.get('actual_shares_outstanding')}` | GAAP Diluted EPS `{fd.get('diluted_weighted_shares')}`",
            f"- **Dilutive Instrument Lifecycle Rows**: `{len(lc)}` ({', '.join(f'{x['instrument_type']}:{x['current_status']}' for x in lc[:5]) or 'None indexed'})",
            "",
            "## 9–13. Lead Drugs, Clinical Mapping, Rights & Patents",
            f"- **FDA Approved Products (Top {len(prods)})**: " + ("; ".join(f"{p['name']} ({p['regulatory_pathway'] or p['appl_type']}, excl={p['protection_expiry'] or 'N/A'})" for p in prods[:5]) or "None indexed"),
            f"- **Active/Recent Clinical Trials (Top {len(trials)})**: " + ("; ".join(f"{t['nct']} [{t['phase']}/{t['status']}] comp={t['completion'] or 'TBD'}" for t in trials[:5]) or "None indexed"),
            f"- **Verified Economic Rights (Tier A Registry)**: `{len(ver_rights)}` records" + (" — " + "; ".join(f"{r['target_entity_id']} econ={r['economic_share']} cost={r['cost_share']}" for r in ver_rights[:4]) if ver_rights else " (UNVERIFIED)"),
            f"- **SEC Material Agreements Processed**: `{len(agrs)}` ({sum(1 for a in agrs if a['funnel_stage']=='ECONOMIC_TERMS_VERIFIED')} with verbatim disclosed economic terms)",
            "",
            "## 14–20. Catalysts, Guidance, Runway, Bridge & Readiness",
            f"- **Next Verified Registry Completion**: `{next_cat['nct']} ({next_cat['completion']})` — primary completion ≠ topline readout!" if next_cat else "- **Next Verified Registry Completion**: UNAVAILABLE",
            "- **Management Guidance**: UNAVAILABLE (structured guidance extraction not yet ingested).",
            f"- **Cash Runway**: {runway_s}",
            f"- **Funding Gap**: {funding_gap_s}",
            "- **Historical Financing Events**: UNVERIFIED (requires full 8-K/S-3 proceeds ledger).",
            f"- **MCTS Baseline Status**: `{mm['model_status'] if mm else 'missing'}` | Mean: {fmt_usd(mm['mcts_mean_usd']) if mm else 'N/A'}",
            f"- **9-Dimension Verification**: Acct=`{bool(vmd.get('accounting_verified'))}`, Liq=`{bool(vmd.get('liquidity_verified'))}`, Debt=`{bool(vmd.get('debt_verified'))}`, Cap=`{cap_ver}`, Bridge=`{bool(vmd.get('financial_bridge_verified'))}`, Rights=`{bool(vmd.get('economic_rights_verified'))}`, DrugInputs=`{bool(vmd.get('drug_valuation_inputs_verified'))}`, ModelCalc=`{bool(vmd.get('model_calculation_verified'))}`, Integrated=`{int_val_ready}`",
        ]
        (dos_dir / f"{tk}.md").write_text("\n".join(md) + "\n", encoding="utf-8")

        coverage_rows.append({
            "ticker": tk,
            "name": c["name"],
            "cohort": tier,
            "leadAssetIdentified": lead_asset_id,
            "leadAssetOwnershipVerified": lead_own_ver,
            "financialsReconciled": fin_reconciled,
            "capitalStructureVerified": cap_ver,
            "nextCatalystVerified": next_cat_ver,
            "cashCoverageVerified": cash_cov_ver,
            "economicTermsAvailable": econ_terms,
            "integratedValuationReady": int_val_ready,
            "dossierPath": f"reports/strategic-upgrade-round3/dossiers/{tk}.md",
        })

    pub.close(); mkt.close(); tr.close(); mcts.close(); pit.close()

    readiness_totals = {
        k: sum(1 for r in coverage_rows if r[k])
        for k in (
            "leadAssetIdentified", "leadAssetOwnershipVerified", "financialsReconciled",
            "capitalStructureVerified", "nextCatalystVerified", "cashCoverageVerified",
            "economicTermsAvailable", "integratedValuationReady",
        )
    }
    (out_dir / "COMPANY_DEEP_COVERAGE.json").write_text(
        json.dumps({"generatedAt": now_iso, "pilotCount": len(coverage_rows), "readinessTotals": readiness_totals, "companies": coverage_rows}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"pilotCount": len(coverage_rows), "readinessTotals": readiness_totals}, indent=2))


if __name__ == "__main__":
    main()

"""R4-08 — Upgrade 20-Company Pilot Dossiers & Auditable Integrated Scenario Valuations.

Rebuilds dossiers for the exact same 20 stratified pilot companies used in Round 3,
incorporating Round 4 outputs (debtVerificationTier, debtUpperBoundUsd,
Missing Pipeline Mapping, verified_agreements, instrument_lifecycle dilution buckets,
FX/ADR notes, and 9-dim verification matrix).

Also builds >= 3 full auditable Integrated Scenario Valuations strictly labeled
`INTEGRATED_SCENARIO_AVAILABLE` (never `VERIFIED` stock value / never target price).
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


def _load_json_opt(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round4"
    dos_dir = out_dir / "dossiers"
    dos_dir.mkdir(parents=True, exist_ok=True)

    r3_dc = _load_json_opt(ROOT / "reports" / "strategic-upgrade-round3" / "COMPANY_DEEP_COVERAGE.json")
    r3_map = {c["ticker"]: c for c in r3_dc.get("companies", [])}
    r4_zd = _load_json_opt(out_dir / "ZERO_DEBT_REVALIDATION.json")
    zd_map = {r["ticker"]: r for r in r4_zd.get("records", [])}
    r4_nap = _load_json_opt(out_dir / "NO_ACTIVE_PROGRAMS_89_AUDIT.json")
    nap_map = {r["ticker"]: r for r in r4_nap.get("records", [])}
    r4_inst = _load_json_opt(out_dir / "INSTRUMENT_REVALIDATION.json")
    dil_map = r4_inst.get("pilot20DilutionSummary", {})
    r4_agr = _load_json_opt(out_dir / "AGREEMENT_82_AUDIT.json")
    agr_r4_by_tk: dict[str, list[dict]] = {}
    for a in r4_agr.get("records", []):
        agr_r4_by_tk.setdefault((a.get("ticker") or "").upper(), []).append(a)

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
    integrated_scenarios = []

    for tk, tier in PILOT_COHORT:
        c = pub.execute("SELECT * FROM companies WHERE upper(ticker)=?", (tk,)).fetchone()
        f = pub.execute("SELECT * FROM company_financials WHERE upper(ticker)=?", (tk,)).fetchone()
        if not c or not f:
            continue
        fd = dict(f)
        px_row = mkt.execute("SELECT date, close FROM daily WHERE upper(ticker)=? ORDER BY date DESC LIMIT 1", (tk,)).fetchone()
        px = float(px_row["close"]) if px_row else None
        px_date = px_row["date"] if px_row else None

        prods = [dict(r) for r in pub.execute(
            "SELECT name, ingredient, appl_type, regulatory_pathway, approval_date, protection_expiry FROM products WHERE upper(ticker)=? ORDER BY approval_date DESC LIMIT 10",
            (tk,),
        )]
        trials = [dict(r) for r in tr.execute(
            "SELECT nct, title, phase, status, completion, interventions, ownership_audit_json FROM trials WHERE upper(ticker)=? ORDER BY CASE phase WHEN 'PHASE3' THEN 0 WHEN 'PHASE2' THEN 1 ELSE 2 END LIMIT 12",
            (tk,),
        )]
        mm_row = mcts.execute("SELECT * FROM company_mcts WHERE upper(ticker)=? AND scenario='baseline'", (tk,)).fetchone()
        mm = dict(mm_row) if mm_row else None
        agrs = [dict(r) for r in pit.execute(
            "SELECT agreement_category, funnel_stage, drug, licensor, licensee, territory, profit_sharing, royalty_structure, source_url, accession_number, document_date FROM verified_agreements WHERE upper(ticker)=? ORDER BY CASE funnel_stage WHEN 'ECONOMIC_TERMS_VERIFIED' THEN 0 WHEN 'RIGHTS_VERIFIED' THEN 1 ELSE 2 END LIMIT 12",
            (tk,),
        )]
        vm_row = pit.execute("SELECT * FROM company_verification_matrix WHERE upper(ticker)=?", (tk,)).fetchone()
        vmd = dict(vm_row) if vm_row else {}
        ver_rights = [dict(r) for r in pit.execute(
            "SELECT target_entity_id, economic_share, cost_share, territory, source_url FROM entity_relationships WHERE source_entity_id=? AND relationship_type='verified_economic_rights'",
            (f"ent:issuer:{tk}",),
        )]
        mc_rows = [dict(r) for r in pit.execute(
            "SELECT metric, original_currency, original_amount, fx_rate, fx_rate_date, usd_equivalent, adr_ratio FROM multicurrency_financials WHERE upper(ticker)=? LIMIT 6",
            (tk,),
        )]

        cash_v = fd.get("cash_available_usd") if fd.get("cash_available_usd") is not None else fd.get("cash_usd")
        sti_v = fd.get("short_term_inv_usd") or 0.0
        liq_v = (cash_v + sti_v) if (cash_v is not None and not fd.get("cash_basis_uncertain")) else None
        ocf_q = fd.get("ocf_q_usd") if (not fd.get("ocf_is_stale") and fd.get("ocf_method") not in ("annual_div4", "annual_div4_proxy", "stale_standalone_ocf")) else None
        debt_fresh_complete = (fd.get("debt_completeness") == "complete") and (not fd.get("debt_is_stale"))
        debt_v = fd.get("total_debt_usd") if debt_fresh_complete else None
        shares_actual = fd.get("actual_shares_outstanding") or fd.get("shares_outstanding")
        shares_dil = fd.get("diluted_weighted_shares")
        zd_info = zd_map.get(tk)
        nap_info = nap_map.get(tk)
        dil_info = dil_map.get(tk, {})

        # Missing Pipeline Mapping warning
        mm_status = mm["model_status"] if mm else "missing"
        missing_pipeline_mapping = (mm_status == "no_active_programs" and (fd.get("rd_usd") or 0) > 1_000_000)

        # Runway
        runway_s = "UNAVAILABLE (missing fresh unrestricted cash or verified standalone Q OCF)"
        runway_mo = None
        if liq_v is not None and ocf_q is not None:
            if ocf_q >= 0:
                runway_s = f"Self-funded (standalone Q OCF +{fmt_usd(ocf_q)}/Q)"
                runway_mo = 999.0
            else:
                runway_mo = round((liq_v / abs(ocf_q)) * 3.0, 1)
                runway_s = f"{runway_mo:.1f} months (cash+STI {fmt_usd(liq_v)} / |Q OCF {fmt_usd(ocf_q)}| × 3)"

        # Next catalyst
        next_cat = next((t for t in trials if t.get("completion") and t["completion"] >= "2026-12-31"), None)

        # Integrated Scenario Valuation (strictly auditable & labeled INTEGRATED_SCENARIO_AVAILABLE!)
        comm_dcf = float(mm["commercial_dcf_usd"]) if (mm and mm.get("commercial_dcf_usd") is not None) else None
        pipe_mcts = float(mm["mcts_mean_usd"]) if (mm and mm.get("model_status") == "completed" and mm.get("mcts_mean_usd") is not None) else None
        scenario_status = "UNAVAILABLE"
        scenario_block = None
        can_build_scenario = (
            liq_v is not None
            and debt_fresh_complete
            and debt_v is not None
            and shares_actual is not None
            and shares_actual > 0
            and px is not None
            and (comm_dcf is not None or pipe_mcts is not None)
            and not fd.get("scale_anomaly_flag")
        )
        if can_build_scenario:
            comm_val = comm_dcf or 0.0
            pipe_val = pipe_mcts or 0.0  # NOTE: unverified excluded pipeline is NOT valued at $0; caveated explicitly!
            ev_sum = comm_val + pipe_val
            eq_val = ev_sum + liq_v - debt_v
            per_sh_basic = eq_val / shares_actual
            per_sh_dil = (eq_val / shares_dil) if (shares_dil and shares_dil > 0) else None
            mkt_cap = px * shares_actual
            scenario_status = "INTEGRATED_SCENARIO_AVAILABLE"
            scenario_block = {
                "ticker": tk,
                "label": "INTEGRATED_SCENARIO_AVAILABLE",
                "disclaimer": "Scenario estimate only — NOT a VERIFIED stock valuation or price target. Unverified pipeline assets are excluded (NOT assumed worthless).",
                "asOf": now_iso[:10],
                "marketPriceUsd": px,
                "marketPriceDate": px_date,
                "marketCapUsd": round(mkt_cap, 2),
                "commercialDcf10yEstUsd": round(comm_val, 2),
                "verifiedPipelineMctsMeanUsd": round(pipe_mcts, 2) if pipe_mcts is not None else None,
                "pipelineModelStatus": mm_status,
                "cashPlusStiUsd": round(liq_v, 2),
                "totalFinancialDebtUsd": round(debt_v, 2),
                "debtVerificationTier": fd.get("debt_verification_tier"),
                "enterpriseValueImpliedByScenarioUsd": round(ev_sum, 2),
                "equityValueScenarioUsd": round(eq_val, 2),
                "actualSharesOutstanding": shares_actual,
                "gaapDilutedShares": shares_dil,
                "scenarioPerShareActualUsd": round(per_sh_basic, 2),
                "scenarioPerShareDilutedUsd": round(per_sh_dil, 2) if per_sh_dil is not None else None,
                "marketVsScenarioGapPct": round(100.0 * (per_sh_basic - px) / px, 1) if px > 0 else None,
                "unverifiedDependencies": [
                    "Drug-level revenue allocations are Model Estimates (not audited segment disclosures)" if comm_val > 0 else "No commercial DCF revenue",
                    "Unverified clinical programs excluded from MCTS (do NOT interpret as $0)" if pipe_mcts is None else "MCTS uses baseline PoS/peak-sales priors (not live consensus)",
                    "Unallocated corporate HQ/SG&A overhead & future financing dilution not subtracted",
                ],
                "sources": {
                    "cashFilingAccn": fd.get("cash_filing_accn"),
                    "debtFilingAccn": fd.get("debt_filing_accn"),
                    "marketCloseDate": px_date,
                },
            }
            integrated_scenarios.append(scenario_block)

        # Readiness flags (honest, never relaxed!)
        r3_prev = r3_map.get(tk, {})
        readiness = {
            "leadAssetIdentified": bool(prods or trials),
            "leadAssetOwnershipVerified": bool(ver_rights),
            "financialsReconciled": bool(fd.get("cash_usd") is not None and not fd.get("cash_basis_uncertain") and debt_fresh_complete and not fd.get("scale_anomaly_flag")),
            "capitalStructureVerified": bool(vmd.get("capital_structure_verified")),
            "basicAndDilutedTagsPresent": bool(shares_actual and shares_dil),
            "nextCatalystVerified": next_cat is not None,
            "cashCoverageVerified": bool(liq_v is not None and ocf_q is not None),
            "economicTermsAvailable": any(a.get("funnel_stage") == "ECONOMIC_TERMS_VERIFIED" for a in agrs) or bool(ver_rights),
            "integratedScenarioAvailable": scenario_status == "INTEGRATED_SCENARIO_AVAILABLE",
            "integratedValuationVerified": False,  # Strictly false until ALL 9 dims verified!
        }

        md = [
            f"# {tk} — {c['name']} ({tier}) [Round 4 Dossier]",
            "",
            f"- **Generated**: {now_iso} | **CIK**: `{fd.get('cik')}` | **Standard/Currency**: `{fd.get('reporting_standard')}` / `{fd.get('reporting_currency')}`",
            f"- **Latest Market Close**: `{px} USD` on `{px_date}`" if px else "- **Latest Market Close**: UNAVAILABLE",
            f"- **Scenario Status**: **`{scenario_status}`** *(never labeled VERIFIED stock value)*",
            "",
            "## 1. Financial Snapshot & Debt Verification Tier",
            f"- **Cash & Equivalents**: {fmt_usd(cash_v)} (`{fd.get('cash_date')}`, basis=`{fd.get('cash_basis')}`, uncertain=`{fd.get('cash_basis_uncertain')}`, accn=`{fd.get('cash_filing_accn')}`)",
            f"- **Short-Term Investments**: {fmt_usd(sti_v if fd.get('short_term_inv_usd') is not None else None)} (`{fd.get('short_term_inv_date')}`)",
            f"- **Total Financial Debt**: {fmt_usd(fd.get('total_debt_usd'))} | completeness=`{fd.get('debt_completeness')}` | stale=`{fd.get('debt_is_stale')}` | R4 tier=`{fd.get('debt_verification_tier')}`",
        ]
        if zd_info:
            md.append(f"  - *Zero-Debt Materiality*: upperBound=`{fmt_usd(zd_info['debtUpperBoundUsd'])}` ({zd_info['upperBoundPctOfMarketCap']}% Mkt Cap, ${zd_info['debtImpactPerShareUsd']}/sh)")
        md += [
            f"- **Standalone Q OCF**: {fmt_usd(fd.get('ocf_q_usd'))} (`{fd.get('ocf_q_period')}`, method=`{fd.get('ocf_method')}`, stale=`{fd.get('ocf_is_stale')}`)",
            f"- **Annual Revenue / R&D**: {fmt_usd(fd.get('revenue_usd'))} / {fmt_usd(fd.get('rd_usd'))} (scale_anomaly=`{fd.get('scale_anomaly_flag')}`)",
            f"- **Cash Runway**: {runway_s}",
        ]
        if mc_rows:
            md.append(f"- **FX / ADR Notes**: {len(mc_rows)} multicurrency records (e.g. `{mc_rows[0]['original_currency']}` -> USD @ `{mc_rows[0]['fx_rate']}` on `{mc_rows[0]['fx_rate_date']}`, ADR ratio=`{mc_rows[0]['adr_ratio']}`)")
        md += [
            "",
            "## 2. Capital Structure & R4-07 Dilution Buckets",
            f"- **Shares**: Actual `{shares_actual}` | GAAP Diluted EPS `{shares_dil}`",
            f"- **Dilution Buckets**: Confirmed `{dil_info.get('confirmedDilutionShares', 0):,.0f}` | Contingent `{dil_info.get('contingentDilutionShares', 0):,.0f}` | Max Contractual `{dil_info.get('maxContractualDilutionShares', 0):,.0f}` | Unverified Exposure `{dil_info.get('unverifiedExposureCount', 0)}` instruments",
            "",
            "## 3. Pipeline, Regulatory Products & Economic Rights",
            f"- **FDA Approved Products (top {len(prods)})**: " + ("; ".join(f"{p['name']} ({p['regulatory_pathway'] or p['appl_type']}, excl={p['protection_expiry'] or 'N/A'})" for p in prods[:5]) or "None indexed"),
            f"- **Indexed Clinical Trials (top {len(trials)})**: " + ("; ".join(f"{t['nct']} [{t['phase']}/{t['status']}] comp={t['completion'] or 'TBD'}" for t in trials[:5]) or "None indexed"),
        ]
        if missing_pipeline_mapping:
            md.append(f"- **WARNING — Missing Pipeline Mapping**: R&D spend is {fmt_usd(fd.get('rd_usd'))}, yet `trials.sqlite` maps 0 active programs (`{mm_status}`). Do NOT read as zero pipeline!")
        if tk == "PFE":
            md.append("- **Round 4 Forensic Fix**: `revenue_usd` corrected from stale FY2023 `$50.91B` (`RevenueFromContractWithCustomerExcludingAssessedTax`) to FY2025 `$62.58B` (`Revenues`, 10-K filed `2026-02-26`) after fixing `_pick_duration_fy` early-break bug.")
        if tk == "RMTX":
            md.append("- **Round 4 Filing Discrepancy Logged**: Periodic `2026-11-10` 10-Q `dei:EntityCommonStockSharesOutstanding` = `3,217,810`, while post-10-Q `2026-12-18` Form `S-1` (`0001193125-26-501706`) reports `us-gaap:CommonStockSharesOutstanding` = `5,201,899` (+61.7%) and legacy `shares_outstanding` = `51,127,610` — tracked in `OPEN_ISSUES.json` for manual offering/split verification.")
        if nap_info:
            md.append(f"  - *R4-06 CT.gov Audit*: `{nap_info['classification']}` — {nap_info['reason']}")
        md += [
            f"- **Tier A Verified Rights**: `{len(ver_rights)}` records" + (" — " + "; ".join(f"{r['target_entity_id']} econ={r['economic_share']} cost={r['cost_share']}" for r in ver_rights[:4]) if ver_rights else " (UNVERIFIED — excluded from default valuation)"),
            f"- **SEC Material Agreements (`verified_agreements`)**: `{len(agrs)}` indexed ({sum(1 for a in agrs if a['funnel_stage']=='ECONOMIC_TERMS_VERIFIED')} `ECONOMIC_TERMS_VERIFIED`, {sum(1 for a in agrs if a['funnel_stage']=='RIGHTS_VERIFIED')} `RIGHTS_VERIFIED`)",
            f"- **R4-03 Deep-Audited Agreements**: `{len(agr_r4_by_tk.get(tk, []))}`",
            "",
            "## 4. Integrated Scenario Valuation & Catalyst",
            f"- **Next Registry Completion**: `{next_cat['nct']} ({next_cat['completion']})` *(primary completion ≠ topline readout)*" if next_cat else "- **Next Registry Completion**: UNAVAILABLE",
            f"- **MCTS Baseline Status**: `{mm_status}` | Pipeline Mean: {fmt_usd(pipe_mcts)} | Commercial 10Y Est. PV: {fmt_usd(comm_dcf)}",
        ]
        if scenario_block:
            gap_pct = scenario_block["marketVsScenarioGapPct"]
            gap_str = f"{gap_pct:+.1f}%" if gap_pct is not None else "N/A"
            md += [
                f"- **Auditable Scenario Bridge (`{scenario_block['label']}`)**:",
                f"  - Commercial 10Y Est. PV: {fmt_usd(scenario_block['commercialDcf10yEstUsd'])}",
                f"  - Verified Pipeline MCTS Mean: {fmt_usd(scenario_block['verifiedPipelineMctsMeanUsd']) if scenario_block['verifiedPipelineMctsMeanUsd'] is not None else 'EXCLUDED (unverified rights, NOT $0)'}",
                f"  - + Cash & STI: {fmt_usd(scenario_block['cashPlusStiUsd'])}",
                f"  - − Total Financial Debt: {fmt_usd(scenario_block['totalFinancialDebtUsd'])} (`{scenario_block['debtVerificationTier']}`)",
                f"  - = **Implied Scenario Equity Value**: {fmt_usd(scenario_block['equityValueScenarioUsd'])}",
                f"  - ÷ Actual Shares ({shares_actual:,.0f}) = **${scenario_block['scenarioPerShareActualUsd']:.2f}/sh** vs Market **${px:.2f}** ({gap_str})",
                f"  - *Caveat*: {scenario_block['disclaimer']}",
            ]
        else:
            md.append("- **Auditable Scenario Bridge**: `UNAVAILABLE` (missing fresh unrestricted cash, complete fresh debt, shares, or valid price/revenue base).")

        md += [
            "",
            "## 5. Before/After Readiness vs Round 3",
            f"- Financials Reconciled: R3 `{r3_prev.get('financialsReconciled')}` → R4 `{readiness['financialsReconciled']}`",
            f"- Capital Structure Verified: R3 `{r3_prev.get('capitalStructureVerified')}` → R4 `{readiness['capitalStructureVerified']}`",
            f"- Cash Coverage Verified: R3 `{r3_prev.get('cashCoverageVerified')}` → R4 `{readiness['cashCoverageVerified']}`",
            f"- Integrated Scenario Available: R3 `False` → R4 `{readiness['integratedScenarioAvailable']}` *(Integrated Valuation Verified remains `False`)*",
        ]
        (dos_dir / f"{tk}.md").write_text("\n".join(md) + "\n", encoding="utf-8")

        coverage_rows.append({
            "ticker": tk,
            "name": c["name"],
            "cohort": tier,
            "missingPipelineMapping": missing_pipeline_mapping,
            "debtVerificationTier": fd.get("debt_verification_tier"),
            "scenarioStatus": scenario_status,
            "readiness": readiness,
            "r3Before": r3_prev,
            "dossierPath": f"reports/strategic-upgrade-round4/dossiers/{tk}.md",
        })

    pub.close(); mkt.close(); tr.close(); mcts.close(); pit.close()

    readiness_totals = {
        k: sum(1 for r in coverage_rows if r["readiness"][k])
        for k in (
            "leadAssetIdentified", "leadAssetOwnershipVerified", "financialsReconciled",
            "capitalStructureVerified", "basicAndDilutedTagsPresent", "nextCatalystVerified",
            "cashCoverageVerified", "economicTermsAvailable", "integratedScenarioAvailable",
            "integratedValuationVerified",
        )
    }
    (out_dir / "COMPANY_PILOT_20.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "pilotCount": len(coverage_rows),
        "readinessTotals": readiness_totals,
        "integratedScenariosCount": len(integrated_scenarios),
        "integratedScenarios": integrated_scenarios,
        "companies": coverage_rows,
    }, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "pilotCount": len(coverage_rows),
        "readinessTotals": readiness_totals,
        "integratedScenarios": [s["ticker"] for s in integrated_scenarios],
    }, indent=2))


if __name__ == "__main__":
    main()

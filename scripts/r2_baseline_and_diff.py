"""Independent Round 2 baseline reproduction & Before/After comparison generator.

Computes exact numerator, denominator, eligibility SQL, and unchanged DQ score weights
directly from read-only SQLite databases without modifying scoring formulas.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def compute_snapshot(db_dir: Path) -> dict:
    con = sqlite3.connect(f"file:{db_dir / 'public.sqlite'}?mode=ro", uri=True)
    con.execute(f"ATTACH 'file:{db_dir / 'market.sqlite'}?mode=ro' AS mkt")
    con.execute(f"ATTACH 'file:{db_dir / 'trials.sqlite'}?mode=ro' AS tr")
    con.execute(f"ATTACH 'file:{db_dir / 'mcts.sqlite'}?mode=ro' AS mcts")
    has_pit = (db_dir / "pit.sqlite").exists()
    if has_pit:
        con.execute(f"ATTACH 'file:{db_dir / 'pit.sqlite'}?mode=ro' AS pit")

    def scalar(sql: str):
        return con.execute(sql).fetchone()[0]

    total_companies = scalar("SELECT count(*) FROM companies")
    fin_rows = scalar("SELECT count(*) FROM company_financials")
    distinct_drugs = scalar("SELECT count(distinct upper(trim(name))) FROM products")
    distinct_ing = scalar("SELECT count(distinct upper(trim(ingredient))) FROM products WHERE ingredient IS NOT NULL AND trim(ingredient)!=''")
    trials_total = scalar("SELECT count(*) FROM tr.trials")
    trials_active = scalar(
        "SELECT count(*) FROM tr.trials WHERE upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')"
    )
    mkt_max = scalar("SELECT max(date) FROM mkt.daily")
    mkt_current = scalar(f"SELECT count(*) FROM mkt.daily JOIN companies USING(ticker) WHERE date='{mkt_max}'")

    cash_nonnull = scalar("SELECT count(*) FROM company_financials WHERE cash_usd IS NOT NULL")
    cash_fresh_unr = scalar(
        "SELECT count(*) FROM company_financials WHERE cash_usd IS NOT NULL AND coalesce(cash_basis_uncertain,0)=0 AND cash_date >= '2026-06-25'"
    )
    ocf_q_ver = scalar(
        "SELECT count(*) FROM company_financials WHERE ocf_q_usd IS NOT NULL AND coalesce(ocf_is_stale,0)=0 AND ocf_method NOT IN ('annual_div4','annual_div4_proxy','stale_standalone_ocf')"
    )
    ocf_4q = scalar("SELECT count(*) FROM company_financials WHERE ocf_4q_count=4 AND coalesce(ocf_is_stale,0)=0")
    debt_comp_fresh = scalar("SELECT count(*) FROM company_financials WHERE debt_completeness='complete' AND coalesce(debt_is_stale,0)=0")
    debt_ver_zero = scalar("SELECT count(*) FROM company_financials WHERE debt_completeness='complete' AND total_debt_usd=0 AND coalesce(debt_is_stale,0)=0")
    shares_nonnull = scalar("SELECT count(*) FROM company_financials WHERE shares_outstanding IS NOT NULL AND shares_outstanding > 0")
    shares_diluted = scalar("SELECT count(*) FROM company_financials WHERE shares_outstanding IS NOT NULL AND shares_outstanding > 0 AND shares_kind != 'CommonOutstanding'")

    cols_fin = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}
    diluted_col_nonnull = (
        scalar("SELECT count(*) FROM company_financials WHERE diluted_weighted_shares IS NOT NULL AND diluted_weighted_shares > 0")
        if "diluted_weighted_shares" in cols_fin
        else shares_diluted
    )
    actual_shares_nonnull = (
        scalar("SELECT count(*) FROM company_financials WHERE actual_shares_outstanding IS NOT NULL AND actual_shares_outstanding > 0")
        if "actual_shares_outstanding" in cols_fin
        else scalar("SELECT count(*) FROM company_financials WHERE shares_kind='CommonOutstanding' AND shares_outstanding > 0")
    )

    runway_computable = scalar(
        """
        SELECT count(*) FROM company_financials
        WHERE cash_usd IS NOT NULL AND coalesce(cash_basis_uncertain,0)=0 AND cash_date >= '2026-06-25'
          AND ocf_q_usd IS NOT NULL AND coalesce(ocf_is_stale,0)=0
          AND ocf_method NOT IN ('annual_div4','annual_div4_proxy','stale_standalone_ocf')
        """
    )
    strict_bridge = scalar(
        """
        SELECT count(*) FROM company_financials f
        JOIN mcts.company_mcts m ON upper(m.ticker)=f.ticker AND m.scenario='baseline'
        WHERE f.cash_usd IS NOT NULL AND coalesce(f.cash_basis_uncertain,0)=0 AND f.cash_date >= '2026-06-25'
          AND f.debt_completeness='complete' AND coalesce(f.debt_is_stale,0)=0
          AND f.shares_outstanding IS NOT NULL AND f.shares_outstanding > 0
          AND f.shares_kind != 'CommonOutstanding'
          AND m.model_status IN ('completed', 'no_active_programs')
        """
    )
    mcts_completed = scalar("SELECT count(*) FROM mcts.company_mcts WHERE scenario='baseline' AND model_status='completed'")
    mcts_paused_rights = scalar("SELECT count(*) FROM mcts.company_mcts WHERE scenario='baseline' AND model_status='unverified_pipeline_rights'")

    tiers = Counter()
    for (raw,) in con.execute("SELECT ownership_audit_json FROM tr.trials"):
        if not raw:
            tiers["missing_audit"] += 1
            continue
        tiers[json.loads(raw).get("trialRightsTier") or "unknown"] += 1
    verified_trials = tiers.get("verified_economic_rights", 0)

    quarantine_open = 0
    quarantine_by_sev = {}
    verified_rights_rels = 0
    pit_facts = 0
    rights_evidence = 0
    cap_instruments = 0
    outcomes_cnt = 0
    if has_pit:
        quarantine_open = scalar("SELECT count(*) FROM pit.data_quality_quarantine WHERE status='open'")
        quarantine_by_sev = dict(con.execute("SELECT severity, count(*) FROM pit.data_quality_quarantine WHERE status='open' GROUP BY 1").fetchall())
        verified_rights_rels = scalar("SELECT count(*) FROM pit.entity_relationships WHERE relationship_type='verified_economic_rights'")
        pit_facts = scalar("SELECT count(*) FROM pit.pit_facts")
        pit_tables = {r[0] for r in con.execute("SELECT name FROM pit.sqlite_master WHERE type='table'")}
        if "economic_rights_evidence" in pit_tables:
            rights_evidence = scalar("SELECT count(*) FROM pit.economic_rights_evidence")
        if "capital_structure_instruments" in pit_tables:
            cap_instruments = scalar("SELECT count(*) FROM pit.capital_structure_instruments")
        if "historical_clinical_outcomes" in pit_tables:
            outcomes_cnt = scalar("SELECT count(*) FROM pit.historical_clinical_outcomes")

    # EXACT unchanged Round 1 DQ score weights
    weights = {
        "daily_market_coverage": (0.15, mkt_current, total_companies),
        "cash_fresh_unrestricted": (0.20, cash_fresh_unr, total_companies),
        "verified_quarterly_ocf": (0.20, ocf_q_ver, total_companies),
        "complete_fresh_debt": (0.15, debt_comp_fresh, total_companies),
        "diluted_shares_coverage": (0.10, shares_diluted, total_companies),
        "verified_economic_rights_trials": (0.20, verified_trials, max(1, trials_active)),
    }
    dq_score = round(100.0 * sum(w * (num / den) for w, num, den in weights.values()), 2)

    con.close()
    return {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "universe": {
            "total_companies": total_companies,
            "financial_rows": fin_rows,
            "distinct_drug_names": distinct_drugs,
            "distinct_ingredients": distinct_ing,
            "trials_total": trials_total,
            "trials_active": trials_active,
            "market_latest_date": mkt_max,
        },
        "metrics": {
            "daily_market_coverage": {"num": mkt_current, "den": total_companies, "eligibility": "daily bar on max(date)"},
            "cash_nonnull": {"num": cash_nonnull, "den": total_companies, "eligibility": "cash_usd IS NOT NULL"},
            "cash_fresh_unrestricted": {"num": cash_fresh_unr, "den": total_companies, "eligibility": "cash_usd nonnull, not uncertain, cash_date >= 2026-06-25"},
            "ocf_q_verified": {"num": ocf_q_ver, "den": total_companies, "eligibility": "standalone fresh Q OCF (excludes annual_div4_proxy & stale)"},
            "ocf_4q_complete": {"num": ocf_4q, "den": total_companies, "eligibility": "4 consecutive fresh standalone quarters"},
            "debt_complete_fresh": {"num": debt_comp_fresh, "den": total_companies, "eligibility": "debt_completeness='complete' AND debt_is_stale=0 (incl. verified zero)"},
            "debt_verified_zero_fresh": {"num": debt_ver_zero, "den": total_companies, "eligibility": "accounting-verified zero debt, fresh"},
            "shares_nonnull": {"num": shares_nonnull, "den": total_companies, "eligibility": "shares_outstanding > 0"},
            "actual_shares_nonnull": {"num": actual_shares_nonnull, "den": total_companies, "eligibility": "actual common shares outstanding > 0"},
            "diluted_shares_strict_field": {"num": shares_diluted, "den": total_companies, "eligibility": "shares_kind != 'CommonOutstanding'"},
            "diluted_eps_shares_available": {"num": diluted_col_nonnull, "den": total_companies, "eligibility": "diluted_weighted_shares > 0"},
            "runway_computable": {"num": runway_computable, "den": total_companies, "eligibility": "fresh unrestricted cash AND verified Q OCF"},
            "strict_equity_bridge": {"num": strict_bridge, "den": total_companies, "eligibility": "fresh cash + complete fresh debt + non-basic diluted shares + MCTS completed/no_active"},
            "mcts_completed": {"num": mcts_completed, "den": total_companies, "eligibility": "baseline MCTS model_status='completed'"},
            "mcts_paused_unverified_rights": {"num": mcts_paused_rights, "den": total_companies, "eligibility": "baseline MCTS model_status='unverified_pipeline_rights'"},
            "verified_economic_rights_trials": {"num": verified_trials, "den": trials_active, "eligibility": "trialRightsTier='verified_economic_rights'"},
            "verified_economic_rights_rels": {"num": verified_rights_rels, "den": None, "eligibility": "pit.entity_relationships verified_economic_rights"},
            "economic_rights_evidence_rows": {"num": rights_evidence, "den": None, "eligibility": "pit.economic_rights_evidence rows"},
            "capital_structure_instruments": {"num": cap_instruments, "den": None, "eligibility": "pit.capital_structure_instruments rows"},
            "historical_clinical_outcomes": {"num": outcomes_cnt, "den": None, "eligibility": "pit.historical_clinical_outcomes rows"},
            "pit_facts_total": {"num": pit_facts, "den": None, "eligibility": "pit.pit_facts append-only rows"},
            "quarantine_open_total": {"num": quarantine_open, "den": None, "eligibility": "pit.data_quality_quarantine status='open'"},
            "quarantine_p0": {"num": quarantine_by_sev.get("P0", 0), "den": None, "eligibility": "open P0 quarantine"},
            "quarantine_p1": {"num": quarantine_by_sev.get("P1", 0), "den": None, "eligibility": "open P1 quarantine"},
            "quarantine_p2": {"num": quarantine_by_sev.get("P2", 0), "den": None, "eligibility": "open P2 quarantine"},
        },
        "dataQualityScoreOutOf100": dq_score,
        "dataQualityWeights": {k: w for k, (w, _, _) in weights.items()},
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["baseline", "compare"], required=True)
    ap.add_argument("--db-dir", default=str(ROOT / "database"))
    ap.add_argument("--baseline", default="")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    snap = compute_snapshot(Path(args.db_dir))

    if args.mode == "baseline":
        out_path.write_text(json.dumps(snap, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"saved": str(out_path), "dqScore": snap["dataQualityScoreOutOf100"]}, indent=2))
        return

    base = json.loads(Path(args.baseline).read_text(encoding="utf-8"))
    rows = []
    for key, cur in snap["metrics"].items():
        b = base["metrics"].get(key, {"num": 0, "den": cur["den"], "eligibility": cur["eligibility"]})
        den = cur["den"]
        b_pct = round(100.0 * b["num"] / den, 2) if den else None
        c_pct = round(100.0 * cur["num"] / den, 2) if den else None
        rows.append({
            "metric": key,
            "round1": b["num"],
            "round2": cur["num"],
            "absoluteImprovement": cur["num"] - b["num"],
            "denominator": den,
            "round1Pct": b_pct,
            "round2Pct": c_pct,
            "percentagePointImprovement": round(c_pct - b_pct, 2) if (b_pct is not None and c_pct is not None) else None,
            "remainingGap": (den - cur["num"]) if den else None,
            "eligibility": cur["eligibility"],
        })
    result = {
        "generatedAt": snap["generatedAt"],
        "round1DqScore": base["dataQualityScoreOutOf100"],
        "round2DqScore": snap["dataQualityScoreOutOf100"],
        "dqScoreDelta": round(snap["dataQualityScoreOutOf100"] - base["dataQualityScoreOutOf100"], 2),
        "comparison": rows,
        "round2Snapshot": snap,
    }
    out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"saved": str(out_path), "r1Dq": base["dataQualityScoreOutOf100"], "r2Dq": snap["dataQualityScoreOutOf100"]}, indent=2))


if __name__ == "__main__":
    main()

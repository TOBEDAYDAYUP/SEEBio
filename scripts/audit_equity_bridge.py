"""Diagnose Equity Value Bridge eligibility for ALL 670 companies (R2-09).

Categorizes each issuer strictly into:
- VERIFIED_BRIDGE
- DISCLOSED_INPUT_SCENARIO
- PARTIAL_BRIDGE
- BLOCKED
without lowering any Round 4.1-4.3 integrity thresholds.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "reports" / "strategic-upgrade-round2" / "EQUITY_BRIDGE_DIAGNOSTICS.json"


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    con.execute(f"ATTACH 'file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro' AS mcts")

    cols = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}
    has_dil = "diluted_weighted_shares" in cols

    rows = con.execute(
        f"""SELECT c.ticker, c.name,
                   f.cash_usd, f.cash_date, f.cash_basis_uncertain,
                   f.total_debt_usd, f.debt_completeness, f.debt_is_stale,
                   f.shares_outstanding, f.shares_kind,
                   {'f.diluted_weighted_shares' if has_dil else 'NULL AS diluted_weighted_shares'},
                   f.ocf_q_usd, f.ocf_is_stale, f.ocf_method,
                   f.scale_anomaly_flag,
                   m.model_status
            FROM companies c
            LEFT JOIN company_financials f ON f.ticker=c.ticker
            LEFT JOIN mcts.company_mcts m ON upper(m.ticker)=c.ticker AND m.scenario='baseline'
            ORDER BY c.ticker"""
    ).fetchall()

    tier_counts = Counter()
    blocker_counts = Counter()
    items = []
    for r in rows:
        blockers = []
        if r["cash_usd"] is None:
            blockers.append("Missing Cash")
        elif r["cash_date"] and str(r["cash_date"]) < "2026-06-25":
            blockers.append("Stale Data (Cash >180d)")
        if r["cash_basis_uncertain"] == 1:
            blockers.append("Uncertain Cash Basis")
        if r["debt_completeness"] != "complete":
            blockers.append(f"Missing/Partial Debt ({r['debt_completeness'] or 'unavailable'})")
        elif r["debt_is_stale"] == 1:
            blockers.append("Stale Data (Debt >180d)")
        if not r["shares_outstanding"] or r["shares_outstanding"] <= 0:
            blockers.append("Missing Shares")
        elif r["shares_kind"] == "CommonOutstanding":
            blockers.append("Basic Shares Only (Proxy Opt-in Required)")
        if r["model_status"] == "unverified_pipeline_rights":
            blockers.append("Missing Ownership (Unverified Pipeline Rights)")
        elif r["model_status"] not in ("completed", "no_active_programs"):
            blockers.append(f"Model Status: {r['model_status'] or 'missing'}")
        if r["scale_anomaly_flag"] == 1:
            blockers.append("XBRL Scale Anomaly Quarantined")

        for b in blockers:
            blocker_counts[b] += 1

        # Strict tier classification
        has_cash_fresh = r["cash_usd"] is not None and not r["cash_basis_uncertain"] and str(r["cash_date"] or "") >= "2026-06-25"
        has_debt_fresh = r["debt_completeness"] == "complete" and r["debt_is_stale"] == 0
        has_shares = bool(r["shares_outstanding"] and r["shares_outstanding"] > 0)
        has_diluted_strict = has_shares and r["shares_kind"] != "CommonOutstanding"
        has_model_ok = r["model_status"] in ("completed", "no_active_programs")

        if has_cash_fresh and has_debt_fresh and has_diluted_strict and has_model_ok:
            tier = "VERIFIED_BRIDGE"
        elif has_cash_fresh and has_debt_fresh and has_shares and has_model_ok:
            tier = "DISCLOSED_INPUT_SCENARIO"
        elif has_cash_fresh and has_shares:
            tier = "PARTIAL_BRIDGE"
        else:
            tier = "BLOCKED"

        tier_counts[tier] += 1
        items.append({"ticker": r["ticker"], "tier": tier, "blockers": blockers})

    con.close()
    report = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "totalCompanies": len(items),
        "tierCounts": dict(tier_counts),
        "blockerCounts": dict(blocker_counts.most_common()),
        "companies": items,
    }
    OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"tierCounts": dict(tier_counts), "topBlockers": blocker_counts.most_common(8)}, indent=2))


if __name__ == "__main__":
    main()

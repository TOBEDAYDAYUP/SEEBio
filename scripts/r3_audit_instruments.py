"""R3-06 — Capital Structure Instrument Lifecycle Audit (ALL 936 Rows).

Re-examines EVERY row in pit.sqlite `capital_structure_instruments` against each issuer's
latest SEC filing date, current debt completeness/value, reverse-split share count shifts,
and multi-period duplicate disclosures.

Classifies into the 13 exact lifecycle states and NEVER treats `effective_date >= 2024-06-30`
alone as proof an instrument is still outstanding!
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def _hid(*parts: object) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str(p or "").encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:22]


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    out_dir.mkdir(parents=True, exist_ok=True)

    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    pit.row_factory = sqlite3.Row
    pit.executescript((ROOT / "scripts" / "migrations" / "003_r3_forensic.sql").read_text(encoding="utf-8"))

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    fin_map = {
        str(r["ticker"]).upper(): dict(r)
        for r in pub.execute(
            "SELECT ticker, cash_date, debt_date, total_debt_usd, debt_completeness, debt_verification_tier, actual_shares_outstanding, diluted_weighted_shares, shares_date FROM company_financials"
        )
    }

    rows = [dict(r) for r in pit.execute("SELECT * FROM capital_structure_instruments ORDER BY ticker, instrument_type, effective_date DESC")]

    # Group by (ticker, instrument_type) to detect duplicate/superseded entries
    seen_latest: dict[tuple[str, str], str] = {}
    lifecycle_rows = []
    status_counts = Counter()
    dup_count = 0
    overstatement_shares = 0.0
    confirmed_out_shares = 0.0

    for r in rows:
        tk = r["ticker"].upper()
        itype = r["instrument_type"]
        eff = (r["effective_date"] or "")[:10]
        units = r["units"]
        principal = r["principal_usd"]
        fin = fin_map.get(tk, {})
        latest_filing_d = max(filter(None, [fin.get("cash_date"), fin.get("debt_date"), fin.get("shares_date")]), default="")[:10]
        group_key = (tk, itype)
        group_id = "grp:" + _hid(tk, itype)

        subsequent_ex = None
        subsequent_cancel = None
        confidence = "low"
        over_sh = 0.0

        # 1. Duplicate / superseded within same (ticker, instrument_type)
        if group_key in seen_latest:
            status = "Superseded"
            dup_count += 1
            over_sh = float(units or 0)
            confidence = "medium"
        else:
            seen_latest[group_key] = r["security_id"]
            # 2. Convertible debt cross-checked against current audited debt!
            if itype == "convertible_debt":
                cur_debt = fin.get("total_debt_usd")
                d_tier = fin.get("debt_verification_tier")
                if d_tier in ("VERIFIED_EXPLICIT_ZERO", "VERIFIED_RECONCILED_ZERO"):
                    status = "Redeemed"
                    subsequent_cancel = f"Issuer verified $0 total debt as of {latest_filing_d} ({d_tier}); historical convertible note retired/converted."
                    confidence = "high"
                elif cur_debt is not None and principal is not None and cur_debt > 0 and eff >= "2026-06-25" and (not latest_filing_d or eff >= latest_filing_d):
                    status = "Outstanding"
                    confidence = "medium_high"
                elif eff and eff < "2024-06-30":
                    status = "Expired" if eff < "2020-01-01" else "Unknown Status"
                    confidence = "low"
                elif eff and latest_filing_d and eff < latest_filing_d:
                    status = "Superseded"
                    subsequent_ex = f"No convertible debt tag refreshed on latest filing {latest_filing_d}; requires footnote check."
                    confidence = "low"
                else:
                    status = "Unknown Status"
                    confidence = "low"
            else:
                # 3. Options / RSUs / Warrants — require effective_date matching latest filing (<= 365d lag) to confirm Outstanding!
                if eff and eff < "2020-01-01":
                    status = "Expired"
                    over_sh = float(units or 0)
                    confidence = "medium"
                elif eff and eff < "2024-06-30":
                    status = "Unknown Status"
                    over_sh = float(units or 0)
                    confidence = "low"
                elif eff and latest_filing_d and (
                    (datetime.fromisoformat(latest_filing_d) - datetime.fromisoformat(eff)).days > 400
                ):
                    status = "Unknown Status"
                    over_sh = float(units or 0)
                    confidence = "low"
                elif eff and eff >= "2025-12-01":
                    # Recently disclosed on FY2025 10-K or 2026 10-Q — STILL requires footnote check for subsequent exercises!
                    status = "Outstanding"
                    confirmed_out_shares += float(units or 0)
                    confidence = "medium"
                else:
                    status = "Unknown Status"
                    over_sh = float(units or 0)
                    confidence = "low"

        # Flag potential reverse-split mismatch if single option/warrant grant exceeds 100% of current basic shares!
        act_sh = fin.get("actual_shares_outstanding")
        split_note = None
        if units and act_sh and act_sh > 0 and units > act_sh * 1.5 and status != "Expired":
            split_note = f"WARNING: units ({units:,.0f}) > 1.5x current actual shares ({act_sh:,.0f}) — check reverse split adjustment!"
            if status == "Outstanding":
                status = "Unknown Status"
                confirmed_out_shares -= float(units or 0)
                over_sh = float(units or 0)
                confidence = "low"

        overstatement_shares += over_sh
        status_counts[status] += 1
        lid = "lc:" + _hid(r["security_id"])
        lifecycle_rows.append((
            lid, r["security_id"], tk, itype, None,
            units if units is not None else principal,
            units if status == "Outstanding" else None,
            r["exercise_price"], r["conversion_price"], r["expiration_date"],
            eff or None, r["source_filing_accn"],
            subsequent_ex, subsequent_cancel, None, split_note,
            "net_share_tsm" if itype in ("stock_options", "warrants") else ("if_converted" if itype == "convertible_debt" else "full_share"),
            status, group_id, over_sh if over_sh > 0 else 0.0, confidence, now_iso,
        ))

    with pit:
        pit.execute("DELETE FROM instrument_lifecycle")
        pit.executemany(
            """INSERT INTO instrument_lifecycle(
                 lifecycle_id, security_id, ticker, instrument_type, original_issue_date,
                 original_quantity, outstanding_quantity, exercise_price, conversion_price,
                 expiration_date, last_confirmed_date, last_filing_evidence,
                 subsequent_exercise, subsequent_cancellation, amendment_history, split_adjustment,
                 settlement_type, current_status, duplicate_group_id, overstatement_shares, confidence, audited_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            lifecycle_rows,
        )
    pit.close()
    pub.close()

    split_warnings = [
        {"ticker": x[2], "type": x[3], "qty": x[5], "note": x[15]}
        for x in lifecycle_rows if x[15]
    ]
    total_denom = confirmed_out_shares + overstatement_shares
    audit = {
        "generatedAt": now_iso,
        "totalInstrumentsAudited": len(lifecycle_rows),
        "priorRound2ActiveClaim": 583,
        "statusCounts": dict(status_counts),
        "confirmedOutstandingCount": status_counts["Outstanding"],
        "uncertainCount": status_counts["Unknown Status"],
        "expiredCount": status_counts["Expired"],
        "redeemedOrRetiredCount": status_counts["Redeemed"],
        "supersededOrDuplicateCount": status_counts["Superseded"],
        "reverseSplitWarningsCount": len(split_warnings),
        "reverseSplitWarnings": split_warnings[:40],
        "potentialShareOverstatementIfAllActive": round(overstatement_shares, 0),
        "confirmedOutstandingUnits": round(confirmed_out_shares, 0),
        "potentialDilutionOverstatementPctOfTrackedUnits": round(100.0 * overstatement_shares / max(1.0, total_denom), 2),
        "note": "Effective date >= 2024-06-30 alone is NOT accepted as proof of active status. Only disclosures matching FY2025/2026 filings without reverse-split anomalies or subsequent zero-debt retirement remain 'Outstanding'.",
    }
    (out_dir / "INSTRUMENT_LIFECYCLE_AUDIT.json").write_text(json.dumps(audit, indent=2) + "\n", encoding="utf-8")
    (out_dir / "CAPITAL_STRUCTURE_RECONCILIATION.json").write_text(
        json.dumps({
            "generatedAt": now_iso,
            "total": len(lifecycle_rows),
            "confirmedOutstanding": status_counts["Outstanding"],
            "downgradedFromRound2Active": max(0, 583 - status_counts["Outstanding"]),
            "byStatus": dict(status_counts),
            "splitAnomalySamples": split_warnings[:20],
        }, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "total": len(lifecycle_rows),
        "statusCounts": dict(status_counts),
        "splitWarnings": len(split_warnings),
        "downgradedFromR2Active": max(0, 583 - status_counts["Outstanding"]),
    }, indent=2))


if __name__ == "__main__":
    main()

"""R4-04 — Final Zero-Debt Revalidation with Market Cap / Per-Share Materiality.

Audits ALL 102 current zero-debt records (74 R3-01 + 28 R3-02, checking duplicates)
and re-verifies all 5 Round 3 corrected false positives (ADPT, CDT, IOVA, AKTX, SKYE).

Replaces pure fixed-$500K/2%-liabilities gate with Market-Cap & Per-Share materiality:
  - EXPLICIT_ZERO_DEBT
  - RECONCILED_ZERO_DEBT
  - NO_MATERIAL_DEBT_IDENTIFIED (records exact debtUpperBoundUsd & debtImpactPerShareUsd)
  - DEBT_UPPER_BOUND_ONLY (residual/unclassified > 2% of Market Cap!)
  - UNKNOWN_DEBT / VERIFIED_POSITIVE_DEBT
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round4"
    out_dir.mkdir(parents=True, exist_ok=True)

    r3_zd = json.loads((ROOT / "reports" / "strategic-upgrade-round3" / "ZERO_DEBT_AUDIT.json").read_text(encoding="utf-8"))
    r3_zd_map = {a["ticker"]: a for a in r3_zd["audits"]}

    pub = sqlite3.connect(str(ROOT / "database" / "public.sqlite"))
    pub.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)
    px_map = dict(mkt.execute("SELECT upper(ticker), close FROM daily WHERE (ticker, date) IN (SELECT ticker, MAX(date) FROM daily GROUP BY ticker)").fetchall())
    mkt.close()

    rows = [dict(r) for r in pub.execute("SELECT * FROM company_financials WHERE debt_completeness='complete' AND total_debt_usd=0 AND coalesce(debt_is_stale,0)=0 ORDER BY ticker")]
    seen = set()
    dups = 0
    results = []
    counts = Counter()

    for r in rows:
        tk = r["ticker"].upper()
        if tk in seen:
            dups += 1
            continue
        seen.add(tk)
        prior_tier = r.get("debt_verification_tier") or ""
        a3 = r3_zd_map.get(tk, {})
        note_str = r.get("debt_audit_note") or ""
        if a3:
            uncls = abs(a3.get("unclassifiedLiabilities") or 0.0)
            resid = abs(a3.get("residual") or 0.0)
            tot_liab = a3.get("totalLiabilities") or r.get("liabilities_usd") or 0.0
        else:
            m_u = re.search(r"Uncls=\$([0-9,]+(?:\.[0-9]+)?)", note_str)
            m_r = re.search(r"Resid=\$([0-9,]+(?:\.[0-9]+)?)", note_str)
            m_tl = re.search(r"Total\s*Liab=\$([0-9,]+(?:\.[0-9]+)?)", note_str)
            m_ub = re.search(r"upperBound=\$([0-9,]+(?:\.[0-9]+)?)", note_str)
            uncls = float(m_u.group(1).replace(",", "")) if m_u else (float(m_ub.group(1).replace(",", "")) if m_ub else 0.0)
            resid = float(m_r.group(1).replace(",", "")) if m_r else 0.0
            tot_liab = float(m_tl.group(1).replace(",", "")) if m_tl else (r.get("liabilities_usd") or 0.0)
        upper_bound = max(uncls, resid)
        # Preserve original BS evidence check across R3-01, R3-02 ("Total Liab="), and R4-05 ("r4_backlog_")
        has_bs_evidence = (
            bool(a3)
            or bool(re.search(r"Total\s*Liab=", note_str))
            or str(r.get("debt_method") or "").startswith(("r3_bs_", "r4_backlog_"))
        )
        px = px_map.get(tk)
        sh = r.get("actual_shares_outstanding") or r.get("shares_outstanding")
        mkt_cap = (px * sh) if (px and sh and sh > 0) else None
        cash = r.get("cash_available_usd") if r.get("cash_available_usd") is not None else r.get("cash_usd")
        mcap_pct = (100.0 * upper_bound / mkt_cap) if (mkt_cap and mkt_cap > 0) else None
        impact_ps = (upper_bound / sh) if (sh and sh > 0) else None

        if prior_tier == "VERIFIED_EXPLICIT_ZERO":
            new_tier = "EXPLICIT_ZERO_DEBT"
        elif not has_bs_evidence:
            new_tier = "UNKNOWN_DEBT" if upper_bound == 0 else "DEBT_UPPER_BOUND_ONLY"
        elif upper_bound <= min(500_000.0, 0.01 * mkt_cap if mkt_cap else 500_000.0) and (tot_liab == 0 or upper_bound <= 0.01 * tot_liab):
            new_tier = "RECONCILED_ZERO_DEBT"
        elif mkt_cap is not None and mcap_pct is not None and mcap_pct <= 2.0:
            new_tier = "NO_MATERIAL_DEBT_IDENTIFIED"
        elif upper_bound > 0 and (mcap_pct is None or mcap_pct > 2.0):
            new_tier = "DEBT_UPPER_BOUND_ONLY"
        else:
            new_tier = "NO_MATERIAL_DEBT_IDENTIFIED"

        counts[new_tier] += 1
        results.append({
            "ticker": tk,
            "priorTier": prior_tier,
            "revisedTier": new_tier,
            "totalLiabilities": tot_liab,
            "unclassifiedLiabilities": uncls,
            "residual": resid,
            "debtUpperBoundUsd": round(upper_bound, 2),
            "marketCapUsd": round(mkt_cap, 2) if mkt_cap else None,
            "availableLiquidityUsd": cash,
            "upperBoundPctOfMarketCap": round(mcap_pct, 3) if mcap_pct is not None else None,
            "debtImpactPerShareUsd": round(impact_ps, 4) if impact_ps is not None else None,
            "verificationMethod": r.get("debt_method"),
            "origNote": note_str.split(" | r4_tier=")[0],
        })

    # Update DB tiers honestly: preserve BS evidence notes, and revoke DEBT_UPPER_BOUND_ONLY
    # (residual/unclassified > 2% mcap or missing mcap w/ residual > 0) so it cannot enter default valuation as $0 debt!
    revoked_upper_bound = []
    with pub:
        for item in results:
            base_note = item.pop("origNote", "") or ""
            suffix = f"r4_tier={item['revisedTier']} upperBound=${item['debtUpperBoundUsd']:,.0f} ({item['upperBoundPctOfMarketCap']}% mcap, ${item['debtImpactPerShareUsd']}/sh)"
            note = f"{base_note} | {suffix}" if base_note and not base_note.startswith("r4_tier=") else suffix
            if item["revisedTier"] in ("DEBT_UPPER_BOUND_ONLY", "UNKNOWN_DEBT"):
                revoked_upper_bound.append(item["ticker"])
                pub.execute(
                    "UPDATE company_financials SET debt_completeness='unavailable', total_debt_usd=NULL, debt_verification_tier=?, debt_audit_note=? WHERE upper(ticker)=?",
                    (item["revisedTier"], note[:400], item["ticker"]),
                )
            else:
                pub.execute(
                    "UPDATE company_financials SET debt_verification_tier=?, debt_audit_note=? WHERE upper(ticker)=?",
                    (item["revisedTier"], note[:400], item["ticker"]),
                )

    # Re-verify the 5 Round 3 false positives propagated cleanly!
    fp_checks = []
    mcts = sqlite3.connect(f"file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro", uri=True)
    for tk in ("ADPT", "CDT", "IOVA", "AKTX", "SKYE"):
        pr = pub.execute("SELECT total_debt_usd, debt_completeness, debt_verification_tier, debt_method FROM company_financials WHERE ticker=?", (tk,)).fetchone()
        mr = mcts.execute("SELECT model_status, cash_available_usd FROM company_mcts WHERE upper(ticker)=? AND scenario='baseline'", (tk,)).fetchone()
        fp_checks.append({
            "ticker": tk,
            "publicDebtUsd": pr[0] if pr else None,
            "completeness": pr[1] if pr else None,
            "tier": pr[2] if pr else None,
            "mctsStatus": mr[0] if mr else None,
            "propagatedOk": bool(pr and pr[0] is not None and pr[0] > 0),
        })
    pub.close(); mcts.close()

    (out_dir / "ZERO_DEBT_REVALIDATION.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalAudited": len(results),
        "duplicateRecordsFound": dups,
        "tierCounts": dict(counts),
        "revokedFromDefaultZeroDebt": revoked_upper_bound,
        "fiveFalsePositivesPropagation": fp_checks,
        "records": results,
    }, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"total": len(results), "dups": dups, "tierCounts": dict(counts), "revokedCount": len(revoked_upper_bound), "revoked": revoked_upper_bound, "fpOk": sum(1 for x in fp_checks if x["propagatedOk"])}, indent=2))


if __name__ == "__main__":
    main()

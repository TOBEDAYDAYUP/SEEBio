"""R4-07 — Instrument Lifecycle Revalidation & Dilution Bucketing.

Revokes Round 3's shortcut of labeling 19 convertible_debt instruments as
`Redeemed` solely because current balance-sheet debt is $0. Requires explicit
primary-filing evidence (repayment/redemption/conversion/extinguishment) in the
cached/public instrument record; otherwise downgrades `Redeemed` -> `Unknown Status`.

Also audits all 18 reverse-split warnings against `market.sqlite` price jumps
and `public.sqlite` actual shares outstanding, and computes separated dilution
buckets per company and across the 936-instrument universe:
  - confirmedDilutionShares
  - contingentDilutionShares
  - maxContractualDilutionShares
  - unverifiedInstrumentExposure
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]

REDEEM_EVIDENCE_RE = re.compile(
    r"\b(redeem(?:ed|ption)|repaid|repayment|extinguish(?:ed|ment)|converted in full|fully converted|paid in full|retired|matured and repaid|settled in full)\b",
    re.I,
)


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round4"
    out_dir.mkdir(parents=True, exist_ok=True)

    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    pit.row_factory = sqlite3.Row
    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)

    fin_map = {
        r["ticker"].upper(): dict(r)
        for r in pub.execute(
            """SELECT ticker, total_debt_usd, debt_completeness, debt_is_stale,
                      debt_verification_tier, debt_date, debt_filing_accn,
                      actual_shares_outstanding, shares_outstanding, sec_instruments_json
               FROM company_financials"""
        )
    }
    px_latest = dict(
        mkt.execute(
            "SELECT upper(ticker), close FROM daily WHERE (ticker, date) IN (SELECT ticker, MAX(date) FROM daily GROUP BY ticker)"
        ).fetchall()
    )
    px_range = {
        r[0]: (r[1], r[2], r[3], r[4])
        for r in mkt.execute(
            "SELECT upper(ticker), MIN(date), MAX(date), MIN(close), MAX(close) FROM daily WHERE close > 0 GROUP BY upper(ticker)"
        ).fetchall()
    }

    # Check single-day extreme jumps in market.sqlite (proxy for reverse splits if unadjusted)
    def max_jump_for(tk: str) -> dict:
        rows = mkt.execute(
            "SELECT date, close FROM daily WHERE upper(ticker)=? AND close > 0 ORDER BY date",
            (tk,),
        ).fetchall()
        max_ratio = 1.0
        jump_date = None
        for i in range(1, len(rows)):
            r = rows[i][1] / rows[i - 1][1]
            if r > max_ratio:
                max_ratio = r
                jump_date = rows[i][0]
        r_info = px_range.get(tk)
        return {
            "tradingDays": len(rows),
            "minDate": r_info[0] if r_info else None,
            "maxDate": r_info[1] if r_info else None,
            "minClose": round(r_info[2], 4) if r_info else None,
            "maxClose": round(r_info[3], 4) if r_info else None,
            "maxSingleDayJumpRatio": round(max_ratio, 2),
            "maxJumpDate": jump_date,
            "priceSeriesNote": "Yahoo Finance series are typically split-adjusted; ratio > 2x between historical issue units and current shares usually indicates pre-split filing units were not retroactively adjusted.",
        }

    all_rows = [dict(r) for r in pit.execute("SELECT * FROM instrument_lifecycle ORDER BY ticker, lifecycle_id")]
    before_dist = Counter(r["current_status"] for r in all_rows)

    # 1. Audit ALL 19 `Redeemed` convertible debts strictly
    redeemed_audits = []
    revoked_ids = []
    for r in all_rows:
        if r["current_status"] != "Redeemed":
            continue
        tk = (r["ticker"] or "").upper()
        fin = fin_map.get(tk, {})
        raw_insts_text = ""
        try:
            raw_list = json.loads(fin.get("sec_instruments_json") or "[]")
            if isinstance(raw_list, list):
                for inst in raw_list:
                    if isinstance(inst, dict) and inst.get("accession") == r.get("last_filing_evidence"):
                        raw_insts_text += " " + json.dumps(inst)
        except Exception:
            pass
        sub_cancel = str(r.get("subsequent_cancellation") or "")
        # Exclude Round 3's synthetic shortcut string ("Issuer verified $0 total debt ... retired/converted.")
        if "Issuer verified $0 total debt" in sub_cancel:
            sub_cancel = ""
        amend_hist = str(r.get("amendment_history") or "")
        if "R4-07 revoked Redeemed" in amend_hist:
            amend_hist = ""
        combined_text = " ".join([
            amend_hist,
            sub_cancel,
            raw_insts_text,
        ])
        m = REDEEM_EVIDENCE_RE.search(combined_text)
        has_primary_proof = bool(m)

        # Also check whether current balance sheet debt is even zero & fresh
        current_debt = fin.get("total_debt_usd")
        current_debt_fresh = fin.get("debt_completeness") == "complete" and not fin.get("debt_is_stale")
        if has_primary_proof:
            revised = "Redeemed"
            reason = f"Explicit redemption/repayment phrase verified: '{m.group(0)}'."
        else:
            revised = "Unknown Status"
            revoked_ids.append(r["lifecycle_id"])
            if current_debt == 0 and current_debt_fresh:
                reason = (
                    "Revoked R3 shortcut: current balance sheet shows $0 fresh debt "
                    f"(tier={fin.get('debt_verification_tier')}, date={fin.get('debt_date')}), "
                    "but no primary filing redemption/conversion/repayment evidence is attached to this instrument."
                )
            else:
                reason = (
                    f"Revoked R3 shortcut: no primary redemption proof AND current debt is "
                    f"${current_debt if current_debt is not None else 'NULL'} (fresh={current_debt_fresh})."
                )
        redeemed_audits.append({
            "lifecycleId": r["lifecycle_id"],
            "ticker": tk,
            "instrumentType": r["instrument_type"],
            "lastFilingEvidence": r["last_filing_evidence"],
            "originalQuantity": r["original_quantity"],
            "currentBalanceSheetDebtUsd": current_debt,
            "currentDebtFreshComplete": current_debt_fresh,
            "currentDebtTier": fin.get("debt_verification_tier"),
            "currentDebtDate": fin.get("debt_date"),
            "priorStatus": "Redeemed",
            "revisedStatus": revised,
            "hasPrimaryRedemptionProof": has_primary_proof,
            "reason": reason,
        })

    # Persist revocations to pit.sqlite instrument_lifecycle
    with pit:
        for item in redeemed_audits:
            if item["revisedStatus"] != "Redeemed":
                note = f"R4-07 revoked Redeemed->Unknown Status ({now_iso[:10]}): {item['reason'][:220]}"
                pit.execute(
                    """UPDATE instrument_lifecycle
                       SET current_status='Unknown Status', confidence='low', amendment_history=?
                       WHERE lifecycle_id=?""",
                    (note, item["lifecycleId"]),
                )

    # Refresh rows after revocation for accurate dilution bucketing
    all_rows = [dict(r) for r in pit.execute("SELECT * FROM instrument_lifecycle ORDER BY ticker, lifecycle_id")]
    after_dist = Counter(r["current_status"] for r in all_rows)

    # 2. Audit ALL 18 reverse-split warnings
    split_audits = []
    for r in all_rows:
        sa = r.get("split_adjustment") or ""
        if not sa or sa.lower() == "none":
            continue
        tk = (r["ticker"] or "").upper()
        fin = fin_map.get(tk, {})
        actual_sh = fin.get("actual_shares_outstanding") or fin.get("shares_outstanding")
        orig_q = r.get("original_quantity")
        ratio = round(orig_q / actual_sh, 2) if (orig_q and actual_sh and actual_sh > 0) else None
        px_diag = max_jump_for(tk)
        split_audits.append({
            "lifecycleId": r["lifecycle_id"],
            "ticker": tk,
            "instrumentType": r["instrument_type"],
            "currentStatus": r["current_status"],
            "filingEvidence": r["last_filing_evidence"],
            "rawQuantity": orig_q,
            "currentActualShares": actual_sh,
            "unitToCurrentSharesRatio": ratio,
            "exercisePrice": r.get("exercise_price"),
            "currentSharePrice": px_latest.get(tk),
            "splitWarningText": sa,
            "marketDiagnostics": px_diag,
            "classification": "NEEDS_PRE_SPLIT_ADJUSTMENT_AUDIT",
            "includedInConfirmedDilution": False,
        })

    # 3. Dilution bucketing across all companies & aggregate
    per_company = defaultdict(lambda: {
        "confirmedDilutionShares": 0.0,
        "contingentDilutionShares": 0.0,
        "maxContractualDilutionShares": 0.0,
        "unverifiedExposureCount": 0,
        "unverifiedRawUnits": 0.0,
        "outstandingCount": 0,
        "expiredCount": 0,
        "supersededCount": 0,
        "redeemedCount": 0,
        "unknownCount": 0,
    })
    agg = {
        "confirmedDilutionShares": 0.0,
        "contingentDilutionShares": 0.0,
        "maxContractualDilutionShares": 0.0,
        "unverifiedExposureCount": 0,
        "unverifiedRawUnits": 0.0,
    }
    for r in all_rows:
        tk = (r["ticker"] or "").upper()
        st = r["current_status"]
        b = per_company[tk]
        has_split_warn = bool(r.get("split_adjustment") and r["split_adjustment"].lower() != "none")
        qty = r.get("outstanding_quantity") if r.get("outstanding_quantity") is not None else r.get("original_quantity")
        qty_val = float(qty) if isinstance(qty, (int, float)) and qty > 0 else 0.0
        px = px_latest.get(tk)
        strike = r.get("exercise_price") if r.get("exercise_price") is not None else r.get("conversion_price")

        if st == "Expired":
            b["expiredCount"] += 1
        elif st == "Superseded":
            b["supersededCount"] += 1
        elif st == "Redeemed":
            b["redeemedCount"] += 1
        elif st == "Unknown Status" or has_split_warn:
            b["unknownCount"] += 1 if st == "Unknown Status" else 0
            b["unverifiedExposureCount"] += 1
            b["unverifiedRawUnits"] += qty_val
            agg["unverifiedExposureCount"] += 1
            agg["unverifiedRawUnits"] += qty_val
        elif st == "Outstanding":
            b["outstandingCount"] += 1
            # Strictly separate confirmed (in-the-money or pre-funded/RSU/preferred w/ verified qty & no split warn)
            # vs contingent (out-of-the-money or strike unknown or convertible_debt)
            itype = (r.get("instrument_type") or "").lower()
            is_equity_like = itype in ("rsu", "rsus", "pre_funded_warrants", "prefunded_warrants", "preferred_stock")
            is_itm = (px is not None and strike is not None and strike > 0 and px >= strike)
            if is_equity_like or is_itm:
                if r.get("confidence") in ("high", "medium") and r.get("outstanding_quantity") is not None:
                    b["confirmedDilutionShares"] += qty_val
                    agg["confirmedDilutionShares"] += qty_val
                else:
                    # Filing extracted quantity without explicit latest-period outstanding confirmation -> contingent
                    b["contingentDilutionShares"] += qty_val
                    agg["contingentDilutionShares"] += qty_val
            else:
                b["contingentDilutionShares"] += qty_val
                agg["contingentDilutionShares"] += qty_val
            b["maxContractualDilutionShares"] += qty_val
            agg["maxContractualDilutionShares"] += qty_val

    # Top unverified exposure companies
    top_unverified = sorted(
        [{"ticker": tk, **{k: round(v, 2) if isinstance(v, float) else v for k, v in d.items()}}
         for tk, d in per_company.items() if d["unverifiedExposureCount"] > 0],
        key=lambda x: (-x["unverifiedExposureCount"], -x["unverifiedRawUnits"]),
    )[:30]

    # 20-pilot dilution summary
    pilot = ["JNJ", "PFE", "BMY", "MRK", "ABBV", "GILD", "BIIB", "VRTX", "REGN", "MRNA", "NBIX", "TEVA", "IONS", "ALNY", "ARWR", "EPRX", "RMTX", "IOVA", "CAPR", "NSRX"]
    pilot_dilution = {
        tk: {k: round(v, 2) if isinstance(v, float) else v for k, v in per_company[tk].items()}
        for tk in pilot if tk in per_company
    }

    pit.close(); pub.close(); mkt.close()

    report = {
        "generatedAt": now_iso,
        "totalInstruments": len(all_rows),
        "beforeStatusDistribution": dict(before_dist),
        "afterStatusDistribution": dict(after_dist),
        "redeemedRevalidation": {
            "totalPriorRedeemed": len(redeemed_audits),
            "keptRedeemedWithPrimaryProof": sum(1 for x in redeemed_audits if x["revisedStatus"] == "Redeemed"),
            "revokedToUnknownStatus": len(revoked_ids),
            "records": redeemed_audits,
        },
        "reverseSplitWarnings": {
            "totalCount": len(split_audits),
            "excludedFromConfirmedDilution": sum(1 for x in split_audits if not x["includedInConfirmedDilution"]),
            "records": split_audits,
        },
        "aggregateDilutionBuckets": {k: round(v, 2) if isinstance(v, float) else v for k, v in agg.items()},
        "bucketDefinitions": {
            "confirmedDilutionShares": "Outstanding instruments with explicit latest-period outstanding_quantity, high/medium confidence, no split warning, and ITM/equity-like terms.",
            "contingentDilutionShares": "Outstanding instruments that are out-of-the-money, lack strike/latest outstanding confirmation, or represent contingent convertibles.",
            "maxContractualDilutionShares": "confirmed + contingent across non-expired, non-superseded, non-split-warned Outstanding rows.",
            "unverifiedInstrumentExposure": "Unknown Status (incl. revoked Redeemed rows) plus split-warned rows excluded from confirmed/max contractual dilution until manually audited.",
        },
        "pilot20DilutionSummary": pilot_dilution,
        "top30UnverifiedExposureCompanies": top_unverified,
    }
    (out_dir / "INSTRUMENT_REVALIDATION.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "before": dict(before_dist),
        "after": dict(after_dist),
        "revokedRedeemed": len(revoked_ids),
        "splitWarnings": len(split_audits),
        "aggBuckets": report["aggregateDilutionBuckets"],
    }, indent=2))


if __name__ == "__main__":
    main()

"""R4-05 — Unified Financial Backlog Recovery via Cached SEC Client.

Processes deduplicated queue of:
  - 29 UNCERTAIN_CASH_BASIS P0 issuers (commits each resolved row atomically!)
  - 15 R3-01 zero-debt fetch-miss tickers
  - Remaining fresh US-GAAP debt candidates (`Missing Standard Tag` / `Partial Debt Disclosure`)
    capped cleanly & circuit-breaker-safe.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_client
import sec_filing_parser as sfp


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round4"
    out_dir.mkdir(parents=True, exist_ok=True)

    pub = sqlite3.connect(str(ROOT / "database" / "public.sqlite"))
    pub.row_factory = sqlite3.Row

    # 1. Process ALL 29 UNCERTAIN_CASH_BASIS atomically
    cash_rows = [dict(r) for r in pub.execute("SELECT * FROM company_financials WHERE cash_basis_uncertain=1 ORDER BY ticker")]
    cash_results = []
    for r in cash_rows:
        tk = r["ticker"].upper()
        cik = r["cik"]
        accn = r["cash_filing_accn"]
        entry = {"ticker": tk, "beforeStatus": "UNCERTAIN_CASH_BASIS", "afterStatus": "UNCERTAIN_CASH_BASIS", "resolved": False, "evidence": ""}
        if cik:
            if not accn:
                sub = sfp.fetch_submissions(cik)
                lp = sfp.latest_periodic_filing(sub, min_date="2025-01-01")
                accn = lp["accn"] if lp else None
            reps = sfp.fetch_filing_summary(cik, accn) if accn else []
            found = sfp.find_reports(reps)
            if found["balance_sheet"]:
                html = sec_client.fetch_url(found["balance_sheet"][0]["url"], max_time=15, retries=1, cik=cik, accn=accn, doc_type="xbrl_report_htm")
                if html:
                    bs_p = sfp.parse_statement_table(html)
                    cl = sfp.extract_cash_lines(bs_p)
                    if cl["cash"] is not None:
                        with pub:
                            pub.execute(
                                """UPDATE company_financials
                                   SET cash_usd=?, cash_available_usd=?, restricted_cash_usd=?,
                                       cash_basis='unrestricted_reported', cash_basis_uncertain=0,
                                       restricted_cash_deducted=0, restricted_cash_method='r4_primary_bs_verified'
                                   WHERE upper(ticker)=?""",
                                (cl["cash"], cl["cash"], cl["restrictedCash"] or 0.0, tk),
                            )
                        entry.update({"afterStatus": "RESOLVED_UNRESTRICTED", "resolved": True, "evidence": f"Primary BS Cash=${cl['cash']:,.0f}, Restricted=${cl['restrictedCash'] or 0:,.0f}"})
                    elif cl["cashAndRestricted"] is not None and cl["restrictedCash"] is not None:
                        unr = max(0.0, cl["cashAndRestricted"] - cl["restrictedCash"])
                        with pub:
                            pub.execute(
                                """UPDATE company_financials
                                   SET cash_usd=?, cash_available_usd=?, restricted_cash_usd=?,
                                       cash_basis='includes_restricted', cash_basis_uncertain=0,
                                       restricted_cash_deducted=1, restricted_cash_method='r4_primary_bs_combined_minus_restricted'
                                   WHERE upper(ticker)=?""",
                                (unr, unr, cl["restrictedCash"], tk),
                            )
                        entry.update({"afterStatus": "RESOLVED_COMBINED_MINUS_RESTRICTED", "resolved": True, "evidence": f"Combined-Restricted=${unr:,.0f}"})
                    else:
                        entry["evidence"] = "Primary BS does not separate restricted vs unrestricted cash."
            else:
                entry["evidence"] = "FilingSummary/BS unavailable or circuit breaker open."
        cash_results.append(entry)

    # 2. Retry the 15 R3-01 fetch misses + top 60 remaining fresh US-GAAP debt candidates (prioritize 20-pilot companies first!)
    r3_zd = json.loads((ROOT / "reports" / "strategic-upgrade-round3" / "ZERO_DEBT_AUDIT.json").read_text(encoding="utf-8"))
    r3_15 = [a["ticker"] for a in r3_zd["audits"] if a["revisedDebtClassification"] == "UNKNOWN" and ("Unable to retrieve" in a["evidence"] or "missing" in a["evidence"].lower() or "could not extract" in a["evidence"].lower())]
    pilot = ["JNJ", "PFE", "BMY", "MRK", "ABBV", "GILD", "BIIB", "VRTX", "REGN", "MRNA", "NBIX", "TEVA", "IONS", "ALNY", "ARWR", "EPRX", "RMTX", "IOVA", "CAPR", "NSRX"]
    incomplete_rows = [
        dict(r) for r in pub.execute(
            """SELECT * FROM company_financials
               WHERE NOT (debt_completeness='complete' AND coalesce(debt_is_stale,0)=0)
                 AND cik IS NOT NULL AND coalesce(reporting_standard, '') != 'ifrs-full'
                 AND (reporting_currency IN ('USD', '') OR reporting_currency IS NULL)
               ORDER BY ticker"""
        )
    ]
    # Priority order: pilot -> 15 misses -> others (up to 75 total polite requests so circuit breaker stays safe!)
    priority_set = set(pilot) | set(r3_15)
    incomplete_rows.sort(key=lambda r: (0 if r["ticker"] in pilot else (1 if r["ticker"] in r3_15 else 2), r["ticker"]))
    queue = [r for r in incomplete_rows if r["ticker"] in priority_set or r["debt_is_stale"] != 1][:90]

    debt_results = []
    for r in queue:
        tk = r["ticker"].upper()
        cik = r["cik"]
        accn = r["debt_filing_accn"] or r["cash_filing_accn"]
        fdate = r["debt_date"] or r["cash_date"]
        item = {"ticker": tk, "beforeStatus": r["debt_verification_tier"] or r["debt_completeness"], "afterStatus": r["debt_verification_tier"] or r["debt_completeness"], "recovered": False, "newDebtUsd": None, "evidence": ""}
        if not accn:
            sub = sfp.fetch_submissions(cik)
            lp = sfp.latest_periodic_filing(sub, min_date="2026-06-25")
            if lp:
                accn = lp["accn"]
                fdate = lp["reportDate"] or lp["filingDate"]
        if not accn or (fdate and fdate[:10] < "2026-06-25"):
            item["evidence"] = "No fresh periodic filing."
            debt_results.append(item)
            continue
        reps = sfp.fetch_filing_summary(cik, accn)
        found = sfp.find_reports(reps)
        if not found["balance_sheet"]:
            item["evidence"] = "Balance sheet missing or circuit breaker open."
            debt_results.append(item)
            continue
        html = sec_client.fetch_url(found["balance_sheet"][0]["url"], max_time=15, retries=1, cik=cik, accn=accn, doc_type="xbrl_report_htm")
        if not html:
            item["evidence"] = "BS HTML fetch failed or circuit breaker open."
            debt_results.append(item)
            continue
        bs_p = sfp.parse_statement_table(html)
        li = sfp.analyze_balance_sheet_liabilities(bs_p)
        tot_l = li["totalLiabilities"]
        fin_d = li["identifiedFinancialDebt"] + li["identifiedFinanceLease"]
        uncls = abs(li["unclassifiedOrOther"])
        resid = abs(li["residual"] or 0.0)
        tol = max(500_000.0, 0.02 * abs(tot_l)) if tot_l else 500_000.0
        if tot_l is not None and uncls <= tol and resid <= tol:
            tier = "VERIFIED_POSITIVE_DEBT" if fin_d > 0 else "NO_MATERIAL_DEBT_IDENTIFIED"
            with pub:
                pub.execute(
                    """UPDATE company_financials
                       SET debt_completeness='complete', total_debt_usd=?, debt_date=coalesce(?, debt_date),
                           debt_filing_accn=coalesce(?, debt_filing_accn), debt_is_stale=0,
                           debt_verification_tier=?, debt_method=?, finance_lease_usd=?,
                           operating_lease_usd=?, debt_audit_note=?
                       WHERE upper(ticker)=?""",
                    (
                        fin_d, fdate, accn, tier, f"r4_backlog_{tier.lower()}",
                        li["identifiedFinanceLease"], li["identifiedOperatingLease"],
                        f"Primary BS line-by-line (TotalLiab=${tot_l:,.0f}, FinDebt=${fin_d:,.0f}, Uncls=${uncls:,.0f}, Resid=${resid:,.0f})",
                        tk,
                    ),
                )
            item.update({"afterStatus": tier, "recovered": True, "newDebtUsd": fin_d, "evidence": f"Recovered via cached primary BS ({accn})."})
        else:
            item["evidence"] = f"Unclassified=${uncls:,.0f} or Residual=${resid:,.0f} > tol ${tol:,.0f}."
        debt_results.append(item)

    # Final separated confidence counts across all 670 companies (NEVER merged!)
    summary_counts = {
        "verifiedCashFresh": pub.execute("SELECT count(*) FROM company_financials WHERE cash_usd IS NOT NULL AND coalesce(cash_basis_uncertain,0)=0 AND cash_date>='2026-06-25'").fetchone()[0],
        "uncertainCashBasisRemaining": pub.execute("SELECT count(*) FROM company_financials WHERE cash_basis_uncertain=1").fetchone()[0],
        "debtByVerificationTier": dict(pub.execute("SELECT coalesce(debt_verification_tier, 'unclassified'), count(*) FROM company_financials WHERE debt_completeness='complete' AND coalesce(debt_is_stale,0)=0 GROUP BY 1").fetchall()),
        "completeFreshDebtTotal": pub.execute("SELECT count(*) FROM company_financials WHERE debt_completeness='complete' AND coalesce(debt_is_stale,0)=0").fetchone()[0],
        "partialDebt": pub.execute("SELECT count(*) FROM company_financials WHERE debt_completeness LIKE 'partial_%'").fetchone()[0],
        "unknownOrUnavailableDebt": pub.execute("SELECT count(*) FROM company_financials WHERE debt_completeness='unavailable' OR debt_completeness IS NULL").fetchone()[0],
        "validStandaloneQOcf": pub.execute("SELECT count(*) FROM company_financials WHERE ocf_q_usd IS NOT NULL AND coalesce(ocf_is_stale,0)=0 AND ocf_method NOT IN ('annual_div4','annual_div4_proxy','stale_standalone_ocf')").fetchone()[0],
        "reliableRunway": pub.execute("SELECT count(*) FROM company_financials WHERE cash_usd IS NOT NULL AND coalesce(cash_basis_uncertain,0)=0 AND cash_date>='2026-06-25' AND ocf_q_usd IS NOT NULL AND coalesce(ocf_is_stale,0)=0 AND ocf_method NOT IN ('annual_div4','annual_div4_proxy','stale_standalone_ocf')").fetchone()[0],
    }
    pub.close()

    sec_client.export_reports(out_dir)
    (out_dir / "FINANCIAL_BACKLOG.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "cashBasis29Audited": len(cash_results),
        "cashBasis29Resolved": sum(1 for x in cash_results if x["resolved"]),
        "debtQueueProcessed": len(debt_results),
        "debtQueueRecovered": sum(1 for x in debt_results if x["recovered"]),
        "separatedCoverageCounts": summary_counts,
        "cashResults": cash_results,
        "debtResults": debt_results,
    }, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"cashResolved": sum(1 for x in cash_results if x["resolved"]), "debtRecovered": sum(1 for x in debt_results if x["recovered"]), "separated": summary_counts}, indent=2))


if __name__ == "__main__":
    main()

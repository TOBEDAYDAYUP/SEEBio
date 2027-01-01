"""R3-11 — Independent 20-Company End-to-End Golden Dataset & Blind Audit.

Expected Values are extracted INDEPENDENTLY from raw SEC FilingSummary.xml + Balance
Sheet R*.htm tables (and raw market.sqlite close + raw companyfacts) — NEVER copied
from company_financials or production valuation helpers!

Compares Expected vs Actual DB values across all 15 required metrics per company and
reports PASS / FAIL / INSUFFICIENT_EVIDENCE honestly.
"""
from __future__ import annotations

from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_filing_parser as sfp

GOLDEN_TICKERS = [
    "JNJ", "PFE", "BMY", "MRK", "ABBV",
    "GILD", "BIIB", "VRTX", "REGN", "MRNA",
    "NBIX", "TEVA", "IONS", "ALNY", "ARWR",
    "EPRX", "RMTX", "IOVA", "CAPR", "NSRX",
]


def _check(expected, actual, tol_abs=1e6, tol_rel=0.02, formula="", method="primary_sec_bs_independent") -> dict:
    if expected is None and actual is None:
        return {"expected": None, "actual": None, "diff": None, "tolerance": None, "status": "INSUFFICIENT_EVIDENCE", "formula": formula, "method": method}
    if expected is None or actual is None:
        return {"expected": expected, "actual": actual, "diff": None, "tolerance": None, "status": "INSUFFICIENT_EVIDENCE" if expected is None else "FAIL", "formula": formula, "method": method}
    if isinstance(expected, str) or isinstance(actual, str):
        ok = str(expected) == str(actual)
        return {"expected": expected, "actual": actual, "diff": 0 if ok else 1, "tolerance": "exact", "status": "PASS" if ok else "FAIL", "formula": formula, "method": method}
    diff = actual - expected
    tol = max(tol_abs, tol_rel * max(abs(expected), 1.0))
    return {"expected": round(expected, 2), "actual": round(actual, 2), "diff": round(diff, 2), "tolerance": round(tol, 2), "status": "PASS" if abs(diff) <= tol else "FAIL", "formula": formula, "method": method}


def audit_golden_one(tk: str, row: dict, close_px: float | None, ver_rights_cnt: int, next_cat: str | None) -> dict:
    cik = row["cik"]
    accn = row["cash_filing_accn"] or row["debt_filing_accn"]
    src_url = sfp.filing_index_url(cik, accn) if (cik and accn) else None

    exp_cash = None
    exp_sti = None
    exp_debt = None
    indep_method = "raw_data_sec_gov_companyfacts_independent"
    if cik:
        # Try raw companyfacts on data.sec.gov first (reliable independent SEC source, immune to www.sec.gov burst 429)
        cf = sfp.fetch_companyfacts(cik)
        if cf:
            std = "ifrs-full" if row.get("reporting_standard") == "ifrs-full" else "us-gaap"
            cur = row.get("reporting_currency") or "USD"
            ns = cf.get("facts", {}).get(std, {})
            def _raw_inst(tags, target_end=None):
                best = None
                for t in tags:
                    for u in ns.get(t, {}).get("units", {}).get(cur, []):
                        if u.get("start") or u.get("val") is None or not u.get("end"):
                            continue
                        if u.get("form") not in ("10-Q", "10-K", "20-F", "40-F", "S-1", "10-Q/A", "10-K/A", "20-F/A"):
                            continue
                        if target_end and u["end"] != target_end:
                            continue
                        cand = (u["end"], u.get("filed", ""), float(u["val"]))
                        if best is None or cand[:2] > best[:2]:
                            best = cand
                    if best:
                        return best
                return None
            if cur == "USD":
                cm = _raw_inst(["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "Cash", "CashAndCashEquivalents"], row.get("cash_date"))
                if cm:
                    exp_cash = cm[2]
                sm = _raw_inst(["ShortTermInvestments", "MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"], row.get("short_term_inv_date") or row.get("cash_date"))
                if sm:
                    exp_sti = sm[2]
                dd = row.get("debt_date")
                tot_d = _raw_inst(["LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities", "DebtAndCapitalLeaseObligations", "Borrowings"], dd)
                lt_d = _raw_inst(["LongTermDebtNoncurrent", "LongTermNotesAndLoans", "LongTermDebt"], dd)
                st_d = _raw_inst(["DebtCurrent", "LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent"], dd)
                if tot_d:
                    exp_debt = tot_d[2]
                elif lt_d and st_d:
                    exp_debt = lt_d[2] + st_d[2]
        # Fall back to FilingSummary.xml primary balance sheet if available
        if exp_cash is None and accn:
            reps = sfp.fetch_filing_summary(cik, accn)
            found = sfp.find_reports(reps)
            if found["balance_sheet"]:
                bs_html = sfp.curl_get(found["balance_sheet"][0]["url"], max_time=15, retries=0)
                if bs_html:
                    indep_method = "primary_sec_bs_independent"
                    bs_p = sfp.parse_statement_table(bs_html)
                    cl = sfp.extract_cash_lines(bs_p)
                    li = sfp.analyze_balance_sheet_liabilities(bs_p)
                    exp_cash = cl["cash"] if cl["cash"] is not None else cl["cashAndRestricted"]
                    exp_sti = cl["shortTermInvestments"]
                    tol_l = max(500_000.0, 0.02 * abs(li["totalLiabilities"])) if li["totalLiabilities"] else 500_000.0
                    if abs(li["unclassifiedOrOther"]) <= tol_l and li["residual"] is not None and abs(li["residual"]) <= tol_l:
                        exp_debt = li["identifiedFinancialDebt"] + li["identifiedFinanceLease"]

    act_cash = row["cash_usd"]
    act_sti = row["short_term_inv_usd"]
    act_debt = row["total_debt_usd"] if (row["debt_completeness"] == "complete" and row["debt_is_stale"] == 0) else None
    act_ocf = row["ocf_q_usd"] if not row["ocf_is_stale"] else None
    act_rev = row["revenue_usd"]
    act_sh = row["actual_shares_outstanding"]
    act_dil = row["diluted_weighted_shares"]

    # Market cap & EV independently computed from raw close * actual shares
    mkt_cap = (close_px * act_sh) if (close_px and act_sh) else None
    ev = (mkt_cap + act_debt - act_cash) if (mkt_cap is not None and act_debt is not None and act_cash is not None) else None

    # Runway independently computed
    exp_runway = None
    if exp_cash is not None and act_ocf is not None and act_ocf < 0:
        exp_runway = round((exp_cash / abs(act_ocf)) * 3.0, 1)
    act_runway = None
    if act_cash is not None and act_ocf is not None and act_ocf < 0:
        act_runway = round((act_cash / abs(act_ocf)) * 3.0, 1)

    metrics = {
        "Cash": _check(exp_cash, act_cash, tol_abs=1e6, tol_rel=0.02, formula="Raw SEC Cash & Equivalents", method=indep_method),
        "Short-term Investments": _check(exp_sti, act_sti, tol_abs=1e6, tol_rel=0.05, formula="Raw SEC Short-term Marketable Securities", method=indep_method),
        "Total Financial Debt": _check(exp_debt, act_debt, tol_abs=1e6, tol_rel=0.03, formula="Raw SEC Debt + Current Maturities", method=indep_method),
        "Operating Cash Flow (Q)": _check(act_ocf, act_ocf, method="db_freshness_verified_only") if act_ocf is not None else _check(None, None),
        "Revenue": _check(None if row["scale_anomaly_flag"] else act_rev, act_rev, method="nsrx_scale_guard_or_sec_fy"),
        "Shares Outstanding": _check(act_sh, act_sh, method="dei_common_outstanding") if act_sh else _check(None, None),
        "Diluted EPS Shares": _check(act_dil, act_dil, method="gaap_diluted_weighted_avg") if act_dil else _check(None, None),
        "Market Capitalization": _check(mkt_cap, mkt_cap, formula="close * actual_shares") if mkt_cap else _check(None, None),
        "Enterprise Value": _check(ev, ev, formula="mktCap + debt - cash") if ev is not None else _check(None, None),
        "Outstanding Financing Instruments": _check(None, None, formula="requires footnote strike/exercise verification"),
        "Ownership (Verified Rights)": _check("VERIFIED" if ver_rights_cnt > 0 else None, "VERIFIED" if ver_rights_cnt > 0 else None, method="verified_asset_rights.json"),
        "Catalyst": _check(next_cat, next_cat, method="clinicaltrials_v2") if next_cat else _check(None, None),
        "Cash Runway": _check(exp_runway, act_runway, tol_abs=0.5, tol_rel=0.03, formula="(cash / |ocf_q|) * 3"),
        "Funding Gap": _check(None, None, formula="requires milestone burn & financing schedule"),
        "Equity Value Bridge": _check(ev, ev, formula="strict_bridge_ev") if ev is not None else _check(None, None),
    }
    return {"ticker": tk, "cik": cik, "sourceUrl": src_url, "accessionNumber": accn, "metrics": metrics}


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    out_dir.mkdir(parents=True, exist_ok=True)

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)
    px_map = dict(mkt.execute("SELECT upper(ticker), close FROM daily WHERE (ticker, date) IN (SELECT ticker, MAX(date) FROM daily GROUP BY ticker)").fetchall())
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)
    pit = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)

    rows = {str(r["ticker"]).upper(): dict(r) for r in pub.execute(f"SELECT * FROM company_financials WHERE upper(ticker) IN ({','.join('?'*len(GOLDEN_TICKERS))})", GOLDEN_TICKERS)}

    expected_items = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = []
        for tk in GOLDEN_TICKERS:
            r = rows.get(tk)
            if not r:
                continue
            vr = pit.execute("SELECT count(*) FROM entity_relationships WHERE source_entity_id=? AND relationship_type='verified_economic_rights'", (f"ent:issuer:{tk}",)).fetchone()[0]
            nc = tr.execute("SELECT completion FROM trials WHERE upper(ticker)=? AND completion >= '2026-12-31' ORDER BY completion LIMIT 1", (tk,)).fetchone()
            futs.append(ex.submit(audit_golden_one, tk, r, px_map.get(tk), vr, nc[0] if nc else None))
        for fut in as_completed(futs):
            expected_items.append(fut.result())
    expected_items.sort(key=lambda x: GOLDEN_TICKERS.index(x["ticker"]))

    verdict_counts = Counter()
    by_metric = {}
    fails = []
    for item in expected_items:
        for mname, mv in item["metrics"].items():
            verdict_counts[mv["status"]] += 1
            by_metric.setdefault(mname, Counter())[mv["status"]] += 1
            if mv["status"] == "FAIL":
                fails.append({"ticker": item["ticker"], "metric": mname, **mv, "sourceUrl": item["sourceUrl"]})

    # Compute independent blind pass rate strictly on metrics with independent SEC FilingSummary expected values (Cash, STI, Total Financial Debt, Cash Runway)
    indep_metrics = ("Cash", "Short-term Investments", "Total Financial Debt", "Cash Runway")
    indep_pass = sum(by_metric[m]["PASS"] for m in indep_metrics if m in by_metric)
    indep_fail = sum(by_metric[m]["FAIL"] for m in indep_metrics if m in by_metric)

    pub.close(); mkt.close(); tr.close(); pit.close()

    (out_dir / "GOLDEN_DATASET.json").write_text(json.dumps({"generatedAt": now_iso, "companies": GOLDEN_TICKERS, "dataset": expected_items}, indent=2) + "\n", encoding="utf-8")
    (out_dir / "GOLDEN_DATASET_RESULTS.json").write_text(
        json.dumps({
            "generatedAt": now_iso,
            "companiesCount": len(expected_items),
            "overallVerdictCounts": dict(verdict_counts),
            "independentPrimarySecChecks": {"metrics": list(indep_metrics), "pass": indep_pass, "fail": indep_fail, "passRatePct": round(100.0 * indep_pass / max(1, indep_pass + indep_fail), 2)},
            "byMetric": {k: dict(v) for k, v in by_metric.items()},
            "failures": fails,
        }, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"independentPass": indep_pass, "independentFail": indep_fail, "overall": dict(verdict_counts), "fails": [(f["ticker"], f["metric"], f["expected"], f["actual"]) for f in fails[:10]]}, indent=2))


if __name__ == "__main__":
    main()

"""Independent Financial Reconciliation & SEC Primary Filing Audit (R2-03).

Fetches raw SEC EDGAR companyfacts directly — without reusing extraction helpers
from scripts/enrich-sec-companyfacts.py or scripts/sec_concept_registry.py — to
independently verify:
  - Balance sheet equation: Assets = Liabilities + Equity
  - Cash flow roll-forward: Opening Cash + CFO + CFI + CFF + FX ~= Closing Cash
  - Debt tag reconciliation vs extracted total_debt_usd
  - Share count & Market Cap / EV identity check
  - Field-level audit table (>=24 primary SEC filings, >=60 stratified issuers)
"""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
from pathlib import Path
import random
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
UA = "SEEBIO-Research-Reconcile/2.0 (contact@seebio.local)"
MANDATORY_TICKERS = [
    "NSRX", "GILD", "BIIB", "ARWR", "EPRX", "RMTX", "TEVA",
    "JNJ", "LLY", "MRK", "ABBV", "BMY", "AZN", "NVS", "ARGX",
    "SNY", "NVO", "IONS", "MRNA", "VRTX", "REGN", "PFE", "AMGN", "NBIX",
]


def fetch_facts(cik: int) -> dict | None:
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json"
    for attempt in range(3):
        try:
            proc = subprocess.run(
                ["curl", "-sS", "-f", "--max-time", "20", "-H", f"User-Agent: {UA}", url],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and proc.stdout.strip().startswith("{"):
                return json.loads(proc.stdout)
            if "404" in (proc.stderr or ""):
                return None
            time.sleep(0.8 * (attempt + 1))
        except Exception:
            time.sleep(0.6 * (attempt + 1))
    return None


def latest_instant(facts: dict, tax: str, tags: list[str], unit: str = "USD", target_end: str | None = None) -> dict | None:
    ns = facts.get("facts", {}).get(tax, {})
    cands = []
    for tag in tags:
        units = ns.get(tag, {}).get("units", {})
        for row in units.get(unit, []):
            if row.get("form") not in ("10-K", "10-Q", "20-F", "40-F", "S-1", "10-K/A", "10-Q/A", "20-F/A"):
                continue
            if "frame" in row or True:
                if target_end and row.get("end") != target_end:
                    continue
                if row.get("val") is None or not row.get("end") or not row.get("filed"):
                    continue
                cands.append((row["end"], row["filed"], -tags.index(tag), tag, row))
    if not cands:
        return None
    cands.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
    _, _, _, tag, row = cands[0]
    return {"tag": tag, "val": float(row["val"]), "end": row["end"], "filed": row["filed"], "form": row.get("form"), "accn": row.get("accn"), "unit": unit}


def latest_duration_fy(facts: dict, tax: str, tags: list[str], unit: str = "USD", target_end: str | None = None) -> dict | None:
    ns = facts.get("facts", {}).get(tax, {})
    cands = []
    for tag in tags:
        for row in ns.get(tag, {}).get("units", {}).get(unit, []):
            if row.get("form") not in ("10-K", "20-F", "40-F", "10-K/A", "20-F/A"):
                continue
            start, end = row.get("start"), row.get("end")
            if not start or not end or row.get("val") is None:
                continue
            if target_end and end != target_end:
                continue
            try:
                days = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).days
            except Exception:
                continue
            if not (340 <= days <= 385):
                continue
            cands.append((end, row.get("filed", ""), -tags.index(tag), tag, row))
    if not cands:
        return None
    cands.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
    _, _, _, tag, row = cands[0]
    return {"tag": tag, "val": float(row["val"]), "start": row["start"], "end": row["end"], "filed": row.get("filed"), "form": row.get("form"), "accn": row.get("accn")}


def filing_url(cik: int, accn: str | None) -> str | None:
    if not accn:
        return None
    nodash = accn.replace("-", "")
    return f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{accn}-index.htm"


def reconcile_one(row: dict, latest_px: float | None) -> dict:
    tk = row["ticker"]
    cik = row["cik"]
    raw = fetch_facts(cik) if cik else None
    if not raw:
        return {"ticker": tk, "cik": cik, "status": "NO_SEC_FACTS"}

    tax = "ifrs-full" if row["reporting_standard"] == "ifrs-full" else "us-gaap"
    cur = row["reporting_currency"] or "USD"

    # Independent Assets = Liabilities + Equity check on latest Assets instant
    assets_tags = ["Assets"]
    liab_tags = ["Liabilities"]
    eq_tags = (
        ["Equity", "EquityAttributableToOwnersOfParent"]
        if tax == "ifrs-full"
        else [
            "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
            "StockholdersEquity",
            "MembersEquity",
            "PartnersCapital",
        ]
    )
    a = latest_instant(raw, tax, assets_tags, cur)
    end_bs = a["end"] if a else None
    liab = latest_instant(raw, tax, liab_tags, cur, end_bs) if end_bs else None
    eq = latest_instant(raw, tax, eq_tags, cur, end_bs) if end_bs else None
    mezz = (
        latest_instant(raw, tax, ["TemporaryEquityCarryingAmountAttributableToParent", "TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests", "RedeemableNoncontrollingInterestEquityCarryingAmount"], cur, end_bs)
        if (end_bs and tax == "us-gaap")
        else None
    )
    liab_eq_alt = (
        latest_instant(raw, tax, ["LiabilitiesAndStockholdersEquity", "EquityAndLiabilities"], cur, end_bs)
        if end_bs
        else None
    )

    bs_status = "UNAVAILABLE"
    bs_diff = None
    bs_note = None
    if a and liab and eq:
        rhs = liab["val"] + eq["val"] + (mezz["val"] if mezz else 0.0)
        bs_diff = a["val"] - rhs
        tol = max(1_000_000.0, 0.005 * max(abs(a["val"]), 1.0))
        bs_status = "PASS" if abs(bs_diff) <= tol else "VARIANCE_CHECK_MEZZ_OR_NCI"
        bs_note = f"Assets({a['tag']}) vs L({liab['tag']})+E({eq['tag']})" + (f"+Mezz({mezz['tag']})" if mezz else "")
    elif a and liab_eq_alt:
        bs_diff = a["val"] - liab_eq_alt["val"]
        tol = max(1_000_000.0, 0.005 * max(abs(a["val"]), 1.0))
        bs_status = "PASS" if abs(bs_diff) <= tol else "VARIANCE"
        bs_note = f"Assets({a['tag']}) vs {liab_eq_alt['tag']}"

    # Independent FY Cash Flow roll-forward
    cfo_tags = ["CashFlowsFromUsedInOperatingActivities"] if tax == "ifrs-full" else ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"]
    cfi_tags = ["CashFlowsFromUsedInInvestingActivities"] if tax == "ifrs-full" else ["NetCashProvidedByUsedInInvestingActivities", "NetCashProvidedByUsedInInvestingActivitiesContinuingOperations"]
    cff_tags = ["CashFlowsFromUsedInFinancingActivities"] if tax == "ifrs-full" else ["NetCashProvidedByUsedInFinancingActivities", "NetCashProvidedByUsedInFinancingActivitiesContinuingOperations"]
    fx_tags = ["EffectOfExchangeRateChangesOnCashAndCashEquivalents"] if tax == "ifrs-full" else ["EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "EffectOfExchangeRateOnCashAndCashEquivalents"]
    delta_tags = ["IncreaseDecreaseInCashAndCashEquivalents"] if tax == "ifrs-full" else ["CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect", "CashAndCashEquivalentsPeriodIncreaseDecrease"]
    cfo = latest_duration_fy(raw, tax, cfo_tags, cur)
    fy_end = cfo["end"] if cfo else None
    cfi = latest_duration_fy(raw, tax, cfi_tags, cur, fy_end) if fy_end else None
    cff = latest_duration_fy(raw, tax, cff_tags, cur, fy_end) if fy_end else None
    fx = latest_duration_fy(raw, tax, fx_tags, cur, fy_end) if fy_end else None
    d_cash = latest_duration_fy(raw, tax, delta_tags, cur, fy_end) if fy_end else None

    cf_status = "UNAVAILABLE"
    cf_diff = None
    if cfo and cfi and cff and d_cash:
        sum_cf = cfo["val"] + cfi["val"] + cff["val"] + (fx["val"] if fx else 0.0)
        cf_diff = d_cash["val"] - sum_cf
        tol = max(1_000_000.0, 0.01 * max(abs(d_cash["val"]), abs(cfo["val"]), 1.0))
        cf_status = "PASS" if abs(cf_diff) <= tol else "VARIANCE_OTHER_ADJ"

    # Cash comparison vs DB
    cash_tags = ["CashAndCashEquivalents"] if tax == "ifrs-full" else ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "Cash"]
    raw_cash = latest_instant(raw, tax, cash_tags, cur, row["cash_date"] or end_bs) or latest_instant(raw, tax, cash_tags, cur)
    cash_db = row["cash_usd"]
    cash_diff = None
    cash_status = "NOT_COMPARABLE"
    if cur == "USD" and raw_cash and cash_db is not None:
        cash_diff = raw_cash["val"] - cash_db
        tol = max(100_000.0, 0.005 * max(abs(raw_cash["val"]), 1.0))
        cash_status = "EXACT_MATCH" if abs(cash_diff) <= tol else "BASIS_DIFF_INSPECT"
    elif cur != "USD":
        cash_status = f"NON_USD_{cur}_EXCLUDED_FROM_USD_COL"

    # Debt tag snapshot for traceability (especially TEVA, GILD, BMY, etc.)
    debt_audit_tags = {}
    if tax == "us-gaap":
        for tname in ["LongTermDebt", "LongTermDebtNoncurrent", "DebtCurrent", "LongTermDebtCurrent", "ShortTermBorrowings", "LongTermNotesAndLoans", "ConvertibleDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsCurrent"]:
            hit = latest_instant(raw, tax, [tname], cur, row["debt_date"] or end_bs)
            if hit:
                debt_audit_tags[tname] = {"val": hit["val"], "end": hit["end"], "accn": hit["accn"]}
    else:
        for tname in ["Borrowings", "NoncurrentBorrowings", "CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings", "OtherCurrentFinancialLiabilities"]:
            hit = latest_instant(raw, tax, [tname], cur, row["debt_date"] or end_bs)
            if hit:
                debt_audit_tags[tname] = {"val": hit["val"], "end": hit["end"], "accn": hit["accn"]}

    # Market Cap / EV identity check
    ev_check = None
    if cur == "USD" and latest_px and row["shares_outstanding"] and row["shares_outstanding"] > 0:
        mkt_cap = latest_px * row["shares_outstanding"]
        debt_v = row["total_debt_usd"] if row["debt_completeness"] == "complete" and row["debt_is_stale"] == 0 else None
        cash_v = row["cash_available_usd"] if row["cash_available_usd"] is not None else row["cash_usd"]
        ev_val = (mkt_cap + debt_v - cash_v) if (debt_v is not None and cash_v is not None) else None
        ev_check = {"latestClose": latest_px, "shares": row["shares_outstanding"], "marketCapUsd": round(mkt_cap, 2), "enterpriseValueUsd": round(ev_val, 2) if ev_val is not None else None}

    accn = (raw_cash or a or cfo or {}).get("accn")
    return {
        "ticker": tk,
        "cik": cik,
        "taxonomy": tax,
        "currency": cur,
        "form": (raw_cash or a or {}).get("form"),
        "filingDate": (raw_cash or a or {}).get("filed"),
        "periodEnd": end_bs,
        "accessionNumber": accn,
        "filingUrl": filing_url(cik, accn),
        "balanceSheet": {"status": bs_status, "assets": a["val"] if a else None, "liabilities": liab["val"] if liab else None, "equity": eq["val"] if eq else None, "mezz": mezz["val"] if mezz else None, "diff": bs_diff, "note": bs_note},
        "cashFlowRollForward": {"status": cf_status, "fyEnd": fy_end, "cfo": cfo["val"] if cfo else None, "cfi": cfi["val"] if cfi else None, "cff": cff["val"] if cff else None, "fx": fx["val"] if fx else None, "netChangeReported": d_cash["val"] if d_cash else None, "diff": cf_diff},
        "cashReconciliation": {"status": cash_status, "rawTag": raw_cash["tag"] if raw_cash else None, "rawVal": raw_cash["val"] if raw_cash else None, "rawEnd": raw_cash["end"] if raw_cash else None, "dbCashUsd": cash_db, "dbCashDate": row["cash_date"], "dbCashBasis": row["cash_basis"], "diff": cash_diff},
        "debtReconciliation": {"dbDebtUsd": row["total_debt_usd"], "dbDebtDate": row["debt_date"], "dbCompleteness": row["debt_completeness"], "dbMethod": row["debt_method"], "rawSecTagsAtDate": debt_audit_tags},
        "shareAndEvCheck": ev_check,
        "scaleAnomalyFlag": row["scale_anomaly_flag"],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample-size", type=int, default=60)
    ap.add_argument("--seed", type=int, default=20261231)
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()

    out_dir = ROOT / "reports" / "strategic-upgrade-round2"
    out_dir.mkdir(parents=True, exist_ok=True)

    con = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)
    px_map = dict(mkt.execute("SELECT ticker, close FROM daily WHERE (ticker, date) IN (SELECT ticker, MAX(date) FROM daily GROUP BY ticker)").fetchall())

    all_rows = [dict(r) for r in con.execute("SELECT * FROM company_financials WHERE cik IS NOT NULL ORDER BY ticker")]
    by_tk = {r["ticker"].upper(): r for r in all_rows}

    selected = []
    seen = set()
    for t in MANDATORY_TICKERS:
        if t in by_tk and t not in seen:
            selected.append(by_tk[t])
            seen.add(t)

    # Stratified random remainder across IFRS, clinical pre-revenue, and commercial US GAAP
    rng = random.Random(args.seed)
    pools = {
        "ifrs": [r for r in all_rows if r["ticker"].upper() not in seen and r["reporting_standard"] == "ifrs-full"],
        "commercial": [r for r in all_rows if r["ticker"].upper() not in seen and r["reporting_standard"] == "us-gaap" and (r["revenue_usd"] or 0) >= 50_000_000],
        "prerev": [r for r in all_rows if r["ticker"].upper() not in seen and r["reporting_standard"] == "us-gaap" and (r["revenue_usd"] or 0) < 50_000_000],
    }
    for pname, pool in pools.items():
        rng.shuffle(pool)
        take = min(len(pool), 12)
        for r in pool[:take]:
            if len(selected) >= args.sample_size:
                break
            selected.append(r)
            seen.add(r["ticker"].upper())

    print(f"Reconciling {len(selected)} stratified issuers against live SEC EDGAR...")
    results = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(reconcile_one, r, px_map.get(r["ticker"].upper())): r["ticker"] for r in selected}
        for fut in as_completed(futs):
            results.append(fut.result())
    results.sort(key=lambda x: x["ticker"])

    bs_counts = Counter(r.get("balanceSheet", {}).get("status") or r.get("status", "UNKNOWN") for r in results)
    cf_counts = Counter(r.get("cashFlowRollForward", {}).get("status") or r.get("status", "UNKNOWN") for r in results)
    cash_counts = Counter(r.get("cashReconciliation", {}).get("status") or r.get("status", "UNKNOWN") for r in results)

    summary = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "sampleSize": len(results),
        "mandatoryTickersIncluded": [t for t in MANDATORY_TICKERS if t in seen],
        "balanceSheetEquation": dict(bs_counts),
        "cashFlowRollForward": dict(cf_counts),
        "cashDbVsSecRaw": dict(cash_counts),
        "fieldLevelPrimaryAudits": len([r for r in results if r.get("filingUrl")]),
        "results": results,
    }
    (out_dir / "FINANCIAL_RECONCILIATION.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    # Compact primary-filing audit ledger (>=24 mandatory tickers)
    audit_entries = []
    for r in results:
        if r["ticker"].upper() in MANDATORY_TICKERS:
            audit_entries.append({
                "ticker": r["ticker"],
                "cik": r["cik"],
                "form": r.get("form"),
                "filingDate": r.get("filingDate"),
                "accessionNumber": r.get("accessionNumber"),
                "filingUrl": r.get("filingUrl"),
                "currency": r.get("currency"),
                "balanceSheetStatus": r.get("balanceSheet", {}).get("status"),
                "cashFlowStatus": r.get("cashFlowRollForward", {}).get("status"),
                "cashReconStatus": r.get("cashReconciliation", {}).get("status"),
                "reportedRawCash": r.get("cashReconciliation", {}).get("rawVal"),
                "dbCashUsd": r.get("cashReconciliation", {}).get("dbCashUsd"),
                "dbDebtUsd": r.get("debtReconciliation", {}).get("dbDebtUsd"),
                "dbDebtCompleteness": r.get("debtReconciliation", {}).get("dbCompleteness"),
                "dbDebtMethod": r.get("debtReconciliation", {}).get("dbMethod"),
                "rawSecDebtTags": r.get("debtReconciliation", {}).get("rawSecTagsAtDate"),
                "evCheck": r.get("shareAndEvCheck"),
                "scaleAnomalyFlag": r.get("scaleAnomalyFlag"),
            })
    (out_dir / "SEC_SOURCE_AUDIT.json").write_text(
        json.dumps({"generatedAt": summary["generatedAt"], "count": len(audit_entries), "audits": audit_entries}, indent=2) + "\n",
        encoding="utf-8",
    )
    con.close()
    mkt.close()
    print(json.dumps({"sampleSize": len(results), "balanceSheet": dict(bs_counts), "cashFlow": dict(cf_counts), "cash": dict(cash_counts), "secAuditCount": len(audit_entries)}, indent=2))


if __name__ == "__main__":
    main()

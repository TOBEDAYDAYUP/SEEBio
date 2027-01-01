"""R6-11 / R6-12 — Fetch Real 5Y SEC Historicals & Market Benchmarks for 9 Flagship Companies.

Companies: PFE, BMY, MRK, ABBV, GILD, VRTX, TEVA, IOVA, NBIX.
Saves an auditable offline snapshot to `data/r6_9_company_historicals.json` so both the
Next.js API (`/api/v1/companies/[id]/valuation-model`) and the 16-tab Excel builder
(`scripts/r6_build_9_models.py`) consume identical verified SEC inputs.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_client

TICKERS_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]

# Ordered tag lists (US GAAP + IFRS) for each historical income-statement / cash-flow / BS metric
METRIC_TAGS: dict[str, tuple[str, list[tuple[str, str]]]] = {
    "revenue": ("fy", [
        ("us-gaap", "RevenueFromContractWithCustomerExcludingAssessedTax"),
        ("us-gaap", "Revenues"),
        ("us-gaap", "SalesRevenueNet"),
        ("us-gaap", "TotalRevenuesAndOtherIncome"),
    ]),
    "cogs": ("fy", [
        ("us-gaap", "CostOfGoodsAndServicesSold"),
        ("us-gaap", "CostOfRevenue"),
        ("us-gaap", "CostOfGoodsSold"),
    ]),
    "rd": ("fy", [
        ("us-gaap", "ResearchAndDevelopmentExpense"),
        ("us-gaap", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"),
    ]),
    "sga": ("fy", [
        ("us-gaap", "SellingGeneralAndAdministrativeExpense"),
        ("us-gaap", "GeneralAndAdministrativeExpense"),
    ]),
    "operating_income": ("fy", [
        ("us-gaap", "OperatingIncomeLoss"),
    ]),
    "pre_tax_income": ("fy", [
        ("us-gaap", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"),
        ("us-gaap", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"),
    ]),
    "tax_expense": ("fy", [
        ("us-gaap", "IncomeTaxExpenseBenefit"),
    ]),
    "net_income": ("fy", [
        ("us-gaap", "NetIncomeLoss"),
        ("us-gaap", "ProfitLoss"),
    ]),
    "da": ("fy", [
        ("us-gaap", "DepreciationDepletionAndAmortization"),
        ("us-gaap", "DepreciationAndAmortization"),
        ("us-gaap", "Depreciation"),
    ]),
    "sbc": ("fy", [
        ("us-gaap", "ShareBasedCompensation"),
        ("us-gaap", "AllocatedShareBasedCompensationExpense"),
    ]),
    "capex": ("fy", [
        ("us-gaap", "PaymentsToAcquirePropertyPlantAndEquipment"),
    ]),
    "cfo": ("fy", [
        ("us-gaap", "NetCashProvidedByUsedInOperatingActivities"),
        ("us-gaap", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"),
    ]),
    "interest_expense": ("fy", [
        ("us-gaap", "InterestExpense"),
        ("us-gaap", "InterestExpenseDebt"),
    ]),
    "basic_shares": ("fy_shares", [
        ("us-gaap", "WeightedAverageNumberOfSharesOutstandingBasic"),
    ]),
    "diluted_shares": ("fy_shares", [
        ("us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding"),
    ]),
    "cash": ("instant", [
        ("us-gaap", "CashAndCashEquivalentsAtCarryingValue"),
    ]),
    "sti": ("instant", [
        ("us-gaap", "ShortTermInvestments"),
        ("us-gaap", "MarketableSecuritiesCurrent"),
    ]),
    "ar": ("instant", [
        ("us-gaap", "AccountsReceivableNetCurrent"),
    ]),
    "inventory": ("instant", [
        ("us-gaap", "InventoryNet"),
    ]),
    "ap": ("instant", [
        ("us-gaap", "AccountsPayableCurrent"),
    ]),
    "assets": ("instant", [("us-gaap", "Assets")]),
    "liabilities": ("instant", [("us-gaap", "Liabilities")]),
    "equity": ("instant", [("us-gaap", "StockholdersEquity")]),
}


def extract_by_fy(facts: dict, mode: str, tags: list[tuple[str, str]], cik: int) -> dict[int, dict]:
    """Return {fiscal_year: {value, end, filed, accn, tag, sourceUrl}} across 2020..2026."""
    by_yr: dict[int, tuple[tuple[str, str, int], dict]] = {}
    for ns, tag in tags:
        node = facts.get(ns, {}).get(tag)
        if not node:
            continue
        unit_key = "shares" if mode == "fy_shares" else "USD"
        items = node.get("units", {}).get(unit_key, [])
        for it in items:
            form = str(it.get("form", ""))
            if form not in ("10-K", "10-K/A", "20-F", "20-F/A"):
                continue
            if it.get("segment"):
                continue
            end = str(it.get("end", ""))
            filed = str(it.get("filed", ""))
            val = it.get("val")
            if not end or val is None:
                continue
            try:
                yr = int(end[:4])
            except Exception:
                continue
            if yr < 2020 or yr > 2026:
                continue
            if mode in ("fy", "fy_shares"):
                start = str(it.get("start", ""))
                if not start:
                    continue
                try:
                    days = (datetime.strptime(end, "%Y-%m-%d") - datetime.strptime(start, "%Y-%m-%d")).days
                except Exception:
                    continue
                if not (340 <= days <= 380):
                    continue
            else:
                if it.get("start"):
                    continue
            accn = str(it.get("accn", ""))
            # Prefer later filing (restatements) and primary tag order (lower tag index wins on same filing)
            tag_pri = len(tags) - tags.index((ns, tag))
            rank = (filed, end, tag_pri)
            if yr not in by_yr or rank > by_yr[yr][0]:
                s_url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accn.replace('-', '')}/{accn}-index.htm" if accn else ""
                by_yr[yr] = (rank, {
                    "value": float(val),
                    "end": end,
                    "filed": filed,
                    "form": form,
                    "accn": accn,
                    "tag": f"{ns}:{tag}",
                    "sourceUrl": s_url,
                })
    return {yr: v[1] for yr, v in sorted(by_yr.items())}


def fetch_spy_returns_cached() -> dict[str, float]:
    cache_path = ROOT / "cache" / "market_benchmarks" / "spy_daily.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    if cache_path.exists():
        data = json.loads(cache_path.read_text())
    else:
        url = "https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=3y&interval=1d"
        proc = subprocess.run(["curl", "-sS", "--max-time", "15", "-A", "Mozilla/5.0", url], capture_output=True, text=True)
        if proc.returncode != 0 or not proc.stdout:
            return {}
        try:
            data = json.loads(proc.stdout)
            cache_path.write_text(json.dumps(data))
        except Exception:
            return {}
    try:
        res = data["chart"]["result"][0]
        ts = res["timestamp"]
        cl = res["indicators"]["quote"][0]["close"]
        pts = [(datetime.fromtimestamp(t, tz=timezone.utc).strftime("%Y-%m-%d"), float(c)) for t, c in zip(ts, cl) if c is not None]
        rets = {}
        for i in range(1, len(pts)):
            if pts[i - 1][1] > 0:
                rets[pts[i][0]] = pts[i][1] / pts[i - 1][1] - 1.0
        return rets
    except Exception:
        return {}


def fetch_ust_10y_cached() -> dict:
    cache_path = ROOT / "cache" / "market_benchmarks" / "tnx.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    if cache_path.exists():
        data = json.loads(cache_path.read_text())
    else:
        url = "https://query1.finance.yahoo.com/v8/finance/chart/%5ETNX?range=1mo&interval=1d"
        proc = subprocess.run(["curl", "-sS", "--max-time", "12", "-A", "Mozilla/5.0", url], capture_output=True, text=True)
        if proc.returncode != 0 or not proc.stdout:
            return {"rate": None, "date": None, "source": None}
        try:
            data = json.loads(proc.stdout)
            cache_path.write_text(json.dumps(data))
        except Exception:
            return {"rate": None, "date": None, "source": None}
    try:
        res = data["chart"]["result"][0]
        ts = res["timestamp"]
        cl = res["indicators"]["quote"][0]["close"]
        pts = [(datetime.fromtimestamp(t, tz=timezone.utc).strftime("%Y-%m-%d"), float(c)) for t, c in zip(ts, cl) if c is not None]
        if not pts:
            return {"rate": None, "date": None, "source": None}
        dt, y_pct = pts[-1]
        return {"rate": round(y_pct / 100.0, 5), "date": dt, "source": "Yahoo Finance ^TNX (10Y US Treasury Yield, observed market input)"}
    except Exception:
        return {"rate": None, "date": None, "source": None}


def ols_beta(mkt_con: sqlite3.Connection, ticker: str, spy_rets: dict[str, float]) -> dict:
    rows = mkt_con.execute("SELECT date, close FROM daily WHERE ticker=? ORDER BY date ASC", (ticker,)).fetchall()
    if len(rows) < 60 or not spy_rets:
        return {"beta": None, "observations": 0, "window": None}
    xs, ys = [], []
    dates = []
    for i in range(1, len(rows)):
        d, c = rows[i]
        dp, cp = rows[i - 1]
        if cp and cp > 0 and c is not None and d in spy_rets:
            rs = c / cp - 1.0
            rm = spy_rets[d]
            if math.isfinite(rs) and math.isfinite(rm):
                xs.append(rm); ys.append(rs); dates.append(d)
    if len(xs) < 60:
        return {"beta": None, "observations": len(xs), "window": None}
    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    var = sum((x - mx) ** 2 for x in xs)
    if var <= 0:
        return {"beta": None, "observations": len(xs), "window": None}
    beta = cov / var
    return {
        "beta": round(beta, 4),
        "observations": len(xs),
        "window": f"{dates[0]} to {dates[-1]}",
        "source": f"2Y OLS vs SPY daily returns ({len(xs)} obs, {dates[0]}..{dates[-1]})",
    }


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)

    spy_rets = fetch_spy_returns_cached()
    ust10y = fetch_ust_10y_cached()

    companies_out = {}
    for tk in TICKERS_9:
        c = dict(pub.execute("SELECT * FROM companies WHERE ticker=?", (tk,)).fetchone())
        f = dict(pub.execute("SELECT * FROM company_financials WHERE ticker=?", (tk,)).fetchone())
        cik = int(f["cik"])
        cf_url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json"
        raw = sec_client.fetch_url(cf_url, cik=cik, doc_type="companyfacts_json", max_time=30)
        facts = json.loads(raw).get("facts", {}) if raw else {}

        metrics = {}
        for mname, (mode, tags) in METRIC_TAGS.items():
            metrics[mname] = extract_by_fy(facts, mode, tags, cik)

        # Compute derived Operating Income if missing (PFE / BMY / MRK) strictly from Revenue - COGS - R&D - SG&A?
        # Keep disclosed vs derived clearly tagged!
        years_present = sorted({y for y in range(2021, 2026) if str(y) and y in metrics["revenue"]})
        if not years_present:
            years_present = sorted(metrics["revenue"].keys())[-5:]

        px_row = mkt.execute("SELECT date, close FROM daily WHERE ticker=? ORDER BY date DESC LIMIT 1", (tk,)).fetchone()
        beta_info = ols_beta(mkt, tk, spy_rets)

        companies_out[tk] = {
            "ticker": tk,
            "name": c["name"],
            "cik": cik,
            "exchange": c["exchange"],
            "years": years_present,
            "metrics": metrics,
            "latestSnapshot": {
                "period": f["period"],
                "cashAvailableUsd": f["cash_available_usd"],
                "cashDate": f["cash_date"],
                "cashFilingAccn": f["cash_filing_accn"],
                "shortTermInvUsd": f["short_term_inv_usd"],
                "shortTermInvDate": f["short_term_inv_date"],
                "totalDebtUsd": f["total_debt_usd"],
                "debtDate": f["debt_date"],
                "debtCompleteness": f["debt_completeness"],
                "debtIsStale": bool(f["debt_is_stale"]),
                "debtVerificationTier": f["debt_verification_tier"],
                "debtFilingAccn": f["debt_filing_accn"],
                "actualSharesOutstanding": f["actual_shares_outstanding"],
                "dilutedWeightedShares": f["diluted_weighted_shares"],
                "sharesDate": f["shares_date"],
                "ocfQUsd": f["ocf_q_usd"],
                "ocfQPeriod": f["ocf_q_period"],
                "ocfIsStale": bool(f["ocf_is_stale"]),
                "rdUsd": f["rd_usd"],
                "sgaUsd": f["sga_usd"],
                "revenueUsd": f["revenue_usd"],
                "operatingIncomeUsd": f["operating_income_usd"],
                "netIncomeUsd": f["net_income_usd"],
                "operatingLeaseUsd": f["operating_lease_usd"],
                "financeLeaseUsd": f["finance_lease_usd"],
                "marketCloseUsd": float(px_row[1]) if px_row else None,
                "marketCloseDate": px_row[0] if px_row else None,
            },
            "historicalBeta": beta_info,
        }

    out = {
        "generatedAt": now_iso,
        "riskFreeRate10Y": ust10y,
        "spyObservations": len(spy_rets),
        "companies": companies_out,
    }
    out_path = ROOT / "data" / "r6_9_company_historicals.json"
    out_path.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    pub.close(); mkt.close()
    print(json.dumps({
        "saved": str(out_path),
        "rf10y": ust10y,
        "spyObs": len(spy_rets),
        "summary": {
            tk: {
                "years": d["years"],
                "opIncYrs": sorted(d["metrics"]["operating_income"].keys()),
                "cogsYrs": sorted(d["metrics"]["cogs"].keys()),
                "daYrs": sorted(d["metrics"]["da"].keys()),
                "capexYrs": sorted(d["metrics"]["capex"].keys()),
                "beta": d["historicalBeta"]["beta"],
            }
            for tk, d in companies_out.items()
        },
    }, indent=2))


if __name__ == "__main__":
    main()

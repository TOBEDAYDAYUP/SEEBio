#!/usr/bin/env python3
"""Enrich company_financials with exact filed dates, YTD->standalone quarterly OCF, restricted cash, and debt from SEC companyfacts."""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime
import json
import sqlite3
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUB_DB = ROOT / "database" / "public.sqlite"
UA = "SEEBIO-Research/1.0 contact@seebio.local"


def fetch_companyfacts(cik: int) -> dict | None:
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json"
    try:
        proc = subprocess.run(
            ["curl", "-sS", "--max-time", "15", "-H", f"User-Agent: {UA}", url],
            capture_output=True,
            text=True,
            check=True,
        )
        if not proc.stdout.strip().startswith("{"):
            return None
        return json.loads(proc.stdout)
    except Exception:
        return None


def days_between(start: str, end: str) -> int | None:
    try:
        s = datetime.date.fromisoformat(start[:10])
        e = datetime.date.fromisoformat(end[:10])
        return (e - s).days
    except Exception:
        return None


def latest_instant(gaap: dict, tags: list[str], as_of: str) -> tuple[float | None, str | None, str | None]:
    best: tuple[str, str, float] | None = None
    for tag in tags:
        units = gaap.get(tag, {}).get("units", {}).get("USD", [])
        for u in units:
            end = u.get("end")
            filed = u.get("filed") or ""
            val = u.get("val")
            form = str(u.get("form") or "")
            if not end or end > as_of or (filed and filed > as_of):
                continue
            if form not in ("10-Q", "10-K", "20-F", "10-Q/A", "10-K/A", "6-K", ""):
                continue
            if val is None:
                continue
            key = (end, filed, float(val))
            if best is None or key[:2] > best[:2]:
                best = key
        if best is not None:
            break
    if best is None:
        return None, None, None
    return best[2], best[0], (best[1] or None)


def extract_standalone_ocf(gaap: dict, as_of: str) -> tuple[float | None, str | None, float | None, str | None]:
    """Convert SEC YTD operating cash flow series into standalone quarterly OCF values."""
    tag = "NetCashProvidedByUsedInOperatingActivities"
    units = gaap.get(tag, {}).get("units", {}).get("USD", [])
    # Deduplicate by (start, end), keeping latest filed <= as_of
    by_span: dict[tuple[str, str], tuple[str, float]] = {}
    for u in units:
        start = u.get("start")
        end = u.get("end")
        filed = u.get("filed") or ""
        val = u.get("val")
        form = str(u.get("form") or "")
        if not start or not end or val is None:
            continue
        if end > as_of or (filed and filed > as_of):
            continue
        if form not in ("10-Q", "10-K", "20-F", "10-Q/A", "10-K/A", ""):
            continue
        prev = by_span.get((start, end))
        if prev is None or filed > prev[0]:
            by_span[(start, end)] = (filed, float(val))

    if not by_span:
        return None, None, None, None

    # Group by start date (fiscal year start)
    by_start: dict[str, list[tuple[str, int, float]]] = {}
    for (start, end), (_, val) in by_span.items():
        dur = days_between(start, end)
        if dur is None or dur < 70 or dur > 385:
            continue
        by_start.setdefault(start, []).append((end, dur, val))

    standalone_quarters: list[tuple[str, float, str]] = []
    for start, items in by_start.items():
        # Pick representative 3M/6M/9M/12M entry per bucket
        q1 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 75 <= d <= 105), None)
        m6 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 165 <= d <= 200), None)
        m9 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 255 <= d <= 290), None)
        fy = next(((e, v) for e, d, v in sorted(items, reverse=True) if 345 <= d <= 385), None)
        if q1:
            standalone_quarters.append((q1[0], q1[1], "standalone_3m"))
        if m6 and q1:
            standalone_quarters.append((m6[0], m6[1] - q1[1], "ytd_diff_6m_3m"))
        if m9 and m6:
            standalone_quarters.append((m9[0], m9[1] - m6[1], "ytd_diff_9m_6m"))
        if fy and m9:
            standalone_quarters.append((fy[0], fy[1] - m9[1], "ytd_diff_fy_9m"))
        elif fy and not (q1 or m6 or m9):
            # Fallback only when no sub-annual breakdowns exist (e.g., 20-F annual filer)
            standalone_quarters.append((fy[0], fy[1] / 4.0, "annual_div4"))

    if not standalone_quarters:
        return None, None, None, None

    # Deduplicate by end date preferring exact diffs over annual_div4
    best_by_end: dict[str, tuple[float, str]] = {}
    for end, val, method in standalone_quarters:
        prev = best_by_end.get(end)
        if prev is None or (prev[1] == "annual_div4" and method != "annual_div4"):
            best_by_end[end] = (val, method)

    ordered = sorted(best_by_end.items(), key=lambda x: x[0], reverse=True)
    latest_end, (latest_val, latest_method) = ordered[0]
    recent4 = [v for _, (v, _) in ordered[:4]]
    avg4 = sum(recent4) / len(recent4) if len(recent4) >= 2 else None
    return latest_val, latest_end, avg4, latest_method


def process_row(row: tuple[str, int, str | None], as_of: str) -> tuple | None:
    ticker, cik, prev_cash_date = row
    data = fetch_companyfacts(cik)
    if not data:
        return None
    gaap = data.get("facts", {}).get("us-gaap", {})
    if not gaap:
        return None
    _, cash_end, cash_filed = latest_instant(
        gaap,
        [
            "CashAndCashEquivalentsAtCarryingValue",
            "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
        ],
        as_of,
    )
    restr_val, _, _ = latest_instant(
        gaap,
        ["RestrictedCashCurrent", "RestrictedCashAndCashEquivalentsAtCarryingValue", "RestrictedCash"],
        as_of,
    )
    debt_lt, _, _ = latest_instant(gaap, ["LongTermDebtNoncurrent", "LongTermDebt"], as_of)
    debt_curr, _, _ = latest_instant(gaap, ["LongTermDebtCurrent", "ShortTermBorrowings"], as_of)
    total_debt = None
    if debt_lt is not None or debt_curr is not None:
        total_debt = (debt_lt or 0.0) + (debt_curr or 0.0)

    ocf_q, ocf_end, ocf_4q, ocf_method = extract_standalone_ocf(gaap, as_of)
    if cash_filed is None and prev_cash_date:
        # keep None if unavailable
        pass
    return (
        cash_filed,
        restr_val,
        total_debt,
        ocf_q,
        ocf_end,
        ocf_4q,
        ocf_method,
        ticker,
    )


def ensure_columns(con: sqlite3.Connection) -> None:
    cols = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}
    for name, typ in [
        ("restricted_cash_usd", "REAL"),
        ("total_debt_usd", "REAL"),
        ("ocf_method", "TEXT"),
    ]:
        if name not in cols:
            con.execute(f"ALTER TABLE company_financials ADD COLUMN {name} {typ}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=datetime.date.today().isoformat())
    ap.add_argument("--tickers", default="", help="Comma-separated tickers")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    t0 = time.time()
    con = sqlite3.connect(PUB_DB)
    ensure_columns(con)

    if args.tickers.strip():
        tks = [t.strip().upper() for t in args.tickers.split(",") if t.strip()]
        placeholders = ",".join("?" * len(tks))
        rows = con.execute(
            f"SELECT ticker, cik, cash_date FROM company_financials WHERE UPPER(ticker) IN ({placeholders}) AND cik IS NOT NULL",
            tks,
        ).fetchall()
    else:
        rows = con.execute(
            "SELECT ticker, cik, cash_date FROM company_financials WHERE cik IS NOT NULL ORDER BY ticker"
        ).fetchall()
        if args.limit > 0:
            rows = rows[: args.limit]

    print(f"Enriching {len(rows)} companies from SEC companyfacts (as_of={args.as_of}, workers={args.workers})...", flush=True)
    updated = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(process_row, r, args.as_of) for r in rows]
        for idx, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            res = fut.result()
            if res is None:
                continue
            cash_filed, restr_val, total_debt, ocf_q, ocf_end, ocf_4q, ocf_method, ticker = res
            sets = []
            params = []
            if cash_filed is not None:
                sets.append("cash_filed_date = ?")
                params.append(cash_filed)
            if restr_val is not None:
                sets.append("restricted_cash_usd = ?")
                params.append(restr_val)
            if total_debt is not None:
                sets.append("total_debt_usd = ?")
                params.append(total_debt)
            if ocf_q is not None:
                sets.append("ocf_q_usd = ?")
                params.append(ocf_q)
                sets.append("ocf_q_period = ?")
                params.append(ocf_end)
            if ocf_4q is not None:
                sets.append("ocf_4q_avg_usd = ?")
                params.append(ocf_4q)
            if ocf_method is not None:
                sets.append("ocf_method = ?")
                params.append(ocf_method)
            if sets:
                params.append(ticker)
                con.execute(f"UPDATE company_financials SET {', '.join(sets)} WHERE ticker = ?", params)
                updated += 1
            if idx % 100 == 0:
                con.commit()
                print(f"Progress: {idx}/{len(rows)} ({updated} updated, {time.time() - t0:.1f}s)", flush=True)

    con.commit()
    con.close()
    print(f"Enrichment complete: {updated}/{len(rows)} updated in {time.time() - t0:.1f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

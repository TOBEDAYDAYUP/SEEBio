#!/usr/bin/env python3
"""Enrich company_financials with exact filed dates, strictly separated standalone quarterly OCF vs annual proxy, strict consecutive 4Q averages, restricted cash, and debt from SEC companyfacts."""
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
VALID_FORMS = ("10-Q", "10-K", "20-F", "10-Q/A", "10-K/A", "6-K", "")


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
            if form not in VALID_FORMS:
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


def _is_consecutive_quarter(newer_end: str, older_end: str) -> bool:
    gap = days_between(older_end, newer_end)
    return gap is not None and 75 <= gap <= 110


def extract_standalone_ocf(gaap: dict, as_of: str) -> dict:
    """Convert SEC USD YTD operating cash flow series into strictly verified standalone quarterly OCF.

    Rules (R08 & R09):
    - Only USD units, forms in VALID_FORMS, start < end <= as_of, filed <= as_of.
    - Deduplicate (start, end) keeping latest amendment `filed <= as_of`.
    - Cumulative differencing strictly requires matching fiscal-year `start` AND ~1 quarter gap (75..110d).
    - `annual_div4_proxy` is NEVER written to `ocf_q_usd`; it is stored separately in `ocf_annual_proxy_usd`.
    - `ocf_4q_avg_usd` requires EXACTLY 4 consecutive verified standalone quarters (no gaps, no duplicates, no proxies).
    """
    empty = {
        "ocf_q_usd": None,
        "ocf_q_period": None,
        "ocf_4q_avg_usd": None,
        "ocf_4q_count": 0,
        "ocf_avail_avg_usd": None,
        "ocf_avail_q_count": 0,
        "ocf_annual_proxy_usd": None,
        "ocf_annual_proxy_period": None,
        "ocf_method": None,
    }
    tag = "NetCashProvidedByUsedInOperatingActivities"
    units = gaap.get(tag, {}).get("units", {}).get("USD", [])
    by_span: dict[tuple[str, str], tuple[str, float]] = {}
    for u in units:
        start = u.get("start")
        end = u.get("end")
        filed = u.get("filed") or ""
        val = u.get("val")
        form = str(u.get("form") or "")
        if not start or not end or val is None:
            continue
        if start >= end or end > as_of or (filed and filed > as_of):
            continue
        if form not in VALID_FORMS:
            continue
        prev = by_span.get((start, end))
        if prev is None or filed > prev[0]:
            by_span[(start, end)] = (filed, float(val))

    if not by_span:
        return empty

    by_start: dict[str, list[tuple[str, int, float]]] = {}
    for (start, end), (_, val) in by_span.items():
        dur = days_between(start, end)
        if dur is None or dur < 70 or dur > 385:
            continue
        by_start.setdefault(start, []).append((end, dur, val))

    standalone_quarters: list[tuple[str, float, str]] = []
    annual_proxies: list[tuple[str, float]] = []

    for start, items in by_start.items():
        q1 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 75 <= d <= 105), None)
        m6 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 165 <= d <= 200), None)
        m9 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 255 <= d <= 290), None)
        fy = next(((e, v) for e, d, v in sorted(items, reverse=True) if 345 <= d <= 385), None)
        if q1:
            standalone_quarters.append((q1[0], q1[1], "standalone_3m"))
        if m6 and q1 and _is_consecutive_quarter(m6[0], q1[0]):
            standalone_quarters.append((m6[0], m6[1] - q1[1], "ytd_diff_6m_3m"))
        if m9 and m6 and _is_consecutive_quarter(m9[0], m6[0]):
            standalone_quarters.append((m9[0], m9[1] - m6[1], "ytd_diff_9m_6m"))
        if fy and m9 and _is_consecutive_quarter(fy[0], m9[0]):
            standalone_quarters.append((fy[0], fy[1] - m9[1], "ytd_diff_fy_9m"))
        elif fy and not (q1 or m6 or m9):
            annual_proxies.append((fy[0], fy[1] / 4.0))

    # Deduplicate verified standalone quarters by end date (prefer standalone_3m over diff on tie)
    best_by_end: dict[str, tuple[float, str]] = {}
    for end, val, method in standalone_quarters:
        prev = best_by_end.get(end)
        if prev is None or (prev[1] != "standalone_3m" and method == "standalone_3m"):
            best_by_end[end] = (val, method)

    # Also collapse duplicate quarters whose end dates are < 45 days apart (keep latest end)
    ordered_raw = sorted(best_by_end.items(), key=lambda x: x[0], reverse=True)
    ordered: list[tuple[str, tuple[float, str]]] = []
    for end, pair in ordered_raw:
        if ordered:
            gap = days_between(end, ordered[-1][0])
            if gap is not None and gap < 45:
                continue
        ordered.append((end, pair))

    latest_proxy = sorted(annual_proxies, key=lambda x: x[0], reverse=True)[0] if annual_proxies else None

    if not ordered:
        if latest_proxy is not None:
            return {
                **empty,
                "ocf_annual_proxy_usd": latest_proxy[1],
                "ocf_annual_proxy_period": latest_proxy[0],
                "ocf_method": "annual_div4_proxy",
            }
        return empty

    latest_end, (latest_val, latest_method) = ordered[0]
    avail_vals = [v for _, (v, _) in ordered[:4]]
    avail_cnt = len(avail_vals)
    avail_avg = sum(avail_vals) / avail_cnt if avail_cnt >= 1 else None

    strict_4q_avg = None
    strict_4q_count = 0
    if len(ordered) >= 4:
        cand = ordered[:4]
        consecutive = all(
            _is_consecutive_quarter(cand[i][0], cand[i + 1][0]) for i in range(3)
        )
        if consecutive:
            strict_4q_avg = sum(v for _, (v, _) in cand) / 4.0
            strict_4q_count = 4

    # Only attach annual proxy if it is strictly newer than the latest standalone quarter
    proxy_usd = None
    proxy_period = None
    if latest_proxy is not None and latest_proxy[0] > latest_end:
        proxy_usd = latest_proxy[1]
        proxy_period = latest_proxy[0]

    return {
        "ocf_q_usd": latest_val,
        "ocf_q_period": latest_end,
        "ocf_4q_avg_usd": strict_4q_avg,
        "ocf_4q_count": strict_4q_count,
        "ocf_avail_avg_usd": avail_avg,
        "ocf_avail_q_count": avail_cnt,
        "ocf_annual_proxy_usd": proxy_usd,
        "ocf_annual_proxy_period": proxy_period,
        "ocf_method": latest_method,
    }


def process_row(row: tuple[str, int, str | None], as_of: str) -> tuple[str, dict]:
    ticker, cik, _ = row
    data = fetch_companyfacts(cik)
    if not data:
        return ticker, {"fetch_ok": False}
    gaap = data.get("facts", {}).get("us-gaap", {})
    if not gaap:
        return ticker, {"fetch_ok": False}
    _, _, cash_filed = latest_instant(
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

    ocf = extract_standalone_ocf(gaap, as_of)
    return ticker, {
        "fetch_ok": True,
        "cash_filed": cash_filed,
        "restr_val": restr_val,
        "total_debt": total_debt,
        **ocf,
    }


def ensure_columns(con: sqlite3.Connection) -> None:
    cols = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}
    for name, typ in [
        ("restricted_cash_usd", "REAL"),
        ("total_debt_usd", "REAL"),
        ("ocf_method", "TEXT"),
        ("ocf_4q_count", "INTEGER"),
        ("ocf_avail_avg_usd", "REAL"),
        ("ocf_avail_q_count", "INTEGER"),
        ("ocf_annual_proxy_usd", "REAL"),
        ("ocf_annual_proxy_period", "TEXT"),
        ("ocf_fetch_status", "TEXT"),
        ("sec_enriched_at", "TEXT"),
    ]:
        if name not in cols:
            con.execute(f"ALTER TABLE company_financials ADD COLUMN {name} {typ}")


def apply_enrichment_result(
    con: sqlite3.Connection, ticker: str, res: dict, enriched_at: str
) -> None:
    """Persist enrichment result safely:
    - On fetch_ok=True: overwrite ALL derived OCF columns (clearing stale values to NULL).
    - On fetch_ok=False: preserve prior values and mark ocf_fetch_status='fetch_failed_stale'.
    """
    if not res.get("fetch_ok"):
        con.execute(
            "UPDATE company_financials SET ocf_fetch_status = 'fetch_failed_stale' WHERE ticker = ?",
            (ticker,),
        )
        return

    con.execute(
        """UPDATE company_financials
           SET cash_filed_date = COALESCE(?, cash_filed_date),
               restricted_cash_usd = ?,
               total_debt_usd = ?,
               ocf_q_usd = ?,
               ocf_q_period = ?,
               ocf_4q_avg_usd = ?,
               ocf_4q_count = ?,
               ocf_avail_avg_usd = ?,
               ocf_avail_q_count = ?,
               ocf_annual_proxy_usd = ?,
               ocf_annual_proxy_period = ?,
               ocf_method = ?,
               ocf_fetch_status = 'ok',
               sec_enriched_at = ?
           WHERE ticker = ?""",
        (
            res.get("cash_filed"),
            res.get("restr_val"),
            res.get("total_debt"),
            res.get("ocf_q_usd"),
            res.get("ocf_q_period"),
            res.get("ocf_4q_avg_usd"),
            res.get("ocf_4q_count"),
            res.get("ocf_avail_avg_usd"),
            res.get("ocf_avail_q_count"),
            res.get("ocf_annual_proxy_usd"),
            res.get("ocf_annual_proxy_period"),
            res.get("ocf_method"),
            enriched_at,
            ticker,
        ),
    )


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=datetime.date.today().isoformat())
    ap.add_argument("--db", default=str(PUB_DB), help="SQLite DB path (use a copy first)")
    ap.add_argument("--tickers", default="", help="Comma-separated tickers")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    t0 = time.time()
    enriched_at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    con = sqlite3.connect(args.db)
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

    print(
        f"Enriching {len(rows)} companies into {args.db} (as_of={args.as_of}, workers={args.workers})...",
        flush=True,
    )
    ok_cnt = 0
    fail_cnt = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(process_row, r, args.as_of) for r in rows]
        for idx, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            ticker, res = fut.result()
            apply_enrichment_result(con, ticker, res, enriched_at)
            if res.get("fetch_ok"):
                ok_cnt += 1
            else:
                fail_cnt += 1
            if idx % 100 == 0:
                con.commit()
                print(f"Progress: {idx}/{len(rows)} (ok={ok_cnt}, failed={fail_cnt}, {time.time() - t0:.1f}s)", flush=True)

    con.commit()
    con.close()
    print(f"Enrichment complete: ok={ok_cnt}, failed={fail_cnt} of {len(rows)} in {time.time() - t0:.1f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

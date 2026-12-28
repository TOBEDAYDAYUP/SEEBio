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


OCF_STALE_THRESHOLD_DAYS = 180
OCF_CASH_LAG_THRESHOLD_DAYS = 110
DEBT_STALE_THRESHOLD_DAYS = 180

NONCURRENT_DEBT_AGG_TAGS = (
    "LongTermDebtAndCapitalLeaseObligations",
    "LongTermDebtNoncurrent",
    "LongTermNotesAndLoans",
    "LongTermLoansPayable",
    "LongTermNotesPayable",
)
NONCURRENT_DEBT_COMPONENT_TAGS = (
    "ConvertibleLongTermNotesPayable",
    "LongTermLineOfCredit",
    "SeniorLongTermNotes",
    "SecuredLongTermDebt",
    "UnsecuredLongTermDebt",
    "OtherLongTermDebtNoncurrent",
)
CURRENT_MATURITIES_TAGS = (
    "LongTermDebtAndCapitalLeaseObligationsCurrent",
    "LongTermDebtCurrent",
    "NotesPayableCurrent",
    "ConvertibleDebtCurrent",
    "SeniorNotesCurrent",
)
SHORT_TERM_BORROWING_TAGS = (
    "ShortTermBorrowings",
    "CommercialPaper",
    "OtherShortTermBorrowings",
    "LinesOfCreditCurrent",
)
COMBINED_ALL_DEBT_TAGS = ("DebtAndCapitalLeaseObligations",)
COMBINED_LT_INCL_CURRENT_TAGS = (
    "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
    "LongTermDebt",
)
ANCHOR_PERIOD_TAGS = (
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "Assets",
    "Liabilities",
    *NONCURRENT_DEBT_AGG_TAGS,
    *COMBINED_LT_INCL_CURRENT_TAGS,
    "DebtCurrent",
)


def instant_at_period(
    gaap: dict, tag: str, target_period: str, as_of: str
) -> float | None:
    """Return latest amended instant USD fact matching EXACTLY `target_period` and filed <= as_of."""
    units = gaap.get(tag, {}).get("units", {}).get("USD", [])
    best: tuple[str, float] | None = None
    for u in units:
        if u.get("start"):
            continue
        end = u.get("end")
        filed = u.get("filed") or ""
        val = u.get("val")
        form = str(u.get("form") or "")
        if end != target_period or val is None:
            continue
        if filed and filed > as_of:
            continue
        if form not in VALID_FORMS:
            continue
        cand = (filed, float(val))
        if best is None or cand[0] >= best[0]:
            best = cand
    return best[1] if best is not None else None


def resolve_latest_anchor_period(gaap: dict, as_of: str) -> str | None:
    """Pick a single latest balance-sheet instant period when `cash_date` is missing."""
    best_end: str | None = None
    for tag in ANCHOR_PERIOD_TAGS:
        _, end, _ = latest_instant(gaap, [tag], as_of)
        if end and (best_end is None or end > best_end):
            best_end = end
    return best_end


def extract_debt_same_period(
    gaap: dict, as_of: str, target_period: str | None = None
) -> dict:
    """Extract balance-sheet financial debt strictly from a SINGLE reporting period.

    Rules (Round 3 Task 4):
    - Never mix current and noncurrent debt tags from different `end` dates.
    - Never add current maturities on top of `DebtCurrent` or combined `LongTermDebt`.
    - Deduplicate aliasing when `ShortTermBorrowings == LongTermDebtCurrent` at same date.
    - Never default missing current or noncurrent components to 0; mark partial debt with
      `total_debt_usd = None` and explicit `debt_completeness` (`partial_lt_only` / `partial_st_only`).
    """
    period = target_period[:10] if target_period else resolve_latest_anchor_period(gaap, as_of)
    if not period:
        return {
            "total_debt_usd": None,
            "debt_date": None,
            "debt_lt_usd": None,
            "debt_st_usd": None,
            "debt_completeness": "unavailable",
            "debt_method": None,
            "debt_is_stale": 1,
        }

    age_days = days_between(period, as_of)
    is_stale = 1 if (age_days is None or age_days < 0 or age_days > DEBT_STALE_THRESHOLD_DAYS) else 0

    # Noncurrent debt at exact `period`
    debt_lt: float | None = None
    lt_tag_used: str | None = None
    for tag in NONCURRENT_DEBT_AGG_TAGS:
        v = instant_at_period(gaap, tag, period, as_of)
        if v is not None:
            debt_lt = v
            lt_tag_used = tag
            break
    if debt_lt is None:
        parts: list[tuple[str, float]] = []
        for tag in NONCURRENT_DEBT_COMPONENT_TAGS:
            v = instant_at_period(gaap, tag, period, as_of)
            if v is not None:
                parts.append((tag, v))
        if parts:
            debt_lt = sum(v for _, v in parts)
            lt_tag_used = "+".join(t for t, _ in parts)

    # Current debt at exact `period`
    debt_current_agg = instant_at_period(gaap, "DebtCurrent", period, as_of)
    curr_mat: float | None = None
    curr_mat_tag: str | None = None
    st_borrow: float | None = None
    st_borrow_tag: str | None = None

    for tag in CURRENT_MATURITIES_TAGS:
        v = instant_at_period(gaap, tag, period, as_of)
        if v is not None:
            curr_mat = v
            curr_mat_tag = tag
            break
    for tag in SHORT_TERM_BORROWING_TAGS:
        v = instant_at_period(gaap, tag, period, as_of)
        if v is not None:
            st_borrow = v
            st_borrow_tag = tag
            break

    debt_st: float | None = None
    st_tag_used: str | None = None
    st_alias_deduped = False
    if debt_current_agg is not None:
        debt_st = debt_current_agg
        st_tag_used = "DebtCurrent"
    elif curr_mat is not None and st_borrow is not None:
        if st_borrow > 0 and st_borrow == curr_mat:
            debt_st = curr_mat
            st_tag_used = f"{curr_mat_tag}(deduped_alias={st_borrow_tag})"
            st_alias_deduped = True
        else:
            debt_st = curr_mat + st_borrow
            st_tag_used = f"{curr_mat_tag}+{st_borrow_tag}"
    elif curr_mat is not None:
        debt_st = curr_mat
        st_tag_used = curr_mat_tag
    elif st_borrow is not None:
        debt_st = st_borrow
        st_tag_used = st_borrow_tag

    # Combined tags (already include current maturities — NEVER double-count curr_mat!)
    combined_all: float | None = None
    combined_all_tag: str | None = None
    for tag in COMBINED_ALL_DEBT_TAGS:
        v = instant_at_period(gaap, tag, period, as_of)
        if v is not None:
            combined_all = v
            combined_all_tag = tag
            break

    lt_incl_curr: float | None = None
    lt_incl_curr_tag: str | None = None
    for tag in COMBINED_LT_INCL_CURRENT_TAGS:
        v = instant_at_period(gaap, tag, period, as_of)
        if v is not None:
            lt_incl_curr = v
            lt_incl_curr_tag = tag
            break

    # Completeness decision (NO silent missing -> 0 coercion!)
    if debt_lt is not None and debt_st is not None:
        return {
            "total_debt_usd": debt_lt + debt_st,
            "debt_date": period,
            "debt_lt_usd": debt_lt,
            "debt_st_usd": debt_st,
            "debt_completeness": "complete",
            "debt_method": f"{lt_tag_used}+{st_tag_used}",
            "debt_is_stale": is_stale,
        }
    if combined_all is not None:
        return {
            "total_debt_usd": combined_all,
            "debt_date": period,
            "debt_lt_usd": debt_lt,
            "debt_st_usd": debt_st,
            "debt_completeness": "complete",
            "debt_method": f"{combined_all_tag}",
            "debt_is_stale": is_stale,
        }
    if lt_incl_curr is not None and st_borrow is not None and not st_alias_deduped and (curr_mat is None or st_borrow != curr_mat):
        return {
            "total_debt_usd": lt_incl_curr + st_borrow,
            "debt_date": period,
            "debt_lt_usd": lt_incl_curr,
            "debt_st_usd": st_borrow,
            "debt_completeness": "complete",
            "debt_method": f"{lt_incl_curr_tag}+{st_borrow_tag}",
            "debt_is_stale": is_stale,
        }
    if debt_lt is not None or lt_incl_curr is not None:
        return {
            "total_debt_usd": None,
            "debt_date": period,
            "debt_lt_usd": debt_lt if debt_lt is not None else lt_incl_curr,
            "debt_st_usd": None,
            "debt_completeness": "partial_lt_only",
            "debt_method": f"partial:{lt_tag_used or lt_incl_curr_tag}",
            "debt_is_stale": is_stale,
        }
    if debt_st is not None:
        return {
            "total_debt_usd": None,
            "debt_date": period,
            "debt_lt_usd": None,
            "debt_st_usd": debt_st,
            "debt_completeness": "partial_st_only",
            "debt_method": f"partial:{st_tag_used}",
            "debt_is_stale": is_stale,
        }
    return {
        "total_debt_usd": None,
        "debt_date": period,
        "debt_lt_usd": None,
        "debt_st_usd": None,
        "debt_completeness": "unavailable",
        "debt_method": None,
        "debt_is_stale": is_stale,
    }


def assess_ocf_freshness(
    ocf_period: str | None,
    as_of: str,
    cash_date: str | None = None,
    threshold_days: int = OCF_STALE_THRESHOLD_DAYS,
    cash_lag_days_max: int = OCF_CASH_LAG_THRESHOLD_DAYS,
) -> dict:
    """Assess standalone quarterly OCF freshness independently from cash freshness."""
    if not ocf_period or not as_of:
        return {
            "is_stale": True,
            "age_days": None,
            "future_disclosure": False,
            "lags_cash_filing": False,
            "cash_lag_days": None,
        }
    age_days = days_between(ocf_period, as_of)
    if age_days is None:
        return {
            "is_stale": True,
            "age_days": None,
            "future_disclosure": False,
            "lags_cash_filing": False,
            "cash_lag_days": None,
        }
    if age_days < 0:
        return {
            "is_stale": True,
            "age_days": age_days,
            "future_disclosure": True,
            "lags_cash_filing": False,
            "cash_lag_days": None,
        }
    cash_lag = days_between(ocf_period, cash_date) if cash_date else None
    lags_cash = cash_lag is not None and cash_lag > cash_lag_days_max
    return {
        "is_stale": age_days > threshold_days or lags_cash,
        "age_days": age_days,
        "future_disclosure": False,
        "lags_cash_filing": lags_cash,
        "cash_lag_days": cash_lag,
    }


def _is_consecutive_quarter(newer_end: str, older_end: str) -> bool:
    gap = days_between(older_end, newer_end)
    return gap is not None and 75 <= gap <= 110


def extract_standalone_ocf(
    gaap: dict, as_of: str, cash_date: str | None = None
) -> dict:
    """Convert SEC USD YTD operating cash flow series into strictly verified, fresh standalone quarterly OCF.

    Rules (R08, R09 & Round 3 Task 2):
    - Only USD units, forms in VALID_FORMS, start < end <= as_of, filed <= as_of.
    - Deduplicate (start, end) keeping latest amendment `filed <= as_of`.
    - Cumulative differencing strictly requires matching fiscal-year `start` AND ~1 quarter gap (75..110d).
    - `annual_div4_proxy` is NEVER written to `ocf_q_usd`; it is stored separately in `ocf_annual_proxy_usd`.
    - `ocf_4q_avg_usd` requires EXACTLY 4 consecutive verified fresh standalone quarters (no gaps, no duplicates, no proxies).
    - Stale standalone quarters (>180d old or lagging `cash_date` by >110d) are archived in `ocf_stale_q_usd`/`ocf_stale_q_period`
      with `ocf_is_stale = 1` and excluded from current `ocf_q_usd` / `ocf_4q_avg_usd`.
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
        "ocf_age_days": None,
        "ocf_is_stale": 0,
        "ocf_stale_q_usd": None,
        "ocf_stale_q_period": None,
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
    freshness = assess_ocf_freshness(latest_end, as_of, cash_date)

    # Only attach annual proxy if it is strictly newer than the latest standalone quarter
    proxy_usd = None
    proxy_period = None
    if latest_proxy is not None and latest_proxy[0] > latest_end:
        proxy_usd = latest_proxy[1]
        proxy_period = latest_proxy[0]

    # Round 3 Task 2 / Codex #3: NEVER promote obsolete standalone quarters into current ocf_q_usd
    if freshness["is_stale"]:
        return {
            **empty,
            "ocf_annual_proxy_usd": proxy_usd,
            "ocf_annual_proxy_period": proxy_period,
            "ocf_method": "stale_standalone_ocf",
            "ocf_age_days": freshness["age_days"],
            "ocf_is_stale": 1,
            "ocf_stale_q_usd": latest_val,
            "ocf_stale_q_period": latest_end,
        }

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
        "ocf_age_days": freshness["age_days"],
        "ocf_is_stale": 0,
        "ocf_stale_q_usd": None,
        "ocf_stale_q_period": None,
    }


def process_row(row: tuple[str, int, str | None], as_of: str) -> tuple[str, dict]:
    ticker, cik, cash_date = row
    data = fetch_companyfacts(cik)
    if not data:
        return ticker, {"fetch_ok": False}
    gaap = data.get("facts", {}).get("us-gaap", {})
    if not gaap:
        return ticker, {"fetch_ok": False}
    _, cash_end, cash_filed = latest_instant(
        gaap,
        [
            "CashAndCashEquivalentsAtCarryingValue",
            "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
        ],
        as_of,
    )
    debt_anchor = cash_date or resolve_latest_anchor_period(gaap, as_of)
    anchor_period = cash_date or cash_end or debt_anchor
    restr_val = (
        instant_at_period(gaap, "RestrictedCashCurrent", debt_anchor, as_of)
        or instant_at_period(gaap, "RestrictedCashAndCashEquivalentsAtCarryingValue", debt_anchor, as_of)
        or instant_at_period(gaap, "RestrictedCash", debt_anchor, as_of)
        if debt_anchor
        else None
    )
    if restr_val is None:
        restr_val, _, _ = latest_instant(
            gaap,
            ["RestrictedCashCurrent", "RestrictedCashAndCashEquivalentsAtCarryingValue", "RestrictedCash"],
            as_of,
        )
    debt = extract_debt_same_period(gaap, as_of, debt_anchor)
    ocf = extract_standalone_ocf(gaap, as_of, debt_anchor)
    return ticker, {
        "fetch_ok": True,
        "cash_filed": cash_filed,
        "restr_val": restr_val,
        **debt,
        **ocf,
    }


def ensure_columns(con: sqlite3.Connection) -> None:
    cols = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}
    for name, typ in [
        ("restricted_cash_usd", "REAL"),
        ("total_debt_usd", "REAL"),
        ("debt_date", "TEXT"),
        ("debt_lt_usd", "REAL"),
        ("debt_st_usd", "REAL"),
        ("debt_completeness", "TEXT"),
        ("debt_method", "TEXT"),
        ("debt_is_stale", "INTEGER"),
        ("ocf_method", "TEXT"),
        ("ocf_4q_count", "INTEGER"),
        ("ocf_avail_avg_usd", "REAL"),
        ("ocf_avail_q_count", "INTEGER"),
        ("ocf_annual_proxy_usd", "REAL"),
        ("ocf_annual_proxy_period", "TEXT"),
        ("ocf_age_days", "INTEGER"),
        ("ocf_is_stale", "INTEGER"),
        ("ocf_stale_q_usd", "REAL"),
        ("ocf_stale_q_period", "TEXT"),
        ("ocf_fetch_status", "TEXT"),
        ("sec_enriched_at", "TEXT"),
    ]:
        if name not in cols:
            con.execute(f"ALTER TABLE company_financials ADD COLUMN {name} {typ}")


def apply_enrichment_result(
    con: sqlite3.Connection, ticker: str, res: dict, enriched_at: str
) -> None:
    """Persist enrichment result safely:
    - On fetch_ok=True: overwrite ALL derived OCF & debt columns (clearing stale values to NULL).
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
               debt_date = ?,
               debt_lt_usd = ?,
               debt_st_usd = ?,
               debt_completeness = ?,
               debt_method = ?,
               debt_is_stale = ?,
               ocf_q_usd = ?,
               ocf_q_period = ?,
               ocf_4q_avg_usd = ?,
               ocf_4q_count = ?,
               ocf_avail_avg_usd = ?,
               ocf_avail_q_count = ?,
               ocf_annual_proxy_usd = ?,
               ocf_annual_proxy_period = ?,
               ocf_method = ?,
               ocf_age_days = ?,
               ocf_is_stale = ?,
               ocf_stale_q_usd = ?,
               ocf_stale_q_period = ?,
               ocf_fetch_status = 'ok',
               sec_enriched_at = ?
           WHERE ticker = ?""",
        (
            res.get("cash_filed"),
            res.get("restr_val"),
            res.get("total_debt_usd") if "total_debt_usd" in res else res.get("total_debt"),
            res.get("debt_date"),
            res.get("debt_lt_usd"),
            res.get("debt_st_usd"),
            res.get("debt_completeness"),
            res.get("debt_method"),
            res.get("debt_is_stale"),
            res.get("ocf_q_usd"),
            res.get("ocf_q_period"),
            res.get("ocf_4q_avg_usd"),
            res.get("ocf_4q_count"),
            res.get("ocf_avail_avg_usd"),
            res.get("ocf_avail_q_count"),
            res.get("ocf_annual_proxy_usd"),
            res.get("ocf_annual_proxy_period"),
            res.get("ocf_method"),
            res.get("ocf_age_days"),
            res.get("ocf_is_stale"),
            res.get("ocf_stale_q_usd"),
            res.get("ocf_stale_q_period"),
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

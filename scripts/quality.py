"""Check a candidate release against a known-good copy. No writes."""
from __future__ import annotations

import argparse
from datetime import date, timedelta
import json
from pathlib import Path
import sqlite3


def inspect(root: Path) -> dict:
    with sqlite3.connect((root / "public.sqlite").resolve().as_uri() + "?mode=ro", uri=True) as db:
        for name in ("trials", "market"):
            db.execute(f"attach ? as {name}", ((root / (name + ".sqlite")).resolve().as_uri() + "?mode=ro",))
        for schema in ("main", "trials", "market"):
            if db.execute(f"pragma {schema}.quick_check").fetchall() != [("ok",)]:
                raise ValueError("Corrupt database " + schema)
        pit_p = root / "pit.sqlite"
        if pit_p.exists():
            with sqlite3.connect(pit_p.resolve().as_uri() + "?mode=ro", uri=True) as pit:
                if pit.execute("pragma quick_check").fetchall() != [("ok",)]:
                    raise ValueError("Corrupt database pit")

        def scalar(sql: str):
            return db.execute(sql).fetchone()[0]

        return {
            "companies": scalar("select count(*) from companies"),
            "products": scalar("select count(*) from products"),
            "applicants": scalar("select count(distinct ticker) from products"),
            "catalog": scalar("select max(as_of) from metadata"),
            "financials": scalar("select count(*) from company_financials"),
            "revenue": scalar("select count(revenue_usd) from company_financials"),
            "trials": scalar("select count(*) from trials.trials where upper(ticker) in (select ticker from companies)"),
            "sponsors": scalar("select count(distinct upper(ticker)) from trials.trials where upper(ticker) in (select ticker from companies)"),
            "registry": scalar("select max(updated) from trials.trials"),
            "latest": scalar("select max(date) from daily"),
            "current": scalar("select count(*) from daily join companies using(ticker) where date=(select max(date) from daily)"),
            "bars": scalar("select count(*) from daily"),
            "filings": scalar("select count(*) from filings"),
            "filed": scalar("select max(date) from filings"),
        }


def check(before: dict, after: dict, job: str = "prices") -> list[str]:
    """Validate candidate release. Returns non-fatal warning list; raises ValueError on critical failure."""
    warnings: list[str] = []
    reg_advancing = bool(
        before.get("registry") and after.get("registry") and after["registry"] >= before["registry"]
    )
    for key, value in before.items():
        if key == "current" and after["latest"] > before["latest"]:
            if after["current"] < value:
                warnings.append(f"Daily current count fluctuation tolerated while latest date advanced: {value} -> {after['current']}")
            continue
        if key in ("sponsors", "trials") and reg_advancing and after[key] < value:
            # Allow natural trial completion turnover down to 98% floor while blocking upstream loss.
            if after[key] >= 0.98 * value:
                warnings.append(f"Natural registry turnover tolerated: {key} {value} -> {after[key]} (>= 98% floor)")
                continue
        if after[key] < value:
            raise ValueError(f"Coverage regression: {key} {value} -> {after[key]}")

    if after["current"] < 0.99 * after["companies"]:
        raise ValueError(f"Under 99% daily coverage ({after['current']}/{after['companies']})")

    latest_d = date.fromisoformat(after["latest"])
    if latest_d > date.today():
        raise ValueError(f"Future daily bars detected: {after['latest']} > {date.today().isoformat()}")
    # 5-day calendar window covers 3-day market holiday weekends cleanly.
    if latest_d < date.today() - timedelta(days=5):
        if job in ("prices", "all"):
            raise ValueError(f"Stale daily bars for '{job}': {after['latest']}")
        warnings.append(f"Market bars stale ({after['latest']}) — warning only for non-prices job '{job}'")
    return warnings


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("before_dir")
    ap.add_argument("after_dir")
    ap.add_argument("--job", default="prices", choices=["prices", "filings", "trials", "fda", "audit", "all"])
    args = ap.parse_args()
    before, after = inspect(Path(args.before_dir)), inspect(Path(args.after_dir))
    warns = check(before, after, job=args.job)
    print(json.dumps({"before": before, "after": after, "warnings": warns, "job": args.job}, indent=2))

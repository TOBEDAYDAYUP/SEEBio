"""Check a candidate release against a known-good copy. No writes."""
from pathlib import Path
import sqlite3, sys, json
from datetime import date, timedelta


def inspect(root):
    with sqlite3.connect((root/"public.sqlite").resolve().as_uri()+"?mode=ro",uri=True) as db:
        for name in ("trials","market"):
            db.execute(f"attach ? as {name}", ((root/(name+".sqlite")).resolve().as_uri()+"?mode=ro",))
        for schema in ("main","trials","market"):
            if db.execute(f"pragma {schema}.quick_check").fetchall() != [("ok",)]:
                raise ValueError("Corrupt database "+schema)
        def scalar(sql):
            return db.execute(sql).fetchone()[0]
        return {
            "companies":scalar("select count(*) from companies"),
            "products":scalar("select count(*) from products"),
            "applicants":scalar("select count(distinct ticker) from products"),
            "catalog":scalar("select max(as_of) from metadata"),
            "financials":scalar("select count(*) from company_financials"),
            "revenue":scalar("select count(revenue_usd) from company_financials"),
            "trials":scalar("select count(*) from trials.trials where upper(ticker) in (select ticker from companies)"),
            "sponsors":scalar("select count(distinct upper(ticker)) from trials.trials where upper(ticker) in (select ticker from companies)"),
            "registry":scalar("select max(updated) from trials.trials"),
            "latest":scalar("select max(date) from daily"),
            "current":scalar("select count(*) from daily join companies using(ticker) where date=(select max(date) from daily)"),
            "bars":scalar("select count(*) from daily"),
            "filings":scalar("select count(*) from filings"),
            "filed":scalar("select max(date) from filings"),
        }


def check(before, after):
    for key, value in before.items():
        if key == "current" and after["latest"] > before["latest"]:
            continue
        if after[key] < value:
            raise ValueError(f"Coverage regression: {key} {value} -> {after[key]}")
    if after["current"] < 0.99 * after["companies"]:
        raise ValueError("Under 99% daily coverage")
    if not date.today() - timedelta(days=4) <= date.fromisoformat(after["latest"]) <= date.today():
        raise ValueError("Stale or future daily bars")


if __name__ == "__main__":
    before, after = map(lambda x: inspect(Path(x)),sys.argv[1:3])
    print(json.dumps(dict(before=before,after=after),indent=2))
    check(before,after)

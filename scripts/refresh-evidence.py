"""Refresh Nasdaq issuer profiles and recent issuer disclosures. Retain previous data on upstream failure."""
import concurrent.futures
import datetime
import json
from pathlib import Path
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1] / "database"

def load(ticker, endpoint):
    url = f"https://api.nasdaq.com/api/company/{ticker}/{endpoint}"
    response = subprocess.check_output(["curl", "-fsS", "--max-time", "12", "-A", "Mozilla/5.0", url], stderr=subprocess.DEVNULL)
    data = json.loads(response)["data"]
    if not data:
        raise ValueError("Empty upstream data")
    return data

def records(ticker):
    profile = filings = None
    try:
        data = load(ticker, "company-profile")
        if data["Symbol"]["value"] == ticker:
            profile = tuple(data.get(k, {}).get("value") or "" for k in ("CompanyDescription","Industry","Region"))
    except (ValueError, KeyError, subprocess.SubprocessError):
        pass
    try:
        data = load(ticker, "sec-filings?limit=40")
        if data["symbol"] == ticker:
            filings = []
            for row in data.get("rows") or []:
                form = row["formType"]
                if form not in ("6-K","8-K","20-F","10-Q","10-K","40-F"): continue
                date = datetime.datetime.strptime(row["filed"], "%m/%d/%Y").date().isoformat()
                source = (row.get("view") or {}).get("htmlLink") or ""
                if source.startswith("https://"):
                    filings.append((ticker,date,form,source))
                if len(filings) >= 6: break
    except (ValueError, KeyError, subprocess.SubprocessError):
        filings = None
    return ticker, profile, filings

with sqlite3.connect(ROOT/"public.sqlite") as catalog:
    tickers = sys.argv[1:] or [r[0] for r in catalog.execute("select ticker from companies order by ticker")]
with sqlite3.connect(ROOT/"evidence.sqlite") as db, concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    db.executescript("create table if not exists profiles(ticker text primary key,description text, industry text, region text); create table if not exists disclosures(ticker text,date text,form text,source text primary key);")
    for ticker, profile, filings in pool.map(records, tickers):
        with db:
            if profile: db.execute("insert or replace into profiles values(?,?,?,?)",(ticker,*profile))
            if filings is not None:
                db.execute("delete from disclosures where ticker=?",(ticker,))
                db.executemany("insert or replace into disclosures values(?,?,?,?)",filings)
    print("Profiles and filings:",*[db.execute("select count(*) from "+t).fetchone()[0] for t in ("profiles","disclosures")])

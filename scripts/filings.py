"""Append issuer-verified EDGAR links without discarding prior observations."""
import json, sqlite3, subprocess, time, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]/"database"


def fetch(item):
    ticker, cik = item
    time.sleep(.7)
    try:
        raw = subprocess.check_output(["curl","-fsSL","--max-time","14","-A",
            "SEEBIO Research Workspace contact@seebio.org",
            f"https://data.sec.gov/submissions/CIK{cik:010d}.json"],stderr=subprocess.DEVNULL)
        data = json.loads(raw)
        if int(data["cik"]) != cik or ticker not in data["tickers"]:
            return None
        r = data["filings"]["recent"]
        rows = []
        for form,date,num,doc in zip(r["form"],r["filingDate"],r["accessionNumber"],r["primaryDocument"]):
            if form not in ("8-K","6-K","10-Q","10-K","20-F","40-F") or not re.fullmatch(r"[\w.-]+",doc):
                continue
            accession = num.replace("-","")
            if accession.isdigit():
                rows.append((ticker,date,form,f"https://www.sec.gov/Archives/edgar/data/{cik}/{accession}/{doc}"))
            if len(rows) == 10:
                break
        return rows
    except (ValueError,KeyError,TypeError,subprocess.SubprocessError):
        return None


if __name__ == "__main__":
    with sqlite3.connect(ROOT/"public.sqlite") as db:
        ids = db.execute("select ticker,cik from company_financials where cik > 0").fetchall()
    records = []
    with ThreadPoolExecutor(3) as pool:
        for result in pool.map(fetch,ids):
            if result is not None:
                records.append(result)
    print("SEC verified issuers",len(records),"of",len(ids),flush=True)
    if not ids or len(records) < .9*len(ids):
        raise RuntimeError("SEC coverage too low")
    with sqlite3.connect(ROOT/"market.sqlite") as db:
        db.executemany("insert or ignore into filings values(?,?,?,?)",
                       (row for group in records for row in group))
        print("New filings",db.total_changes)

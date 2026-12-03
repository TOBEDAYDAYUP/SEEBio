"""Refresh public-company daily USD close observations from a versioned Kaggle archive.

Run with python3 scripts/refresh-prices.py after refreshing the issuer database.
--symbols accepts a comma-separated override for a standalone research subset.
"""
import argparse
import csv
import datetime
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DATASET = "gabrieleraspani/s-and-p-500-historical-stock-price-data"
API = "https://api.kaggle.com/v1/datasets"
DATAFILE = "SP500_Historical_Data.csv"
AUTHOR = "Gabriele Raspani"
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"
RETAIN = 252


def download(url, byte_limit):
    request = urllib.request.Request(url, headers={"User-Agent": "SEEBIO research catalog/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        body = response.read(byte_limit + 1)
    if len(body) > byte_limit:
        raise ValueError("Provider response exceeded the archive size limit.")
    return body


def load_bars(raw, universe):
    by_symbol = {}
    today = datetime.datetime.now(datetime.timezone.utc).date()
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        item = archive.getinfo(DATAFILE)
        if item.file_size > 100_000_000:
            raise ValueError("CSV exceeds the import size limit.")
        with archive.open(item) as binary:
            rows = csv.DictReader(io.TextIOWrapper(binary, encoding="utf-8-sig"))
            if not {"Ticker", "Date", "Close"} <= set(rows.fieldnames or []):
                raise ValueError("CSV schema has changed.")
            for row in rows:
                symbol = row["Ticker"].strip().upper()
                if symbol not in universe:
                    continue
                if row["Close"].strip().lower() in ("", "nan", "null"):
                    continue
                day = datetime.date.fromisoformat(row["Date"])
                close = float(row["Close"])
                if day > today or close <= 0 or not math.isfinite(close):
                    raise ValueError(f"Invalid close for {symbol}, {day}")
                series = by_symbol.setdefault(symbol, {})
                if day in series and series[day] != close:
                    raise ValueError(f"Conflicting close for {symbol}, {day}")
                series[day] = close
    return by_symbol


def import_bars(target, by_symbol, metadata, version, raw):
    if not by_symbol:
        raise ValueError("No matching closes; existing database retained.")
    dates_url = f"https://www.kaggle.com/datasets/{DATASET}/versions/{version}"
    with sqlite3.connect(target, timeout=60) as db:
        db.execute("PRAGMA foreign_keys = ON")
        # Transactions also serialize simultaneous importers. Older archives never overwrite newer releases.
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS releases(
            version INTEGER PRIMARY KEY, source TEXT NOT NULL, author TEXT NOT NULL,
            license TEXT NOT NULL, license_url TEXT NOT NULL, sha256 TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS closes(
            symbol TEXT NOT NULL, day TEXT NOT NULL, close REAL NOT NULL CHECK(close>0),
            currency TEXT NOT NULL, version INTEGER NOT NULL REFERENCES releases(version),
            PRIMARY KEY(symbol, day)) WITHOUT ROWID""")
        db.execute("INSERT OR IGNORE INTO releases VALUES(?,?,?,?,?,?)",
                   (version, dates_url, AUTHOR, metadata["licenseName"], LICENSE_URL,
                    hashlib.sha256(raw).hexdigest()))
        for symbol, bars in by_symbol.items():
            db.executemany("""INSERT INTO closes VALUES(?,?,?,'USD',?)
                ON CONFLICT(symbol,day) DO UPDATE SET close=excluded.close,version=excluded.version
                WHERE excluded.version >= closes.version""",
                [(symbol, day.isoformat(), bars[day], version) for day in sorted(bars)[-RETAIN:]])
            db.execute("""DELETE FROM closes WHERE symbol=? AND day < (
                SELECT day FROM closes WHERE symbol=? ORDER BY day DESC LIMIT 1 OFFSET ?)""",
                (symbol, symbol, RETAIN-1))
        count, symbols, first, last = db.execute(
            "SELECT count(*),count(DISTINCT symbol),min(day),max(day) FROM closes"
        ).fetchone()
    print(f"{count} closes for {symbols} tickers, {first} through {last}. Source version {version}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbols", help="Comma-separated US listings")
    parser.add_argument("--version", type=int, help="Pin a source version, defaults to latest")
    parser.add_argument("--database", type=Path, default=ROOT / "database/prices.sqlite")
    args = parser.parse_args()
    if args.symbols:
        universe = {s.strip().upper() for s in args.symbols.split(",") if s.strip()}
    else:
        with sqlite3.connect((ROOT / "database/public.sqlite").as_uri() + "?mode=ro", uri=True) as public_db:
            universe = {row[0].upper() for row in public_db.execute("SELECT ticker FROM companies")}
    if not universe or any(not re.fullmatch(r"[A-Z0-9.^-]{1,16}", s) for s in universe):
        raise ValueError("Expected non-empty US issuer ticker symbols.")
    metadata = json.loads(download(f"{API}/view/{DATASET}", 2_000_000))
    if metadata.get("ref") != DATASET or "CC BY 4.0" not in metadata.get("licenseName", ""):
        raise ValueError("The provider dataset or license changed; review before importing.")
    version = args.version or int(metadata["currentVersionNumber"])
    raw = download(f"{API}/download/{DATASET}?datasetVersionNumber={version}", 40_000_000)
    import_bars(args.database, load_bars(raw, universe), metadata, version, raw)


if __name__ == "__main__":
    main()

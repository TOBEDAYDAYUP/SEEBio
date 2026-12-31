"""Incremental daily bars. Only append completed sessions, never erase history."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import json, math, sqlite3, subprocess, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "database"
NY = ZoneInfo("America/New_York")


def bars(symbol, payload, now):
    result = payload["chart"]["result"][0]
    meta = result["meta"]
    if meta["symbol"] != symbol or meta["currency"] != "USD":
        raise ValueError("wrong instrument")
    quote = result["indicators"]["quote"][0]
    source = f"https://finance.yahoo.com/quote/{symbol}/history/"
    rows = []
    for i, stamp in enumerate(result["timestamp"]):
        day = datetime.fromtimestamp(stamp, NY).date()
        if day.weekday() >= 5 or day > now.date() or (day == now.date() and now.hour < 17):
            continue
        o,h,l,c,v = [quote[k][i] for k in ("open","high","low","close","volume")]
        if not all(isinstance(x,(int,float)) and math.isfinite(x) and x > 0 for x in (o,h,l,c)):
            continue
        if not l <= min(o,c) <= max(o,c) <= h or not isinstance(v,int) or v < 0:
            continue
        rows.append((symbol,day.isoformat(),c,source,o,h,l,v))
    return rows


def fetch(symbol):
    time.sleep(.7)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1mo&interval=1d"
    try:
        raw = subprocess.check_output(["curl","--http1.1","-fsS","-A","Mozilla/5.0",
                                       "--max-time","12",url],stderr=subprocess.DEVNULL)
        return bars(symbol,json.loads(raw),datetime.now(NY))
    except (ValueError, TypeError, KeyError, IndexError, subprocess.SubprocessError):
        return []


def main():
    with sqlite3.connect(ROOT/"public.sqlite") as catalog:
        symbols = [r[0] for r in catalog.execute("select ticker from companies order by ticker")]
    missing = []
    with sqlite3.connect(ROOT/"market.sqlite", timeout=60) as db, ThreadPoolExecutor(4) as pool:
        for n,(symbol,rows) in enumerate(zip(symbols,pool.map(fetch,symbols)),1):
            if not rows:
                missing.append(symbol)
            db.executemany("insert or ignore into daily(ticker,date,close,source,open,high,low,volume) values(?,?,?,?,?,?,?,?)",rows)
            if n % 50 == 0:
                print(n, "failed",len(missing),"added",db.total_changes,flush=True)
                if n == 50 and len(missing) > 45:
                    raise RuntimeError("Quote provider unavailable")
        latest = db.execute("select max(date) from daily").fetchone()[0]
        current = db.execute("select ticker from daily where date=?",(latest,)).fetchall()
        behind = sorted(set(symbols)-{r[0] for r in current})
        max_dates = dict(db.execute("select ticker, max(date) from daily group by ticker").fetchall()) if behind else {}
        behind_last_dates = {t: max_dates.get(t) for t in behind}
        print(json.dumps(dict(latest=latest,behind=behind,behind_last_dates=behind_last_dates,failed=missing,added=db.total_changes)))
        if len(behind) > len(symbols)*.05 or len(missing) > len(symbols)*.05 or latest < (datetime.now(NY).date()-timedelta(days=4)).isoformat():
            raise RuntimeError("Incomplete or stale batch, rolling back")


if __name__ == "__main__":
    main()

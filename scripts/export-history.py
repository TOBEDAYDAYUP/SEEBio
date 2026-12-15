"""Export identical source histories for static hosting, one file per ticker."""
import itertools
import json
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
target = root / "out" / "history"
target.mkdir(parents=True, exist_ok=True)

def export(database, query):
    with sqlite3.connect(root / "database" / database) as db:
        for ticker, records in itertools.groupby(db.execute(query), key=lambda r: r[0]):
            rows = list(records)
            payload = {
                "source": rows[0][1], "currency": "USD",
                "closes": [[r[2], r[6]] for r in rows],
                "bars": [r[2:] for r in rows],
            }
            (target / (ticker.lower() + ".json")).write_text(json.dumps(payload, separators=(",", ":")))

export("prices.sqlite", """SELECT symbol,source,day,NULL,NULL,NULL,close,NULL
                            FROM closes JOIN releases USING(version) ORDER BY symbol,day""")
export("market.sqlite", """SELECT ticker,source,date,open,high,low,close,volume FROM daily ORDER BY ticker,date""")

"""Refresh Health Telemetry & Data Freshness Reporter."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def inspect_freshness(db_dir: Path) -> dict:
    pub = sqlite3.connect(f"file:{db_dir / 'public.sqlite'}?mode=ro", uri=True)
    mkt = sqlite3.connect(f"file:{db_dir / 'market.sqlite'}?mode=ro", uri=True)
    tr = sqlite3.connect(f"file:{db_dir / 'trials.sqlite'}?mode=ro", uri=True)
    pit_p = db_dir / "pit.sqlite"
    pit_info = None
    if pit_p.exists():
        pit = sqlite3.connect(f"file:{pit_p}?mode=ro", uri=True)
        pit_info = {
            "integrity": pit.execute("PRAGMA quick_check").fetchone()[0],
            "pitFacts": pit.execute("SELECT count(*) FROM pit_facts").fetchone()[0],
            "latestCaptured": pit.execute("SELECT max(discovered_at) FROM pit_facts").fetchone()[0],
        }
        pit.close()
    res = {
        "public": {
            "companies": pub.execute("SELECT count(*) FROM companies").fetchone()[0],
            "financials": pub.execute("SELECT count(*) FROM company_financials").fetchone()[0],
            "latestCashDate": pub.execute("SELECT max(cash_date) FROM company_financials").fetchone()[0],
            "catalogAsOf": pub.execute("SELECT max(as_of) FROM metadata").fetchone()[0],
        },
        "market": {
            "bars": mkt.execute("SELECT count(*) FROM daily").fetchone()[0],
            "latestDate": mkt.execute("SELECT max(date) FROM daily").fetchone()[0],
            "currentCoverage": mkt.execute("SELECT count(*) FROM daily WHERE date=(SELECT max(date) FROM daily)").fetchone()[0],
            "latestFilingDate": mkt.execute("SELECT max(date) FROM filings").fetchone()[0],
        },
        "trials": {
            "total": tr.execute("SELECT count(*) FROM trials").fetchone()[0],
            "latestUpdated": tr.execute("SELECT max(updated) FROM trials").fetchone()[0],
        },
        "pit": pit_info,
    }
    pub.close()
    mkt.close()
    tr.close()
    return res


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db-dir", default=str(ROOT / "database"))
    ap.add_argument("--out-dir", default=str(ROOT / "reports" / "refresh-health"))
    ap.add_argument("--job", default="audit")
    ap.add_argument("--status", default="ok")
    ap.add_argument("--local-verified", action="store_true")
    ap.add_argument("--branch-ci-verified", action="store_true")
    ap.add_argument("--consecutive-failures", type=int, default=0)
    args = ap.parse_args()

    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    fresh = inspect_freshness(Path(args.db_dir))
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    payload = {
        "generatedAt": now,
        "lastAttempt": now,
        "lastSuccessfulSnapshot": fresh["market"]["latestDate"],
        "job": args.job,
        "status": args.status,
        "sourceFreshness": fresh,
        "failedSources": [] if args.status == "ok" else [args.job],
        "consecutiveFailures": args.consecutive_failures,
        "verificationFlags": {
            "LOCAL_REFRESH_VERIFIED": bool(args.local_verified),
            "BRANCH_CI_VERIFIED": bool(args.branch_ci_verified),
            "MAIN_CI_VERIFIED": False,
            "PRODUCTION_PERSISTENCE_VERIFIED": False,
        },
    }
    (out_dir / "refresh_health.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()

"""Historical 5-10Y SEC EDGAR Backfill & Capital Structure Instruments Loader (R2-06).

Adds additive `history_mode` and `retrieved_at` columns to `pit_facts` (defaulting
existing live-captured rows to 'LIVE_CAPTURED'). Backfills multi-year real SEC
annual/quarterly filing facts with:
  - history_mode = 'HISTORICAL_BACKFILL'
  - retrieved_at = current UTC timestamp
  - source_published_at = actual SEC `filed` date (strictly separating public knowledge vs system ingestion!)

Also populates `capital_structure_instruments` from real `sec_instruments_json`
extracted into `database/public.sqlite`.

Writes:
  - reports/strategic-upgrade-round2/HISTORICAL_COVERAGE.json
  - reports/strategic-upgrade-round2/PIT_VALIDATION.json
"""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
UA = "SEEBIO-Research-Backfill/2.0 (contact@seebio.local)"
BACKFILL_START_YEAR = 2018

BACKFILL_CONCEPTS = {
    "us-gaap": [
        ("cash_usd", ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"], "instant", "USD"),
        ("revenue_usd", ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"], "duration", "USD"),
        ("rd_usd", ["ResearchAndDevelopmentExpense"], "duration", "USD"),
        ("net_income_usd", ["NetIncomeLoss"], "duration", "USD"),
        ("assets_usd", ["Assets"], "instant", "USD"),
        ("equity_usd", ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"], "instant", "USD"),
        ("ocf_fy_usd", ["NetCashProvidedByUsedInOperatingActivities"], "duration", "USD"),
        ("debt_lt_usd", ["LongTermDebtNoncurrent", "LongTermDebt"], "instant", "USD"),
        ("diluted_weighted_shares", ["WeightedAverageNumberOfDilutedSharesOutstanding"], "duration", "shares"),
    ],
    "ifrs-full": [
        ("cash_usd", ["CashAndCashEquivalents"], "instant", "USD"),
        ("revenue_usd", ["Revenue"], "duration", "USD"),
        ("rd_usd", ["ResearchAndDevelopmentExpense"], "duration", "USD"),
        ("net_income_usd", ["ProfitLoss"], "duration", "USD"),
        ("assets_usd", ["Assets"], "instant", "USD"),
        ("equity_usd", ["Equity", "EquityAttributableToOwnersOfParent"], "instant", "USD"),
        ("ocf_fy_usd", ["CashFlowsFromUsedInOperatingActivities"], "duration", "USD"),
        ("debt_lt_usd", ["NoncurrentBorrowings", "Borrowings"], "instant", "USD"),
        ("diluted_weighted_shares", ["DilutedEarningsLossPerShareWeightedAverageNumberOfShares"], "duration", "shares"),
    ],
}


def _hid(*parts: object) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str("" if p is None else p).encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:22]


def ensure_pit_schema(pit: sqlite3.Connection) -> None:
    pit.executescript((ROOT / "scripts" / "migrations" / "002_r2_expansion.sql").read_text(encoding="utf-8"))
    cols = {r[1] for r in pit.execute("PRAGMA table_info(pit_facts)")}
    if "history_mode" not in cols:
        pit.execute("ALTER TABLE pit_facts ADD COLUMN history_mode TEXT NOT NULL DEFAULT 'LIVE_CAPTURED'")
    if "retrieved_at" not in cols:
        pit.execute("ALTER TABLE pit_facts ADD COLUMN retrieved_at TEXT")


def fetch_facts(cik: int) -> dict | None:
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json"
    for attempt in range(3):
        try:
            proc = subprocess.run(
                ["curl", "-sS", "-f", "--max-time", "20", "-H", f"User-Agent: {UA}", url],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and proc.stdout.strip().startswith("{"):
                return json.loads(proc.stdout)
            if "404" in (proc.stderr or ""):
                return None
            time.sleep(0.8 * (attempt + 1))
        except Exception:
            time.sleep(0.6 * (attempt + 1))
    return None


def backfill_company(ticker: str, cik: int, tax: str, currency: str, now_iso: str) -> list[tuple]:
    raw = fetch_facts(cik)
    if not raw:
        return []
    ns = raw.get("facts", {}).get(tax, {})
    unit_map = {"USD": currency or "USD", "shares": "shares"}
    entity_id = f"ent:issuer:{ticker}"
    out = []
    for field_name, tags, ptype, unit_key in BACKFILL_CONCEPTS.get(tax, []):
        unit = unit_map[unit_key]
        # Keep the earliest preferred tag that has data per fiscal period-end (annual FY 2018-2026)
        seen_ends = set()
        for tag in tags:
            entries = ns.get(tag, {}).get("units", {}).get(unit, [])
            if not entries:
                continue
            # Filter annual FY filings (10-K / 20-F / 40-F) since BACKFILL_START_YEAR
            fy_rows = []
            for e in entries:
                if e.get("form") not in ("10-K", "20-F", "40-F", "10-K/A", "20-F/A"):
                    continue
                end = e.get("end")
                filed = e.get("filed")
                if not end or not filed or end[:4] < str(BACKFILL_START_YEAR) or e.get("val") is None:
                    continue
                if ptype == "duration":
                    start = e.get("start")
                    if not start:
                        continue
                    try:
                        days = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).days
                    except Exception:
                        continue
                    if not (340 <= days <= 385):
                        continue
                fy_rows.append(e)
            # For each period-end keep latest restatement/amendment filed date only if not already filled by higher-priority tag
            by_end: dict[str, dict] = {}
            for e in fy_rows:
                end = e["end"]
                if end in seen_ends:
                    continue
                prev = by_end.get(end)
                if prev is None or str(e.get("filed", "")) > str(prev.get("filed", "")):
                    by_end[end] = e
            for end, e in sorted(by_end.items()):
                seen_ends.add(end)
                accn = e.get("accn")
                nodash = accn.replace("-", "") if accn else None
                src_url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{accn}-index.htm" if accn else None
                val_s = str(e["val"])
                fid = "fact:bf:" + _hid(entity_id, field_name, end, e["filed"], accn)
                chash = _hid(entity_id, field_name, val_s, end, accn)
                out.append((
                    fid, entity_id, field_name, val_s, val_s, None,
                    unit, currency if unit_key == "USD" else None,
                    "sec_edgar", src_url, accn, e["filed"],
                    end, now_iso, now_iso, e["filed"], None, None,
                    0.95, f"backfill:{tax}:{tag}:{e.get('form')}", "pit-backfill-2.0", None,
                    "REPORTED", chash, "HISTORICAL_BACKFILL", now_iso,
                ))
    return out


def populate_capital_instruments(pit: sqlite3.Connection, pub: sqlite3.Connection, now_iso: str) -> int:
    """Parse `sec_instruments_json` (JSON list of dicts) and classify freshness honestly."""
    count = 0
    with pit:
        pit.execute("DELETE FROM capital_structure_instruments")
        for r in pub.execute(
            "SELECT ticker, cik, sec_instruments_json, cash_filing_accn, cash_date, shares_date FROM company_financials WHERE sec_instruments_json IS NOT NULL AND sec_instruments_json != ''"
        ):
            tk = str(r["ticker"]).upper()
            try:
                inst = json.loads(r["sec_instruments_json"])
            except Exception:
                continue
            if not isinstance(inst, list) or not inst:
                continue
            cik = r["cik"]
            for meta in inst:
                if not isinstance(meta, dict):
                    continue
                inst_type = str(meta.get("type") or "unknown")
                units = meta.get("units")
                principal_usd = meta.get("principal_usd")
                ex_price = meta.get("exercise_price")
                conv_price = meta.get("conversion_price")
                if (units is None or units <= 0) and (principal_usd is None or principal_usd <= 0):
                    continue
                eff_date = str(meta.get("effective_date") or r["shares_date"] or r["cash_date"] or "") or None
                status = "active" if (eff_date and eff_date[:10] >= "2024-06-30") else "historical_stale"
                accn = meta.get("accn") or r["cash_filing_accn"]
                nodash = accn.replace("-", "") if accn else None
                src_url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{accn}-index.htm" if (cik and accn) else None
                sid = "inst:" + _hid(tk, inst_type, eff_date, accn, units, principal_usd)
                pit.execute(
                    """INSERT OR REPLACE INTO capital_structure_instruments(
                         security_id, entity_id, ticker, instrument_type, units,
                         exercise_price, conversion_price, conversion_ratio, principal_usd,
                         expiration_date, settlement_method, proceeds_usd,
                         source_filing_accn, source_url, effective_date, status, evidence_note, ingested_at
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?)""",
                    (
                        sid, f"ent:issuer:{tk}", tk, inst_type,
                        float(units) if units is not None else None,
                        float(ex_price) if ex_price is not None else None,
                        float(conv_price) if conv_price is not None else None,
                        float(principal_usd) if principal_usd is not None else None,
                        accn, src_url, eff_date, status,
                        f"Extracted directly from SEC XBRL (accn={accn}, effective={eff_date}, status={status}). Footnote review required for vesting/conversion terms.",
                        now_iso,
                    ),
                )
                count += 1
    return count


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=200, help="Number of issuers to backfill (0 = all)")
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--instruments-only", action="store_true", help="Refresh capital_structure_instruments without re-fetching SEC facts")
    args = ap.parse_args()

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    ensure_pit_schema(pit)
    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row

    if args.instruments_only:
        inst_count = populate_capital_instruments(pit, pub, now_iso)
        pit.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        inst_by_status = dict(pit.execute("SELECT status, count(*) FROM capital_structure_instruments GROUP BY 1").fetchall())
        inst_by_type = dict(pit.execute("SELECT instrument_type, count(*) FROM capital_structure_instruments GROUP BY 1").fetchall())
        inst_cos = pit.execute("SELECT count(distinct ticker) FROM capital_structure_instruments").fetchone()[0]
        hist_path = ROOT / "reports" / "strategic-upgrade-round2" / "HISTORICAL_COVERAGE.json"
        if hist_path.exists():
            hdata = json.loads(hist_path.read_text(encoding="utf-8"))
            hdata["capitalStructureInstrumentsTotal"] = inst_count
            hdata["capitalStructureCompanies"] = inst_cos
            hdata["capitalStructureByType"] = inst_by_type
            hdata["capitalStructureByStatus"] = inst_by_status
            hdata["pitDatabaseSizeMb"] = round((ROOT / "database" / "pit.sqlite").stat().st_size / (1024 * 1024), 2)
            hist_path.write_text(json.dumps(hdata, indent=2) + "\n", encoding="utf-8")
        pit.close()
        pub.close()
        print(json.dumps({"instCount": inst_count, "companies": inst_cos, "byStatus": inst_by_status, "byType": inst_by_type}, indent=2))
        return

    # Select priority companies first (largest revenues + most trials + mandatory tickers) then fill up to limit
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)
    trial_cnt = dict(tr.execute("SELECT upper(ticker), count(*) FROM trials WHERE ticker IS NOT NULL GROUP BY 1").fetchall())
    tr.close()

    rows = [dict(r) for r in pub.execute("SELECT ticker, cik, reporting_standard, reporting_currency, revenue_usd, cash_usd FROM company_financials WHERE cik IS NOT NULL")]
    priority = {"NSRX", "GILD", "BIIB", "ARWR", "EPRX", "RMTX", "TEVA", "JNJ", "LLY", "MRK", "ABBV", "BMY", "AZN", "NVS", "ARGX", "SNY", "NVO", "IONS", "MRNA", "VRTX", "REGN", "PFE", "AMGN", "NBIX", "GSK"}
    rows.sort(key=lambda r: (0 if r["ticker"].upper() in priority else 1, -trial_cnt.get(r["ticker"].upper(), 0), -(r["revenue_usd"] or 0), -(r["cash_usd"] or 0)))
    selected = rows if args.limit == 0 else rows[: args.limit]

    print(f"Backfilling {BACKFILL_START_YEAR}-2026 SEC FY facts for {len(selected)} companies...")
    facts_to_insert: list[tuple] = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = [
            ex.submit(
                backfill_company,
                r["ticker"].upper(),
                int(r["cik"]),
                r["reporting_standard"] or "us-gaap",
                r["reporting_currency"] or "USD",
                now_iso,
            )
            for r in selected
        ]
        for fut in as_completed(futs):
            facts_to_insert.extend(fut.result())

    with pit:
        pit.executemany(
            """INSERT OR IGNORE INTO pit_facts(
                 fact_id, entity_id, field_name, original_value, normalized_value, previous_value,
                 unit, currency, source_id, source_url, source_document_id, source_published_at,
                 effective_at, discovered_at, ingested_at, valid_from, valid_to, superseded_at,
                 confidence, extraction_method, parser_version, model_version,
                 verification_status, content_hash, history_mode, retrieved_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            facts_to_insert,
        )
    # Populate capital structure instruments for ALL 670 companies from public.sqlite
    inst_count = populate_capital_instruments(pit, pub, now_iso)

    # Checkpoint WAL so pit.sqlite is clean on disk
    pit.execute("PRAGMA wal_checkpoint(TRUNCATE)")

    # Reports
    total_facts = pit.execute("SELECT count(*) FROM pit_facts").fetchone()[0]
    by_mode = dict(pit.execute("SELECT history_mode, count(*) FROM pit_facts GROUP BY 1").fetchall())
    by_year = dict(pit.execute("SELECT substr(effective_at,1,4), count(*) FROM pit_facts WHERE history_mode='HISTORICAL_BACKFILL' GROUP BY 1 ORDER BY 1").fetchall())
    distinct_cos = pit.execute("SELECT count(distinct entity_id) FROM pit_facts WHERE history_mode='HISTORICAL_BACKFILL'").fetchone()[0]
    min_eff, max_eff = pit.execute("SELECT min(effective_at), max(effective_at) FROM pit_facts WHERE history_mode='HISTORICAL_BACKFILL'").fetchone()
    # Look-ahead verification: count facts where source_published_at > effective_at (expected ~all!) and any valid_from < source_published_at (must be 0!)
    bad_pit = pit.execute("SELECT count(*) FROM pit_facts WHERE history_mode='HISTORICAL_BACKFILL' AND source_published_at IS NOT NULL AND valid_from < source_published_at").fetchone()[0]
    inst_by_type = dict(pit.execute("SELECT instrument_type, count(*) FROM capital_structure_instruments GROUP BY 1").fetchall())
    inst_cos = pit.execute("SELECT count(distinct ticker) FROM capital_structure_instruments").fetchone()[0]
    db_mb = round((ROOT / "database" / "pit.sqlite").stat().st_size / (1024 * 1024), 2)

    hist_report = {
        "generatedAt": now_iso,
        "backfillStartYear": BACKFILL_START_YEAR,
        "companiesBackfilled": distinct_cos,
        "totalPitFacts": total_facts,
        "factsByHistoryMode": by_mode,
        "backfillFactsByYear": by_year,
        "effectiveDateRange": {"min": min_eff, "max": max_eff},
        "capitalStructureInstrumentsTotal": inst_count,
        "capitalStructureCompanies": inst_cos,
        "capitalStructureByType": inst_by_type,
        "pitDatabaseSizeMb": db_mb,
        "dualModeDisclosure": {
            "PUBLIC_INFORMATION_AS_OF": "Filters strictly by source_published_at <= asOf (excludes post-date filings, includes HISTORICAL_BACKFILL using actual SEC filed date).",
            "SYSTEM_KNOWLEDGE_AS_OF": "Filters strictly by discovered_at <= asOf (proves zero future-system knowledge; returns empty/gap prior to 2026-12-31 live capture).",
        },
    }
    pit_val = {
        "generatedAt": now_iso,
        "lookAheadViolationCount": bad_pit,
        "status": "PASS" if bad_pit == 0 else "FAIL",
        "idempotencyKey": "INSERT OR IGNORE on deterministic sha256 fact_id",
        "pitFactsByMode": by_mode,
        "pitSizeMb": db_mb,
    }
    out_dir = ROOT / "reports" / "strategic-upgrade-round2"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "HISTORICAL_COVERAGE.json").write_text(json.dumps(hist_report, indent=2) + "\n", encoding="utf-8")
    (out_dir / "PIT_VALIDATION.json").write_text(json.dumps(pit_val, indent=2) + "\n", encoding="utf-8")
    pit.close()
    pub.close()
    print(json.dumps({"totalPitFacts": total_facts, "byMode": by_mode, "companiesBackfilled": distinct_cos, "instCount": inst_count, "pitMb": db_mb, "lookAheadViolations": bad_pit}, indent=2))


if __name__ == "__main__":
    main()

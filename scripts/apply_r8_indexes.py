#!/usr/bin/env python3
"""Apply evidence-driven R8-05 SQLite indexes and verify size, write speed, and EXPLAIN plans."""
from __future__ import annotations

import shutil
import sqlite3
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_DIR = ROOT / "database"
UP_SQL = ROOT / "scripts" / "migrations" / "006_r8_query_indexes.sql"
DOWN_SQL = ROOT / "scripts" / "migrations" / "006_r8_query_indexes_down.sql"


def explain(db_path: Path, sql: str, args: tuple[str, ...]) -> list[str]:
    c = sqlite3.connect(str(db_path))
    try:
        return [str(r[3]) for r in c.execute(f"EXPLAIN QUERY PLAN {sql}", args).fetchall()]
    finally:
        c.close()


def apply_and_report() -> None:
    targets = [
        ("pit.sqlite", "SELECT field_name FROM pit_facts WHERE entity_id=? AND effective_at<=?", ("ent:issuer:BMY", "2026-12-31")),
        ("pit.sqlite", "SELECT fiscal_year, usd_equivalent FROM product_revenue_observations WHERE drug_id=?", ("drug:eliquis",)),
        ("market.sqlite", "SELECT date, title FROM filings WHERE ticker=? ORDER BY date DESC", ("BMY",)),
        ("evidence.sqlite", "SELECT date, form FROM disclosures WHERE ticker=? ORDER BY date DESC", ("BMY",)),
    ]

    print("=== BEFORE ===")
    sizes_before = {n: (DB_DIR / n).stat().st_size for n in ("pit.sqlite", "market.sqlite", "evidence.sqlite")}
    for dbn, sql, args in targets:
        print(f"  {dbn}: {explain(DB_DIR / dbn, sql, args)}")

    # Test Migration 006 round-trip on isolated copy first
    with tempfile.TemporaryDirectory() as td:
        iso = Path(td) / "pit_iso.sqlite"
        shutil.copy2(DB_DIR / "pit.sqlite", iso)
        c = sqlite3.connect(str(iso))
        c.executescript(UP_SQL.read_text())
        c.executescript(DOWN_SQL.read_text())
        c.executescript(UP_SQL.read_text())
        qc = c.execute("PRAGMA quick_check").fetchall()
        c.close()
        assert qc == [("ok",)], f"Isolated 006 round-trip failed: {qc}"
    print("Migration 006 isolated up->down->up round-trip OK")

    # Apply to live working-tree DBs (backup exists at /tmp/seebio-r8-backup)
    c = sqlite3.connect(str(DB_DIR / "pit.sqlite"))
    c.executescript(UP_SQL.read_text())
    c.commit()
    assert c.execute("PRAGMA quick_check").fetchall() == [("ok",)]
    c.close()

    for dbn, idx_sql in (
        ("market.sqlite", "CREATE INDEX IF NOT EXISTS idx_filings_ticker_date ON filings(ticker, date DESC)"),
        ("evidence.sqlite", "CREATE INDEX IF NOT EXISTS idx_disclosures_ticker_date ON disclosures(ticker, date DESC)"),
    ):
        c = sqlite3.connect(str(DB_DIR / dbn))
        c.execute(idx_sql)
        c.commit()
        assert c.execute("PRAGMA quick_check").fetchall() == [("ok",)]
        c.close()

    print("=== AFTER ===")
    sizes_after = {n: (DB_DIR / n).stat().st_size for n in ("pit.sqlite", "market.sqlite", "evidence.sqlite")}
    for n in ("pit.sqlite", "market.sqlite", "evidence.sqlite"):
        pct = ((sizes_after[n] - sizes_before[n]) / sizes_before[n]) * 100
        print(f"  {n}: {sizes_before[n]} -> {sizes_after[n]} bytes ({pct:+.2f}%)")
    for dbn, sql, args in targets:
        print(f"  {dbn}: {explain(DB_DIR / dbn, sql, args)}")

    # Benchmark write impact (isolated temp copy of market.sqlite & pit.sqlite)
    with tempfile.TemporaryDirectory() as td:
        for dbn, ins_sql in (
            ("market.sqlite", "INSERT OR REPLACE INTO filings(ticker,date,title,source) VALUES (?,?,?,?)"),
        ):
            iso = Path(td) / dbn
            shutil.copy2(DB_DIR / dbn, iso)
            c = sqlite3.connect(str(iso))
            t0 = time.perf_counter()
            for i in range(100):
                c.execute(ins_sql, ("TEST", "2026-12-31", f"Form 8-K {i}", f"https://example.com/r8-{i}"))
            c.commit()
            ms = (time.perf_counter() - t0) * 1000
            c.close()
            print(f"  Write impact (100 rows on {dbn} w/ index): {ms:.2f}ms")


if __name__ == "__main__":
    apply_and_report()

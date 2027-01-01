"""Regression tests for Round 4 PIT persistence & dual-clock semantics."""
from __future__ import annotations

import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_pit_dual_clock_separation_live_db() -> None:
    pit = ROOT / "database" / "pit.sqlite"
    assert pit.exists()
    conn = sqlite3.connect(f"file:{pit}?mode=ro", uri=True)
    try:
        pub_2022 = conn.execute(
            "SELECT count(*) FROM pit_facts WHERE coalesce(source_published_at, effective_at) <= '2022-12-31'"
        ).fetchone()[0]
        sys_2022 = conn.execute(
            "SELECT count(*) FROM pit_facts WHERE discovered_at <= '2022-12-31T23:59:59+00:00'"
        ).fetchone()[0]
        assert pub_2022 > 0
        assert sys_2022 == 0
    finally:
        conn.close()


def test_pit_has_all_r3_forensic_tables() -> None:
    pit = ROOT / "database" / "pit.sqlite"
    conn = sqlite3.connect(f"file:{pit}?mode=ro", uri=True)
    try:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        for req in ("pit_facts", "trial_versions", "fx_rates", "multicurrency_financials", "instrument_lifecycle", "verified_agreements", "company_verification_matrix"):
            assert req in tables, f"missing {req}"
    finally:
        conn.close()

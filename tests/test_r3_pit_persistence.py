"""R3-10 — 10 Independent Point-in-Time Leakage, Restatement & Persistence Tests."""
from __future__ import annotations

from pathlib import Path
import sqlite3
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def _make_pit_db(path: Path) -> sqlite3.Connection:
    con = sqlite3.connect(str(path))
    con.executescript((ROOT / "scripts" / "migrations" / "001_pit_foundation.sql").read_text(encoding="utf-8"))
    con.executescript((ROOT / "scripts" / "migrations" / "002_r2_expansion.sql").read_text(encoding="utf-8"))
    con.executescript((ROOT / "scripts" / "migrations" / "003_r3_forensic.sql").read_text(encoding="utf-8"))
    con.execute("ALTER TABLE pit_facts ADD COLUMN history_mode TEXT NOT NULL DEFAULT 'LIVE_CAPTURED'")
    con.execute("ALTER TABLE pit_facts ADD COLUMN retrieved_at TEXT")
    return con


def _insert_fact(con: sqlite3.Connection, fid: str, ent: str, field: str, val: str, eff: str, pub: str, disc: str, vfrom: str, vto: str | None = None, mode: str = "LIVE_CAPTURED"):
    con.execute(
        """INSERT INTO pit_facts(
             fact_id, entity_id, field_name, original_value, normalized_value, previous_value,
             unit, currency, source_id, source_url, source_document_id, source_published_at,
             effective_at, discovered_at, ingested_at, valid_from, valid_to, superseded_at,
             confidence, extraction_method, parser_version, model_version, verification_status,
             content_hash, history_mode, retrieved_at
           ) VALUES (?,?,?,?,?,NULL,'USD','USD','sec_edgar','https://www.sec.gov/','accn',?,?,?,?,?,?,NULL,0.9,'test','v3',NULL,'VERIFIED',?,?,?)""",
        (fid, ent, field, val, val, pub, eff, disc, disc, vfrom, vto, f"h:{fid}", mode, disc),
    )


def _query_public(con: sqlite3.Connection, ent: str, as_of: str) -> list[tuple]:
    return con.execute(
        """SELECT fact_id, normalized_value FROM pit_facts
           WHERE entity_id=? AND substr(effective_at,1,10)<=?
             AND (source_published_at IS NULL OR substr(source_published_at,1,10)<=?)
             AND substr(valid_from,1,10)<=?
             AND (valid_to IS NULL OR substr(valid_to,1,10)>?)""",
        (ent, as_of, as_of, as_of, as_of),
    ).fetchall()


def _query_system(con: sqlite3.Connection, ent: str, as_of: str) -> list[tuple]:
    return con.execute(
        """SELECT fact_id, normalized_value FROM pit_facts
           WHERE entity_id=? AND substr(effective_at,1,10)<=?
             AND substr(discovered_at,1,10)<=?""",
        (ent, as_of, as_of),
    ).fetchall()


def test_r3_ten_pit_isolation_and_persistence_invariants():
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "pit_test.sqlite"
        con = _make_pit_db(p)
        # 1. Historical date excludes post-date filing
        _insert_fact(con, "f1", "ent:issuer:TST", "cash_usd", "100", "2023-12-31", "2024-02-20", "2026-12-31", "2024-02-20", None, "HISTORICAL_BACKFILL")
        assert _query_public(con, "ent:issuer:TST", "2024-01-15") == []
        # 2. Visible once filed under PUBLIC_INFORMATION_AS_OF
        assert _query_public(con, "ent:issuer:TST", "2024-02-25") == [("f1", "100")]
        # 3. Late-captured backfill invisible under SYSTEM_KNOWLEDGE_AS_OF before discovery
        assert _query_system(con, "ent:issuer:TST", "2024-02-25") == []
        # 4. Restatement supersedes original only from restatement date forward
        con.execute("UPDATE pit_facts SET valid_to='2024-08-01' WHERE fact_id='f1'")
        _insert_fact(con, "f2", "ent:issuer:TST", "cash_usd", "85", "2023-12-31", "2024-08-01", "2026-12-31", "2024-08-01", None, "HISTORICAL_BACKFILL")
        assert _query_public(con, "ent:issuer:TST", "2024-06-01") == [("f1", "100")]
        assert _query_public(con, "ent:issuer:TST", "2024-09-01") == [("f2", "85")]
        # 5. Agreement amendment versioned cleanly
        _insert_fact(con, "a1", "ent:issuer:TST", "econ_share", "0.5", "2022-01-01", "2022-01-05", "2026-12-31", "2022-01-05", "2025-03-01", "HISTORICAL_BACKFILL")
        _insert_fact(con, "a2", "ent:issuer:TST", "econ_share", "0.7", "2025-03-01", "2025-03-01", "2026-12-31", "2025-03-01", None, "HISTORICAL_BACKFILL")
        assert [x[1] for x in _query_public(con, "ent:issuer:TST", "2024-01-01") if x[0].startswith("a")] == ["0.5"]
        assert [x[1] for x in _query_public(con, "ent:issuer:TST", "2025-04-01") if x[0].startswith("a")] == ["0.7"]
        # 6. Ticker alias resolution stored cleanly
        con.execute("INSERT INTO canonical_entities(entity_id, entity_type, canonical_name, ticker, cik, exchange, status, created_at, updated_at) VALUES ('ent:issuer:NEW','issuer','New Co','NEW',12345,'NASDAQ','active','2026-01-01','2026-01-01')")
        con.execute("INSERT INTO entity_aliases(alias_id, entity_id, alias_type, alias_value, effective_from, effective_to, source_url, confidence, verification_status) VALUES ('al:1','ent:issuer:NEW','former_ticker','OLD','2020-01-01',NULL,NULL,1.0,'VERIFIED')")
        assert con.execute("SELECT entity_id FROM entity_aliases WHERE alias_value='OLD'").fetchone()[0] == "ent:issuer:NEW"
        # 7. M&A rights transfer row preserves historical owner edge
        con.execute("INSERT INTO entity_relationships VALUES ('r1','ent:issuer:ACQ','ent:drug:X','verified_economic_rights',1.0,1.0,'US','acquired','https://www.sec.gov/','accn','2025-06-01',1.0,'verified','2025-06-01')")
        assert con.execute("SELECT count(*) FROM entity_relationships WHERE relationship_type='verified_economic_rights'").fetchone()[0] == 1
        # 8. Delayed native capture only visible after discovered_at
        _insert_fact(con, "f3", "ent:issuer:TST", "ocf_q_usd", "-50", "2026-09-30", "2026-11-01", "2026-12-01", "2026-11-01", None, "LIVE_CAPTURED")
        assert ("f3", "-50") not in _query_system(con, "ent:issuer:TST", "2026-11-15")
        assert ("f3", "-50") in _query_system(con, "ent:issuer:TST", "2026-12-05")
        # 9. Mode column cleanly separates LIVE_CAPTURED vs HISTORICAL_BACKFILL
        modes = dict(con.execute("SELECT history_mode, count(*) FROM pit_facts GROUP BY 1").fetchall())
        assert modes["LIVE_CAPTURED"] == 1 and modes["HISTORICAL_BACKFILL"] == 4
        con.commit(); con.close()

        # 10. Cold reopen persistence verification (simulates server restart)
        con2 = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
        assert con2.execute("SELECT count(*) FROM pit_facts").fetchone()[0] == 5
        assert con2.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        con2.close()

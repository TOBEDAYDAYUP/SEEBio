from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts.build_pit_snapshot import (
    apply_migration,
    build_snapshot,
    compute_trial_diff,
    rollback_migration,
)

ROOT = Path(__file__).resolve().parents[1]


class PitFoundationTest(unittest.TestCase):
    def test_migration_up_rollback_reapply(self):
        with tempfile.TemporaryDirectory() as td:
            db_path = Path(td) / "test_pit.sqlite"
            con = sqlite3.connect(str(db_path))
            apply_migration(con, "2026-12-31T00:00:00+00:00")
            tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            for req in (
                "schema_migrations",
                "canonical_entities",
                "entity_aliases",
                "entity_relationships",
                "pit_facts",
                "trial_versions",
                "trial_diffs",
                "data_quality_quarantine",
                "source_registry",
            ):
                self.assertIn(req, tables)
            rollback_migration(con)
            mig2_down = ROOT / "scripts" / "migrations" / "002_r2_expansion_down.sql"
            if mig2_down.exists():
                con.executescript(mig2_down.read_text(encoding="utf-8"))
                con.execute("DELETE FROM schema_migrations WHERE version = '002_r2_expansion'")
            remaining = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertNotIn("pit_facts", remaining)
            self.assertNotIn("canonical_entities", remaining)
            self.assertEqual(con.execute("SELECT count(*) FROM schema_migrations").fetchone()[0], 0)
            apply_migration(con, "2026-12-31T00:01:00+00:00")
            self.assertGreaterEqual(con.execute("SELECT count(*) FROM schema_migrations").fetchone()[0], 1)
            con.close()

    def test_real_build_idempotent_and_flags_real_outliers(self):
        with tempfile.TemporaryDirectory() as td:
            pit_path = Path(td) / "pit.sqlite"
            first = build_snapshot(
                pit_path=pit_path,
                public_path=ROOT / "database" / "public.sqlite",
                trials_path=ROOT / "database" / "trials.sqlite",
                market_path=ROOT / "database" / "market.sqlite",
                rights_path=ROOT / "data" / "verified_asset_rights.json",
                now_iso="2026-12-31T14:00:00+00:00",
            )
            self.assertGreater(first["entities_added"], 5000)
            self.assertGreater(first["pit_facts_added"], 4000)
            self.assertGreater(first["trial_versions_added"], 2000)

            second = build_snapshot(
                pit_path=pit_path,
                public_path=ROOT / "database" / "public.sqlite",
                trials_path=ROOT / "database" / "trials.sqlite",
                market_path=ROOT / "database" / "market.sqlite",
                rights_path=ROOT / "data" / "verified_asset_rights.json",
                now_iso="2026-12-31T14:05:00+00:00",
            )
            self.assertEqual(second["entities_added"], 0)
            self.assertEqual(second["pit_facts_added"], 0)
            self.assertEqual(second["trial_versions_added"], 0)
            self.assertEqual(second["quarantine_added"], 0)

            con = sqlite3.connect(str(pit_path))
            nsrx_flags = {
                r[0]
                for r in con.execute(
                    "SELECT rule_code FROM data_quality_quarantine WHERE ticker='NSRX'"
                )
            }
            gild_flags = {
                r[0]
                for r in con.execute(
                    "SELECT rule_code FROM data_quality_quarantine WHERE ticker='GILD'"
                )
            }
            biib_flags = {
                r[0]
                for r in con.execute(
                    "SELECT rule_code FROM data_quality_quarantine WHERE ticker='BIIB'"
                )
            }
            self.assertNotIn("REVENUE_CASH_SCALE_OUTLIER", nsrx_flags)
            self.assertNotIn("MISSING_CASH_MAJOR_FILER", gild_flags)
            self.assertNotIn("MISSING_CASH_MAJOR_FILER", biib_flags)

            # FDA applicant relationships MUST NOT default to 100% economic share
            bad_fda = con.execute(
                "SELECT count(*) FROM entity_relationships WHERE relationship_type='fda_applicant' AND economic_share IS NOT NULL"
            ).fetchone()[0]
            self.assertEqual(bad_fda, 0)

            # Strict bitemporal query excludes future source_published_at facts
            con.execute(
                """
                INSERT INTO pit_facts(
                  fact_id, entity_id, field_name, original_value, normalized_value, previous_value,
                  unit, currency, source_id, source_url, source_document_id, source_published_at,
                  effective_at, discovered_at, ingested_at, valid_from, valid_to, superseded_at,
                  confidence, extraction_method, parser_version, model_version, verification_status, content_hash
                ) VALUES (
                  'fact:future-test', 'ent:issuer:TEVA', 'cash_usd', '999', '999', NULL,
                  'USD', 'USD', 'sec_edgar', 'https://www.sec.gov/', 'accn-fut',
                  '2026-11-01', '2026-09-30', '2026-11-01', '2026-11-01',
                  '2026-09-30', NULL, NULL, 0.9, 'test', 'v1', NULL, 'VERIFIED', 'hash-fut-1'
                )
                """
            )
            visible_before = con.execute(
                """
                SELECT count(*) FROM pit_facts
                WHERE fact_id='fact:future-test'
                  AND substr(effective_at,1,10) <= '2026-10-01'
                  AND substr(source_published_at,1,10) <= '2026-10-01'
                """
            ).fetchone()[0]
            visible_after = con.execute(
                """
                SELECT count(*) FROM pit_facts
                WHERE fact_id='fact:future-test'
                  AND substr(effective_at,1,10) <= '2026-11-05'
                  AND substr(source_published_at,1,10) <= '2026-11-05'
                """
            ).fetchone()[0]
            self.assertEqual(visible_before, 0)
            self.assertEqual(visible_after, 1)
            con.close()

    def test_trial_diff_severity_and_non_causal_disclosure(self):
        prev = {
            "nct_id": "NCT01234567",
            "ticker": "MRNA",
            "version_hash": "v1",
            "status": "RECRUITING",
            "phase": "PHASE3",
            "enrollment": 100,
            "primary_completion_date": "2027-01-01",
            "sponsor": "Moderna",
            "collaborators_json": "[]",
        }
        curr = {
            "nct_id": "NCT01234567",
            "ticker": "MRNA",
            "version_hash": "v2",
            "status": "SUSPENDED",
            "phase": "PHASE3",
            "enrollment": 140,
            "primary_completion_date": "2027-07-30",
            "sponsor": "Moderna",
            "collaborators_json": "[]",
        }
        diffs = {d["field_name"]: d for d in compute_trial_diff(prev, curr, "2026-12-31T00:00:00Z")}
        self.assertEqual(diffs["status"]["severity"], "Critical")
        self.assertEqual(diffs["primary_completion_date"]["severity"], "Material")
        self.assertEqual(diffs["primary_completion_date"]["date_shift_days"], 210)
        self.assertEqual(diffs["enrollment"]["severity"], "Moderate")
        for d in diffs.values():
            self.assertIn("do not by themselves prove efficacy failure", d["uncertainty_note"])

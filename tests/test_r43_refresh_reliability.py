"""Round 4.3 — Clinical trials refresh reliability, schema compatibility & atomic rollback tests (13 scenarios)."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import sqlite3
import subprocess
import sys
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]


def _load(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


rt = _load("refresh_trials_r43", "refresh-trials.py")
mcts_mod = _load("precompute_mcts_r43", "precompute-mcts.py")
VALID_URL = "https://www.sec.gov/Archives/edgar/data/1801198/000180119826000008/legn-20251231.htm"


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _make_row(nct="NCT00000001", ticker="teva", title="TEV-53408 Vitiligo", updated="2026-12-01", status="RECRUITING", phase="PHASE2"):
    return (
        nct,
        ticker,
        "Teva Branded Pharmaceutical Products R&D, Inc.",
        title,
        updated,
        status,
        phase,
        json.dumps(["Vitiligo"]),
        json.dumps(["TEV-53408"]),
        "2028-01-01",
        "ESTIMATED",
    )


def _sample_audit(tier="verified_asset_association", eligible=False, canon="tev-53408"):
    sel = None
    if eligible:
        sel = {
            "name": "Cilta-cel",
            "armRole": "experimental",
            "canonicalAsset": canon,
            "ownershipStatus": "co_developed_verified",
            "rightsEvidenceTier": "verified_economic_rights",
            "evidenceStatus": "verified",
            "economicShare": 0.5,
            "costShare": 0.5,
            "territory": "Worldwide ex-Greater China",
            "eligibleForValuation": True,
            "basis": "LEGN 20-F",
            "partner": "Legend Biotech",
            "sourceUrl": VALID_URL,
            "accessionNumber": "0001801198-26-000008",
            "disclosureDate": "2026-03-10",
            "relevantSection": "Item 4.B",
        }
    return json.dumps({
        "eligibleForValuation": eligible,
        "selected": sel,
        "trialRightsTier": tier,
        "exclusionReason": None if eligible else "verified_asset_association_only",
        "exclusionNote": None if eligible else "Excluded pending verified rights; does not imply zero value.",
        "interventions": [sel] if sel else [],
    })


def _make_mini_pub_db(path: Path, tickers=("teva", "jnj")):
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE metadata (as_of TEXT)")
        db.execute("INSERT INTO metadata VALUES ('2026-12-22')")
        db.execute("CREATE TABLE companies (ticker TEXT PRIMARY KEY, name TEXT)")
        db.execute(
            "CREATE TABLE products (ticker TEXT, name TEXT, appl_type TEXT, ingredient TEXT, form TEXT, marketing_status TEXT, approval_date TEXT, protection_expiry TEXT, patent_count INTEGER, regulatory_pathway TEXT)"
        )
        db.execute(
            "CREATE TABLE company_financials (ticker TEXT PRIMARY KEY, revenue_usd REAL, operating_income_usd REAL, cash_usd REAL, cash_date TEXT, cash_period TEXT, cash_basis TEXT, cash_available_usd REAL, cash_basis_uncertain INTEGER)"
        )
        for tk in tickers:
            db.execute("INSERT INTO companies VALUES (?, ?)", (tk.upper(), f"{tk.upper()} Corp"))
            db.execute(
                "INSERT INTO company_financials VALUES (?, 1e9, 1e8, 2e9, '2026-09-30', 'CY2026Q3', 'unrestricted_reported', 2e9, 0)",
                (tk.upper(),),
            )


def _mock_enrich_fill_nulls(staging_db: Path, only_missing: bool, strict: bool, audit_only: bool):
    """Deterministic enricher tracking which NCTs had NULL ownership_audit_json."""
    with sqlite3.connect(staging_db) as db:
        if only_missing:
            rows = db.execute(
                "SELECT nct, ticker FROM trials WHERE ownership_audit_json IS NULL OR trim(ownership_audit_json) = ''"
            ).fetchall()
            for nct, tk in rows:
                if tk == "jnj":
                    oa = _sample_audit("verified_economic_rights", True, "cilta-cel")
                else:
                    oa = _sample_audit("verified_asset_association", False, "tev-53408")
                db.execute(
                    """UPDATE trials
                       SET lead_sponsor_class='INDUSTRY', collaborators_json='[]',
                           org_study_id='ENRICHED_NEW', arms_json='[]',
                           interventions_detail_json='[]', ownership_audit_json=?
                       WHERE nct=?""",
                    (oa, nct),
                )
            db.commit()
        elif audit_only:
            # Ensure every row already has audit JSON
            rows = db.execute("SELECT nct FROM trials WHERE ownership_audit_json IS NULL OR trim(ownership_audit_json) = ''").fetchall()
            for (nct,) in rows:
                db.execute("UPDATE trials SET ownership_audit_json=? WHERE nct=?", (_sample_audit(), nct))
            db.commit()


def _create_17col_db(path: Path, rows: list[tuple], org_study_id="EXISTING_ORG"):
    with sqlite3.connect(path) as db:
        rt.ensure_trials_schema(db)
        for r in rows:
            oa = _sample_audit("verified_economic_rights", True, "cilta-cel") if r[1] == "jnj" else _sample_audit()
            db.execute(
                f"INSERT INTO trials ({', '.join(rt.ALL_COLUMNS)}) VALUES ({','.join('?'*17)})",
                (*r, "INDUSTRY", "[]", org_study_id, "[]", "[]", oa),
            )
        db.commit()


def _create_legacy_11col_db(path: Path, rows: list[tuple]):
    with sqlite3.connect(path) as db:
        db.execute(
            "CREATE TABLE trials(nct text primary key,ticker text,sponsor text,title text,updated text,status text,phase text,conditions text,interventions text,completion text,certainty text)"
        )
        db.executemany("INSERT INTO trials VALUES (?,?,?,?,?,?,?,?,?,?,?)", rows)
        db.commit()


# 1. Legacy 11-column database migration & refresh
def test_legacy_11_column_database_migration_and_refresh(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_legacy_11col_db(tri, [_make_row("NCT00000001")])

    manifest = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=tmp_path / "mcts.sqlite",
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    assert manifest["status"] == "ok"
    assert manifest["trialsValidation"]["columns"] == 17
    assert manifest["trialsValidation"]["missingAudit"] == 0
    assert manifest["mctsValidation"]["modelVersion"] == mcts_mod.MODEL_VERSION


# 2. Current 17-column database preserves unchanged ownership columns
def test_current_17_column_database_preserves_unchanged_ownership(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")], org_study_id="KEEP_ME_SENTINEL")
    missing_seen = []

    def track_enrich(sdb, only_missing, strict, audit_only):
        if only_missing:
            with sqlite3.connect(sdb) as db:
                missing_seen.extend(db.execute("SELECT nct FROM trials WHERE ownership_audit_json IS NULL").fetchall())
        _mock_enrich_fill_nulls(sdb, only_missing, strict, audit_only)

    manifest = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=tmp_path / "mcts.sqlite",
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        skip_mcts=True,
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
        enrich_fn=track_enrich,
    )
    assert manifest["diff"]["unchanged"] == 1
    assert missing_seen == []
    with sqlite3.connect(tri) as db:
        assert db.execute("SELECT org_study_id FROM trials WHERE nct='NCT00000001'").fetchone()[0] == "KEEP_ME_SENTINEL"


# 3. Successful full refresh with MCTS version sync
def test_successful_full_refresh_with_mcts_version_sync(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001", "teva")])

    manifest = rt.refresh_trials(
        tickers=None,
        db_path=tri,
        mcts_db_path=mcts,
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        bulk_fn=lambda smap: {
            "teva": {"NCT00000001": _make_row("NCT00000001", "teva")},
            "jnj": {"NCT04181827": _make_row("NCT04181827", "jnj", title="Cilta-cel")},
        },
        fetch_fn=lambda tk, sp, limit=30: [],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    assert manifest["mode"] == "full"
    assert manifest["trialsValidation"]["totalTrials"] == 2
    assert manifest["mctsValidation"]["modelVersion"] == "p0-v4"
    with sqlite3.connect(mcts) as db:
        assert {r[0] for r in db.execute("SELECT DISTINCT model_version FROM company_mcts")} == {"p0-v4"}


# 4. Successful incremental refresh isolates other tickers
def test_successful_incremental_refresh_isolates_other_tickers(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(
        tri,
        [
            _make_row("NCT00000001", "teva"),
            _make_row("NCT04181827", "jnj", title="Cilta-cel"),
        ],
        org_study_id="OTHER_TICKER_ORG",
    )
    rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=tmp_path / "mcts.sqlite",
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        skip_mcts=True,
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000002", "teva", title="New TEVA")],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    with sqlite3.connect(tri) as db:
        jnj_row = db.execute("SELECT org_study_id, title FROM trials WHERE nct='NCT04181827'").fetchone()
        assert jnj_row == ("OTHER_TICKER_ORG", "Cilta-cel")


# 5. Existing record update invalidates stale audit and re-verifies
def test_existing_record_update_invalidates_stale_audit_and_reverifies(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001", status="RECRUITING")], org_study_id="STALE_AUDIT_ORG")
    re_enriched = []

    def track_enrich(sdb, only_missing, strict, audit_only):
        if only_missing:
            with sqlite3.connect(sdb) as db:
                re_enriched.extend(r[0] for r in db.execute("SELECT nct FROM trials WHERE ownership_audit_json IS NULL").fetchall())
        _mock_enrich_fill_nulls(sdb, only_missing, strict, audit_only)

    manifest = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=tmp_path / "mcts.sqlite",
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        skip_mcts=True,
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001", status="ACTIVE_NOT_RECRUITING", updated="2026-12-28")],
        enrich_fn=track_enrich,
    )
    assert manifest["diff"]["updated"] == 1
    assert re_enriched == ["NCT00000001"]
    with sqlite3.connect(tri) as db:
        assert db.execute("SELECT org_study_id FROM trials WHERE nct='NCT00000001'").fetchone()[0] == "ENRICHED_NEW"


# 6. New trial insertion and deleted trial pruning
def test_new_trial_insertion_and_deleted_trial_pruning(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001"), _make_row("NCT00000099")])

    manifest = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=tmp_path / "mcts.sqlite",
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        skip_mcts=True,
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001"), _make_row("NCT00000002", title="Inserted Trial")],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    assert manifest["diff"]["added"] == 1
    assert manifest["diff"]["unchanged"] == 1
    assert manifest["diff"]["deleted"] == 1
    with sqlite3.connect(tri) as db:
        ncts = {r[0] for r in db.execute("SELECT nct FROM trials")}
        assert ncts == {"NCT00000001", "NCT00000002"}


# 7. Duplicate trial in upstream payload deduplicated deterministically
def test_duplicate_trial_in_upstream_payload_deduplicated(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])

    older = _make_row("NCT00000005", title="Older", updated="2026-01-01", phase="PHASE1")
    newer = _make_row("NCT00000005", title="Newer Ph3", updated="2026-12-20", phase="PHASE3")
    manifest = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=tmp_path / "mcts.sqlite",
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        skip_mcts=True,
        fetch_fn=lambda tk, sp, limit=30: [older, newer],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    assert manifest["diff"]["duplicatesDropped"] == 1
    with sqlite3.connect(tri) as db:
        assert db.execute("SELECT title FROM trials WHERE nct='NCT00000005'").fetchone()[0] == "Newer Ph3"


# 8. Upstream timeout aborts and preserves live DB
def test_upstream_timeout_aborts_and_preserves_live_db(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    sha_before = _sha(tri)

    def timeout_fetch(tk, sp, limit=30):
        raise subprocess.TimeoutExpired(cmd=["curl"], timeout=35)

    with pytest.raises(subprocess.TimeoutExpired):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=tmp_path / "mcts.sqlite",
            pub_db_path=pub,
            backup_dir=tmp_path / "backups",
            log_dir=tmp_path / "logs",
            skip_mcts=True,
            fetch_fn=timeout_fetch,
            enrich_fn=_mock_enrich_fill_nulls,
        )
    assert _sha(tri) == sha_before
    assert list((tmp_path / "logs").glob("refresh_failure_*.json"))


# 9. Empty upstream response aborts and preserves live DB
def test_empty_upstream_response_aborts_and_preserves_live_db(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    sha_before = _sha(tri)

    with pytest.raises(RuntimeError, match="Empty upstream response"):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=tmp_path / "mcts.sqlite",
            pub_db_path=pub,
            backup_dir=tmp_path / "backups",
            log_dir=tmp_path / "logs",
            skip_mcts=True,
            fetch_fn=lambda tk, sp, limit=30: [],
            enrich_fn=_mock_enrich_fill_nulls,
        )
    assert _sha(tri) == sha_before
    assert list((tmp_path / "logs").glob("refresh_failure_*.json"))


# 10. Ownership enrichment failure aborts before publish
def test_ownership_enrichment_failure_aborts_before_publish(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    sha_before = _sha(tri)

    def fail_enrich(sdb, only_missing, strict, audit_only):
        raise subprocess.CalledProcessError(returncode=2, cmd=["enrich-trials-ownership.py"])

    with pytest.raises(subprocess.CalledProcessError):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=tmp_path / "mcts.sqlite",
            pub_db_path=pub,
            backup_dir=tmp_path / "backups",
            log_dir=tmp_path / "logs",
            skip_mcts=True,
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000002", title="New")],
            enrich_fn=fail_enrich,
        )
    assert _sha(tri) == sha_before
    assert list((tmp_path / "logs").glob("refresh_failure_*.json"))


# 11. Interrupted refresh & mid-publish MCTS failure rollback
def test_interrupted_refresh_and_mid_publish_mcts_failure_rollback(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    # Build valid baseline mcts first
    rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=mcts,
        pub_db_path=pub,
        backup_dir=tmp_path / "backups0",
        log_dir=tmp_path / "logs0",
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    tri_sha = _sha(tri)
    mcts_sha = _sha(mcts)

    # Simulate KeyboardInterrupt during enrichment
    def interrupt_enrich(sdb, only_missing, strict, audit_only):
        raise KeyboardInterrupt("simulated SIGINT")

    with pytest.raises(KeyboardInterrupt):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups1",
            log_dir=tmp_path / "logs1",
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000002")],
            enrich_fn=interrupt_enrich,
        )
    assert _sha(tri) == tri_sha
    assert _sha(mcts) == mcts_sha

    # Simulate failure right after trials replace & before mcts replace -> must roll back trials.sqlite!
    def boom_publish(phase):
        raise OSError("simulated disk error before mcts replace")

    with pytest.raises(OSError, match="simulated disk error"):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups2",
            log_dir=tmp_path / "logs2",
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000003", title="Should Roll Back")],
            enrich_fn=_mock_enrich_fill_nulls,
            publish_hook=boom_publish,
        )
    assert _sha(tri) == tri_sha
    assert _sha(mcts) == mcts_sha
    fail_logs = sorted((tmp_path / "logs2").glob("refresh_failure_*.json"))
    assert json.loads(fail_logs[-1].read_text())["rolledBackTrials"] is True


# 12. Failed validation rollback (corrupt audit JSON, generic CIK URL, mixed MCTS version)
def test_failed_validation_rollback_corrupt_audit_and_version_mismatch(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    sha_before = _sha(tri)

    def bad_enrich(sdb, only_missing, strict, audit_only):
        with sqlite3.connect(sdb) as db:
            db.execute("UPDATE trials SET ownership_audit_json='{not-json' WHERE nct='NCT00000001'")
            db.commit()

    with pytest.raises(ValueError, match="Corrupt ownership_audit_json"):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups",
            log_dir=tmp_path / "logs",
            skip_mcts=True,
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
            enrich_fn=bad_enrich,
        )
    assert _sha(tri) == sha_before

    # Mixed / legacy model_version in staged mcts DB rejected by validate_staged_mcts_db
    with sqlite3.connect(mcts) as db:
        db.execute("CREATE TABLE company_mcts (ticker TEXT, scenario TEXT, model_version TEXT, model_status TEXT, cash_budget_usd REAL, cash_available_usd REAL, ruin_pct REAL, asset_sale_pct REAL, programs_json TEXT)")
        db.execute("INSERT INTO company_mcts VALUES ('teva', 'baseline', 'p0-v3', 'unverified_pipeline_rights', 10, 100, NULL, 0, '[]')")
        db.commit()
    with pytest.raises(ValueError, match="model_version mismatch"):
        rt.validate_staged_mcts_db(mcts)


# 13. Repeated refresh idempotency (zero diff, zero enrichment refetch)
def test_repeated_refresh_idempotency_zero_diff_and_zero_refetch(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    missing_calls = []

    def track_enrich(sdb, only_missing, strict, audit_only):
        if only_missing:
            with sqlite3.connect(sdb) as db:
                missing_calls.append(db.execute("SELECT COUNT(*) FROM trials WHERE ownership_audit_json IS NULL").fetchone()[0])
        _mock_enrich_fill_nulls(sdb, only_missing, strict, audit_only)

    m1 = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=mcts,
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
        enrich_fn=track_enrich,
    )
    m2 = rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=mcts,
        pub_db_path=pub,
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
        enrich_fn=track_enrich,
    )
    assert m1["diff"] == {"added": 0, "updated": 0, "unchanged": 1, "deleted": 0, "duplicatesDropped": 0}
    assert m2["diff"] == {"added": 0, "updated": 0, "unchanged": 1, "deleted": 0, "duplicatesDropped": 0}
    assert missing_calls == [0, 0]
    assert m1["checksumsAfter"]["trialsSha256"] == m2["checksumsAfter"]["trialsSha256"]


# 14. Post-publish success manifest write failure rolls back BOTH trials.sqlite and mcts.sqlite (#5084449807)
def test_post_publish_success_manifest_failure_rolls_back_both_databases(tmp_path: Path, monkeypatch):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])

    # Baseline valid pair of DBs
    rt.refresh_trials(
        tickers=["teva"],
        db_path=tri,
        mcts_db_path=mcts,
        pub_db_path=pub,
        backup_dir=tmp_path / "backups0",
        log_dir=tmp_path / "logs0",
        fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000001")],
        enrich_fn=_mock_enrich_fill_nulls,
    )
    tri_sha_before = _sha(tri)
    mcts_sha_before = _sha(mcts)

    # Sub-case A: inject failure strictly on refresh_ok manifest write; refresh_failure succeeds
    orig_write_manifest = rt._write_manifest

    def fail_ok_manifest(log_dir: Path, prefix: str, payload: dict) -> Path:
        if prefix == "refresh_ok":
            raise OSError("simulated success manifest write failure")
        return orig_write_manifest(log_dir, prefix, payload)

    monkeypatch.setattr(rt, "_write_manifest", fail_ok_manifest)
    with pytest.raises(OSError, match="simulated success manifest write failure"):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups_a",
            log_dir=tmp_path / "logs_a",
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000004", title="New Trial A")],
            enrich_fn=_mock_enrich_fill_nulls,
        )

    assert _sha(tri) == tri_sha_before
    assert _sha(mcts) == mcts_sha_before
    fail_logs = sorted((tmp_path / "logs_a").glob("refresh_failure_*.json"))
    assert len(fail_logs) == 1
    fail_data = json.loads(fail_logs[0].read_text())
    assert fail_data["stage"] == "write_manifest"
    assert fail_data["rolledBackTrials"] is True
    assert fail_data["rolledBackMcts"] is True
    assert fail_data["rollbackErrors"] == []
    assert fail_data["liveChecksums"] == {
        "trialsSha256": tri_sha_before,
        "mctsSha256": mcts_sha_before,
    }

    # Sub-case B: real unwritable log_dir (regular file blocking mkdir for both ok & failure manifests)
    monkeypatch.undo()
    blocked_log = tmp_path / "blocked_log_dir"
    blocked_log.write_text("blocker")
    with pytest.raises(OSError):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups_b",
            log_dir=blocked_log,
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000005", title="New Trial B")],
            enrich_fn=_mock_enrich_fill_nulls,
        )

    assert _sha(tri) == tri_sha_before
    assert _sha(mcts) == mcts_sha_before


# 15. First-time DB creation with no backups removes both newly created DBs on post-publish failure
def test_first_time_creation_post_publish_failure_removes_both_new_databases(tmp_path: Path, monkeypatch):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    assert not tri.exists()
    assert not mcts.exists()

    orig_write_manifest = rt._write_manifest

    def fail_ok_manifest(log_dir: Path, prefix: str, payload: dict) -> Path:
        if prefix == "refresh_ok":
            raise OSError("simulated first-time manifest write failure")
        return orig_write_manifest(log_dir, prefix, payload)

    monkeypatch.setattr(rt, "_write_manifest", fail_ok_manifest)
    with pytest.raises(OSError, match="simulated first-time manifest write failure"):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups_first",
            log_dir=tmp_path / "logs_first",
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000006", title="First Creation")],
            enrich_fn=_mock_enrich_fill_nulls,
        )

    assert not tri.exists()
    assert not mcts.exists()
    fail_logs = sorted((tmp_path / "logs_first").glob("refresh_failure_*.json"))
    assert len(fail_logs) == 1
    fail_data = json.loads(fail_logs[0].read_text())
    assert fail_data["stage"] == "write_manifest"
    assert fail_data["rolledBackTrials"] is True
    assert fail_data["rolledBackMcts"] is True
    assert fail_data["rollbackErrors"] == []
    assert fail_data["backups"] == {"trials": None, "mcts": None}
    assert fail_data["liveChecksums"] == {"trialsSha256": None, "mctsSha256": None}


# 16. Mixed case: existing trials.sqlite restored + first-time mcts.sqlite removed on post-publish failure
def test_mixed_existing_trials_first_time_mcts_post_publish_failure_rollback(tmp_path: Path):
    tri = tmp_path / "trials.sqlite"
    mcts = tmp_path / "mcts.sqlite"
    pub = tmp_path / "public.sqlite"
    _make_mini_pub_db(pub)
    _create_17col_db(tri, [_make_row("NCT00000001")])
    tri_sha_before = _sha(tri)
    assert not mcts.exists()

    def after_publish_boom(phase: str):
        if phase == "after_publish":
            raise RuntimeError("post-publish check failed")

    with pytest.raises(RuntimeError, match="post-publish check failed"):
        rt.refresh_trials(
            tickers=["teva"],
            db_path=tri,
            mcts_db_path=mcts,
            pub_db_path=pub,
            backup_dir=tmp_path / "backups_mixed",
            log_dir=tmp_path / "logs_mixed",
            fetch_fn=lambda tk, sp, limit=30: [_make_row("NCT00000007", title="Mixed Case")],
            enrich_fn=_mock_enrich_fill_nulls,
            publish_hook=after_publish_boom,
        )

    assert _sha(tri) == tri_sha_before
    assert not mcts.exists()
    fail_logs = sorted((tmp_path / "logs_mixed").glob("refresh_failure_*.json"))
    assert len(fail_logs) == 1
    fail_data = json.loads(fail_logs[0].read_text())
    assert fail_data["stage"] == "post_publish"
    assert fail_data["rolledBackTrials"] is True
    assert fail_data["rolledBackMcts"] is True
    assert fail_data["rollbackErrors"] == []
    assert fail_data["liveChecksums"] == {"trialsSha256": tri_sha_before, "mctsSha256": None}

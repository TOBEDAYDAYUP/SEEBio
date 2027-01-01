"""Round 8 production artifact manifest, seebio_lib, and Migration 006 round-trip tests."""
from __future__ import annotations

import json
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from seebio_lib import (  # noqa: E402
    FinancialFieldStatus,
    file_sha256,
    quick_check_db,
    safe_net_cash,
    safe_net_cash_per_share,
)


def test_production_manifest_integrity() -> None:
    prod_dir = ROOT / "data" / "production"
    manifest = json.loads((prod_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["validationStatus"] == "VERIFIED"
    assert manifest["modelVersion"]
    assert manifest["dataVersion"]
    artifacts = manifest["artifacts"]
    assert len(artifacts) >= 14
    for key, desc in artifacts.items():
        fp = prod_dir / desc["path"]
        assert fp.exists(), f"Missing artifact {key}: {fp}"
        assert file_sha256(fp) == desc["sha256"], f"SHA mismatch on {key}"


def test_seebio_lib_safe_financial_helpers() -> None:
    assert FinancialFieldStatus.UNKNOWN.value == "UNKNOWN"
    assert safe_net_cash(50.0, 10.0, None, debt_eligible=False, cash_eligible=True) is None
    assert safe_net_cash(50.0, None, 20.0, debt_eligible=True, cash_eligible=True) == 30.0
    assert safe_net_cash_per_share(30.0, None) is None
    assert safe_net_cash_per_share(30.0, 0.0) is None
    assert safe_net_cash_per_share(30.0, 10.0) == 3.0


def test_migration_006_roundtrip_and_quick_check() -> None:
    pit = ROOT / "database" / "pit.sqlite"
    assert quick_check_db(pit) == "ok"
    up_sql = (ROOT / "scripts" / "migrations" / "006_r8_query_indexes.sql").read_text()
    down_sql = (ROOT / "scripts" / "migrations" / "006_r8_query_indexes_down.sql").read_text()
    with tempfile.TemporaryDirectory() as td:
        iso = Path(td) / "pit.sqlite"
        shutil.copy2(pit, iso)
        c = sqlite3.connect(str(iso))
        c.executescript(down_sql)
        idx_down = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()}
        assert "idx_pit_effective" not in idx_down
        assert "idx_prod_rev_obs_drug" not in idx_down
        c.executescript(up_sql)
        idx_up = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()}
        assert "idx_pit_effective" in idx_up
        assert "idx_prod_rev_obs_drug" in idx_up
        assert c.execute("PRAGMA quick_check").fetchall() == [("ok",)]
        c.close()

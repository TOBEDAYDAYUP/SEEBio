"""Test-first verification for R08 (standalone OCF vs annual proxy) and R09 (strict 4Q average)."""
from __future__ import annotations

import importlib.util
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "enrich_sec", ROOT / "scripts" / "enrich-sec-companyfacts.py"
)
enrich = importlib.util.module_from_spec(spec)
spec.loader.exec_module(enrich)


def _gaap(entries: list[dict]) -> dict:
    return {
        "NetCashProvidedByUsedInOperatingActivities": {
            "units": {"USD": entries}
        }
    }


def test_r08_same_fy_ytd_differencing():
    gaap = _gaap(
        [
            {"start": "2025-01-01", "end": "2025-03-31", "val": -10e6, "filed": "2025-05-01", "form": "10-Q"},
            {"start": "2025-01-01", "end": "2025-06-30", "val": -35e6, "filed": "2025-08-01", "form": "10-Q"},
            {"start": "2025-01-01", "end": "2025-09-30", "val": -65e6, "filed": "2025-11-01", "form": "10-Q"},
            {"start": "2025-01-01", "end": "2025-12-31", "val": -105e6, "filed": "2026-02-20", "form": "10-K"},
        ]
    )
    res = enrich.extract_standalone_ocf(gaap, "2026-12-22")
    assert isinstance(res, dict)
    assert res["ocf_q_usd"] == -40e6
    assert res["ocf_q_period"] == "2025-12-31"
    assert res["ocf_method"] == "ytd_diff_fy_9m"
    assert res["ocf_4q_avg_usd"] == -26.25e6
    assert res["ocf_4q_count"] == 4
    assert res["ocf_annual_proxy_usd"] is None


def test_r08_annual_only_never_populates_real_standalone_ocf():
    gaap = _gaap(
        [
            {"start": "2025-01-01", "end": "2025-12-31", "val": -120e6, "filed": "2026-03-01", "form": "20-F"},
        ]
    )
    res = enrich.extract_standalone_ocf(gaap, "2026-12-22")
    assert isinstance(res, dict)
    assert res["ocf_q_usd"] is None
    assert res["ocf_annual_proxy_usd"] == -30e6
    assert res["ocf_method"] == "annual_div4_proxy"
    assert res["ocf_4q_avg_usd"] is None


def test_r08_rejects_cross_fy_missing_prior_and_future_filings():
    gaap = _gaap(
        [
            # Wrong fiscal year start for Q2 vs 9M
            {"start": "2024-01-01", "end": "2024-06-30", "val": -20e6, "filed": "2024-08-01", "form": "10-Q"},
            {"start": "2025-01-01", "end": "2025-09-30", "val": -65e6, "filed": "2025-11-01", "form": "10-Q"},
            # Future filing after as_of must be excluded
            {"start": "2025-01-01", "end": "2025-03-31", "val": -10e6, "filed": "2027-01-05", "form": "10-Q"},
        ]
    )
    res = enrich.extract_standalone_ocf(gaap, "2026-12-22")
    assert isinstance(res, dict)
    assert res["ocf_q_usd"] is None
    assert res["ocf_4q_avg_usd"] is None


def test_r09_strict_four_consecutive_quarters_required():
    # 2 quarters only -> NO strict 4Q average
    two_q = _gaap(
        [
            {"start": "2025-01-01", "end": "2025-03-31", "val": -10e6, "filed": "2025-05-01", "form": "10-Q"},
            {"start": "2025-01-01", "end": "2025-06-30", "val": -30e6, "filed": "2025-08-01", "form": "10-Q"},
        ]
    )
    r2 = enrich.extract_standalone_ocf(two_q, "2026-12-22")
    assert r2["ocf_4q_avg_usd"] is None
    assert r2["ocf_avail_q_count"] == 2
    assert r2["ocf_avail_avg_usd"] == -15e6

    # Gap missing middle quarter (Q1 2025, Q3 2025, Q4 2025, Q1 2026) -> NOT consecutive!
    gap = _gaap(
        [
            {"start": "2025-01-01", "end": "2025-03-31", "val": -10e6, "filed": "2025-05-01", "form": "10-Q"},
            {"start": "2025-07-01", "end": "2025-09-30", "val": -20e6, "filed": "2025-11-01", "form": "10-Q"},
            {"start": "2025-10-01", "end": "2025-12-31", "val": -30e6, "filed": "2026-02-01", "form": "10-Q"},
            {"start": "2026-01-01", "end": "2026-03-31", "val": -40e6, "filed": "2026-05-01", "form": "10-Q"},
        ]
    )
    rg = enrich.extract_standalone_ocf(gap, "2026-12-22")
    assert rg["ocf_4q_avg_usd"] is None
    assert rg["ocf_4q_count"] == 0

    # Exact 4 consecutive standalone quarters: -10/-20/-30/-40 -> -25M
    four_q = _gaap(
        [
            {"start": "2025-01-01", "end": "2025-03-31", "val": -10e6, "filed": "2025-05-01", "form": "10-Q"},
            {"start": "2025-04-01", "end": "2025-06-30", "val": -20e6, "filed": "2025-08-01", "form": "10-Q"},
            {"start": "2025-07-01", "end": "2025-09-30", "val": -30e6, "filed": "2025-11-01", "form": "10-Q"},
            {"start": "2025-10-01", "end": "2025-12-31", "val": -40e6, "filed": "2026-02-01", "form": "10-Q"},
        ]
    )
    r4 = enrich.extract_standalone_ocf(four_q, "2026-12-22")
    assert r4["ocf_4q_avg_usd"] == -25e6
    assert r4["ocf_4q_count"] == 4


def test_r09_recompute_clears_stale_4q_avg_on_success(tmp_path: Path):
    db_path = tmp_path / "test.sqlite"
    con = sqlite3.connect(db_path)
    con.execute(
        """CREATE TABLE company_financials (
            ticker TEXT, cik INTEGER, cash_date TEXT, cash_filed_date TEXT,
            ocf_q_usd REAL, ocf_q_period TEXT, ocf_4q_avg_usd REAL, ocf_method TEXT
        )"""
    )
    con.execute(
        "INSERT INTO company_financials VALUES ('AAA', 1, '2026-09-30', '2026-11-01', -10000000, '2026-09-30', -25000000, 'standalone_3m')"
    )
    con.commit()
    enrich.ensure_columns(con)
    enrich.apply_enrichment_result(
        con,
        "AAA",
        {
            "fetch_ok": True,
            "cash_filed": "2026-11-01",
            "restr_val": None,
            "total_debt": None,
            "ocf_q_usd": -10e6,
            "ocf_q_period": "2026-09-30",
            "ocf_4q_avg_usd": None,
            "ocf_4q_count": 0,
            "ocf_avail_avg_usd": -10e6,
            "ocf_avail_q_count": 1,
            "ocf_annual_proxy_usd": None,
            "ocf_annual_proxy_period": None,
            "ocf_method": "standalone_3m",
        },
        "2026-12-22T00:00:00Z",
    )
    row = con.execute(
        "SELECT ocf_4q_avg_usd, ocf_avail_q_count, ocf_fetch_status FROM company_financials WHERE ticker='AAA'"
    ).fetchone()
    con.close()
    assert row == (None, 1, "ok")

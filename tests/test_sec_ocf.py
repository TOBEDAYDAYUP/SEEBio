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
    res = enrich.extract_standalone_ocf(gaap, "2026-03-01")
    assert isinstance(res, dict)
    assert res["ocf_q_usd"] == -40e6
    assert res["ocf_q_period"] == "2025-12-31"
    assert res["ocf_method"] == "ytd_diff_fy_9m"
    assert res["ocf_4q_avg_usd"] == -26.25e6
    assert res["ocf_4q_count"] == 4
    assert res["ocf_annual_proxy_usd"] is None
    assert res["ocf_is_stale"] == 0

    # Same fixture evaluated >180d later (2026-12-22) must be quarantined as stale
    stale = enrich.extract_standalone_ocf(gaap, "2026-12-22")
    assert stale["ocf_q_usd"] is None
    assert stale["ocf_is_stale"] == 1
    assert stale["ocf_stale_q_usd"] == -40e6
    assert stale["ocf_stale_q_period"] == "2025-12-31"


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
    r2 = enrich.extract_standalone_ocf(two_q, "2025-08-15")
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
    rg = enrich.extract_standalone_ocf(gap, "2026-05-15")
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
    r4 = enrich.extract_standalone_ocf(four_q, "2026-03-01")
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


def test_r3_stale_standalone_ocf_quarantined_like_nbp():
    # NBP-style: old standalone FY/9M quarter from 2020-12-31 (+$152.258M) followed by 2023 annual-only
    gaap = _gaap(
        [
            {"start": "2020-01-01", "end": "2020-09-30", "val": -50e6, "filed": "2020-11-15", "form": "6-K"},
            {"start": "2020-01-01", "end": "2020-12-31", "val": 102.258e6, "filed": "2021-04-28", "form": "20-F"},
            {"start": "2023-01-01", "end": "2023-12-31", "val": -183.798e6, "filed": "2024-04-30", "form": "20-F"},
        ]
    )
    res = enrich.extract_standalone_ocf(gaap, "2026-12-22", cash_date="2025-12-31")
    assert res["ocf_q_usd"] is None
    assert res["ocf_q_period"] is None
    assert res["ocf_4q_avg_usd"] is None
    assert res["ocf_4q_count"] == 0
    assert res["ocf_is_stale"] == 1
    assert res["ocf_method"] == "stale_standalone_ocf"
    assert res["ocf_stale_q_period"] == "2020-12-31"
    assert abs(res["ocf_stale_q_usd"] - 152.258e6) < 1.0
    assert abs(res["ocf_annual_proxy_usd"] - (-45.9495e6)) < 1.0
    assert res["ocf_annual_proxy_period"] == "2023-12-31"

    # Lag > 110d behind cash_date marks fresh-enough quarter as stale
    lag_res = enrich.extract_standalone_ocf(
        _gaap([{"start": "2025-10-01", "end": "2025-12-31", "val": -2e6, "filed": "2026-03-01", "form": "10-K"}]),
        "2026-06-20",
        cash_date="2026-06-30",
    )
    assert lag_res["ocf_q_usd"] is None
    assert lag_res["ocf_is_stale"] == 1


def test_r3_same_period_debt_no_cross_period_no_double_count_no_zero_coercion():
    # TEVA-style: 2017 LongTermDebt MUST be ignored; 2026-09-30 LongTermNotesAndLoans + DebtCurrent = $16.718B
    teva_gaap = {
        "LongTermDebt": {"units": {"USD": [{"end": "2017-12-31", "val": 28829e6, "filed": "2018-02-12", "form": "10-K"}]}},
        "LongTermNotesAndLoans": {"units": {"USD": [{"end": "2026-09-30", "val": 12680e6, "filed": "2026-11-03", "form": "10-Q"}]}},
        "DebtCurrent": {"units": {"USD": [{"end": "2026-09-30", "val": 4038e6, "filed": "2026-11-03", "form": "10-Q"}]}},
        "LongTermDebtCurrent": {"units": {"USD": [{"end": "2026-09-30", "val": 4038e6, "filed": "2026-11-03", "form": "10-Q"}]}},
    }
    teva_debt = enrich.extract_debt_same_period(teva_gaap, "2026-12-22", "2026-09-30")
    assert teva_debt["debt_completeness"] == "complete"
    assert teva_debt["total_debt_usd"] == 16718e6
    assert teva_debt["debt_lt_usd"] == 12680e6
    assert teva_debt["debt_st_usd"] == 4038e6
    assert teva_debt["debt_date"] == "2026-09-30"

    # HCM-style alias dedup: LongTermDebtCurrent == ShortTermBorrowings
    hcm_gaap = {
        "LongTermDebtNoncurrent": {"units": {"USD": [{"end": "2025-12-31", "val": 68189e3, "filed": "2026-03-01", "form": "20-F"}]}},
        "LongTermDebtCurrent": {"units": {"USD": [{"end": "2025-12-31", "val": 24971e3, "filed": "2026-03-01", "form": "20-F"}]}},
        "ShortTermBorrowings": {"units": {"USD": [{"end": "2025-12-31", "val": 24971e3, "filed": "2026-03-01", "form": "20-F"}]}},
    }
    hcm_debt = enrich.extract_debt_same_period(hcm_gaap, "2026-12-22", "2025-12-31")
    assert hcm_debt["debt_completeness"] == "complete"
    assert hcm_debt["total_debt_usd"] == 93160e3

    # RVMD-style partial LT-only MUST return total_debt_usd=None (no defaulting missing ST to 0!)
    rvmd_gaap = {
        "ConvertibleLongTermNotesPayable": {"units": {"USD": [{"end": "2026-09-30", "val": 487880e3, "filed": "2026-11-04", "form": "10-Q"}]}},
    }
    rvmd_debt = enrich.extract_debt_same_period(rvmd_gaap, "2026-12-22", "2026-09-30")
    assert rvmd_debt["total_debt_usd"] is None
    assert rvmd_debt["debt_completeness"] == "partial_lt_only"
    assert rvmd_debt["debt_lt_usd"] == 487880e3
    assert rvmd_debt["debt_st_usd"] is None

    # Explicit 0 + 0 IS complete zero
    zero_gaap = {
        "LongTermDebtNoncurrent": {"units": {"USD": [{"end": "2026-09-30", "val": 0, "filed": "2026-11-01", "form": "10-Q"}]}},
        "DebtCurrent": {"units": {"USD": [{"end": "2026-09-30", "val": 0, "filed": "2026-11-01", "form": "10-Q"}]}},
    }
    z = enrich.extract_debt_same_period(zero_gaap, "2026-12-22", "2026-09-30")
    assert z["debt_completeness"] == "complete"
    assert z["total_debt_usd"] == 0.0

    # Cross-period only (old 2023 ST debt, anchor 2025-12-31) MUST return unavailable
    stale_gaap = {
        "ShortTermBorrowings": {"units": {"USD": [{"end": "2023-12-31", "val": 4221e3, "filed": "2024-04-30", "form": "20-F"}]}},
    }
    st = enrich.extract_debt_same_period(stale_gaap, "2026-12-22", "2025-12-31")
    assert st["total_debt_usd"] is None
    assert st["debt_completeness"] == "unavailable"

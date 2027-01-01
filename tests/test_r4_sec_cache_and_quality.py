"""R4-01 & R4-02 regression tests: quality.py CI fixes & sec_client disk caching / offline replay."""
from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import quality
import sec_client
import sec_concept_registry as scr


def test_quality_allows_natural_one_sponsor_turnover_when_registry_advances():
    today = date.today().isoformat()
    before = dict(companies=670, current=666, latest=today, bars=332614, sponsors=369, trials=2052, registry="2026-12-22")
    after = dict(before, sponsors=368, trials=2049, registry="2026-12-31")
    warns = quality.check(before, after, job="trials")
    assert any("sponsors" in w for w in warns)


def test_quality_still_blocks_catastrophic_sponsor_drop():
    today = date.today().isoformat()
    before = dict(companies=670, current=666, latest=today, bars=332614, sponsors=369, trials=2052, registry="2026-12-22")
    after = dict(before, sponsors=300, registry="2026-12-31")
    try:
        quality.check(before, after, job="trials")
        assert False, "Expected ValueError on catastrophic sponsor drop"
    except ValueError as exc:
        assert "sponsors" in str(exc)


def test_quality_non_prices_job_warns_instead_of_blocking_on_stale_bars():
    stale = (date.today() - timedelta(days=9)).isoformat()
    rec = dict(companies=670, current=666, latest=stale, bars=328625, sponsors=369, trials=2052, registry="2026-12-22")
    warns = quality.check(rec, rec, job="filings")
    assert any("stale" in w.lower() for w in warns)
    try:
        quality.check(rec, rec, job="prices")
        assert False, "Expected ValueError for stale bars on prices job"
    except ValueError as exc:
        assert "Stale" in str(exc)


def test_sec_client_cache_and_offline_replay():
    orig_dir, orig_db = sec_client.CACHE_DIR, sec_client.MANIFEST_DB
    try:
        with tempfile.TemporaryDirectory() as td:
            sec_client.CACHE_DIR = Path(td)
            sec_client.MANIFEST_DB = Path(td) / "manifest.sqlite"
            sec_client.reset_metrics()
            test_url = "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/test.htm"
            sec_client.write_cache(test_url, b"<html>Cached filing body</html>", 200, cik=1, doc_type="exhibit_htm")
            # Offline replay hits cache with ZERO HTTP requests!
            txt = sec_client.fetch_url(test_url, offline_only=True)
            assert txt == "<html>Cached filing body</html>"
            snap = sec_client.get_health_snapshot()
            assert snap["sessionMetrics"]["http_requests"] == 0
            assert snap["sessionMetrics"]["cache_hits"] == 1
            assert snap["cachedDocuments200"] == 1
            # Uncached URL in offline mode returns None cleanly without network call
            assert sec_client.fetch_url("https://www.sec.gov/Archives/edgar/data/1/miss.htm", offline_only=True) is None
    finally:
        sec_client.CACHE_DIR, sec_client.MANIFEST_DB = orig_dir, orig_db
        sec_client.reset_metrics()


def test_pick_duration_fy_prefers_latest_year_over_stale_higher_priority_tag():
    """Regression for PFE bug: FY2025 on tag[1] must beat FY2023 on tag[0], while same-year ties favor tag[0]."""
    tax = {
        "RevenueFromContractWithCustomerExcludingAssessedTax": {
            "units": {
                "USD": [
                    {"start": "2023-01-01", "end": "2023-12-31", "filed": "2024-02-22", "form": "10-K", "val": 50_914_000_000, "accn": "a1"},
                ]
            }
        },
        "Revenues": {
            "units": {
                "USD": [
                    {"start": "2025-01-01", "end": "2025-12-31", "filed": "2026-02-26", "form": "10-K", "val": 62_579_000_000, "accn": "a2"},
                ]
            }
        },
    }
    res = scr._pick_duration_fy(
        tax,
        ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues"],
        "2026-12-31",
    )
    assert res is not None and res[0] == 62_579_000_000 and res[1] == "2025-12-31"

    # Same-year tie (TEVA/IONS case): tag[0] must beat tag[1]
    tax_same_yr = {
        "RevenueFromContractWithCustomerExcludingAssessedTax": {
            "units": {
                "USD": [
                    {"start": "2025-01-01", "end": "2025-12-31", "filed": "2026-02-03", "form": "10-K", "val": 17_258_000_000, "accn": "t1"},
                ]
            }
        },
        "Revenues": {
            "units": {
                "USD": [
                    {"start": "2025-01-01", "end": "2025-12-31", "filed": "2026-02-03", "form": "10-K", "val": 1_500_000_000, "accn": "t2"},
                ]
            }
        },
    }
    res2 = scr._pick_duration_fy(
        tax_same_yr,
        ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues"],
        "2026-12-31",
    )
    assert res2 is not None and res2[0] == 17_258_000_000 and res2[1] == "2025-12-31"

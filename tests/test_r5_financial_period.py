"""Regression tests for Round 5 financial period selection (_pick_duration_fy & _pick_latest_ytd)."""
from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_concept_registry as scr


def test_pick_latest_ytd_prefers_latest_period_over_stale_higher_priority_tag():
    tax = {
        "NetCashProvidedByUsedInOperatingActivities": {
            "units": {
                "USD": [
                    {"start": "2024-01-01", "end": "2024-09-30", "filed": "2024-11-01", "form": "10-Q", "val": 100_000_000, "accn": "a1"},
                ]
            }
        },
        "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations": {
            "units": {
                "USD": [
                    {"start": "2026-01-01", "end": "2026-09-30", "filed": "2026-11-01", "form": "10-Q", "val": 250_000_000, "accn": "a2"},
                ]
            }
        },
    }
    res = scr._pick_latest_ytd(
        tax,
        [
            "NetCashProvidedByUsedInOperatingActivities",
            "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
        ],
        "2026-12-31",
    )
    assert res is not None and res[0] == 250_000_000 and res[1] == "2026-09-30"


def test_pick_latest_ytd_breaks_same_period_tie_by_tag_priority():
    tax = {
        "NetCashProvidedByUsedInOperatingActivities": {
            "units": {
                "USD": [
                    {"start": "2026-01-01", "end": "2026-09-30", "filed": "2026-11-01", "form": "10-Q", "val": 300_000_000, "accn": "b1"},
                ]
            }
        },
        "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations": {
            "units": {
                "USD": [
                    {"start": "2026-01-01", "end": "2026-09-30", "filed": "2026-11-01", "form": "10-Q", "val": 290_000_000, "accn": "b2"},
                ]
            }
        },
    }
    res = scr._pick_latest_ytd(
        tax,
        [
            "NetCashProvidedByUsedInOperatingActivities",
            "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
        ],
        "2026-12-31",
    )
    assert res is not None and res[0] == 300_000_000 and res[1] == "2026-09-30"


def test_pick_duration_fy_respects_as_of_no_future_leak():
    tax = {
        "Revenues": {
            "units": {
                "USD": [
                    {"start": "2024-01-01", "end": "2024-12-31", "filed": "2025-02-20", "form": "10-K", "val": 100, "accn": "c1"},
                    {"start": "2025-01-01", "end": "2025-12-31", "filed": "2026-02-20", "form": "10-K", "val": 200, "accn": "c2"},
                ]
            }
        }
    }
    res_2025 = scr._pick_duration_fy(tax, ["Revenues"], "2025-12-31")
    assert res_2025 is not None and res_2025[0] == 100 and res_2025[1] == "2024-12-31"
    res_2026 = scr._pick_duration_fy(tax, ["Revenues"], "2026-12-31")
    assert res_2026 is not None and res_2026[0] == 200 and res_2026[1] == "2025-12-31"

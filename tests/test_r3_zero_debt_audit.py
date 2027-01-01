"""R3-01 & R3-02 regression tests: preferred stock excluded from debt, strict 2% zero-debt proof."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_filing_parser as sfp
import sec_concept_registry as reg


def test_convertible_preferred_stock_is_never_classified_as_debt():
    assert sfp.classify_liability_line("Convertible preferred stock") == "subtotal_or_header"
    assert sfp.classify_liability_line("Series D Convertible Preferred Stock") == "subtotal_or_header"
    assert sfp.classify_liability_line("Redeemable convertible preferred stock") == "subtotal_or_header"
    assert sfp.classify_liability_line("Convertible senior notes, net") == "financial_debt"
    assert sfp.classify_liability_line("Note payable - current") == "financial_debt"
    assert sfp.classify_liability_line("Finance lease liability") == "finance_lease"
    assert sfp.classify_liability_line("Operating lease liability") == "operating_lease"
    assert sfp.classify_liability_line("Other noncurrent liabilities") == "unclassified_or_other"


def test_balance_sheet_parser_stops_at_total_liabilities():
    bs = {
        "currency": "USD",
        "scale": 1000.0,
        "rows": [
            {"label": "Accounts payable", "rawValue": 100, "value": 100_000},
            {"label": "Total liabilities", "rawValue": 100, "value": 100_000},
            {"label": "Convertible preferred stock", "rawValue": 500_000, "value": 500_000_000},
            {"label": "Stockholders' equity", "rawValue": 200, "value": 200_000},
        ],
    }
    res = sfp.analyze_balance_sheet_liabilities(bs)
    assert res["totalLiabilities"] == 100_000
    assert res["identifiedFinancialDebt"] == 0.0
    assert res["residual"] == 0.0


def test_prove_verified_zero_debt_strict_2pct_rejects_9pct_unexplained_residual():
    gaap = {
        "Assets": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 100_000_000}]}},
        "StockholdersEquity": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 0}]}},
        "Liabilities": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 100_000_000}]}},
        # Only 91% explained (9% unexplained residual — passed Round 2, MUST FAIL Round 3!)
        "AccountsPayableCurrent": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 91_000_000}]}},
    }
    assert reg.prove_verified_zero_debt(gaap, "2026-09-30", "2026-12-31") is None

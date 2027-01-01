"""Round 2 regression tests for SEC Concept Registry, XBRL scale guard & verified zero debt."""
from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_concept_registry as reg


def test_detect_currency_prefers_ifrs_core_over_usgaap_stub():
    facts = {
        "facts": {
            "us-gaap": {"SomeMinorTag": {"units": {"USD": [{"val": 100}]}}},
            "ifrs-full": {
                "CashAndCashEquivalents": {"units": {"EUR": [{"val": 5000000}]}},
                "Assets": {"units": {"EUR": [{"val": 9000000}]}},
                "Revenue": {"units": {"EUR": [{"val": 2000000}]}},
            },
        }
    }
    tax, cur = reg.detect_currency_and_standard(facts)
    assert tax == "ifrs-full"
    assert cur == "EUR"


def test_scale_anomaly_guard_flags_nsrx_like_typo():
    facts = {
        "facts": {
            "us-gaap": {
                "Assets": {"units": {"USD": [{"end": "2025-12-31", "filed": "2026-03-20", "form": "20-F", "val": 5_004_000}]}},
                "Revenues": {"units": {"USD": [{"start": "2025-01-01", "end": "2025-12-31", "filed": "2026-03-20", "form": "20-F", "val": 1_235_000_000}]}},
                "NetIncomeLoss": {"units": {"USD": [{"start": "2025-01-01", "end": "2025-12-31", "filed": "2026-03-20", "form": "20-F", "val": -5_856_000}]}},
            }
        }
    }
    res = reg.extract_balance_and_income_extended(facts, "2026-12-31", "us-gaap", "USD", "2025-12-31")
    assert res["scale_anomaly_flag"] == 1
    assert res["revenue_usd_v2"] is None
    assert res["raw_anomalous_revenue_usd"] == 1_235_000_000.0


def test_prove_verified_zero_debt_requires_accounting_evidence():
    # Missing tags -> NOT verified zero
    assert reg.prove_verified_zero_debt({}, "2026-09-30", "2026-12-31") is None

    # Reconciled balance sheet where >= 90% of liabilities are explicit non-debt operating items
    gaap_zero = {
        "Assets": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 50_000_000}]}},
        "StockholdersEquity": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 40_000_000}]}},
        "Liabilities": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 10_000_000}]}},
        "AccountsPayableCurrent": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 4_000_000}]}},
        "AccruedLiabilitiesCurrent": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 3_500_000}]}},
        "OperatingLeaseLiabilityCurrent": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 1_000_000}]}},
        "OperatingLeaseLiabilityNoncurrent": {"units": {"USD": [{"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "val": 1_500_000}]}},
    }
    ok2 = reg.prove_verified_zero_debt(gaap_zero, "2026-09-30", "2026-12-31")
    assert ok2 is not None
    assert ok2["total_debt_usd"] == 0.0
    assert ok2["debt_completeness"] == "complete"
    assert "verified_zero" in ok2["debt_method"]


def test_resolve_cash_extended_combined_without_restricted_history():
    gaap = {
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": {
            "units": {
                "USD": [
                    {"end": "2026-09-30", "filed": "2026-11-05", "form": "10-Q", "accn": "0001-26-000001", "val": 6_437_000_000}
                ]
            }
        }
    }
    uncertain_base = lambda *args, **kwargs: {"cash_basis_uncertain": 1, "cash_available_usd": None}
    res = reg.resolve_cash_extended(gaap, "2026-12-31", uncertain_base)
    assert res["cash_usd"] == 6_437_000_000
    assert res["cash_basis"] == "unrestricted_reported"
    assert res["cash_basis_uncertain"] == 0


def test_live_public_db_round2_invariants():
    db = ROOT / "database" / "public.sqlite"
    assert db.exists()
    c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    c.row_factory = sqlite3.Row
    nsrx = dict(c.execute("SELECT revenue_usd, scale_anomaly_flag, total_debt_usd, debt_completeness FROM company_financials WHERE ticker='NSRX'").fetchone())
    assert nsrx["scale_anomaly_flag"] == 1
    assert nsrx["revenue_usd"] is None
    gild = dict(c.execute("SELECT cash_usd, total_debt_usd, debt_completeness FROM company_financials WHERE ticker='GILD'").fetchone())
    assert gild["cash_usd"] is not None and gild["cash_usd"] > 1e9
    assert gild["debt_completeness"] == "complete"
    biib = dict(c.execute("SELECT cash_usd FROM company_financials WHERE ticker='BIIB'").fetchone())
    assert biib["cash_usd"] is not None and biib["cash_usd"] > 5e8
    eprx = dict(c.execute("SELECT cash_usd, cash_filing_form FROM company_financials WHERE ticker='EPRX'").fetchone())
    assert eprx["cash_usd"] is not None and eprx["cash_filing_form"] in ("40-F", "10-Q", "10-K", "20-F")
    c.close()

"""Round 4.1 Final Data Integrity Gate — Python regression tests (Debt P0, Restricted Cash P0, Pipeline Ownership P0)."""
from __future__ import annotations

import importlib.util
import json
import sqlite3
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


sec_mod = _load_module("enrich_sec_r41", ROOT / "scripts" / "enrich-sec-companyfacts.py")
own_mod = _load_module("enrich_own_r41", ROOT / "scripts" / "enrich-trials-ownership.py")
mcts_mod = _load_module("precompute_mcts_r41", ROOT / "scripts" / "precompute-mcts.py")


def _usd(end: str, val: float, filed: str = "2026-11-05", form: str = "10-Q", accn: str = "0000000000-26-000001"):
    return {"units": {"USD": [{"end": end, "val": val, "filed": filed, "form": form, "accn": accn}]}}


# --- 1. P0 Debt Completeness ---

def test_codex_p1_prefers_reported_total_debt_over_incomplete_components():
    gaap = {
        "DebtAndCapitalLeaseObligations": _usd("2026-09-30", 500e6),
        "ConvertibleLongTermNotesPayable": _usd("2026-09-30", 100e6),
        "DebtCurrent": _usd("2026-09-30", 50e6),
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2026-09-30")
    assert res["debt_completeness"] == "complete"
    assert res["total_debt_usd"] == 500e6
    assert res["debt_method"] == "DebtAndCapitalLeaseObligations"
    assert res["debt_is_stale"] == 0


def test_narrow_components_only_never_marked_complete():
    # ARWR-style: ConvertibleDebtNoncurrent + LongTermLineOfCredit + LinesOfCreditCurrent
    gaap = {
        "ConvertibleDebtNoncurrent": _usd("2026-09-30", 683_484_000),
        "LongTermLineOfCredit": _usd("2026-09-30", 155_400_000),
        "LinesOfCreditCurrent": _usd("2026-09-30", 40_000_000),
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2026-09-30")
    assert res["debt_completeness"] == "partial_component_only"
    assert res["total_debt_usd"] is None
    assert res["debt_lt_usd"] == 838_884_000
    assert res["debt_st_usd"] == 40_000_000


def test_opk_contradiction_guard_reconciles_long_term_debt():
    gaap = {
        "LongTermDebtNoncurrent": _usd("2026-09-30", 1_563_000),
        "OtherLongTermDebtNoncurrent": _usd("2026-09-30", 1_563_000),
        "SeniorLongTermNotes": _usd("2026-09-30", 370_225_000),
        "ConvertibleLongTermNotesPayable": _usd("2026-09-30", 92_458_000),
        "LongTermDebtCurrent": _usd("2026-09-30", 1_189_000),
        "LoansPayableToBankCurrent": _usd("2026-09-30", 13_149_000),
        "LongTermDebt": _usd("2026-09-30", 477_395_000),
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2026-09-30")
    assert res["debt_completeness"] == "complete"
    assert res["total_debt_usd"] == 477_395_000
    assert "reconciled_components" in (res["debt_method"] or "")


def test_nuvb_combined_lt_plus_separate_st_borrowings():
    gaap = {
        "LongTermDebt": _usd("2026-09-30", 279_459_000),
        "ConvertibleDebt": _usd("2026-09-30", 279_459_000),
        "OtherLongTermDebtNoncurrent": _usd("2026-09-30", 0),
        "ShortTermBorrowings": _usd("2026-09-30", 5_966_000),
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2026-09-30")
    assert res["debt_completeness"] == "complete"
    assert res["total_debt_usd"] == 285_425_000


def test_sprb_carrying_value_preserved_over_undiscounted_maturity_footnote():
    gaap = {
        "LongTermDebtNoncurrent": _usd("2026-09-30", 3_822_000),
        "LongTermDebtCurrent": _usd("2026-09-30", 4_000_000),
        "LongTermDebt": _usd("2026-09-30", 19_475_000),  # includes future interest & discount
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2026-09-30")
    assert res["debt_completeness"] == "complete"
    assert res["total_debt_usd"] == 7_822_000


def test_debt_freshness_remains_independent_of_completeness():
    gaap = {
        "LongTermDebtNoncurrent": _usd("2025-12-31", 68_189_000, filed="2026-03-01", form="20-F"),
        "LongTermDebtCurrent": _usd("2025-12-31", 24_971_000, filed="2026-03-01", form="20-F"),
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2025-12-31")
    assert res["debt_completeness"] == "complete"
    assert res["total_debt_usd"] == 93_160_000
    assert res["debt_is_stale"] == 1


def test_convertible_alias_deduped():
    gaap = {
        "ConvertibleDebtNoncurrent": _usd("2026-09-30", 200e6),
        "ConvertibleLongTermNotesPayable": _usd("2026-09-30", 200e6),
        "NotesPayableCurrent": _usd("2026-09-30", 10e6),
    }
    res = sec_mod.extract_debt_same_period(gaap, "2026-12-22", "2026-09-30")
    assert res["debt_completeness"] == "partial_component_only"
    assert res["total_debt_usd"] is None
    assert res["debt_lt_usd"] == 200e6  # deduped, never 400M


# --- 2. P0 Restricted Cash Integrity ---

def test_jnj_cross_period_restricted_cash_never_deducted():
    gaap = {
        "CashAndCashEquivalentsAtCarryingValue": _usd("2026-09-27", 16_910_000_000),
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": _usd("2026-09-27", 16_910_000_000),
        "RestrictedCashAndCashEquivalentsAtCarryingValue": _usd("2023-04-02", 26_865_000_000),
    }
    res = sec_mod.extract_cash_and_restricted_same_period(gaap, 16_910_000_000, "2026-09-27", "2026-12-22")
    assert res["cash_basis"] == "unrestricted_reported"
    assert res["cash_available_usd"] == 16_910_000_000
    assert res["restricted_cash_deducted"] == 0
    assert res["cash_basis_uncertain"] == 0
    assert res["restricted_cash_usd"] == 0.0
    assert res["restricted_cash_date"] == "2026-09-27"


def test_srzn_mistagged_combined_carrying_value_ignored():
    gaap = {
        "CashAndCashEquivalentsAtCarryingValue": _usd("2026-09-30", 100_353_000),
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": _usd("2026-09-30", 100_988_000),
        "RestrictedCashAndCashEquivalentsAtCarryingValue": _usd("2026-09-30", 100_988_000),
        "RestrictedCash": _usd("2026-09-30", 635_000),
    }
    res = sec_mod.extract_cash_and_restricted_same_period(gaap, 100_353_000, "2026-09-30", "2026-12-22")
    assert res["cash_basis"] == "unrestricted_reported"
    assert res["cash_available_usd"] == 100_353_000
    assert res["restricted_cash_usd"] == 635_000
    assert res["restricted_cash_deducted"] == 0


def test_apus_imnn_unrestricted_cash_never_double_deducted():
    gaap = {
        "CashAndCashEquivalentsAtCarryingValue": _usd("2026-09-30", 17_912),
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": _usd("2026-09-30", 8_017_912),
        "RestrictedCashCurrent": _usd("2026-09-30", 8_000_000),
    }
    res = sec_mod.extract_cash_and_restricted_same_period(gaap, 17_912, "2026-09-30", "2026-12-22")
    assert res["cash_basis"] == "unrestricted_reported"
    assert res["cash_available_usd"] == 17_912
    assert res["restricted_cash_usd"] == 8_000_000
    assert res["restricted_cash_deducted"] == 0


def test_includes_restricted_with_missing_restricted_cash_marks_uncertain():
    gaap = {
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": _usd("2026-09-30", 50_000_000),
    }
    res = sec_mod.extract_cash_and_restricted_same_period(gaap, 50_000_000, "2026-09-30", "2026-12-22")
    assert res["cash_basis"] == "includes_restricted"
    assert res["cash_available_usd"] is None
    assert res["cash_basis_uncertain"] == 1
    assert res["restricted_cash_deducted"] == 0


def test_includes_restricted_with_same_period_rc_subtracts_once():
    gaap = {
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": _usd("2026-09-30", 50_000_000),
        "RestrictedCashCurrent": _usd("2026-09-30", 8_000_000),
    }
    res = sec_mod.extract_cash_and_restricted_same_period(gaap, 50_000_000, "2026-09-30", "2026-12-22")
    assert res["cash_basis"] == "includes_restricted"
    assert res["cash_available_usd"] == 42_000_000
    assert res["restricted_cash_deducted"] == 1
    assert res["cash_basis_uncertain"] == 0


# --- 3. P0 Pipeline Ownership Integrity ---

def test_structural_arm_roles_separate_experimental_comparator_placebo_background():
    ref_data = own_mod.load_reference_data()
    arms = [
        {"label": "Arm A: Amivantamab + Pembrolizumab + Carboplatin", "type": "EXPERIMENTAL", "interventionNames": ["Biological: Amivantamab", "Biological: Pembrolizumab", "Drug: Carboplatin"]},
        {"label": "Arm B: 5-FU + Pembrolizumab + Carboplatin", "type": "ACTIVE_COMPARATOR", "interventionNames": ["Drug: 5-FU", "Biological: Pembrolizumab", "Drug: Carboplatin"]},
        {"label": "Arm C: Placebo", "type": "PLACEBO_COMPARATOR", "interventionNames": ["Drug: Placebo"]},
    ]
    ivs = [
        {"type": "BIOLOGICAL", "name": "Amivantamab", "otherNames": ["JNJ-61186372"], "armGroupLabels": ["Arm A: Amivantamab + Pembrolizumab + Carboplatin"]},
        {"type": "BIOLOGICAL", "name": "Pembrolizumab", "otherNames": [], "armGroupLabels": ["Arm A: Amivantamab + Pembrolizumab + Carboplatin", "Arm B: 5-FU + Pembrolizumab + Carboplatin"]},
        {"type": "DRUG", "name": "Carboplatin", "otherNames": [], "armGroupLabels": ["Arm A: Amivantamab + Pembrolizumab + Carboplatin", "Arm B: 5-FU + Pembrolizumab + Carboplatin"]},
        {"type": "DRUG", "name": "5-FU", "otherNames": [], "armGroupLabels": ["Arm B: 5-FU + Pembrolizumab + Carboplatin"]},
        {"type": "DRUG", "name": "Placebo", "otherNames": [], "armGroupLabels": ["Arm C: Placebo"]},
    ]
    audit = own_mod.evaluate_trial_ownership("jnj", "Janssen Research & Development, LLC", "CR1", [], arms, ivs, ref_data)
    # R4.2: amivantamab is structurally experimental, but downgraded to verified_asset_association (Genmab DuoBody royalties)
    assert audit["eligibleForValuation"] is False
    assert audit["trialRightsTier"] == "verified_asset_association"
    by_name = {x["name"]: x for x in audit["interventions"]}
    assert by_name["Amivantamab"]["armRole"] == "experimental"
    assert by_name["Amivantamab"]["canonicalAsset"] == "amivantamab"
    assert by_name["Amivantamab"]["rightsEvidenceTier"] == "verified_asset_association"
    assert by_name["Amivantamab"]["economicShare"] is None
    assert by_name["Pembrolizumab"]["armRole"] == "background_therapy"
    assert by_name["Carboplatin"]["armRole"] == "background_therapy"
    assert by_name["5-FU"]["armRole"] == "active_comparator"
    assert by_name["Placebo"]["armRole"] == "placebo_comparator"


def test_mislabeled_soc_arm_and_unverified_drug_excluded():
    ref_data = own_mod.load_reference_data()
    arms = [
        {"label": "Arm A: Standard Therapy (Bortezomib)", "type": "EXPERIMENTAL", "interventionNames": ["Drug: Bortezomib"]},
        {"label": "Arm B: Novel Mystery Agent", "type": "EXPERIMENTAL", "interventionNames": ["Drug: MysteryDrugX"]},
    ]
    ivs = [
        {"type": "DRUG", "name": "Bortezomib", "otherNames": [], "armGroupLabels": ["Arm A: Standard Therapy (Bortezomib)"]},
        {"type": "DRUG", "name": "MysteryDrugX", "otherNames": [], "armGroupLabels": ["Arm B: Novel Mystery Agent"]},
    ]
    audit = own_mod.evaluate_trial_ownership("jnj", "Janssen Research & Development, LLC", "X", [], arms, ivs, ref_data)
    assert audit["eligibleForValuation"] is False
    by_name = {x["name"]: x for x in audit["interventions"]}
    assert by_name["Bortezomib"]["armRole"] == "active_comparator"
    assert by_name["MysteryDrugX"]["ownershipStatus"] == "unverified_ownership"
    assert by_name["MysteryDrugX"]["economicShare"] is None


def test_verified_codev_split_and_canonical_alias_dedup():
    ref_data = own_mod.load_reference_data()
    arms = [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: Cilta-cel"]}]
    ivs = [{"type": "DRUG", "name": "Cilta-cel", "otherNames": ["JNJ-68284528"], "armGroupLabels": ["Arm A"]}]
    audit = own_mod.evaluate_trial_ownership("jnj", "Janssen Research & Development, LLC", "CR", [], arms, ivs, ref_data)
    assert audit["eligibleForValuation"] is True
    assert audit["selected"]["canonicalAsset"] == "cilta-cel"
    assert audit["selected"]["ownershipStatus"] == "co_developed_verified"
    assert audit["selected"]["economicShare"] == 0.5
    assert audit["selected"]["costShare"] == 0.5

    # RVMD alias dedup: RMC-6236 and daraxonrasib still map to same canonicalAsset,
    # while R4.2 correctly excludes them pending verified economic terms (Royalty Pharma + BeOne).
    arms_r = [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: RMC-6236"]}]
    ivs_r = [{"type": "DRUG", "name": "RMC-6236", "otherNames": ["daraxonrasib"], "armGroupLabels": ["Arm A"]}]
    a1 = own_mod.evaluate_trial_ownership("rvmd", "Revolution Medicines, Inc.", "R1", [], arms_r, ivs_r, ref_data)
    arms_r2 = [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: Daraxonrasib"]}]
    ivs_r2 = [{"type": "DRUG", "name": "Daraxonrasib", "otherNames": [], "armGroupLabels": ["Arm A"]}]
    a2 = own_mod.evaluate_trial_ownership("rvmd", "Revolution Medicines, Inc.", "R2", [], arms_r2, ivs_r2, ref_data)
    assert a1["eligibleForValuation"] is False
    assert a2["eligibleForValuation"] is False
    assert a1["interventions"][0]["canonicalAsset"] == a2["interventions"][0]["canonicalAsset"] == "daraxonrasib"
    assert a1["interventions"][0]["rightsEvidenceTier"] == "verified_asset_association"
    assert a1["interventions"][0]["economicShare"] is None

    # Verified co-dev alias dedup: Pumitamig and BNT327 map to same verified canonicalAsset
    arms_b1 = [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Biological: Pumitamig"]}]
    ivs_b1 = [{"type": "BIOLOGICAL", "name": "Pumitamig", "otherNames": [], "armGroupLabels": ["Arm A"]}]
    b1 = own_mod.evaluate_trial_ownership("bmy", "Bristol-Myers Squibb", "B1", [], arms_b1, ivs_b1, ref_data)
    arms_b2 = [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Biological: BNT327"]}]
    ivs_b2 = [{"type": "BIOLOGICAL", "name": "BNT327", "otherNames": ["BMS-986545"], "armGroupLabels": ["Arm A"]}]
    b2 = own_mod.evaluate_trial_ownership("bmy", "Bristol-Myers Squibb", "B2", [], arms_b2, ivs_b2, ref_data)
    assert b1["eligibleForValuation"] is True and b2["eligibleForValuation"] is True
    assert b1["selected"]["canonicalAsset"] == b2["selected"]["canonicalAsset"] == "pumitamig"
    assert b1["selected"]["accessionNumber"] == "0000014272-26-000024"


def test_external_industry_collaborator_without_verified_split_excluded():
    ref_data = own_mod.load_reference_data()
    arms = [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: PartnerDrugZ"]}]
    ivs = [{"type": "DRUG", "name": "PartnerDrugZ", "otherNames": [], "armGroupLabels": ["Arm A"]}]
    collabs = [{"name": "External Pharma Corp", "class": "INDUSTRY"}]
    audit = own_mod.evaluate_trial_ownership("teva", "Teva Branded Pharmaceutical Products R&D, Inc.", "T1", collabs, arms, ivs, ref_data)
    assert audit["eligibleForValuation"] is False
    assert audit["exclusionReason"] == "partnered_unverified_split"


# --- 4. Live SQLite Database Redline Checks ---

def test_live_sqlite_r41_invariants():
    pub = sqlite3.connect(ROOT / "database" / "public.sqlite")
    cols = {r[1] for r in pub.execute("PRAGMA table_info(company_financials)")}
    assert {"cash_basis", "cash_available_usd", "restricted_cash_date", "restricted_cash_deducted", "cash_basis_uncertain"}.issubset(cols)
    assert pub.execute("SELECT COUNT(*) FROM company_financials WHERE debt_completeness='partial_component_only' AND total_debt_usd IS NOT NULL").fetchone()[0] == 0
    assert pub.execute("SELECT COUNT(*) FROM company_financials WHERE restricted_cash_deducted=1 AND cash_basis='unrestricted_reported'").fetchone()[0] == 0
    assert pub.execute("SELECT COUNT(*) FROM company_financials WHERE restricted_cash_date IS NOT NULL AND cash_date IS NOT NULL AND restricted_cash_date != cash_date").fetchone()[0] == 0
    pub.close()

    mcts = sqlite3.connect(ROOT / "database" / "mcts.sqlite")
    versions = {r[0] for r in mcts.execute("SELECT DISTINCT model_version FROM company_mcts")}
    assert versions == {"p0-v4"}, f"Unexpected model versions: {versions}"
    assert mcts.execute("SELECT COUNT(*) FROM company_mcts WHERE cash_budget_usd > cash_available_usd + 1e-6").fetchone()[0] == 0
    assert mcts.execute("SELECT COUNT(*) FROM company_mcts WHERE model_status != 'completed' AND ruin_pct IS NOT NULL").fetchone()[0] == 0
    assert mcts.execute("SELECT COUNT(*) FROM company_mcts WHERE asset_sale_pct != 0").fetchone()[0] == 0
    mcts.close()

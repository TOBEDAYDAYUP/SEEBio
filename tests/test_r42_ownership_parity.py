"""Round 4.2 Targeted Ownership Integrity Fix — Python regression & cross-language parity tests."""
from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


own_mod = _load("enrich_own_r42", ROOT / "scripts" / "enrich-trials-ownership.py")
parity_mod = _load("verify_own_parity_r42", ROOT / "scripts" / "verify_ownership_parity.py")


def test_verified_asset_rights_registry_v2_traceability():
    reg = json.loads((ROOT / "data" / "verified_asset_rights.json").read_text())
    assert reg["version"] == "2.0"
    verified = []
    for entry in reg["rights"]:
        url = entry.get("sourceUrl")
        if url is not None:
            assert own_mod.is_valid_specific_source_url(url), f"Generic/invalid URL: {entry['ticker']}/{entry['canonicalAsset']} -> {url}"
        if entry["evidenceStatus"] == "verified":
            verified.append(entry)
            assert own_mod.is_valid_verified_registry_entry(entry), f"Invalid verified entry: {entry}"
        else:
            assert entry["economicShare"] is None
            assert entry["costShare"] is None
            assert entry["rightsEvidenceTier"] == "verified_asset_association"
    assert len(verified) == 11
    # Verify ABBV/JNJ ibrutinib asymmetric R&D cost sharing (40% ABBV / 60% JNJ)
    by_tk = {(e["ticker"], e["canonicalAsset"]): e for e in verified}
    assert by_tk[("jnj", "ibrutinib")]["costShare"] == 0.6
    assert by_tk[("abbv", "ibrutinib")]["costShare"] == 0.4


def test_strip_dose_and_route_preserves_mrna_and_4letter_codes():
    assert own_mod.strip_dose_and_route("mRNA-4157") == "mrna-4157"
    assert own_mod.strip_dose_and_route("mRNA-1273") == "mrna-1273"
    assert own_mod.strip_dose_and_route("ABBV-123") == "abbv-123"
    assert own_mod.strip_dose_and_route("TEV-53408 Dose A") == "tev-53408"
    assert own_mod.strip_dose_and_route("CNTO 1959") == "cnto 1959"


def test_sponsor_code_fda_and_orgstudyid_never_grant_100pct_rights():
    ref = own_mod.load_reference_data()
    # Sponsor compound code in intervention name -> verified_asset_association ONLY
    a_code = own_mod.evaluate_trial_ownership(
        "jnj",
        "Janssen",
        "79635322MMY3001",
        [],
        [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: JNJ-79635322"]}],
        [{"type": "DRUG", "name": "JNJ-79635322", "otherNames": [], "armGroupLabels": ["Arm A"]}],
        ref,
    )
    assert a_code["eligibleForValuation"] is False
    assert a_code["trialRightsTier"] == "verified_asset_association"
    assert a_code["interventions"][0]["economicShare"] is None
    assert a_code["interventions"][0]["costShare"] is None

    # Sponsor code ONLY in orgStudyId -> inferred_sponsor_association ONLY
    a_org = own_mod.evaluate_trial_ownership(
        "teva",
        "Teva",
        "TEV-99999-ONC-10001",
        [],
        [{"label": "Arm A", "type": "EXPERIMENTAL", "interventionNames": ["Drug: NovelNameX"]}],
        [{"type": "DRUG", "name": "NovelNameX", "otherNames": [], "armGroupLabels": ["Arm A"]}],
        ref,
    )
    assert a_org["eligibleForValuation"] is False
    assert a_org["trialRightsTier"] == "inferred_sponsor_association"
    assert a_org["exclusionReason"] == "inferred_sponsor_association_only"
    assert a_org["interventions"][0]["economicShare"] is None
    assert a_org["exclusionNote"] and "zero" in a_org["exclusionNote"].lower()


def test_chatgpt_5_flagged_assets_excluded_and_unverified_in_live_sqlite():
    tcon = sqlite3.connect(ROOT / "database" / "trials.sqlite")
    mcon = sqlite3.connect(ROOT / "database" / "mcts.sqlite")
    try:
        flagged_ncts = (
            "NCT07258511", "NCT07518186", "NCT07903272", "NCT06635148",
            "NCT06052267", "NCT06625177", "NCT06807463", "NCT07920211",
            "NCT06568237", "NCT07197866", "NCT07674940",
        )
        for nct, oa_j in tcon.execute(
            f"SELECT nct, ownership_audit_json FROM trials WHERE nct IN ({','.join('?'*len(flagged_ncts))})",
            flagged_ncts,
        ):
            oa = json.loads(oa_j)
            assert oa["eligibleForValuation"] is False, f"{nct} should be excluded!"
            assert oa["selected"] is None
            for iv in oa["interventions"]:
                if iv["rightsEvidenceTier"] != "excluded_non_sponsor":
                    assert iv["economicShare"] is None
                    assert iv["costShare"] is None

        # Verify ZERO unverified or homepage-sourced programs in entire mcts.sqlite
        for tk, sc, mv, st, prog_j in mcon.execute(
            "SELECT ticker, scenario, model_version, model_status, programs_json FROM company_mcts"
        ):
            assert mv == "p0-v4"
            progs = json.loads(prog_j)
            for p in progs:
                assert p["rightsEvidenceTier"] == "verified_economic_rights"
                assert p["evidenceStatus"] == "verified"
                assert own_mod.is_valid_specific_source_url(p["ownershipSourceUrl"])
                assert 0 < p["economicShare"] <= 1
                assert 0 <= p["costShare"] <= 1
                assert p["isHypotheticalAssumption"] is False

        # TEVA must be unverified_pipeline_rights (never $0)
        teva_st, teva_mcts = mcon.execute(
            "SELECT model_status, mcts_mean_usd FROM company_mcts WHERE ticker='teva' AND scenario='baseline'"
        ).fetchone()
        assert teva_st == "unverified_pipeline_rights"
        assert teva_mcts is None

        # JNJ must only contain cilta-cel (0.5/0.5) and ibrutinib (0.5/0.6)
        jnj_progs = json.loads(
            mcon.execute("SELECT programs_json FROM company_mcts WHERE ticker='jnj' AND scenario='baseline'").fetchone()[0]
        )
        jnj_map = {p["canonicalAsset"]: (p["economicShare"], p["costShare"]) for p in jnj_progs}
        assert jnj_map == {"cilta-cel": (0.5, 0.5), "ibrutinib": (0.5, 0.6)}

        # MRNA must only contain intismeran (mRNA-4157) — never mRNA-1273 / mRNA-1010!
        mrna_rc = json.loads(
            mcon.execute("SELECT rights_coverage_json FROM company_mcts WHERE ticker='mrna' AND scenario='baseline'").fetchone()[0]
        )
        assert mrna_rc["verifiedEconomicRightsTrials"] == 2
    finally:
        tcon.close()
        mcon.close()


def test_cross_language_python_ts_ownership_parity_zero_discrepancies():
    summary = parity_mod.run_parity_check()
    assert summary["discrepancyCount"] == 0, f"Parity discrepancies: {summary['discrepancies']}"
    assert summary["chatgptTev53408ReproFixed"] is True
    assert summary["realTrialsChecked"] == 2112

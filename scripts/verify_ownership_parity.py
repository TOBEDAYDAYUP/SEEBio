#!/usr/bin/env python3
"""Verify exact cross-language ownership eligibility parity between Python and TypeScript.

Checks:
1. 28 adversarial synthetic ownershipAudit edge cases.
2. ALL real trials currently in database/trials.sqlite (2,112 rows).
3. Direct reproduction of ChatGPT's Round 4.1 finding (TEV-53408 missing audit and
   verified_asset_association only) in TypeScript runCompanyMcts -> excluded cleanly.
"""
from __future__ import annotations

import importlib.util
import json
import math
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRI_DB = ROOT / "database" / "trials.sqlite"

spec = importlib.util.spec_from_file_location(
    "precompute_mcts_parity", ROOT / "scripts" / "precompute-mcts.py"
)
mcts_mod = importlib.util.module_from_spec(spec)
sys.modules["precompute_mcts_parity"] = mcts_mod
spec.loader.exec_module(mcts_mod)

VALID_URL = "https://www.sec.gov/Archives/edgar/data/1551152/000155115226000008/abbv-20251231.htm"
HOMEPAGE_URL = "https://www.sec.gov/edgar/browse/?CIK=0000200406"
CGI_URL = "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0000200406"


def valid_sel(**overrides):
    base = {
        "name": "Ibrutinib",
        "armRole": "experimental",
        "canonicalAsset": "ibrutinib",
        "ownershipStatus": "co_commercialized_verified",
        "rightsEvidenceTier": "verified_economic_rights",
        "evidenceStatus": "verified",
        "economicShare": 0.5,
        "costShare": 0.6,
        "territory": "Worldwide",
        "eligibleForValuation": True,
        "basis": "ABBV FY2025 10-K Note 6",
        "partner": "AbbVie",
        "sourceUrl": VALID_URL,
        "accessionNumber": "0001551152-26-000008",
        "disclosureDate": "2026-02-20",
        "relevantSection": "Note 6 (Collaborations)",
    }
    base.update(overrides)
    return base


def build_synthetic_cases() -> list[dict]:
    cases = [
        ("missing_audit_none", None),
        ("eligible_false_unverified", {"eligibleForValuation": False, "exclusionReason": "unverified_ownership", "selected": None}),
        ("eligible_false_asset_assoc", {"eligibleForValuation": False, "trialRightsTier": "verified_asset_association", "exclusionReason": "verified_asset_association_only", "selected": None}),
        ("eligible_false_inferred_assoc", {"eligibleForValuation": False, "trialRightsTier": "inferred_sponsor_association", "exclusionReason": "inferred_sponsor_association_only", "selected": None}),
        ("eligible_false_partnered", {"eligibleForValuation": False, "exclusionReason": "partnered_unverified_split", "selected": None}),
        ("eligible_false_third_party", {"eligibleForValuation": False, "exclusionReason": "third_party_owned", "selected": None}),
        ("eligible_false_comparator", {"eligibleForValuation": False, "exclusionReason": "comparator_or_background_only", "selected": None}),
        ("eligible_int_1", {"eligibleForValuation": 1, "selected": valid_sel()}),
        ("eligible_str_true", {"eligibleForValuation": "true", "selected": valid_sel()}),
        ("selected_null", {"eligibleForValuation": True, "selected": None}),
        ("selected_eligible_false", {"eligibleForValuation": True, "selected": valid_sel(eligibleForValuation=False)}),
        ("selected_empty_name", {"eligibleForValuation": True, "selected": valid_sel(name="   ")}),
        ("selected_empty_canon", {"eligibleForValuation": True, "selected": valid_sel(canonicalAsset="")}),
        ("tier_asset_assoc", {"eligibleForValuation": True, "selected": valid_sel(rightsEvidenceTier="verified_asset_association")}),
        ("tier_inferred", {"eligibleForValuation": True, "selected": valid_sel(rightsEvidenceTier="inferred_sponsor_association")}),
        ("tier_unknown", {"eligibleForValuation": True, "selected": valid_sel(rightsEvidenceTier="unknown_economic_rights")}),
        ("tier_missing", {"eligibleForValuation": True, "selected": valid_sel(rightsEvidenceTier=None)}),
        ("evidence_unverified", {"eligibleForValuation": True, "selected": valid_sel(evidenceStatus="unverified")}),
        ("legacy_sponsor_code_status", {"eligibleForValuation": True, "selected": valid_sel(ownershipStatus="verified_sponsor_code")}),
        ("legacy_fda_status", {"eligibleForValuation": True, "selected": valid_sel(ownershipStatus="verified_sponsor_fda_asset")}),
        ("source_url_null", {"eligibleForValuation": True, "selected": valid_sel(sourceUrl=None)}),
        ("source_url_homepage", {"eligibleForValuation": True, "selected": valid_sel(sourceUrl=HOMEPAGE_URL)}),
        ("source_url_cgi", {"eligibleForValuation": True, "selected": valid_sel(sourceUrl=CGI_URL)}),
        ("econ_null", {"eligibleForValuation": True, "selected": valid_sel(economicShare=None)}),
        ("econ_zero", {"eligibleForValuation": True, "selected": valid_sel(economicShare=0)}),
        ("econ_neg", {"eligibleForValuation": True, "selected": valid_sel(economicShare=-0.1)}),
        ("econ_gt_1", {"eligibleForValuation": True, "selected": valid_sel(economicShare=1.05)}),
        ("econ_bool", {"eligibleForValuation": True, "selected": valid_sel(economicShare=True)}),
        ("cost_null", {"eligibleForValuation": True, "selected": valid_sel(costShare=None)}),
        ("cost_neg", {"eligibleForValuation": True, "selected": valid_sel(costShare=-0.1)}),
        ("cost_gt_1", {"eligibleForValuation": True, "selected": valid_sel(costShare=1.2)}),
        ("valid_50_60", {"eligibleForValuation": True, "selected": valid_sel(economicShare=0.5, costShare=0.6)}),
        ("valid_50_50", {"eligibleForValuation": True, "selected": valid_sel(economicShare=0.5, costShare=0.5)}),
        ("valid_50_0_cost", {"eligibleForValuation": True, "selected": valid_sel(economicShare=0.5, costShare=0.0)}),
    ]
    return [{"id": cid, "ownershipAudit": oa} for cid, oa in cases]


def run_ts_batch(trials: list[dict]) -> list[dict]:
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tf:
        json.dump(trials, tf)
        in_path = Path(tf.name)
    try:
        js = f"""
import fs from "node:fs";
import {{ evaluateTrialOwnershipEligibility, runCompanyMcts }} from "./lib/valuation.ts";
const trials = JSON.parse(fs.readFileSync({json.dumps(str(in_path))}, "utf8"));
const results = trials.map((t) => ({{ id: t.id, ...evaluateTrialOwnershipEligibility(t) }}));
// Add NaN/Infinity checks that JSON cannot encode
const nonFiniteChecks = [
  evaluateTrialOwnershipEligibility({{ id: "econ_nan", ownershipAudit: {{ eligibleForValuation: true, selected: {{ name: "X", canonicalAsset: "x", ownershipStatus: "co_developed_verified", rightsEvidenceTier: "verified_economic_rights", evidenceStatus: "verified", economicShare: Number.NaN, costShare: 0.5, eligibleForValuation: true, sourceUrl: {json.dumps(VALID_URL)} }} }} }}),
  evaluateTrialOwnershipEligibility({{ id: "econ_inf", ownershipAudit: {{ eligibleForValuation: true, selected: {{ name: "X", canonicalAsset: "x", ownershipStatus: "co_developed_verified", rightsEvidenceTier: "verified_economic_rights", evidenceStatus: "verified", economicShare: Number.POSITIVE_INFINITY, costShare: 0.5, eligibleForValuation: true, sourceUrl: {json.dumps(VALID_URL)} }} }} }}),
  evaluateTrialOwnershipEligibility({{ id: "cost_nan", ownershipAudit: {{ eligibleForValuation: true, selected: {{ name: "X", canonicalAsset: "x", ownershipStatus: "co_developed_verified", rightsEvidenceTier: "verified_economic_rights", evidenceStatus: "verified", economicShare: 0.5, costShare: Number.NaN, eligibleForValuation: true, sourceUrl: {json.dumps(VALID_URL)} }} }} }}),
];
const repro = runCompanyMcts(
  {{ id: "teva", ticker: "TEVA", name: "Teva", exchange: "NYSE", source: "https://example.com", filings: [], drugs: [], financials: {{ cik: 818686, period: "CY2026", revenueUsd: 16e9, operatingIncomeUsd: 2e9, netIncomeUsd: 1e9, rdUsd: 1e9, cashUsd: 2e9, cashAvailableUsd: 2e9, cashBasis: "unrestricted_reported", cashBasisUncertain: false, cashDate: "2026-09-30", source: "https://example.com" }} }},
  [{{ id: "NCT06807463", ticker: "teva", sponsor: "Teva", title: "TEV-53408 Vitiligo", date: "2026-12-01", status: "RECRUITING", phase: "PHASE2", source: "https://clinicaltrials.gov/study/NCT06807463", conditions: ["Vitiligo"], interventions: ["TEV-53408"], completion: "2028-01-01", certainty: "ESTIMATED" }}],
  [],
  {{ asOf: "2026-12-22", budget: 64, paths: 20, seed: 42 }}
);
console.log(JSON.stringify({{ results, nonFiniteChecks, repro: {{ modelStatus: repro.modelStatus, programs: repro.programs.length, pipelineMctsMeanUsd: repro.pipelineMctsMeanUsd }} }}));
"""
        out = subprocess.check_output(
            ["node", "--experimental-strip-types", "--input-type=module", "-e", js],
            cwd=str(ROOT),
            text=True,
        )
        return json.loads(out)
    finally:
        in_path.unlink(missing_ok=True)


def run_parity_check() -> dict:
    synth = build_synthetic_cases()
    tcon = sqlite3.connect(TRI_DB)
    real_trials = [
        {"id": nct, "ownershipAudit": json.loads(oa_j) if oa_j else None}
        for nct, oa_j in tcon.execute("SELECT nct, ownership_audit_json FROM trials ORDER BY nct")
    ]
    tcon.close()

    all_trials = synth + real_trials
    ts_payload = run_ts_batch(all_trials)
    ts_results = ts_payload["results"]

    discrepancies = []
    for t, ts_r in zip(all_trials, ts_results):
        py_r = mcts_mod.evaluate_trial_ownership_eligibility(t)
        same = (
            py_r["eligible"] == ts_r["eligible"]
            and py_r["category"] == ts_r["category"]
            and py_r["reason"] == ts_r["reason"]
        )
        if same and py_r["eligible"]:
            same = (
                py_r["canonicalAsset"] == ts_r["canonicalAsset"]
                and math.isclose(py_r["economicShare"], ts_r["economicShare"], rel_tol=0, abs_tol=1e-12)
                and math.isclose(py_r["costShare"], ts_r["costShare"], rel_tol=0, abs_tol=1e-12)
            )
        if not same:
            discrepancies.append({"id": t["id"], "py": py_r, "ts": ts_r})

    # Verify Python NaN/Inf rejections too
    for label, field, val in [("econ_nan", "economicShare", float("nan")), ("econ_inf", "economicShare", float("inf")), ("cost_nan", "costShare", float("nan"))]:
        py_nf = mcts_mod.evaluate_trial_ownership_eligibility({"id": label, "ownershipAudit": {"eligibleForValuation": True, "selected": valid_sel(**{field: val})}})
        if py_nf["eligible"] is not False:
            discrepancies.append({"id": label, "py": py_nf, "ts": "expected_false"})
    for nf in ts_payload["nonFiniteChecks"]:
        if nf["eligible"] is not False:
            discrepancies.append({"id": "ts_nonfinite", "py": "expected_false", "ts": nf})

    repro = ts_payload["repro"]
    repro_ok = (
        repro["modelStatus"] == "unverified_pipeline_rights"
        and repro["programs"] == 0
        and repro["pipelineMctsMeanUsd"] is None
    )
    return {
        "syntheticCasesChecked": len(synth) + 3,
        "realTrialsChecked": len(real_trials),
        "totalCasesChecked": len(all_trials) + 3,
        "discrepancyCount": len(discrepancies),
        "discrepancies": discrepancies[:20],
        "chatgptTev53408ReproFixed": repro_ok,
        "chatgptTev53408ReproResult": repro,
    }


def main() -> int:
    summary = run_parity_check()
    print(json.dumps(summary, indent=2))
    if summary["discrepancyCount"] != 0 or not summary["chatgptTev53408ReproFixed"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

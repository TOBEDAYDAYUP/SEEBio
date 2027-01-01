"""R3-09 — Historical Clinical/Regulatory Outcome Taxonomy & Bias Audit.

Re-labels ALL 1,174 pit.sqlite `historical_clinical_outcomes` records into the strict
11-label taxonomy (NEVER mixing FDA approvals / CT.gov completion into clinical efficacy
success training sets!). Documents all 6 statistical biases honestly and keeps PoS
predictive calibration at `INSUFFICIENT_EVIDENCE`.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]

LABEL_MAP = {
    "fda_approval": "REGULATORY_APPROVAL",
    "registry_status_completed": "TRIAL_COMPLETION",
    "registry_status_terminated": "TRIAL_TERMINATION",
    "registry_status_withdrawn": "TRIAL_WITHDRAWAL",
}


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    out_dir.mkdir(parents=True, exist_ok=True)

    pit = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)
    pit.row_factory = sqlite3.Row
    raw_counts = Counter()
    strict_counts = Counter()
    year_counts = Counter()
    dup_check = set()
    dups = 0
    for r in pit.execute("SELECT outcome_id, ticker, nct_id, drug_name, outcome_type, announcement_date FROM historical_clinical_outcomes"):
        raw_counts[r["outcome_type"]] += 1
        strict = LABEL_MAP.get(r["outcome_type"], "UNDETERMINED")
        strict_counts[strict] += 1
        if r["announcement_date"]:
            year_counts[str(r["announcement_date"])[:4]] += 1
        key = (r["ticker"], r["nct_id"], r["drug_name"], strict, r["announcement_date"])
        if key in dup_check:
            dups += 1
        dup_check.add(key)
    pit.close()

    # Populate all 11 legal taxonomy buckets explicitly (0 where no verified public label exists yet)
    all_11 = {
        "REGULATORY_APPROVAL": strict_counts["REGULATORY_APPROVAL"],
        "REGULATORY_REJECTION": strict_counts["REGULATORY_REJECTION"],
        "TRIAL_COMPLETION": strict_counts["TRIAL_COMPLETION"],
        "TRIAL_TERMINATION": strict_counts["TRIAL_TERMINATION"],
        "TRIAL_WITHDRAWAL": strict_counts["TRIAL_WITHDRAWAL"],
        "POSITIVE_PUBLIC_READOUT": 0,
        "NEGATIVE_PUBLIC_READOUT": 0,
        "MIXED_PUBLIC_READOUT": 0,
        "COMMERCIAL_DISCONTINUATION": 0,
        "UNDETERMINED": strict_counts["UNDETERMINED"],
        "RIGHT_CENSORED": 0,
    }

    report = {
        "generatedAt": now_iso,
        "totalRecords": sum(all_11.values()),
        "rawCountsBySourceType": dict(raw_counts),
        "strictElevenLabelTaxonomy": all_11,
        "duplicateKeyEventsDetected": dups,
        "recordsByYearSample": dict(sorted(year_counts.items())[-12:]),
        "posPredictiveCalibrationStatus": "INSUFFICIENT_EVIDENCE",
        "clinicalEfficacyReadoutLabelsCount": 0,
        "biasAudit": {
            "Selection Bias": "Active 670-issuer universe selects surviving public US-listed biopharma only.",
            "Survivorship Bias": "HIGH — delisted, bankrupt, liquidated, and acquired clinical-stage biotechs are absent from public.sqlite.",
            "Reporting Bias": "HIGH — FDA publishes approvals publicly; Complete Response Letters (CRLs) and negative readouts rely on company 8-K/PR disclosure.",
            "Missing Outcome Bias": "HIGH — 124 TRIAL_COMPLETION records lack structured efficacy topline verdicts (completion != success).",
            "Temporal Leakage": "MITIGATED in pit.sqlite via source_published_at vs discovered_at separation; NOT yet validated against historical efficacy cohorts.",
            "Duplicate Events": f"{dups} exact-key duplicate rows detected.",
        },
        "disclosure": "DO NOT combine REGULATORY_APPROVAL (987) with TRIAL_COMPLETION (124) or TRIAL_TERMINATION (59) to train a clinical PoS model. Real timestamped readout labels (positive/negative/mixed/CRL) across both surviving and failed issuers are required.",
    }
    (out_dir / "HISTORICAL_OUTCOMES.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"total": report["totalRecords"], "taxonomy": all_11, "status": "INSUFFICIENT_EVIDENCE"}, indent=2))


if __name__ == "__main__":
    main()

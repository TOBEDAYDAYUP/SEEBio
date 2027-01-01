#!/usr/bin/env python3
"""Publish versioned production data artifacts under data/production/ (R8-06).

Decouples runtime APIs from round-specific reports/ directories. Historical reports
remain untouched as immutable audit evidence.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from seebio_lib.reporting import describe_artifact, write_json, write_manifest
from seebio_lib.workbook import copy_verified_workbook, verify_workbooks_dir

OUT_DIR = ROOT / "data" / "production"
SNAP_DIR = OUT_DIR / "snapshots"
MODELS_DIR = OUT_DIR / "models"
SRC_R7 = ROOT / "reports" / "strategic-upgrade-round7"

MODEL_VERSION = "r7-roic-peer-wacc-v1"
DATA_VERSION = "pit-m006-r8-v1"
SCHEMA_VERSION = "seebio-prod-manifest-1.0"


def _load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> None:
    SNAP_DIR.mkdir(parents=True, exist_ok=True)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Flagship 9-company model inputs (from canonical data/r7_9_company_models.json)
    models_src = ROOT / "data" / "r7_9_company_models.json"
    models_raw = _load_json(models_src)
    models_map = models_raw.get("models") or {}
    p_models = write_json(
        SNAP_DIR / "flagship_models.json",
        {
            "modelVersion": MODEL_VERSION,
            "dataVersion": DATA_VERSION,
            "sourceGeneratedAt": models_raw.get("generatedAt"),
            "models": models_map,
        },
    )

    # 2. Product-level forecasts snapshot
    fc_raw = _load_json(SRC_R7 / "PRODUCT_LEVEL_FORECASTS.json")
    fc_map = fc_raw.get("forecasts") or {}
    p_fc = write_json(
        SNAP_DIR / "product_forecasts.json",
        {
            "modelVersion": MODEL_VERSION,
            "dataVersion": DATA_VERSION,
            "sourceGeneratedAt": fc_raw.get("generatedAt"),
            "forecasts": fc_map,
        },
    )

    # 3. Patent cliff exposure snapshot
    pc_raw = _load_json(SRC_R7 / "PATENT_CLIFF_COVERAGE.json")
    pc_map = pc_raw.get("byCompany") or {}
    p_pc = write_json(
        SNAP_DIR / "patent_cliffs.json",
        {
            "modelVersion": MODEL_VERSION,
            "dataVersion": DATA_VERSION,
            "sourceGeneratedAt": pc_raw.get("generatedAt"),
            "byCompany": pc_map,
        },
    )

    # 4. Valuation gap attribution snapshot (keyed by uppercase ticker)
    gap_raw = _load_json(SRC_R7 / "VALUATION_GAP_ATTRIBUTION.json")
    gap_cases = gap_raw.get("cases") or []
    gap_map = {str(x["ticker"]).upper(): x for x in gap_cases if isinstance(x, dict) and x.get("ticker")}
    p_gap = write_json(
        SNAP_DIR / "valuation_gaps.json",
        {
            "modelVersion": MODEL_VERSION,
            "dataVersion": DATA_VERSION,
            "sourceGeneratedAt": gap_raw.get("generatedAt"),
            "byTicker": gap_map,
        },
    )

    # 5. WACC & peer beta audit snapshot
    wacc_raw = _load_json(SRC_R7 / "WACC_RECALCULATION.json")
    wacc_map = {str(k).upper(): v for k, v in (wacc_raw.get("cases") or {}).items()}
    p_wacc = write_json(
        SNAP_DIR / "wacc_peer_audit.json",
        {
            "modelVersion": MODEL_VERSION,
            "dataVersion": DATA_VERSION,
            "sourceGeneratedAt": wacc_raw.get("generatedAt"),
            "riskFreeRate10Y": wacc_raw.get("riskFreeRate10Y"),
            "erpAssumption": wacc_raw.get("erpAssumption"),
            "byTicker": wacc_map,
        },
    )

    artifacts: dict[str, dict[str, Any]] = {
        "flagshipModels": describe_artifact(p_models, OUT_DIR, len(models_map)),
        "productForecasts": describe_artifact(p_fc, OUT_DIR, len(fc_map)),
        "patentCliffs": describe_artifact(p_pc, OUT_DIR, len(pc_map)),
        "valuationGaps": describe_artifact(p_gap, OUT_DIR, len(gap_map)),
        "waccPeerAudit": describe_artifact(p_wacc, OUT_DIR, len(wacc_map)),
    }

    # 6. Prebuilt flagship 16-tab Excel models (only *_model.xlsx per ticker)
    src_models_dir = SRC_R7 / "COMPANY_MODELS"
    copied = 0
    for xlsx in sorted(src_models_dir.glob("*_model.xlsx")):
        dst = copy_verified_workbook(xlsx, MODELS_DIR / xlsx.name)
        tk = xlsx.name.replace("_model.xlsx", "").upper()
        artifacts[f"excelModel:{tk}"] = describe_artifact(dst, OUT_DIR)
        copied += 1

    # Verify copied workbooks with live formula evaluator
    rc = verify_workbooks_dir(MODELS_DIR)
    status = "VERIFIED" if rc == 0 and copied >= 9 else "VALIDATION_FAILED"

    manifest_path = write_manifest(
        OUT_DIR,
        model_version=MODEL_VERSION,
        data_version=DATA_VERSION,
        schema_version=SCHEMA_VERSION,
        source_timestamp=str(models_raw.get("generatedAt") or ""),
        validation_status=status,
        artifacts=artifacts,
    )
    print(f"Published {len(artifacts)} artifacts ({copied} workbooks) -> {manifest_path} [status={status}]")
    if status != "VERIFIED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()

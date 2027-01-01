"""R7-09 / R7-14 — Round 7 Golden Dataset Re-Validation (preserves R5 & R6 archives untouched!)."""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "reports" / "strategic-upgrade-round7"
R5_GOLDEN = ROOT / "reports" / "strategic-upgrade-round5" / "GOLDEN_DATASET_RESULTS.json"
R7_GOLDEN = OUT_DIR / "GOLDEN_DATASET_RESULTS.json"


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Preserve Round 5's immutable archive verbatim
    r5_backup = R5_GOLDEN.read_bytes() if R5_GOLDEN.exists() else None
    try:
        proc = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "r5_golden_dataset.py")],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"r5_golden_dataset.py failed: {proc.stderr[-500:]}")
        data = json.loads(R5_GOLDEN.read_text())
    finally:
        if r5_backup is not None:
            R5_GOLDEN.write_bytes(r5_backup)

    # Enrich with R7 Product Revenue & Regulatory Mapping stats (never modifying R5 denominators!)
    pit = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)
    prod_obs = pit.execute("SELECT count(*) FROM product_revenue_observations").fetchone()[0]
    comm_prods = pit.execute("SELECT count(*) FROM commercial_products").fetchone()[0]
    reg_maps = pit.execute("SELECT count(*) FROM regulatory_entity_mappings").fetchone()[0]
    pit.close()

    data["round"] = "Round 7"
    data["generatedAt"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    data["r7SupplementaryCoverage"] = {
        "commercialProductsExtracted": comm_prods,
        "productRevenueObservations": prod_obs,
        "regulatoryEntityMappings": reg_maps,
    }
    R7_GOLDEN.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(data.get("summary", data.get("counts", {})), indent=2))


if __name__ == "__main__":
    main()

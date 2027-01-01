"""R6-15 — Round 6 Golden Dataset Re-Validation (300 Cells, Zero Relaxed Standards)."""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    src = ROOT / "reports" / "strategic-upgrade-round5" / "GOLDEN_DATASET_RESULTS.json"
    r5_backup = src.read_bytes() if src.exists() else None
    try:
        subprocess.run([sys.executable, str(ROOT / "scripts" / "r5_golden_dataset.py")], check=True)
        dst = ROOT / "reports" / "strategic-upgrade-round6" / "GOLDEN_DATASET_RESULTS.json"
        data = json.loads(src.read_text())
    finally:
        if r5_backup is not None:
            src.write_bytes(r5_backup)
    data["generatedAt"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    data["round"] = "round6"
    data["r6Notes"] = (
        "Re-validated after Round 6 R6-13 SEC data coverage push (33/38 non-USD converted, "
        "RMTX 1-for-6 reverse split confirmed in 8-K 0001193125-26-482130, "
        "NBIX $266.8M noncurrent taxes payable confirmed / $61.2M current other pending)."
    )
    dst.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "totalCells": data["totalCells"],
        "r6Status": data["r5After"],
        "verificationCoveragePct": data["verificationCoveragePct"],
        "evidenceCoveragePct": data["evidenceCoveragePct"],
        "verifiedAccuracyPct": data["verifiedAccuracyPct"],
        "failures": len(data["failures"]),
    }, indent=2))


if __name__ == "__main__":
    main()

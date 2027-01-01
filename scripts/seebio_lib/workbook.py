"""Shared Excel model verification helpers."""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


def copy_verified_workbook(src: Path, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)
    return dst


def verify_workbooks_dir(models_dir: Path, out_json: Path | None = None) -> int:
    evaluator = Path(__file__).resolve().parent.parent / "xlsx_evaluator.py"
    cmd = [sys.executable, str(evaluator), "--verify-dir", str(models_dir)]
    if out_json is not None:
        cmd += ["--out", str(out_json)]
    res = subprocess.run(cmd, check=False)
    return res.returncode

"""Shared JSON & versioned production manifest writing helpers."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .db import file_sha256


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def write_json(path: Path, payload: Any) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return path


def write_manifest(
    out_dir: Path,
    *,
    model_version: str,
    data_version: str,
    schema_version: str,
    source_timestamp: str,
    validation_status: str,
    artifacts: dict[str, dict[str, Any]],
) -> Path:
    manifest = {
        "modelVersion": model_version,
        "dataVersion": data_version,
        "schemaVersion": schema_version,
        "generatedAt": utc_now_iso(),
        "sourceTimestamp": source_timestamp,
        "validationStatus": validation_status,
        "artifacts": artifacts,
    }
    return write_json(out_dir / "manifest.json", manifest)


def describe_artifact(path: Path, root: Path, record_count: int | None = None) -> dict[str, Any]:
    return {
        "path": path.relative_to(root).as_posix(),
        "sha256": file_sha256(path),
        "bytes": path.stat().st_size,
        **({"recordCount": record_count} if record_count is not None else {}),
    }

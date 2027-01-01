"""Shared SQLite read-only/integrity/hash helpers."""
from __future__ import annotations

import hashlib
import sqlite3
from pathlib import Path


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def open_ro(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def quick_check_db(path: Path) -> str:
    conn = open_ro(path)
    try:
        rows = conn.execute("PRAGMA quick_check").fetchall()
        return str(rows[0][0]) if rows else "error"
    finally:
        conn.close()

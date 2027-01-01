"""Shared wrapper around SEC ingestion client & concept registry."""
from __future__ import annotations

import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from sec_client import SecClient  # noqa: E402,F401
from sec_concept_registry import get_concept_group  # noqa: E402,F401

"""Shared financial status constants & safe null-preserving helpers (TS parity)."""
from __future__ import annotations

from enum import Enum

DEFAULT_FRESHNESS_DAYS = 180


class FinancialFieldStatus(str, Enum):
    VERIFIED_POSITIVE = "VERIFIED_POSITIVE"
    VERIFIED_ZERO = "VERIFIED_ZERO"
    UNKNOWN = "UNKNOWN"
    STALE = "STALE"
    PARTIAL = "PARTIAL"
    CONFLICTED = "CONFLICTED"
    MISSING = "MISSING"


def safe_net_cash(
    cash_usd: float | None,
    sti_usd: float | None,
    debt_usd: float | None,
    debt_eligible: bool,
    cash_eligible: bool,
) -> float | None:
    if not cash_eligible or cash_usd is None:
        return None
    if not debt_eligible or debt_usd is None:
        return None
    return cash_usd + (sti_usd if sti_usd is not None else 0.0) - debt_usd


def safe_net_cash_per_share(net_cash: float | None, shares: float | None) -> float | None:
    if net_cash is None or shares is None or shares <= 0:
        return None
    return net_cash / shares

#!/usr/bin/env python3
"""Enrich company_financials with exact filed dates, strictly separated standalone quarterly OCF vs annual proxy, strict consecutive 4Q averages, restricted cash, and debt from SEC companyfacts."""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime
import json
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))
import sec_concept_registry as scr  # noqa: E402

PUB_DB = ROOT / "database" / "public.sqlite"
UA = "SEEBIO-Research/1.0 contact@seebio.local"
VALID_FORMS = ("10-Q", "10-K", "20-F", "10-Q/A", "10-K/A", "6-K", "")


def fetch_companyfacts(cik: int) -> dict | None:
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json"
    for attempt in range(4):
        try:
            proc = subprocess.run(
                ["curl", "-sS", "--max-time", "20", "-H", f"User-Agent: {UA}", url],
                capture_output=True,
                text=True,
                check=True,
            )
            txt = proc.stdout.strip()
            if txt.startswith("{"):
                return json.loads(txt)
            # Back off politely on SEC 429 / transient HTML responses
            time.sleep(1.5 * (attempt + 1))
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return None


def days_between(start: str, end: str) -> int | None:
    try:
        s = datetime.date.fromisoformat(start[:10])
        e = datetime.date.fromisoformat(end[:10])
        return (e - s).days
    except Exception:
        return None


def latest_instant(gaap: dict, tags: list[str], as_of: str) -> tuple[float | None, str | None, str | None]:
    best: tuple[str, str, float] | None = None
    for tag in tags:
        units = gaap.get(tag, {}).get("units", {}).get("USD", [])
        for u in units:
            end = u.get("end")
            filed = u.get("filed") or ""
            val = u.get("val")
            form = str(u.get("form") or "")
            if not end or end > as_of or (filed and filed > as_of):
                continue
            if form not in VALID_FORMS:
                continue
            if val is None:
                continue
            key = (end, filed, float(val))
            if best is None or key[:2] > best[:2]:
                best = key
        if best is not None:
            break
    if best is None:
        return None, None, None
    return best[2], best[0], (best[1] or None)


OCF_STALE_THRESHOLD_DAYS = 180
OCF_CASH_LAG_THRESHOLD_DAYS = 110
DEBT_STALE_THRESHOLD_DAYS = 180

COMBINED_ALL_DEBT_TAGS = ("DebtAndCapitalLeaseObligations",)
BROAD_NONCURRENT_DEBT_AGG_TAGS = (
    "LongTermDebtAndCapitalLeaseObligations",
    "LongTermDebtNoncurrent",
    "LongTermNotesAndLoans",
)
# Backwards-compat alias for callers/tests inspecting previous constant name
NONCURRENT_DEBT_AGG_TAGS = BROAD_NONCURRENT_DEBT_AGG_TAGS
BROAD_CURRENT_DEBT_AGG_TAGS = ("DebtCurrent",)
BROAD_CURR_MATURITIES_TAGS = (
    "LongTermDebtAndCapitalLeaseObligationsCurrent",
    "LongTermDebtCurrent",
)
CURRENT_MATURITIES_TAGS = BROAD_CURR_MATURITIES_TAGS
COMBINED_LT_INCL_CURRENT_TAGS = (
    "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
    "LongTermDebt",
)
NONCURRENT_DEBT_COMPONENT_TAGS = (
    "ConvertibleDebtNoncurrent",
    "ConvertibleLongTermNotesPayable",
    "LongTermLineOfCredit",
    "SeniorLongTermNotes",
    "SecuredLongTermDebt",
    "UnsecuredLongTermDebt",
    "LongTermNotesPayable",
    "LongTermLoansPayable",
    "OtherLongTermDebtNoncurrent",
)
CURRENT_DEBT_COMPONENT_TAGS = (
    "ConvertibleDebtCurrent",
    "NotesPayableCurrent",
    "SeniorNotesCurrent",
    "LinesOfCreditCurrent",
    "LoansPayableToBankCurrent",
    "CommercialPaper",
    "ShortTermBorrowings",
    "OtherShortTermBorrowings",
)
SHORT_TERM_BORROWING_TAGS = (
    "ShortTermBorrowings",
    "CommercialPaper",
    "OtherShortTermBorrowings",
    "LinesOfCreditCurrent",
    "LoansPayableToBankCurrent",
)
ANCHOR_PERIOD_TAGS = (
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "Assets",
    "Liabilities",
    *BROAD_NONCURRENT_DEBT_AGG_TAGS,
    *COMBINED_LT_INCL_CURRENT_TAGS,
    "DebtCurrent",
)


def instant_at_period_meta(
    gaap: dict, tag: str, target_period: str, as_of: str
) -> tuple[float, str, str, str] | None:
    """Return (val, filed, form, accn) for the latest amended instant USD fact matching EXACTLY `target_period` and filed <= as_of."""
    units = gaap.get(tag, {}).get("units", {}).get("USD", [])
    best: tuple[str, float, str, str] | None = None
    for u in units:
        if u.get("start"):
            continue
        end = u.get("end")
        filed = str(u.get("filed") or "")
        val = u.get("val")
        form = str(u.get("form") or "")
        accn = str(u.get("accn") or "")
        if end != target_period or val is None:
            continue
        if filed and filed > as_of:
            continue
        if form not in VALID_FORMS:
            continue
        cand = (filed, float(val), form, accn)
        if best is None or cand[0] >= best[0]:
            best = cand
    if best is None:
        return None
    return best[1], best[0], best[2], best[3]


def instant_at_period(
    gaap: dict, tag: str, target_period: str, as_of: str
) -> float | None:
    """Return latest amended instant USD fact matching EXACTLY `target_period` and filed <= as_of."""
    meta = instant_at_period_meta(gaap, tag, target_period, as_of)
    return meta[0] if meta is not None else None


def resolve_latest_anchor_period(gaap: dict, as_of: str) -> str | None:
    """Pick a single latest balance-sheet instant period when `cash_date` is missing."""
    best_end: str | None = None
    for tag in ANCHOR_PERIOD_TAGS:
        _, end, _ = latest_instant(gaap, [tag], as_of)
        if end and (best_end is None or end > best_end):
            best_end = end
    return best_end


def _dedupe_noncurrent_components(comp_lt: list[tuple[str, float]]) -> list[tuple[str, float]]:
    """Collapse exact known aliases among noncurrent debt components so totals never double-count."""
    by_tag = dict(comp_lt)
    skip: set[str] = set()
    # ConvertibleDebtNoncurrent and ConvertibleLongTermNotesPayable are frequent exact aliases
    if (
        "ConvertibleDebtNoncurrent" in by_tag
        and "ConvertibleLongTermNotesPayable" in by_tag
        and by_tag["ConvertibleDebtNoncurrent"] == by_tag["ConvertibleLongTermNotesPayable"]
    ):
        skip.add("ConvertibleLongTermNotesPayable")
    return [(t, v) for t, v in comp_lt if t not in skip]


def _dedupe_current_components(
    comp_st: list[tuple[str, float]],
    curr_mat: float | None = None,
) -> list[tuple[str, float]]:
    """Collapse exact known aliases among current debt components."""
    by_tag = dict(comp_st)
    skip: set[str] = set()
    if (
        curr_mat is not None
        and "ShortTermBorrowings" in by_tag
        and by_tag["ShortTermBorrowings"] > 0
        and by_tag["ShortTermBorrowings"] == curr_mat
    ):
        skip.add("ShortTermBorrowings")
    if (
        curr_mat is not None
        and "LoansPayableToBankCurrent" in by_tag
        and "LinesOfCreditCurrent" in by_tag
        and abs(by_tag["LoansPayableToBankCurrent"] - (curr_mat + by_tag["LinesOfCreditCurrent"])) <= 1e3
    ):
        skip.add("LinesOfCreditCurrent")
    if (
        "ShortTermBorrowings" in by_tag
        and "LoansPayableToBankCurrent" in by_tag
        and by_tag["ShortTermBorrowings"] > 0
        and by_tag["ShortTermBorrowings"] == by_tag["LoansPayableToBankCurrent"]
    ):
        skip.add("LoansPayableToBankCurrent")
    if (
        "ShortTermBorrowings" in by_tag
        and "LinesOfCreditCurrent" in by_tag
        and by_tag["ShortTermBorrowings"] > 0
        and by_tag["ShortTermBorrowings"] == by_tag["LinesOfCreditCurrent"]
    ):
        skip.add("LinesOfCreditCurrent")
    if (
        "NotesPayableCurrent" in by_tag
        and "LoansPayableToBankCurrent" in by_tag
        and by_tag["NotesPayableCurrent"] > 0
        and by_tag["NotesPayableCurrent"] == by_tag["LoansPayableToBankCurrent"]
    ):
        skip.add("LoansPayableToBankCurrent")
    return [(t, v) for t, v in comp_st if t not in skip]


def extract_debt_same_period(
    gaap: dict, as_of: str, target_period: str | None = None
) -> dict:
    """Extract balance-sheet financial debt strictly from a SINGLE reporting period (Round 4.1 P0).

    Priority & completeness rules:
    1. Prefer comprehensive reported total (`DebtAndCapitalLeaseObligations`) over component sums,
       unless contradicted by strictly larger non-overlapping balance-sheet debt components.
    2. Next accept a broad noncurrent + broad current aggregate pair (`LongTermDebtNoncurrent` /
       `LongTermDebtAndCapitalLeaseObligations` / `LongTermNotesAndLoans` + `DebtCurrent` or
       `LongTermDebtCurrent` + non-aliased ST borrowings), guarded against sibling-component
       contradictions (e.g., OPK where `LongTermDebtNoncurrent` only captures `OtherLongTermDebtNoncurrent`
       while `SeniorLongTermNotes` and `ConvertibleLongTermNotesPayable` sit outside it).
    3. Next accept combined `LongTermDebt` / `LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities`
       paired with strictly separate `ShortTermBorrowings` / `CommercialPaper` (e.g., NUVB) or explicit
       `DebtCurrent == 0`.
    4. Narrow debt components ONLY (without a broad balance-sheet aggregate proving completeness)
       are NEVER marked `complete`; they return `debt_completeness = "partial_component_only"` and
       `total_debt_usd = None` while preserving component sums in `debt_lt_usd` / `debt_st_usd`.
    5. Missing sides are NEVER defaulted to 0; freshness (`debt_is_stale`) stays independent.
    """
    period = target_period[:10] if target_period else resolve_latest_anchor_period(gaap, as_of)
    if not period:
        return {
            "total_debt_usd": None,
            "debt_date": None,
            "debt_lt_usd": None,
            "debt_st_usd": None,
            "debt_completeness": "unavailable",
            "debt_method": None,
            "debt_is_stale": 1,
            "debt_filing_accn": None,
            "debt_filing_form": None,
        }

    age_days = days_between(period, as_of)
    is_stale = 1 if (age_days is None or age_days < 0 or age_days > DEBT_STALE_THRESHOLD_DAYS) else 0

    def _ret(
        total: float | None,
        lt: float | None,
        st: float | None,
        completeness: str,
        method: str | None,
        meta: tuple[float, str, str, str] | None = None,
    ) -> dict:
        return {
            "total_debt_usd": total,
            "debt_date": period,
            "debt_lt_usd": lt,
            "debt_st_usd": st,
            "debt_completeness": completeness,
            "debt_method": method,
            "debt_is_stale": is_stale,
            "debt_filing_accn": meta[3] if meta else None,
            "debt_filing_form": meta[2] if meta else None,
        }

    # 1. Comprehensive all-debt aggregate
    combined_all_meta: tuple[float, str, str, str] | None = None
    combined_all_tag: str | None = None
    for tag in COMBINED_ALL_DEBT_TAGS:
        m = instant_at_period_meta(gaap, tag, period, as_of)
        if m is not None:
            combined_all_meta = m
            combined_all_tag = tag
            break

    # 2. Combined LT incl. current maturities
    lt_incl_meta: tuple[float, str, str, str] | None = None
    lt_incl_tag: str | None = None
    for tag in COMBINED_LT_INCL_CURRENT_TAGS:
        m = instant_at_period_meta(gaap, tag, period, as_of)
        if m is not None:
            lt_incl_meta = m
            lt_incl_tag = tag
            break

    # 3. Broad noncurrent aggregates (NO narrow tags here!)
    broad_lt_meta: tuple[float, str, str, str] | None = None
    broad_lt_tag: str | None = None
    for tag in BROAD_NONCURRENT_DEBT_AGG_TAGS:
        m = instant_at_period_meta(gaap, tag, period, as_of)
        if m is not None:
            broad_lt_meta = m
            broad_lt_tag = tag
            break
    broad_lt = broad_lt_meta[0] if broad_lt_meta is not None else None

    # 4. Collect ALL same-period narrow noncurrent components (NO early break)
    raw_comp_lt: list[tuple[str, float]] = []
    comp_lt_metas: dict[str, tuple[float, str, str, str]] = {}
    for tag in NONCURRENT_DEBT_COMPONENT_TAGS:
        m = instant_at_period_meta(gaap, tag, period, as_of)
        if m is not None:
            raw_comp_lt.append((tag, m[0]))
            comp_lt_metas[tag] = m
    comp_lt = _dedupe_noncurrent_components(raw_comp_lt)
    comp_lt_sum = sum(v for _, v in comp_lt) if comp_lt else None
    comp_lt_desc = "+".join(t for t, _ in comp_lt) if comp_lt else None

    # 5. Broad current aggregates & current maturities
    debt_current_meta = instant_at_period_meta(gaap, "DebtCurrent", period, as_of)
    debt_current_agg = debt_current_meta[0] if debt_current_meta is not None else None

    curr_mat_meta: tuple[float, str, str, str] | None = None
    curr_mat_tag: str | None = None
    for tag in BROAD_CURR_MATURITIES_TAGS:
        m = instant_at_period_meta(gaap, tag, period, as_of)
        if m is not None:
            curr_mat_meta = m
            curr_mat_tag = tag
            break
    curr_mat = curr_mat_meta[0] if curr_mat_meta is not None else None

    # 6. Collect ALL same-period narrow current components (NO early break)
    raw_comp_st: list[tuple[str, float]] = []
    comp_st_metas: dict[str, tuple[float, str, str, str]] = {}
    for tag in CURRENT_DEBT_COMPONENT_TAGS:
        m = instant_at_period_meta(gaap, tag, period, as_of)
        if m is not None:
            raw_comp_st.append((tag, m[0]))
            comp_st_metas[tag] = m
    comp_st = _dedupe_current_components(raw_comp_st, curr_mat=curr_mat)
    comp_st_dict = dict(comp_st)
    comp_st_sum = sum(v for _, v in comp_st) if comp_st else None
    comp_st_desc = "+".join(t for t, _ in comp_st) if comp_st else None

    # Separate short-term borrowings NOT already inside current maturities
    st_sep_parts: list[tuple[str, float]] = []
    st_sep_meta: tuple[float, str, str, str] | None = None
    for tag in ("ShortTermBorrowings", "CommercialPaper", "OtherShortTermBorrowings", "LinesOfCreditCurrent", "LoansPayableToBankCurrent"):
        if tag in comp_st_dict:
            v = comp_st_dict[tag]
            if curr_mat is not None and v > 0 and v == curr_mat:
                continue
            st_sep_parts.append((tag, v))
            if st_sep_meta is None:
                st_sep_meta = comp_st_metas[tag]
            break

    # Resolve broad ST (only from DebtCurrent or broad curr_mat [+ non-aliased ST borrowing])
    broad_st: float | None = None
    broad_st_tag: str | None = None
    broad_st_meta: tuple[float, str, str, str] | None = None
    if debt_current_agg is not None:
        broad_st = debt_current_agg
        broad_st_tag = "DebtCurrent"
        broad_st_meta = debt_current_meta
    elif curr_mat is not None:
        # Check if an additional strictly separate ST borrowing tag exists (skip exact alias of curr_mat)
        extra_st_tag = None
        extra_st_val = 0.0
        for tag in ("ShortTermBorrowings", "CommercialPaper", "OtherShortTermBorrowings", "LinesOfCreditCurrent"):
            if tag in comp_st_dict:
                v = comp_st_dict[tag]
                if v > 0 and v == curr_mat:
                    broad_st_tag = f"{curr_mat_tag}(deduped_alias={tag})"
                    break
                if v > 0:
                    extra_st_tag = tag
                    extra_st_val = v
                    break
        if extra_st_tag is not None:
            broad_st = curr_mat + extra_st_val
            broad_st_tag = f"{curr_mat_tag}+{extra_st_tag}"
        else:
            broad_st = curr_mat
            broad_st_tag = broad_st_tag or curr_mat_tag
        broad_st_meta = curr_mat_meta

    # Also build combined component sum for contradiction detection (deduping OtherLongTermDebtNoncurrent == broad_lt)
    def _non_overlapping_comp_total() -> float:
        lt_items = list(comp_lt)
        lt_tags = {t for t, _ in lt_items}
        if broad_lt is not None and "OtherLongTermDebtNoncurrent" not in lt_tags:
            lt_tot = broad_lt + sum(v for _, v in lt_items)
        else:
            lt_tot = sum(v for _, v in lt_items) if lt_items else (broad_lt or 0.0)
        if debt_current_agg is not None:
            st_tot = max(debt_current_agg, comp_st_sum or 0.0)
        elif curr_mat is not None:
            # Avoid double counting curr_mat when LoansPayableToBankCurrent >= curr_mat
            other_st = 0.0
            for t, v in comp_st:
                if t == "LoansPayableToBankCurrent" and v >= curr_mat and v - curr_mat > 0:
                    return lt_tot + v
                if t in ("ShortTermBorrowings", "CommercialPaper", "OtherShortTermBorrowings") and v > 0 and v == curr_mat:
                    continue
                other_st += v
            st_tot = curr_mat + other_st
        else:
            st_tot = comp_st_sum or 0.0
        return lt_tot + st_tot

    # Also check ConvertibleDebt (combined current + noncurrent) strictly for contradiction guard
    conv_debt_all = instant_at_period(gaap, "ConvertibleDebt", period, as_of)

    # RULE 1: Comprehensive total debt aggregate FIRST (fixes Codex P1 #5081315355!)
    if combined_all_meta is not None:
        comb_val = combined_all_meta[0]
        comp_total_check = _non_overlapping_comp_total()
        contradicted = comp_total_check > comb_val * 1.05 + 1e6
        if contradicted:
            return _ret(
                None,
                broad_lt if broad_lt is not None else comp_lt_sum,
                broad_st if broad_st is not None else comp_st_sum,
                "partial_component_only",
                f"contradicted:{combined_all_tag}({comb_val:.0f}<{comp_total_check:.0f})",
                combined_all_meta,
            )
        return _ret(
            comb_val,
            broad_lt if broad_lt is not None else comp_lt_sum,
            broad_st if broad_st is not None else comp_st_sum,
            "complete",
            combined_all_tag,
            combined_all_meta,
        )

    # RULE 2: Broad noncurrent + broad current aggregate pair (with OPK sibling-component contradiction guard)
    if broad_lt is not None and broad_st is not None:
        other_lt_val = dict(raw_comp_lt).get("OtherLongTermDebtNoncurrent")
        other_lt_only_siblings = [
            (t, v) for t, v in comp_lt if t != "OtherLongTermDebtNoncurrent" and v > 0
        ]
        # Contradiction 1: broad_lt only captures OtherLongTermDebtNoncurrent while other noncurrent debt exists (OPK!)
        lt_is_other_subbucket = (
            other_lt_val is not None
            and broad_lt == other_lt_val
            and len(other_lt_only_siblings) > 0
        )
        # Contradiction 2: an individual major noncurrent debt component exceeds broad_lt
        major_lt_exceeds = any(
            v > broad_lt * 1.01 + 1e5
            for t, v in comp_lt
            if t in (
                "ConvertibleDebtNoncurrent",
                "ConvertibleLongTermNotesPayable",
                "SeniorLongTermNotes",
                "SecuredLongTermDebt",
                "LongTermLineOfCredit",
            )
        )
        # Contradiction 3: an individual current debt component exceeds broad_st
        major_st_exceeds = any(
            v > broad_st * 1.01 + 1e5
            for t, v in comp_st
            if t in ("ConvertibleDebtCurrent", "SeniorNotesCurrent", "LoansPayableToBankCurrent")
        )
        # Contradiction 4: combined ConvertibleDebt exceeds broad_lt + broad_st by >5%+$1M (e.g., hidden conv debt)
        conv_exceeds = (
            conv_debt_all is not None
            and conv_debt_all > (broad_lt + broad_st) * 1.05 + 1e6
        )

        if lt_is_other_subbucket or major_lt_exceeds or major_st_exceeds or conv_exceeds:
            # Check if combined lt_incl_curr reconciles the component sum (exact OPK reconciliation: $477.395M!)
            comp_tot = _non_overlapping_comp_total()
            if lt_incl_meta is not None:
                lt_incl_val = lt_incl_meta[0]
                if comp_tot > 0 and abs(lt_incl_val - comp_tot) <= max(1e5, 0.05 * max(lt_incl_val, comp_tot)):
                    # Reconciled: report lt_incl_curr as complete total
                    st_report = max(broad_st, comp_st_sum or 0.0)
                    lt_report = max(0.0, lt_incl_val - st_report) if st_report <= lt_incl_val else lt_incl_val
                    return _ret(
                        lt_incl_val,
                        lt_report,
                        st_report,
                        "complete",
                        f"{lt_incl_tag}(reconciled_components)",
                        lt_incl_meta,
                    )
            # Otherwise refuse to admit contradicted broad sum as complete!
            return _ret(
                None,
                comp_lt_sum if comp_lt_sum is not None and comp_lt_sum > broad_lt else broad_lt,
                comp_st_sum if comp_st_sum is not None and comp_st_sum > broad_st else broad_st,
                "partial_component_only",
                f"contradicted:{broad_lt_tag}+{broad_st_tag}",
                broad_lt_meta,
            )

        return _ret(
            broad_lt + broad_st,
            broad_lt,
            broad_st,
            "complete",
            f"{broad_lt_tag}+{broad_st_tag}",
            broad_lt_meta,
        )

    # RULE 3: Combined LT incl. current maturities + strictly separate ST borrowings (e.g., NUVB!)
    if broad_lt is None and lt_incl_meta is not None:
        lt_incl_val = lt_incl_meta[0]
        if st_sep_parts:
            st_tag, st_val = st_sep_parts[0]
            # Make sure st_val isn't already represented by curr_mat or equal to lt_incl_val
            if st_val != lt_incl_val and (curr_mat is None or st_val != curr_mat):
                # Also guard against hidden sibling noncurrent convertible debt outside lt_incl_val
                if conv_debt_all is not None and conv_debt_all > (lt_incl_val + st_val) * 1.05 + 1e6:
                    return _ret(
                        None,
                        lt_incl_val,
                        st_val,
                        "partial_component_only",
                        f"contradicted:{lt_incl_tag}+{st_tag}",
                        lt_incl_meta,
                    )
                return _ret(
                    lt_incl_val + st_val,
                    lt_incl_val,
                    st_val,
                    "complete",
                    f"{lt_incl_tag}+{st_tag}",
                    lt_incl_meta,
                )
        if debt_current_agg is not None and debt_current_agg == 0.0:
            return _ret(
                lt_incl_val,
                lt_incl_val,
                0.0,
                "complete",
                f"{lt_incl_tag}+DebtCurrent(0)",
                lt_incl_meta,
            )
        # Missing separate ST borrowings — never default missing ST to 0
        return _ret(
            None,
            lt_incl_val,
            None,
            "partial_lt_only",
            f"partial:{lt_incl_tag}",
            lt_incl_meta,
        )

    # RULE 4: Narrow debt components ONLY — NEVER mark `complete`! (fixes ARWR, CYRX, SNDX, etc.)
    eff_lt = broad_lt if broad_lt is not None else comp_lt_sum
    eff_lt_desc = broad_lt_tag if broad_lt is not None else comp_lt_desc
    eff_lt_meta = broad_lt_meta if broad_lt is not None else (comp_lt_metas.get(comp_lt[0][0]) if comp_lt else None)

    eff_st = broad_st if broad_st is not None else comp_st_sum
    eff_st_desc = broad_st_tag if broad_st is not None else comp_st_desc
    eff_st_meta = broad_st_meta if broad_st is not None else (comp_st_metas.get(comp_st[0][0]) if comp_st else None)

    if eff_lt is not None and eff_st is not None:
        return _ret(
            None,
            eff_lt,
            eff_st,
            "partial_component_only",
            f"partial_components:{eff_lt_desc}+{eff_st_desc}",
            eff_lt_meta or eff_st_meta,
        )
    if eff_lt is not None:
        return _ret(
            None,
            eff_lt,
            None,
            "partial_lt_only",
            f"partial:{eff_lt_desc}",
            eff_lt_meta,
        )
    if eff_st is not None:
        return _ret(
            None,
            None,
            eff_st,
            "partial_st_only",
            f"partial:{eff_st_desc}",
            eff_st_meta,
        )
    if conv_debt_all is not None:
        return _ret(
            None,
            None,
            None,
            "partial_component_only",
            "partial_components:ConvertibleDebt",
            instant_at_period_meta(gaap, "ConvertibleDebt", period, as_of),
        )
    return _ret(None, None, None, "unavailable", None, None)


def extract_cash_and_restricted_same_period(
    gaap: dict, cash_usd: float | None, cash_date: str | None, as_of: str
) -> dict:
    """Resolve cash basis & restricted cash STRICTLY from the exact same `cash_date` (Round 4.1 P0).

    - NEVER falls back to an older reporting period for restricted cash.
    - NEVER double-deducts restricted cash from `CashAndCashEquivalentsAtCarryingValue`.
    - Guards against `RestrictedCashAndCashEquivalentsAtCarryingValue` when mistagged as combined cash+restricted (SRZN).
    - NEVER silently defaults missing restricted cash to 0 when cash is reported on the combined basis.
    """
    if cash_usd is None or not cash_date:
        return {
            "cash_basis": "unavailable",
            "cash_basis_tag": None,
            "cash_available_usd": None,
            "restricted_cash_usd": None,
            "restricted_cash_date": None,
            "restricted_cash_method": None,
            "restricted_cash_deducted": 0,
            "cash_basis_uncertain": 0 if cash_usd is None else 1,
            "cash_filing_accn": None,
            "cash_filing_form": None,
        }

    period = cash_date[:10]
    unr_meta = instant_at_period_meta(gaap, "CashAndCashEquivalentsAtCarryingValue", period, as_of)
    comb_meta = instant_at_period_meta(
        gaap, "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", period, as_of
    )

    rc_curr = instant_at_period(gaap, "RestrictedCashCurrent", period, as_of)
    rc_noncurr = instant_at_period(gaap, "RestrictedCashNoncurrent", period, as_of)
    if rc_noncurr is None:
        rc_noncurr = instant_at_period(gaap, "RestrictedCashAndCashEquivalentsNoncurrent", period, as_of)
    rc_total = instant_at_period(gaap, "RestrictedCash", period, as_of)
    rc_carrying = instant_at_period(gaap, "RestrictedCashAndCashEquivalentsAtCarryingValue", period, as_of)

    # Guard against mistagged combined carrying value (e.g., SRZN tags $100.988M total cash+RC here)
    rc_carrying_valid = rc_carrying is not None and (
        comb_meta is None or abs(rc_carrying - comb_meta[0]) > max(1e3, 0.005 * max(comb_meta[0], 1.0))
    )

    same_period_rc: float | None = None
    rc_method: str | None = None
    if rc_total is not None:
        same_period_rc = rc_total
        rc_method = "RestrictedCash"
    elif rc_curr is not None or rc_noncurr is not None:
        same_period_rc = (rc_curr or 0.0) + (rc_noncurr or 0.0)
        rc_method = (
            "RestrictedCashCurrent+RestrictedCashNoncurrent"
            if (rc_curr is not None and rc_noncurr is not None)
            else ("RestrictedCashCurrent" if rc_curr is not None else "RestrictedCashNoncurrent")
        )
    elif rc_carrying_valid and rc_carrying is not None:
        same_period_rc = rc_carrying
        rc_method = "RestrictedCashAndCashEquivalentsAtCarryingValue"
    elif unr_meta is not None and comb_meta is not None and comb_meta[0] >= unr_meta[0] - max(1e3, 0.005 * max(unr_meta[0], 1.0)):
        diff = max(0.0, comb_meta[0] - unr_meta[0])
        same_period_rc = diff
        rc_method = "implied:combined_minus_unrestricted"

    def _matches(val: float, target: float) -> bool:
        return abs(val - target) <= max(1e3, 0.01 * max(abs(val), abs(target), 1.0))

    # Case 1: Reported `cash_usd` matches `CashAndCashEquivalentsAtCarryingValue` (ALREADY unrestricted!)
    if unr_meta is not None and _matches(unr_meta[0], cash_usd):
        return {
            "cash_basis": "unrestricted_reported",
            "cash_basis_tag": "CashAndCashEquivalentsAtCarryingValue",
            "cash_available_usd": float(cash_usd),
            "restricted_cash_usd": same_period_rc,
            "restricted_cash_date": period if same_period_rc is not None else None,
            "restricted_cash_method": rc_method,
            "restricted_cash_deducted": 0,
            "cash_basis_uncertain": 0,
            "cash_filing_accn": unr_meta[3] or None,
            "cash_filing_form": unr_meta[2] or None,
        }

    # Case 2: Reported `cash_usd` matches combined cash+restricted cash
    if comb_meta is not None and _matches(comb_meta[0], cash_usd):
        if same_period_rc is None:
            # Missing same-period restricted cash — NEVER default to 0!
            return {
                "cash_basis": "includes_restricted",
                "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
                "cash_available_usd": None,
                "restricted_cash_usd": None,
                "restricted_cash_date": None,
                "restricted_cash_method": None,
                "restricted_cash_deducted": 0,
                "cash_basis_uncertain": 1,
                "cash_filing_accn": comb_meta[3] or None,
                "cash_filing_form": comb_meta[2] or None,
            }
        if same_period_rc > comb_meta[0] * 1.005 + 1e3:
            # Contradictory restricted > combined total — flag uncertain, never silently zero
            return {
                "cash_basis": "includes_restricted",
                "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
                "cash_available_usd": None,
                "restricted_cash_usd": same_period_rc,
                "restricted_cash_date": period,
                "restricted_cash_method": f"anomaly_exceeds_combined:{rc_method}",
                "restricted_cash_deducted": 0,
                "cash_basis_uncertain": 1,
                "cash_filing_accn": comb_meta[3] or None,
                "cash_filing_form": comb_meta[2] or None,
            }
        return {
            "cash_basis": "includes_restricted",
            "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
            "cash_available_usd": max(0.0, float(cash_usd) - same_period_rc),
            "restricted_cash_usd": same_period_rc,
            "restricted_cash_date": period,
            "restricted_cash_method": rc_method,
            "restricted_cash_deducted": 1,
            "cash_basis_uncertain": 0,
            "cash_filing_accn": comb_meta[3] or None,
            "cash_filing_form": comb_meta[2] or None,
        }

    # Case 3: Cannot verify cash tag basis at `cash_date`
    return {
        "cash_basis": "unknown",
        "cash_basis_tag": None,
        "cash_available_usd": None,
        "restricted_cash_usd": same_period_rc,
        "restricted_cash_date": period if same_period_rc is not None else None,
        "restricted_cash_method": rc_method,
        "restricted_cash_deducted": 0,
        "cash_basis_uncertain": 1,
        "cash_filing_accn": None,
        "cash_filing_form": None,
    }


def assess_ocf_freshness(
    ocf_period: str | None,
    as_of: str,
    cash_date: str | None = None,
    threshold_days: int = OCF_STALE_THRESHOLD_DAYS,
    cash_lag_days_max: int = OCF_CASH_LAG_THRESHOLD_DAYS,
) -> dict:
    """Assess standalone quarterly OCF freshness independently from cash freshness."""
    if not ocf_period or not as_of:
        return {
            "is_stale": True,
            "age_days": None,
            "future_disclosure": False,
            "lags_cash_filing": False,
            "cash_lag_days": None,
        }
    age_days = days_between(ocf_period, as_of)
    if age_days is None:
        return {
            "is_stale": True,
            "age_days": None,
            "future_disclosure": False,
            "lags_cash_filing": False,
            "cash_lag_days": None,
        }
    if age_days < 0:
        return {
            "is_stale": True,
            "age_days": age_days,
            "future_disclosure": True,
            "lags_cash_filing": False,
            "cash_lag_days": None,
        }
    cash_lag = days_between(ocf_period, cash_date) if cash_date else None
    lags_cash = cash_lag is not None and cash_lag > cash_lag_days_max
    return {
        "is_stale": age_days > threshold_days or lags_cash,
        "age_days": age_days,
        "future_disclosure": False,
        "lags_cash_filing": lags_cash,
        "cash_lag_days": cash_lag,
    }


def _is_consecutive_quarter(newer_end: str, older_end: str) -> bool:
    gap = days_between(older_end, newer_end)
    return gap is not None and 75 <= gap <= 110


def extract_standalone_ocf(
    gaap: dict, as_of: str, cash_date: str | None = None
) -> dict:
    """Convert SEC USD YTD operating cash flow series into strictly verified, fresh standalone quarterly OCF.

    Rules (R08, R09 & Round 3 Task 2):
    - Only USD units, forms in VALID_FORMS, start < end <= as_of, filed <= as_of.
    - Deduplicate (start, end) keeping latest amendment `filed <= as_of`.
    - Cumulative differencing strictly requires matching fiscal-year `start` AND ~1 quarter gap (75..110d).
    - `annual_div4_proxy` is NEVER written to `ocf_q_usd`; it is stored separately in `ocf_annual_proxy_usd`.
    - `ocf_4q_avg_usd` requires EXACTLY 4 consecutive verified fresh standalone quarters (no gaps, no duplicates, no proxies).
    - Stale standalone quarters (>180d old or lagging `cash_date` by >110d) are archived in `ocf_stale_q_usd`/`ocf_stale_q_period`
      with `ocf_is_stale = 1` and excluded from current `ocf_q_usd` / `ocf_4q_avg_usd`.
    """
    empty = {
        "ocf_q_usd": None,
        "ocf_q_period": None,
        "ocf_4q_avg_usd": None,
        "ocf_4q_count": 0,
        "ocf_avail_avg_usd": None,
        "ocf_avail_q_count": 0,
        "ocf_annual_proxy_usd": None,
        "ocf_annual_proxy_period": None,
        "ocf_method": None,
        "ocf_age_days": None,
        "ocf_is_stale": 0,
        "ocf_stale_q_usd": None,
        "ocf_stale_q_period": None,
    }
    tag = "NetCashProvidedByUsedInOperatingActivities"
    units = gaap.get(tag, {}).get("units", {}).get("USD", [])
    by_span: dict[tuple[str, str], tuple[str, float]] = {}
    for u in units:
        start = u.get("start")
        end = u.get("end")
        filed = u.get("filed") or ""
        val = u.get("val")
        form = str(u.get("form") or "")
        if not start or not end or val is None:
            continue
        if start >= end or end > as_of or (filed and filed > as_of):
            continue
        if form not in VALID_FORMS:
            continue
        prev = by_span.get((start, end))
        if prev is None or filed > prev[0]:
            by_span[(start, end)] = (filed, float(val))

    if not by_span:
        return empty

    by_start: dict[str, list[tuple[str, int, float]]] = {}
    for (start, end), (_, val) in by_span.items():
        dur = days_between(start, end)
        if dur is None or dur < 70 or dur > 385:
            continue
        by_start.setdefault(start, []).append((end, dur, val))

    standalone_quarters: list[tuple[str, float, str]] = []
    annual_proxies: list[tuple[str, float]] = []

    for start, items in by_start.items():
        q1 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 75 <= d <= 105), None)
        m6 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 165 <= d <= 200), None)
        m9 = next(((e, v) for e, d, v in sorted(items, reverse=True) if 255 <= d <= 290), None)
        fy = next(((e, v) for e, d, v in sorted(items, reverse=True) if 345 <= d <= 385), None)
        if q1:
            standalone_quarters.append((q1[0], q1[1], "standalone_3m"))
        if m6 and q1 and _is_consecutive_quarter(m6[0], q1[0]):
            standalone_quarters.append((m6[0], m6[1] - q1[1], "ytd_diff_6m_3m"))
        if m9 and m6 and _is_consecutive_quarter(m9[0], m6[0]):
            standalone_quarters.append((m9[0], m9[1] - m6[1], "ytd_diff_9m_6m"))
        if fy and m9 and _is_consecutive_quarter(fy[0], m9[0]):
            standalone_quarters.append((fy[0], fy[1] - m9[1], "ytd_diff_fy_9m"))
        elif fy and not (q1 or m6 or m9):
            annual_proxies.append((fy[0], fy[1] / 4.0))

    # Deduplicate verified standalone quarters by end date (prefer standalone_3m over diff on tie)
    best_by_end: dict[str, tuple[float, str]] = {}
    for end, val, method in standalone_quarters:
        prev = best_by_end.get(end)
        if prev is None or (prev[1] != "standalone_3m" and method == "standalone_3m"):
            best_by_end[end] = (val, method)

    # Also collapse duplicate quarters whose end dates are < 45 days apart (keep latest end)
    ordered_raw = sorted(best_by_end.items(), key=lambda x: x[0], reverse=True)
    ordered: list[tuple[str, tuple[float, str]]] = []
    for end, pair in ordered_raw:
        if ordered:
            gap = days_between(end, ordered[-1][0])
            if gap is not None and gap < 45:
                continue
        ordered.append((end, pair))

    latest_proxy = sorted(annual_proxies, key=lambda x: x[0], reverse=True)[0] if annual_proxies else None

    if not ordered:
        if latest_proxy is not None:
            return {
                **empty,
                "ocf_annual_proxy_usd": latest_proxy[1],
                "ocf_annual_proxy_period": latest_proxy[0],
                "ocf_method": "annual_div4_proxy",
            }
        return empty

    latest_end, (latest_val, latest_method) = ordered[0]
    freshness = assess_ocf_freshness(latest_end, as_of, cash_date)

    # Only attach annual proxy if it is strictly newer than the latest standalone quarter
    proxy_usd = None
    proxy_period = None
    if latest_proxy is not None and latest_proxy[0] > latest_end:
        proxy_usd = latest_proxy[1]
        proxy_period = latest_proxy[0]

    # Round 3 Task 2 / Codex #3: NEVER promote obsolete standalone quarters into current ocf_q_usd
    if freshness["is_stale"]:
        return {
            **empty,
            "ocf_annual_proxy_usd": proxy_usd,
            "ocf_annual_proxy_period": proxy_period,
            "ocf_method": "stale_standalone_ocf",
            "ocf_age_days": freshness["age_days"],
            "ocf_is_stale": 1,
            "ocf_stale_q_usd": latest_val,
            "ocf_stale_q_period": latest_end,
        }

    avail_vals = [v for _, (v, _) in ordered[:4]]
    avail_cnt = len(avail_vals)
    avail_avg = sum(avail_vals) / avail_cnt if avail_cnt >= 1 else None

    strict_4q_avg = None
    strict_4q_count = 0
    if len(ordered) >= 4:
        cand = ordered[:4]
        consecutive = all(
            _is_consecutive_quarter(cand[i][0], cand[i + 1][0]) for i in range(3)
        )
        if consecutive:
            strict_4q_avg = sum(v for _, (v, _) in cand) / 4.0
            strict_4q_count = 4

    return {
        "ocf_q_usd": latest_val,
        "ocf_q_period": latest_end,
        "ocf_4q_avg_usd": strict_4q_avg,
        "ocf_4q_count": strict_4q_count,
        "ocf_avail_avg_usd": avail_avg,
        "ocf_avail_q_count": avail_cnt,
        "ocf_annual_proxy_usd": proxy_usd,
        "ocf_annual_proxy_period": proxy_period,
        "ocf_method": latest_method,
        "ocf_age_days": freshness["age_days"],
        "ocf_is_stale": 0,
        "ocf_stale_q_usd": None,
        "ocf_stale_q_period": None,
    }


def discover_missing_ciks(con: sqlite3.Connection) -> int:
    """Populate company_financials skeleton rows for covered companies missing CIK using SEC company_tickers.json."""
    url = "https://www.sec.gov/files/company_tickers.json"
    try:
        proc = subprocess.run(
            ["curl", "-sS", "--max-time", "20", "-H", f"User-Agent: {UA}", url],
            capture_output=True,
            text=True,
            check=True,
        )
        raw = json.loads(proc.stdout)
    except Exception:
        return 0
    cik_by_ticker: dict[str, int] = {}
    for entry in raw.values():
        tk = str(entry.get("ticker") or "").upper().strip()
        ck = entry.get("cik_str")
        if tk and ck is not None:
            cik_by_ticker[tk] = int(ck)
            cik_by_ticker[tk.replace("-", ".")] = int(ck)
    missing = [
        r[0]
        for r in con.execute(
            "SELECT ticker FROM companies WHERE ticker NOT IN (SELECT ticker FROM company_financials)"
        )
    ]
    added = 0
    for tk in missing:
        ck = cik_by_ticker.get(tk.upper()) or cik_by_ticker.get(tk.upper().replace(".", "-"))
        if ck is None:
            continue
        con.execute(
            """INSERT OR IGNORE INTO company_financials(ticker, cik, source)
               VALUES (?, ?, ?)""",
            (tk.upper(), ck, f"https://www.sec.gov/edgar/browse/?CIK={ck:010d}"),
        )
        added += 1
    con.commit()
    return added


def process_row(row: tuple, as_of: str) -> tuple[str, dict]:
    if len(row) == 4:
        ticker, cik, cash_date, cash_usd = row
    else:
        ticker, cik, cash_date = row
        cash_usd = None
    data = fetch_companyfacts(cik)
    if not data:
        return ticker, {"fetch_ok": False}
    std, currency = scr.detect_currency_and_standard(data)
    facts = data.get("facts", {})
    gaap = facts.get("us-gaap", {})
    ifrs = facts.get("ifrs-full", {})
    if not gaap and not ifrs:
        return ticker, {"fetch_ok": False}

    shares_info = scr.extract_share_capital_and_instruments(data, as_of)

    if std == "us-gaap" and gaap:
        cash_info = scr.resolve_cash_extended(gaap, as_of, extract_cash_and_restricted_same_period)
        eff_cash_usd = cash_info.get("cash_usd") if cash_info.get("cash_usd") is not None else cash_usd
        eff_cash_date = cash_info.get("cash_date") or cash_date
        debt_anchor = eff_cash_date or resolve_latest_anchor_period(gaap, as_of)
        debt = extract_debt_same_period(gaap, as_of, debt_anchor)
        if debt.get("debt_completeness") == "unavailable" and debt_anchor:
            vz = scr.prove_verified_zero_debt(gaap, debt_anchor, as_of)
            if vz is not None:
                debt.update(vz)
        ocf = extract_standalone_ocf(gaap, as_of, debt_anchor)
        ext = scr.extract_balance_and_income_extended(data, as_of, "us-gaap", currency, debt_anchor)
        return ticker, {
            "fetch_ok": True,
            "cash_usd_v2": eff_cash_usd,
            "cash_date_v2": eff_cash_date,
            "cash_filed": cash_info.get("cash_filed"),
            "restr_val": cash_info.get("restricted_cash_usd"),
            **cash_info,
            **debt,
            **ocf,
            **shares_info,
            **ext,
        }

    # IFRS foreign private issuer support (AZN, BNTX, ARGX, ASND, SNY, NVS, GSK, NVO, etc.)
    if currency == "USD":
        cm = scr._pick_instant_meta(ifrs, "CashAndCashEquivalents", as_of, unit="USD")
        c_val, c_dt, c_fl, c_fm, c_acc = cm if cm else (None, None, None, None, None)
        debt_anchor = c_dt or cash_date
        debt = (
            scr.extract_ifrs_borrowings(ifrs, debt_anchor, as_of)
            if debt_anchor
            else {
                "total_debt_usd": None, "debt_date": None, "debt_lt_usd": None, "debt_st_usd": None,
                "debt_completeness": "unavailable", "debt_method": None, "debt_is_stale": 1,
                "debt_filing_accn": None, "debt_filing_form": None,
            }
        )
        ocf_ifrs_gaap = {
            "NetCashProvidedByUsedInOperatingActivities": ifrs.get("CashFlowsFromUsedInOperatingActivities", {})
        }
        ocf = extract_standalone_ocf(ocf_ifrs_gaap, as_of, debt_anchor)
        ext = scr.extract_balance_and_income_extended(data, as_of, "ifrs-full", "USD", debt_anchor)
        return ticker, {
            "fetch_ok": True,
            "cash_usd_v2": c_val,
            "cash_date_v2": c_dt,
            "cash_filed": c_fl,
            "restr_val": None,
            "cash_basis": "unrestricted_reported" if c_val is not None else "unavailable",
            "cash_basis_tag": "ifrs-full:CashAndCashEquivalents" if c_val is not None else None,
            "cash_available_usd": c_val,
            "restricted_cash_usd": None,
            "restricted_cash_date": None,
            "restricted_cash_method": None,
            "restricted_cash_deducted": 0,
            "cash_basis_uncertain": 0,
            "cash_filing_accn": c_acc,
            "cash_filing_form": c_fm,
            **debt,
            **ocf,
            **shares_info,
            **ext,
        }

    # Non-USD IFRS filer: preserve functional currency & shares WITHOUT writing foreign currency into *_usd columns
    ext = scr.extract_balance_and_income_extended(data, as_of, "ifrs-full", currency, None)
    return ticker, {
        "fetch_ok": True,
        "cash_usd_v2": None,
        "cash_date_v2": None,
        "cash_filed": None,
        "restr_val": None,
        "cash_basis": "unavailable",
        "cash_basis_tag": f"ifrs-full:currency={currency}",
        "cash_available_usd": None,
        "restricted_cash_usd": None,
        "restricted_cash_date": None,
        "restricted_cash_method": None,
        "restricted_cash_deducted": 0,
        "cash_basis_uncertain": 0,
        "cash_filing_accn": None,
        "cash_filing_form": None,
        "total_debt_usd": None, "debt_date": None, "debt_lt_usd": None, "debt_st_usd": None,
        "debt_completeness": "unavailable", "debt_method": None, "debt_is_stale": 1,
        "debt_filing_accn": None, "debt_filing_form": None,
        "ocf_q_usd": None, "ocf_q_period": None, "ocf_4q_avg_usd": None, "ocf_4q_count": 0,
        "ocf_avail_avg_usd": None, "ocf_avail_q_count": 0, "ocf_annual_proxy_usd": None,
        "ocf_annual_proxy_period": None, "ocf_method": None, "ocf_age_days": None,
        "ocf_is_stale": 0, "ocf_stale_q_usd": None, "ocf_stale_q_period": None,
        **shares_info,
        **ext,
    }


def ensure_columns(con: sqlite3.Connection) -> None:
    cols = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}
    for name, typ in [
        ("restricted_cash_usd", "REAL"),
        ("restricted_cash_date", "TEXT"),
        ("restricted_cash_method", "TEXT"),
        ("restricted_cash_deducted", "INTEGER"),
        ("cash_basis", "TEXT"),
        ("cash_basis_tag", "TEXT"),
        ("cash_available_usd", "REAL"),
        ("cash_basis_uncertain", "INTEGER"),
        ("cash_filing_accn", "TEXT"),
        ("cash_filing_form", "TEXT"),
        ("total_debt_usd", "REAL"),
        ("debt_date", "TEXT"),
        ("debt_lt_usd", "REAL"),
        ("debt_st_usd", "REAL"),
        ("debt_completeness", "TEXT"),
        ("debt_method", "TEXT"),
        ("debt_is_stale", "INTEGER"),
        ("debt_filing_accn", "TEXT"),
        ("debt_filing_form", "TEXT"),
        ("ocf_method", "TEXT"),
        ("ocf_4q_count", "INTEGER"),
        ("ocf_avail_avg_usd", "REAL"),
        ("ocf_avail_q_count", "INTEGER"),
        ("ocf_annual_proxy_usd", "REAL"),
        ("ocf_annual_proxy_period", "TEXT"),
        ("ocf_age_days", "INTEGER"),
        ("ocf_is_stale", "INTEGER"),
        ("ocf_stale_q_usd", "REAL"),
        ("ocf_stale_q_period", "TEXT"),
        ("ocf_fetch_status", "TEXT"),
        ("sec_enriched_at", "TEXT"),
        ("actual_shares_outstanding", "REAL"),
        ("basic_weighted_shares", "REAL"),
        ("diluted_weighted_shares", "REAL"),
        ("diluted_shares_date", "TEXT"),
        ("assets_usd", "REAL"),
        ("liabilities_usd", "REAL"),
        ("equity_usd", "REAL"),
        ("cfo_ytd_usd", "REAL"),
        ("cfi_ytd_usd", "REAL"),
        ("cff_ytd_usd", "REAL"),
        ("fx_cash_usd", "REAL"),
        ("capex_usd", "REAL"),
        ("sga_usd", "REAL"),
        ("sbc_usd", "REAL"),
        ("reporting_standard", "TEXT"),
        ("reporting_currency", "TEXT"),
        ("scale_anomaly_flag", "INTEGER"),
        ("sec_instruments_json", "TEXT"),
    ]:
        if name not in cols:
            con.execute(f"ALTER TABLE company_financials ADD COLUMN {name} {typ}")


def apply_enrichment_result(
    con: sqlite3.Connection, ticker: str, res: dict, enriched_at: str
) -> None:
    """Persist enrichment result safely:
    - On fetch_ok=True: overwrite derived OCF, cash-basis & debt columns (clearing stale values to NULL).
      Updates Round 2 v2 columns when present in `res`.
    - On fetch_ok=False: preserve prior values and mark ocf_fetch_status='fetch_failed_stale'.
    """
    if not res.get("fetch_ok"):
        con.execute(
            "UPDATE company_financials SET ocf_fetch_status = 'fetch_failed_stale' WHERE ticker = ?",
            (ticker,),
        )
        return

    existing_cols = {r[1] for r in con.execute("PRAGMA table_info(company_financials)")}

    # Resolve share count legacy columns only when v2 share info was extracted
    shares_update_sql = ""
    shares_params: list = []
    if "actual_shares_outstanding" in res and "shares_outstanding" in existing_cols:
        act = res.get("actual_shares_outstanding")
        dil = res.get("diluted_weighted_shares")
        bas = res.get("basic_weighted_shares")
        if dil is not None and dil > 0:
            shares_update_sql = ", shares_outstanding = ?, shares_date = COALESCE(?, shares_date), shares_kind = ?"
            shares_params = [dil, res.get("diluted_shares_date"), "DilutedWeightedAvg"]
        elif act is not None and act > 0:
            shares_update_sql = ", shares_outstanding = ?, shares_date = COALESCE(?, shares_date), shares_kind = ?"
            shares_params = [act, res.get("actual_shares_date"), "CommonOutstanding"]
        elif bas is not None and bas > 0:
            shares_update_sql = ", shares_outstanding = ?, shares_kind = ?"
            shares_params = [bas, "BasicWeightedAvg"]

    cash_update_sql = ""
    cash_params: list = []
    if "cash_usd_v2" in res and res.get("cash_usd_v2") is not None and "cash_usd" in existing_cols:
        cash_update_sql = ", cash_usd = ?, cash_date = ?"
        cash_params = [res.get("cash_usd_v2"), res.get("cash_date_v2")]

    rev_update_sql = ""
    rev_params: list = []
    if "scale_anomaly_flag" in res and "revenue_usd" in existing_cols:
        if res.get("scale_anomaly_flag") == 1:
            rev_update_sql = ", revenue_usd = NULL"
        elif res.get("revenue_usd_v2") is not None:
            rev_update_sql = ", revenue_usd = COALESCE(?, revenue_usd)"
            rev_params = [res.get("revenue_usd_v2")]

    sti_update_sql = ""
    sti_params: list = []
    if res.get("sti_usd_v2") is not None and "short_term_inv_usd" in existing_cols:
        if res.get("sti_date_v2") and "short_term_inv_date" in existing_cols:
            sti_update_sql = ", short_term_inv_usd = ?, short_term_inv_date = ?"
            sti_params = [res.get("sti_usd_v2"), res.get("sti_date_v2")]
        else:
            sti_update_sql = ", short_term_inv_usd = ?"
            sti_params = [res.get("sti_usd_v2")]

    v2_sql = ""
    v2_params: list = []
    if "reporting_standard" in res and "reporting_standard" in existing_cols:
        v2_sql = """, actual_shares_outstanding = ?, basic_weighted_shares = ?, diluted_weighted_shares = ?,
                      diluted_shares_date = ?, assets_usd = ?, liabilities_usd = ?, equity_usd = ?,
                      cfo_ytd_usd = ?, cfi_ytd_usd = ?, cff_ytd_usd = ?, fx_cash_usd = ?,
                      capex_usd = ?, sga_usd = ?, sbc_usd = ?, reporting_standard = ?,
                      reporting_currency = ?, scale_anomaly_flag = ?, sec_instruments_json = ?"""
        v2_params = [
            res.get("actual_shares_outstanding"),
            res.get("basic_weighted_shares"),
            res.get("diluted_weighted_shares"),
            res.get("diluted_shares_date"),
            res.get("assets_usd"),
            res.get("liabilities_usd"),
            res.get("equity_usd"),
            res.get("cfo_ytd_usd"),
            res.get("cfi_ytd_usd"),
            res.get("cff_ytd_usd"),
            res.get("fx_cash_usd"),
            res.get("capex_usd"),
            res.get("sga_usd"),
            res.get("sbc_usd"),
            res.get("reporting_standard"),
            res.get("reporting_currency"),
            res.get("scale_anomaly_flag", 0),
            res.get("sec_instruments_json"),
        ]

    con.execute(
        f"""UPDATE company_financials
           SET cash_filed_date = COALESCE(?, cash_filed_date),
               restricted_cash_usd = ?,
               restricted_cash_date = ?,
               restricted_cash_method = ?,
               restricted_cash_deducted = ?,
               cash_basis = ?,
               cash_basis_tag = ?,
               cash_available_usd = ?,
               cash_basis_uncertain = ?,
               cash_filing_accn = ?,
               cash_filing_form = ?,
               total_debt_usd = ?,
               debt_date = ?,
               debt_lt_usd = ?,
               debt_st_usd = ?,
               debt_completeness = ?,
               debt_method = ?,
               debt_is_stale = ?,
               debt_filing_accn = ?,
               debt_filing_form = ?,
               ocf_q_usd = ?,
               ocf_q_period = ?,
               ocf_4q_avg_usd = ?,
               ocf_4q_count = ?,
               ocf_avail_avg_usd = ?,
               ocf_avail_q_count = ?,
               ocf_annual_proxy_usd = ?,
               ocf_annual_proxy_period = ?,
               ocf_method = ?,
               ocf_age_days = ?,
               ocf_is_stale = ?,
               ocf_stale_q_usd = ?,
               ocf_stale_q_period = ?,
               ocf_fetch_status = 'ok',
               sec_enriched_at = ?
               {cash_update_sql}
               {shares_update_sql}
               {rev_update_sql}
               {sti_update_sql}
               {v2_sql}
           WHERE ticker = ?""",
        (
            res.get("cash_filed"),
            res.get("restricted_cash_usd") if "restricted_cash_usd" in res else res.get("restr_val"),
            res.get("restricted_cash_date"),
            res.get("restricted_cash_method"),
            res.get("restricted_cash_deducted"),
            res.get("cash_basis"),
            res.get("cash_basis_tag"),
            res.get("cash_available_usd"),
            res.get("cash_basis_uncertain"),
            res.get("cash_filing_accn"),
            res.get("cash_filing_form"),
            res.get("total_debt_usd") if "total_debt_usd" in res else res.get("total_debt"),
            res.get("debt_date"),
            res.get("debt_lt_usd"),
            res.get("debt_st_usd"),
            res.get("debt_completeness"),
            res.get("debt_method"),
            res.get("debt_is_stale"),
            res.get("debt_filing_accn"),
            res.get("debt_filing_form"),
            res.get("ocf_q_usd"),
            res.get("ocf_q_period"),
            res.get("ocf_4q_avg_usd"),
            res.get("ocf_4q_count"),
            res.get("ocf_avail_avg_usd"),
            res.get("ocf_avail_q_count"),
            res.get("ocf_annual_proxy_usd"),
            res.get("ocf_annual_proxy_period"),
            res.get("ocf_method"),
            res.get("ocf_age_days"),
            res.get("ocf_is_stale"),
            res.get("ocf_stale_q_usd"),
            res.get("ocf_stale_q_period"),
            enriched_at,
            *cash_params,
            *shares_params,
            *rev_params,
            *sti_params,
            *v2_params,
            ticker,
        ),
    )


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=datetime.date.today().isoformat())
    ap.add_argument("--db", default=str(PUB_DB), help="SQLite DB path (use a copy first)")
    ap.add_argument("--tickers", default="", help="Comma-separated tickers")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--discover-missing-ciks", action="store_true")
    args = ap.parse_args()

    t0 = time.time()
    enriched_at = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    con = sqlite3.connect(args.db)
    ensure_columns(con)

    if args.discover_missing_ciks:
        added = discover_missing_ciks(con)
        print(f"Discovered {added} missing CIK rows from SEC company_tickers.json", flush=True)

    if args.tickers.strip():
        tks = [t.strip().upper() for t in args.tickers.split(",") if t.strip()]
        placeholders = ",".join("?" * len(tks))
        rows = con.execute(
            f"SELECT ticker, cik, cash_date, cash_usd FROM company_financials WHERE UPPER(ticker) IN ({placeholders}) AND cik IS NOT NULL",
            tks,
        ).fetchall()
    else:
        rows = con.execute(
            "SELECT ticker, cik, cash_date, cash_usd FROM company_financials WHERE cik IS NOT NULL ORDER BY ticker"
        ).fetchall()
        if args.limit > 0:
            rows = rows[: args.limit]

    print(
        f"Enriching {len(rows)} companies into {args.db} (as_of={args.as_of}, workers={args.workers})...",
        flush=True,
    )
    ok_cnt = 0
    fail_cnt = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(process_row, r, args.as_of) for r in rows]
        for idx, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            ticker, res = fut.result()
            apply_enrichment_result(con, ticker, res, enriched_at)
            if res.get("fetch_ok"):
                ok_cnt += 1
            else:
                fail_cnt += 1
            if idx % 100 == 0:
                con.commit()
                print(f"Progress: {idx}/{len(rows)} (ok={ok_cnt}, failed={fail_cnt}, {time.time() - t0:.1f}s)", flush=True)

    con.commit()
    con.close()
    print(f"Enrichment complete: ok={ok_cnt}, failed={fail_cnt} of {len(rows)} in {time.time() - t0:.1f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

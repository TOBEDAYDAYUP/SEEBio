"""Unified SEC Financial Concept Registry (US GAAP + IFRS + DEI) for SEE BIO Round 2.

Provides:
- Extended valid SEC form coverage (incl. 40-F, S-1, S-4, F-1, amendments).
- Strict consolidated, same-period context resolver preferring latest filed restatements.
- Accounting-proven Verified-Zero debt check (NEVER coerces missing tags to $0).
- Cash recovery via combined cash+restricted tag ONLY when issuer has zero restricted-cash history.
- Independent actual, basic-weighted, and diluted-weighted share extraction + option/RSU/warrant/convertible instruments.
- XBRL scale anomaly guard (catches filer unit typos like NSRX FY2025 20-F $1.235B revenue vs $5.004M assets).
"""
from __future__ import annotations

import datetime
import json

VALID_FORMS_EXTENDED = (
    "10-Q", "10-K", "20-F", "40-F", "10-Q/A", "10-K/A", "20-F/A", "40-F/A",
    "6-K", "6-K/A", "S-1", "S-1/A", "S-4", "S-4/A", "F-1", "F-1/A", "",
)

CONCEPT_REGISTRY: dict[str, dict] = {
    "cash_unrestricted": {
        "us-gaap": ["CashAndCashEquivalentsAtCarryingValue", "Cash"],
        "ifrs-full": ["CashAndCashEquivalents"],
        "period_type": "instant",
        "unit": "USD",
    },
    "cash_combined_restricted": {
        "us-gaap": [
            "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
            "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperations",
        ],
        "ifrs-full": [],
        "period_type": "instant",
        "unit": "USD",
    },
    "short_term_investments": {
        "us-gaap": [
            "ShortTermInvestments",
            "MarketableSecuritiesCurrent",
            "AvailableForSaleSecuritiesDebtSecuritiesCurrent",
            "OtherShortTermInvestments",
        ],
        "ifrs-full": ["ShorttermDepositsNotClassifiedAsCashEquivalents", "OtherCurrentFinancialAssets"],
        "period_type": "instant",
        "unit": "USD",
    },
    "revenue": {
        "us-gaap": [
            "RevenueFromContractWithCustomerExcludingAssessedTax",
            "Revenues",
            "SalesRevenueNet",
            "TotalRevenuesAndOtherIncome",
        ],
        "ifrs-full": ["Revenue", "RevenueFromContractsWithCustomers"],
        "period_type": "duration_fy",
        "unit": "USD",
    },
    "rd_expense": {
        "us-gaap": [
            "ResearchAndDevelopmentExpense",
            "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost",
        ],
        "ifrs-full": ["ResearchAndDevelopmentExpense"],
        "period_type": "duration_fy",
        "unit": "USD",
    },
    "sga_expense": {
        "us-gaap": ["SellingGeneralAndAdministrativeExpense", "GeneralAndAdministrativeExpense"],
        "ifrs-full": ["AdministrativeExpense"],
        "period_type": "duration_fy",
        "unit": "USD",
    },
    "operating_income": {
        "us-gaap": ["OperatingIncomeLoss"],
        "ifrs-full": ["ProfitLossFromOperatingActivities"],
        "period_type": "duration_fy",
        "unit": "USD",
    },
    "net_income": {
        "us-gaap": ["NetIncomeLoss", "ProfitLoss"],
        "ifrs-full": ["ProfitLoss", "ProfitLossAttributableToOwnersOfParent"],
        "period_type": "duration_fy",
        "unit": "USD",
    },
    "operating_cash_flow": {
        "us-gaap": [
            "NetCashProvidedByUsedInOperatingActivities",
            "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
        ],
        "ifrs-full": ["CashFlowsFromUsedInOperatingActivities"],
        "period_type": "duration_ytd",
        "unit": "USD",
    },
    "investing_cash_flow": {
        "us-gaap": ["NetCashProvidedByUsedInInvestingActivities"],
        "ifrs-full": ["CashFlowsFromUsedInInvestingActivities"],
        "period_type": "duration_ytd",
        "unit": "USD",
    },
    "financing_cash_flow": {
        "us-gaap": ["NetCashProvidedByUsedInFinancingActivities"],
        "ifrs-full": ["CashFlowsFromUsedInFinancingActivities"],
        "period_type": "duration_ytd",
        "unit": "USD",
    },
    "capex": {
        "us-gaap": ["PaymentsToAcquirePropertyPlantAndEquipment"],
        "ifrs-full": ["PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"],
        "period_type": "duration_ytd",
        "unit": "USD",
    },
    "sbc": {
        "us-gaap": ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"],
        "ifrs-full": [],
        "period_type": "duration_ytd",
        "unit": "USD",
    },
}

RESTRICTED_CASH_HISTORY_TAGS = (
    "RestrictedCash",
    "RestrictedCashCurrent",
    "RestrictedCashNoncurrent",
    "RestrictedCashAndCashEquivalentsAtCarryingValue",
    "RestrictedCashAndCashEquivalentsNoncurrent",
)

POSITIVE_DEBT_CHECK_TAGS = (
    "DebtAndCapitalLeaseObligations",
    "LongTermDebtAndCapitalLeaseObligations",
    "LongTermDebtNoncurrent",
    "LongTermNotesAndLoans",
    "LongTermDebt",
    "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
    "DebtCurrent",
    "LongTermDebtCurrent",
    "LongTermDebtAndCapitalLeaseObligationsCurrent",
    "ConvertibleDebt",
    "ConvertibleDebtNoncurrent",
    "ConvertibleDebtCurrent",
    "ConvertibleLongTermNotesPayable",
    "SeniorLongTermNotes",
    "SecuredLongTermDebt",
    "SecuredDebtCurrent",
    "UnsecuredLongTermDebt",
    "LongTermLineOfCredit",
    "LinesOfCreditCurrent",
    "LoansPayableToBankCurrent",
    "ShortTermBorrowings",
    "OtherShortTermBorrowings",
    "CommercialPaper",
    "NotesPayable",
    "NotesPayableCurrent",
    "LongTermNotesPayable",
    "LongTermLoansPayable",
    "OtherLongTermDebtNoncurrent",
    "FinanceLeaseLiability",
    "FinanceLeaseLiabilityCurrent",
    "FinanceLeaseLiabilityNoncurrent",
)

# Mutually non-overlapping balance-sheet operating liability buckets for Verified-Zero Debt Proof
NON_DEBT_LIABILITY_GROUPS = (
    ("AccountsPayableAndAccruedLiabilitiesCurrent", ("AccountsPayableCurrent", "AccruedLiabilitiesCurrent", "AccountsPayableAndOtherAccruedLiabilitiesCurrent")),
    ("DeferredRevenueCurrent", ("ContractWithCustomerLiabilityCurrent",)),
    ("DeferredRevenueNoncurrent", ("ContractWithCustomerLiabilityNoncurrent",)),
    ("OperatingLeaseLiabilityCurrent", ()),
    ("OperatingLeaseLiabilityNoncurrent", ()),
    ("EmployeeRelatedLiabilitiesCurrent", ()),
    ("AccruedIncomeTaxesCurrent", ()),
    ("WarrantAndDerivativeLiabilitiesCurrent", ("DerivativeLiabilitiesCurrent",)),
    ("WarrantAndDerivativeLiabilitiesNoncurrent", ("DerivativeLiabilitiesNoncurrent",)),
    ("OtherLiabilitiesCurrent", ()),
    ("OtherLiabilitiesNoncurrent", ()),
    ("BusinessCombinationContingentConsiderationLiability", ("BusinessCombinationContingentConsiderationLiabilityCurrent", "BusinessCombinationContingentConsiderationLiabilityNoncurrent")),
    ("DeferredIncomeTaxLiabilitiesNet", ()),
    ("LiabilitiesOfDisposalGroupIncludingDiscontinuedOperationCurrent", ()),
)


def _days(s: str, e: str) -> int | None:
    try:
        return (datetime.date.fromisoformat(e[:10]) - datetime.date.fromisoformat(s[:10])).days
    except Exception:
        return None


def _pick_instant_meta(
    tax: dict, tag: str, as_of: str, target_end: str | None = None, unit: str = "USD"
) -> tuple[float, str, str, str, str] | None:
    """Return (val, end, filed, form, accn) for latest valid consolidated instant fact."""
    arr = tax.get(tag, {}).get("units", {}).get(unit, [])
    best: tuple[str, str, float, str, str] | None = None
    for u in arr:
        if u.get("start"):
            continue
        end = u.get("end")
        filed = str(u.get("filed") or "")
        form = str(u.get("form") or "")
        val = u.get("val")
        if not end or val is None or end > as_of or (filed and filed > as_of):
            continue
        if form not in VALID_FORMS_EXTENDED:
            continue
        if target_end and end != target_end:
            continue
        cand = (end, filed, float(val), form, str(u.get("accn") or ""))
        if best is None or cand[:2] >= best[:2]:
            best = cand
    if best is None:
        return None
    return best[2], best[0], best[1], best[3], best[4]


def _pick_duration_fy(
    tax: dict, tags: list[str], as_of: str, unit: str = "USD"
) -> tuple[float, str, str, str] | None:
    """Return (val, end, filed, accn) for latest full-year (345..385d) fact.

    Strictly prioritizes the most recent fiscal year `end` across ALL candidate
    tags before breaking ties by tag priority (prevents FY2023 on tag[0] from
    shadowing FY2025 on tag[1], e.g. PFE $50.914B vs $62.579B).
    """
    best: tuple[str, int, str, float, str] | None = None
    for tag_idx, tag in enumerate(tags):
        arr = tax.get(tag, {}).get("units", {}).get(unit, [])
        for u in arr:
            start, end = u.get("start"), u.get("end")
            filed = str(u.get("filed") or "")
            form = str(u.get("form") or "")
            val = u.get("val")
            if not start or not end or val is None or end > as_of or (filed and filed > as_of):
                continue
            if form not in VALID_FORMS_EXTENDED:
                continue
            dur = _days(start, end)
            if dur is None or not (345 <= dur <= 385):
                continue
            cand = (end, -tag_idx, filed, float(val), str(u.get("accn") or ""))
            if best is None or cand[:3] > best[:3]:
                best = cand
    if best is None:
        return None
    return best[3], best[0], best[2], best[4]


def _pick_latest_ytd(
    tax: dict, tags: list[str], as_of: str, unit: str = "USD"
) -> tuple[float, str, str, str] | None:
    """Return latest YTD/duration cash flow value (val, end, filed, accn).

    Scans ALL candidate tags and strictly picks the latest period `end` first,
    breaking ties by tag priority (prevents stale tag[0] from shadowing tag[1]).
    """
    best: tuple[str, int, str, float, str] | None = None
    for tag_idx, tag in enumerate(tags):
        arr = tax.get(tag, {}).get("units", {}).get(unit, [])
        for u in arr:
            start, end = u.get("start"), u.get("end")
            filed = str(u.get("filed") or "")
            form = str(u.get("form") or "")
            val = u.get("val")
            if not start or not end or val is None or end > as_of or (filed and filed > as_of):
                continue
            if form not in VALID_FORMS_EXTENDED:
                continue
            dur = _days(start, end)
            if dur is None or dur < 70 or dur > 385:
                continue
            cand = (end, -tag_idx, filed, float(val), str(u.get("accn") or ""))
            if best is None or cand[:3] > best[:3]:
                best = cand
    if best is None:
        return None
    return best[3], best[0], best[2], best[4]


def detect_currency_and_standard(companyfacts: dict) -> tuple[str, str]:
    facts = companyfacts.get("facts", {})
    gaap = facts.get("us-gaap", {})
    ifrs = facts.get("ifrs-full", {})
    gaap_has_core = any(
        tag in gaap
        for tag in (
            "Assets",
            "CashAndCashEquivalentsAtCarryingValue",
            "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
            "NetCashProvidedByUsedInOperatingActivities",
        )
    )
    ifrs_has_core = any(
        tag in ifrs
        for tag in ("Assets", "CashAndCashEquivalents", "CashFlowsFromUsedInOperatingActivities", "Revenue")
    )
    if gaap_has_core:
        return "us-gaap", "USD"
    if ifrs_has_core:
        for tag in ("CashAndCashEquivalents", "Assets", "Revenue"):
            units = ifrs.get(tag, {}).get("units", {})
            if "USD" in units:
                return "ifrs-full", "USD"
            for u in units:
                if len(u) == 3 and u.isalpha():
                    return "ifrs-full", u
        return "ifrs-full", "UNKNOWN"
    if gaap:
        return "us-gaap", "USD"
    if ifrs:
        for tag in ("CashAndCashEquivalents", "Assets", "Revenue"):
            units = ifrs.get(tag, {}).get("units", {})
            for u in units:
                if len(u) == 3 and u.isalpha():
                    return "ifrs-full", u
        return "ifrs-full", "UNKNOWN"
    return "unknown", "UNKNOWN"


def has_any_restricted_cash_history(gaap: dict, as_of: str) -> bool:
    """Return True if the issuer has EVER reported a positive RestrictedCash* tag <= as_of."""
    for tag in RESTRICTED_CASH_HISTORY_TAGS:
        arr = gaap.get(tag, {}).get("units", {}).get("USD", [])
        for u in arr:
            end = u.get("end")
            filed = str(u.get("filed") or "")
            val = u.get("val")
            if not end or end > as_of or (filed and filed > as_of):
                continue
            if isinstance(val, (int, float)) and val > 0:
                return True
    return False


def has_recent_unrestricted_tag(gaap: dict, as_of: str, cutoff: str = "2024-01-01") -> bool:
    for tag in ("CashAndCashEquivalentsAtCarryingValue", "Cash"):
        m = _pick_instant_meta(gaap, tag, as_of)
        if m is not None and m[1] >= cutoff:
            return True
    return False


def resolve_cash_extended(gaap: dict, as_of: str, base_resolver) -> dict:
    """Extended cash & restricted resolver preserving Round 4.1 invariants while recovering
    GILD/BIIB/EPRX/RMTX/ARWR-style filers."""
    # Prefer unrestricted carrying value first (handles RMTX S-1 & EPRX 40-F cleanly)
    unr = _pick_instant_meta(gaap, "CashAndCashEquivalentsAtCarryingValue", as_of)
    comb = _pick_instant_meta(gaap, "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", as_of)
    cash_only = _pick_instant_meta(gaap, "Cash", as_of)

    chosen_val: float | None = None
    chosen_date: str | None = None
    chosen_filed: str | None = None
    chosen_accn: str | None = None
    chosen_form: str | None = None

    cands = [c for c in (unr, comb, cash_only) if c is not None]
    if cands:
        max_end = max(c[1] for c in cands)
        # On the latest date, prefer unrestricted over combined
        if unr is not None and unr[1] == max_end:
            chosen_val, chosen_date, chosen_filed, chosen_form, chosen_accn = unr
        elif comb is not None and comb[1] == max_end:
            chosen_val, chosen_date, chosen_filed, chosen_form, chosen_accn = comb
        elif cash_only is not None and cash_only[1] == max_end:
            chosen_val, chosen_date, chosen_filed, chosen_form, chosen_accn = cash_only

    if chosen_val is None or chosen_date is None:
        return {
            "cash_usd": None, "cash_date": None, "cash_filed": None,
            "cash_basis": "unavailable", "cash_basis_tag": None,
            "cash_available_usd": None, "restricted_cash_usd": None,
            "restricted_cash_date": None, "restricted_cash_method": None,
            "restricted_cash_deducted": 0, "cash_basis_uncertain": 0,
            "cash_filing_accn": None, "cash_filing_form": None,
        }

    # Try strict Round 4.1 same-period resolver first (note: patch VALID_FORMS temporarily isn't needed if we replicate cleanly)
    base_info = base_resolver(gaap, chosen_val, chosen_date, as_of)
    # If strictly resolved, return it
    if base_info.get("cash_basis_uncertain") == 0 and base_info.get("cash_available_usd") is not None:
        return {
            "cash_usd": chosen_val,
            "cash_date": chosen_date,
            "cash_filed": chosen_filed,
            **base_info,
            "cash_filing_accn": base_info.get("cash_filing_accn") or chosen_accn,
            "cash_filing_form": base_info.get("cash_filing_form") or chosen_form,
        }

    # Handle S-1 / 40-F unrestricted carrying value (base_resolver only scans 10-Q/10-K/20-F/6-K)
    if unr is not None and unr[1] == chosen_date and abs(unr[0] - chosen_val) <= max(1e3, 0.01 * max(abs(chosen_val), 1.0)):
        rc_val = None
        rc_method = None
        if comb is not None and comb[1] == chosen_date and comb[0] >= unr[0]:
            rc_val = max(0.0, comb[0] - unr[0])
            rc_method = "implied:combined_minus_unrestricted"
        return {
            "cash_usd": chosen_val, "cash_date": chosen_date, "cash_filed": chosen_filed,
            "cash_basis": "unrestricted_reported",
            "cash_basis_tag": "CashAndCashEquivalentsAtCarryingValue",
            "cash_available_usd": chosen_val,
            "restricted_cash_usd": rc_val,
            "restricted_cash_date": chosen_date if rc_val is not None else None,
            "restricted_cash_method": rc_method,
            "restricted_cash_deducted": 0,
            "cash_basis_uncertain": 0,
            "cash_filing_accn": chosen_accn, "cash_filing_form": chosen_form,
        }

    # Handle ARWR-style combined cash + RestrictedCashAndCashEquivalentsAtCarryingValue
    if comb is not None and comb[1] == chosen_date and abs(comb[0] - chosen_val) <= max(1e3, 0.01 * max(abs(chosen_val), 1.0)):
        rc_c = _pick_instant_meta(gaap, "RestrictedCashAndCashEquivalentsAtCarryingValue", as_of, chosen_date)
        rc_tot = _pick_instant_meta(gaap, "RestrictedCash", as_of, chosen_date)
        rc_cur = _pick_instant_meta(gaap, "RestrictedCashCurrent", as_of, chosen_date)
        rc_nc = _pick_instant_meta(gaap, "RestrictedCashNoncurrent", as_of, chosen_date)
        if rc_tot is not None and rc_tot[0] <= comb[0]:
            return {
                "cash_usd": chosen_val, "cash_date": chosen_date, "cash_filed": chosen_filed,
                "cash_basis": "includes_restricted",
                "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
                "cash_available_usd": max(0.0, comb[0] - rc_tot[0]),
                "restricted_cash_usd": rc_tot[0],
                "restricted_cash_date": chosen_date,
                "restricted_cash_method": "RestrictedCash",
                "restricted_cash_deducted": 1,
                "cash_basis_uncertain": 0,
                "cash_filing_accn": chosen_accn, "cash_filing_form": chosen_form,
            }
        if rc_cur is not None or rc_nc is not None:
            rc_sum = (rc_cur[0] if rc_cur else 0.0) + (rc_nc[0] if rc_nc else 0.0)
            if rc_sum <= comb[0]:
                return {
                    "cash_usd": chosen_val, "cash_date": chosen_date, "cash_filed": chosen_filed,
                    "cash_basis": "includes_restricted",
                    "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
                    "cash_available_usd": max(0.0, comb[0] - rc_sum),
                    "restricted_cash_usd": rc_sum,
                    "restricted_cash_date": chosen_date,
                    "restricted_cash_method": "RestrictedCashCurrent+RestrictedCashNoncurrent",
                    "restricted_cash_deducted": 1,
                    "cash_basis_uncertain": 0,
                    "cash_filing_accn": chosen_accn, "cash_filing_form": chosen_form,
                }
        if rc_c is not None and rc_c[0] < comb[0] * 0.995:
            return {
                "cash_usd": chosen_val, "cash_date": chosen_date, "cash_filed": chosen_filed,
                "cash_basis": "includes_restricted",
                "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
                "cash_available_usd": max(0.0, comb[0] - rc_c[0]),
                "restricted_cash_usd": rc_c[0],
                "restricted_cash_date": chosen_date,
                "restricted_cash_method": "RestrictedCashAndCashEquivalentsAtCarryingValue",
                "restricted_cash_deducted": 1,
                "cash_basis_uncertain": 0,
                "cash_filing_accn": chosen_accn, "cash_filing_form": chosen_form,
            }
        # GILD/BIIB pattern: ONLY combined tag reported AND zero RestrictedCash* > 0 in ENTIRE filing history
        if not has_any_restricted_cash_history(gaap, as_of) and not has_recent_unrestricted_tag(gaap, as_of, "2024-01-01"):
            return {
                "cash_usd": chosen_val, "cash_date": chosen_date, "cash_filed": chosen_filed,
                "cash_basis": "unrestricted_reported",
                "cash_basis_tag": "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
                "cash_available_usd": chosen_val,
                "restricted_cash_usd": 0.0,
                "restricted_cash_date": chosen_date,
                "restricted_cash_method": "no_restricted_cash_tag_in_filing_history",
                "restricted_cash_deducted": 0,
                "cash_basis_uncertain": 0,
                "cash_filing_accn": chosen_accn, "cash_filing_form": chosen_form,
            }

    return {
        "cash_usd": chosen_val,
        "cash_date": chosen_date,
        "cash_filed": chosen_filed,
        **base_info,
        "cash_filing_accn": base_info.get("cash_filing_accn") or chosen_accn,
        "cash_filing_form": base_info.get("cash_filing_form") or chosen_form,
    }


def prove_verified_zero_debt(gaap: dict, period: str, as_of: str) -> dict | None:
    """Accounting-proven zero financial debt check. NEVER coerces missing tags to $0."""
    # Check 1: Explicit zero aggregate tag
    for tag in ("DebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligations"):
        m = _pick_instant_meta(gaap, tag, as_of, period)
        if m is not None and m[0] == 0.0:
            # Verify no positive sibling debt tag exists
            if not any((_pick_instant_meta(gaap, t, as_of, period) or (0.0,))[0] > 0 for t in POSITIVE_DEBT_CHECK_TAGS):
                return {
                    "total_debt_usd": 0.0, "debt_lt_usd": 0.0, "debt_st_usd": 0.0,
                    "debt_completeness": "complete",
                    "debt_method": f"verified_zero:{tag}",
                    "debt_filing_accn": m[4] or None, "debt_filing_form": m[3] or None,
                }

    # Check 2: Zero positive financial debt tags + Balance-Sheet Identity Reconciliation
    for tag in POSITIVE_DEBT_CHECK_TAGS:
        m = _pick_instant_meta(gaap, tag, as_of, period)
        if m is not None and m[0] > 0:
            return None

    assets_m = _pick_instant_meta(gaap, "Assets", as_of, period)
    eq_m = _pick_instant_meta(gaap, "StockholdersEquity", as_of, period)
    liab_m = _pick_instant_meta(gaap, "Liabilities", as_of, period)
    l_and_e_m = _pick_instant_meta(gaap, "LiabilitiesAndStockholdersEquity", as_of, period)
    if assets_m is None or eq_m is None:
        return None
    assets, eq = assets_m[0], eq_m[0]
    if liab_m is not None:
        liab = liab_m[0]
    elif l_and_e_m is not None and abs(l_and_e_m[0] - assets) <= max(1e6, 0.02 * max(abs(assets), 1.0)):
        liab = l_and_e_m[0] - eq
    else:
        return None

    # Identity: Assets == Liabilities + Equity within max($1M, 2%)
    if abs(assets - (liab + eq)) > max(1e6, 0.02 * max(abs(assets), 1.0)):
        return None

    # Check InterestExpenseDebt if disclosed at exact FY/period end (reject if positive!)
    int_m = _pick_duration_fy(gaap, ["InterestExpenseDebt"], as_of)
    if int_m is not None and int_m[1] == period and int_m[0] > 1e5:
        return None

    if liab <= 0:
        return {
            "total_debt_usd": 0.0, "debt_lt_usd": 0.0, "debt_st_usd": 0.0,
            "debt_completeness": "complete",
            "debt_method": "verified_zero:balance_sheet_zero_liabilities",
            "debt_filing_accn": assets_m[4] or None, "debt_filing_form": assets_m[3] or None,
        }

    # Sum explicitly reported non-overlapping operating liabilities
    op_liab = 0.0
    for agg_tag, sub_tags in NON_DEBT_LIABILITY_GROUPS:
        am = _pick_instant_meta(gaap, agg_tag, as_of, period)
        if am is not None and am[0] >= 0:
            op_liab += am[0]
        else:
            for st in sub_tags:
                sm = _pick_instant_meta(gaap, st, as_of, period)
                if sm is not None and sm[0] >= 0:
                    op_liab += sm[0]

    # Round 3 tightening (R3-01): require >= 98% of total liabilities explicitly accounted for
    # as non-debt operating items (<= 2% residual, matching primary FilingSummary audit rule).
    # Ordinary accounting identity alone can NEVER prove zero financial debt.
    if op_liab >= 0.98 * liab and (liab - op_liab) <= max(500_000.0, 0.02 * liab):
        return {
            "total_debt_usd": 0.0, "debt_lt_usd": 0.0, "debt_st_usd": 0.0,
            "debt_completeness": "complete",
            "debt_method": "verified_zero:balance_sheet_reconciled_strict_2pct",
            "debt_filing_accn": assets_m[4] or None, "debt_filing_form": assets_m[3] or None,
        }
    return None


def extract_ifrs_borrowings(ifrs: dict, period: str, as_of: str) -> dict:
    lt_m = _pick_instant_meta(ifrs, "NoncurrentBorrowings", as_of, period)
    st_m = _pick_instant_meta(ifrs, "CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings", as_of, period)
    tot_m = _pick_instant_meta(ifrs, "Borrowings", as_of, period)
    age = _days(period, as_of)
    stale = 1 if (age is None or age < 0 or age > 180) else 0
    if tot_m is not None:
        return {
            "total_debt_usd": tot_m[0], "debt_date": period,
            "debt_lt_usd": lt_m[0] if lt_m else None,
            "debt_st_usd": st_m[0] if st_m else None,
            "debt_completeness": "complete", "debt_method": "ifrs:Borrowings",
            "debt_is_stale": stale, "debt_filing_accn": tot_m[4] or None, "debt_filing_form": tot_m[3] or None,
        }
    if lt_m is not None and st_m is not None:
        return {
            "total_debt_usd": lt_m[0] + st_m[0], "debt_date": period,
            "debt_lt_usd": lt_m[0], "debt_st_usd": st_m[0],
            "debt_completeness": "complete", "debt_method": "ifrs:NoncurrentBorrowings+CurrentBorrowings",
            "debt_is_stale": stale, "debt_filing_accn": lt_m[4] or None, "debt_filing_form": lt_m[3] or None,
        }
    if lt_m is not None:
        return {
            "total_debt_usd": None, "debt_date": period, "debt_lt_usd": lt_m[0], "debt_st_usd": None,
            "debt_completeness": "partial_lt_only", "debt_method": "partial:ifrs:NoncurrentBorrowings",
            "debt_is_stale": stale, "debt_filing_accn": lt_m[4] or None, "debt_filing_form": lt_m[3] or None,
        }
    if st_m is not None:
        return {
            "total_debt_usd": None, "debt_date": period, "debt_lt_usd": None, "debt_st_usd": st_m[0],
            "debt_completeness": "partial_st_only", "debt_method": "partial:ifrs:CurrentBorrowings",
            "debt_is_stale": stale, "debt_filing_accn": st_m[4] or None, "debt_filing_form": st_m[3] or None,
        }
    return {
        "total_debt_usd": None, "debt_date": period, "debt_lt_usd": None, "debt_st_usd": None,
        "debt_completeness": "unavailable", "debt_method": None, "debt_is_stale": stale,
        "debt_filing_accn": None, "debt_filing_form": None,
    }


def extract_share_capital_and_instruments(companyfacts: dict, as_of: str) -> dict:
    facts = companyfacts.get("facts", {})
    gaap = facts.get("us-gaap", {})
    ifrs = facts.get("ifrs-full", {})
    dei = facts.get("dei", {})

    actual_cands = [
        _pick_instant_meta(dei, "EntityCommonStockSharesOutstanding", as_of, unit="shares"),
        _pick_instant_meta(gaap, "CommonStockSharesOutstanding", as_of, unit="shares"),
        _pick_instant_meta(ifrs, "NumberOfSharesIssued", as_of, unit="shares"),
    ]
    actual_cands = [c for c in actual_cands if c is not None and c[0] > 0]
    actual_best = max(actual_cands, key=lambda x: (x[1], x[2])) if actual_cands else None

    # Latest diluted weighted average shares (duration 75..385d)
    diluted_best: tuple[str, str, float, str] | None = None
    for tax, tag in (
        (gaap, "WeightedAverageNumberOfDilutedSharesOutstanding"),
        (ifrs, "AdjustedWeightedAverageShares"),
    ):
        for u in tax.get(tag, {}).get("units", {}).get("shares", []):
            start, end = u.get("start"), u.get("end")
            filed = str(u.get("filed") or "")
            form = str(u.get("form") or "")
            val = u.get("val")
            if not start or not end or val is None or val <= 0 or end > as_of or (filed and filed > as_of):
                continue
            if form not in VALID_FORMS_EXTENDED:
                continue
            dur = _days(start, end)
            if dur is None or dur < 70 or dur > 385:
                continue
            cand = (end, filed, float(val), str(u.get("accn") or ""))
            if diluted_best is None or cand[:2] > diluted_best[:2]:
                diluted_best = cand

    basic_w_best: tuple[str, str, float] | None = None
    for tax, tag in (
        (gaap, "WeightedAverageNumberOfSharesOutstandingBasic"),
        (ifrs, "WeightedAverageShares"),
    ):
        for u in tax.get(tag, {}).get("units", {}).get("shares", []):
            start, end = u.get("start"), u.get("end")
            filed = str(u.get("filed") or "")
            form = str(u.get("form") or "")
            val = u.get("val")
            if not start or not end or val is None or val <= 0 or end > as_of or (filed and filed > as_of):
                continue
            if form not in VALID_FORMS_EXTENDED:
                continue
            dur = _days(start, end)
            if dur is None or dur < 70 or dur > 385:
                continue
            cand = (end, filed, float(val))
            if basic_w_best is None or cand[:2] > basic_w_best[:2]:
                basic_w_best = cand

    # Dilutive instruments snapshot
    instruments = []
    opt_n = _pick_instant_meta(gaap, "ShareBasedCompensationArrangementByShareBasedPaymentAwardOptionsOutstandingNumber", as_of, unit="shares")
    opt_px = _pick_instant_meta(gaap, "ShareBasedCompensationArrangementByShareBasedPaymentAwardOptionsOutstandingWeightedAverageExercisePrice", as_of, unit="USD/shares")
    if opt_n is not None and opt_n[0] > 0:
        instruments.append({
            "type": "stock_options",
            "units": opt_n[0],
            "exercise_price": opt_px[0] if opt_px and opt_px[1] == opt_n[1] else None,
            "effective_date": opt_n[1],
            "accn": opt_n[4],
        })
    rsu_n = _pick_instant_meta(gaap, "ShareBasedCompensationArrangementByShareBasedPaymentAwardEquityInstrumentsOtherThanOptionsNonvestedNumber", as_of, unit="shares")
    if rsu_n is not None and rsu_n[0] > 0:
        instruments.append({
            "type": "rsu_unvested",
            "units": rsu_n[0],
            "exercise_price": 0.0,
            "effective_date": rsu_n[1],
            "accn": rsu_n[4],
        })
    w_n = _pick_instant_meta(gaap, "ClassOfWarrantOrRightNumberOfSecuritiesCalledByWarrantsOrRights", as_of, unit="shares")
    w_px = _pick_instant_meta(gaap, "ClassOfWarrantOrRightExercisePriceOfWarrantsOrRights1", as_of, unit="USD/shares")
    if w_n is not None and w_n[0] > 0:
        instruments.append({
            "type": "warrants",
            "units": w_n[0],
            "exercise_price": w_px[0] if w_px and w_px[1] == w_n[1] else None,
            "effective_date": w_n[1],
            "accn": w_n[4],
        })
    conv_d = _pick_instant_meta(gaap, "ConvertibleDebtNoncurrent", as_of, unit="USD") or _pick_instant_meta(gaap, "ConvertibleLongTermNotesPayable", as_of, unit="USD")
    if conv_d is not None and conv_d[0] > 0:
        instruments.append({
            "type": "convertible_debt",
            "principal_usd": conv_d[0],
            "effective_date": conv_d[1],
            "accn": conv_d[4],
        })

    return {
        "actual_shares_outstanding": actual_best[0] if actual_best else None,
        "actual_shares_date": actual_best[1] if actual_best else None,
        "basic_weighted_shares": basic_w_best[2] if basic_w_best else None,
        "diluted_weighted_shares": diluted_best[2] if diluted_best else None,
        "diluted_shares_date": diluted_best[0] if diluted_best else None,
        "sec_instruments_json": json.dumps(instruments) if instruments else None,
    }


def extract_balance_and_income_extended(companyfacts: dict, as_of: str, std: str, currency: str, target_period: str | None) -> dict:
    tax = companyfacts.get("facts", {}).get(std, {})
    if not tax:
        return {"reporting_standard": std, "reporting_currency": currency, "scale_anomaly_flag": 0}

    def inst(tags: list[str]):
        if currency != "USD":
            return None
        for t in tags:
            m = _pick_instant_meta(tax, t, as_of, target_period, unit="USD")
            if m is not None:
                return m[0]
        return None

    def inst_meta(tags: list[str]):
        if currency != "USD":
            return None
        for t in tags:
            m = _pick_instant_meta(tax, t, as_of, target_period, unit="USD")
            if m is not None:
                return m
        return None

    assets = inst(["Assets"])
    liab = inst(["Liabilities"])
    eq = inst(["StockholdersEquity", "Equity", "EquityAttributableToOwnersOfParent"])
    sti_m = inst_meta(CONCEPT_REGISTRY["short_term_investments"].get(std, []))
    sti = sti_m[0] if sti_m else None

    rev_t = _pick_duration_fy(tax, CONCEPT_REGISTRY["revenue"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    rd_t = _pick_duration_fy(tax, CONCEPT_REGISTRY["rd_expense"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    sga_t = _pick_duration_fy(tax, CONCEPT_REGISTRY["sga_expense"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    opinc_t = _pick_duration_fy(tax, CONCEPT_REGISTRY["operating_income"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    ni_t = _pick_duration_fy(tax, CONCEPT_REGISTRY["net_income"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    cfo_t = _pick_latest_ytd(tax, CONCEPT_REGISTRY["operating_cash_flow"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    cfi_t = _pick_latest_ytd(tax, CONCEPT_REGISTRY["investing_cash_flow"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    cff_t = _pick_latest_ytd(tax, CONCEPT_REGISTRY["financing_cash_flow"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    capex_t = _pick_latest_ytd(tax, CONCEPT_REGISTRY["capex"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    sbc_t = _pick_latest_ytd(tax, CONCEPT_REGISTRY["sbc"].get(std, []), as_of, unit="USD") if currency == "USD" else None
    fx_t = _pick_latest_ytd(
        tax,
        [
            "EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
            "EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperations",
            "EffectOfExchangeRateChangesOnCashAndCashEquivalents",
        ],
        as_of,
        unit="USD",
    ) if currency == "USD" else None

    revenue_val = rev_t[0] if rev_t else None
    ni_val = ni_t[0] if ni_t else None
    scale_anomaly = 0
    if (
        revenue_val is not None
        and revenue_val >= 5e8
        and assets is not None
        and assets > 0
        and (revenue_val / assets) >= 50
        and abs(ni_val or 0.0) < revenue_val * 0.02
    ):
        # Filer XBRL unit/scale typo (e.g., NSRX FY2025 20-F $1.235B revenue vs $5.004M assets & -$5.856M loss)
        scale_anomaly = 1
        revenue_val = None

    return {
        "reporting_standard": std,
        "reporting_currency": currency,
        "assets_usd": assets,
        "liabilities_usd": liab,
        "equity_usd": eq,
        "sti_usd_v2": sti,
        "sti_date_v2": sti_m[1] if sti_m else None,
        "revenue_usd_v2": revenue_val,
        "rd_usd_v2": rd_t[0] if rd_t else None,
        "sga_usd": sga_t[0] if sga_t else None,
        "operating_income_usd_v2": opinc_t[0] if opinc_t else None,
        "net_income_usd_v2": ni_val,
        "cfo_ytd_usd": cfo_t[0] if cfo_t else None,
        "cfi_ytd_usd": cfi_t[0] if cfi_t else None,
        "cff_ytd_usd": cff_t[0] if cff_t else None,
        "fx_cash_usd": fx_t[0] if fx_t else None,
        "capex_usd": capex_t[0] if capex_t else None,
        "sbc_usd": sbc_t[0] if sbc_t else None,
        "scale_anomaly_flag": scale_anomaly,
        "raw_anomalous_revenue_usd": rev_t[0] if scale_anomaly and rev_t else None,
    }

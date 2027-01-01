"""Round 6 Institutional Valuation Engine (Python reference twin to lib/institutional-valuation.ts).

Implements identical math, provenance labels, guards, and classifications across:
  - R6-04: Company Valuation Classification
  - R6-05: Corporate DCF (FCFF @ WACC & FCFE @ Re) + OCF->FCFF Reconciliation
  - R6-06: Terminal Value Engine (4 modes + ROIC reinvestment + WACC>g guard)
  - R6-07: WACC & Cost of Capital (Hamada beta, provenance, double-risk guard)
  - R6-08: Commercial Product & Patent-Adjusted DCF
  - R6-09: Valuation Overlap Audit (Path A vs Path B SOTP)
  - R6-10: Negative Equity & Distress Classification (untruncated residual + floor)
"""
from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Any


MODEL_CLASS_DEFAULTS = {
    "DIVERSIFIED_LARGE_PHARMA": ("PATH_A_INTEGRATED_CORPORATE_DCF", "GORDON_GROWTH"),
    "SPECIALTY_GENERICS": ("PATH_A_INTEGRATED_CORPORATE_DCF", "GORDON_GROWTH"),
    "COMMERCIAL_BIOTECH": ("PATH_A_INTEGRATED_CORPORATE_DCF", "GORDON_GROWTH"),
    "ROYALTY_LICENSING": ("PATH_B_SOTP", "NO_TERMINAL_VALUE"),
    "MULTI_ASSET_CLINICAL": ("PATH_B_SOTP", "NO_TERMINAL_VALUE"),
    "PRE_REVENUE_SINGLE_ASSET": ("PATH_B_SOTP", "NO_TERMINAL_VALUE"),
}


def classify_company(
    ticker: str,
    name: str,
    annual_revenue_usd: float,
    product_count: int,
    active_trial_count: int,
    user_override: str | None = None,
) -> dict[str, Any]:
    rev = max(0.0, annual_revenue_usd or 0.0)
    nm = (name or "").lower()
    is_gen = ticker.upper() == "TEVA" or any(k in nm for k in ("generic", "teva", "viatris", "amneal", "amphastar"))
    is_roy = any(k in nm for k in ("royalty", "ligand", "innoviva", "xoma"))
    if is_roy:
        auto = "ROYALTY_LICENSING"
    elif rev >= 10e9 and product_count >= 10 and not is_gen:
        auto = "DIVERSIFIED_LARGE_PHARMA"
    elif is_gen and rev >= 1e9:
        auto = "SPECIALTY_GENERICS"
    elif rev >= 50e6:
        auto = "COMMERCIAL_BIOTECH"
    elif active_trial_count >= 2:
        auto = "MULTI_ASSET_CLINICAL"
    else:
        auto = "PRE_REVENUE_SINGLE_ASSET"
    active = user_override if user_override in MODEL_CLASS_DEFAULTS else auto
    path, tv_mode = MODEL_CLASS_DEFAULTS[active]
    return {
        "autoClass": auto,
        "activeClass": active,
        "overriddenByUser": active != auto,
        "recommendedPath": path,
        "recommendedTerminalMode": tv_mode,
    }


def compute_wacc(
    rf: float | None,
    erp: float | None,
    beta_l: float | None,
    rd_pre_tax: float | None,
    tax_rate: float | None,
    equity_weight_val: float | None,
    debt_weight_val: float | None,
    explicit_adj: float = 0.0,
    target_debt_to_cap: float | None = None,
    includes_pos_adj: bool = False,
    clinical_risk_premium: float = 0.0,
) -> dict[str, Any]:
    missing = []
    warnings = []
    for k, v in [("riskFreeRate", rf), ("equityRiskPremium", erp), ("leveredBeta", beta_l), ("marginalTaxRate", tax_rate)]:
        if v is None or not math.isfinite(v):
            missing.append(k)
    if includes_pos_adj and clinical_risk_premium > 0:
        warnings.append("DOUBLE_RISK_PENALTY_WARNING: Clinical risk premium stacked on top of PoS-adjusted cash flows.")

    ke = (rf + beta_l * erp + explicit_adj) if (rf is not None and erp is not None and beta_l is not None) else None
    kd_after = (rd_pre_tax * (1.0 - max(0.0, min(0.6, tax_rate)))) if (rd_pre_tax is not None and tax_rate is not None) else None

    ew = dw = d_to_e = None
    if target_debt_to_cap is not None:
        dw = max(0.0, min(0.95, target_debt_to_cap))
        ew = 1.0 - dw
        d_to_e = dw / ew if ew > 0 else None
    elif equity_weight_val is not None and debt_weight_val is not None and equity_weight_val >= 0 and debt_weight_val >= 0 and (equity_weight_val + debt_weight_val) > 0:
        ew = equity_weight_val / (equity_weight_val + debt_weight_val)
        dw = debt_weight_val / (equity_weight_val + debt_weight_val)
        d_to_e = (debt_weight_val / equity_weight_val) if equity_weight_val > 0 else None
    else:
        if equity_weight_val is None:
            missing.append("equityValueForWeights")
        if debt_weight_val is None:
            missing.append("debtValueForWeights")

    beta_u = None
    if beta_l is not None and tax_rate is not None and d_to_e is not None:
        beta_u = beta_l / (1.0 + (1.0 - max(0.0, min(0.6, tax_rate))) * d_to_e)

    wacc = None
    if ke is not None and ew is not None and dw is not None:
        if dw == 0.0:
            wacc = ke
        elif kd_after is not None:
            wacc = ew * ke + dw * kd_after
        else:
            missing.append("costOfDebtPreTax")

    return {
        "status": "COMPUTED" if (wacc is not None and not missing) else "PARTIAL_MISSING_INPUTS",
        "costOfEquity": ke,
        "afterTaxCostOfDebt": kd_after,
        "wacc": wacc,
        "unleveredBeta": beta_u,
        "equityWeight": ew,
        "debtWeight": dw,
        "debtToEquity": d_to_e,
        "missingInputs": missing,
        "warnings": warnings,
    }


def compute_terminal_value(
    mode: str,
    terminal_fcff: float,
    discount_rate: float,
    forecast_years: int,
    long_term_growth: float | None = None,
    terminal_roic: float | None = None,
    terminal_ebitda: float | None = None,
    terminal_ebit: float | None = None,
    exit_multiple: float | None = None,
    exit_metric: str = "EBITDA",
    exit_source: str | None = None,
    runoff_erosion: float = 0.25,
    runoff_max_years: int = 25,
) -> dict[str, Any]:
    warnings = []
    df_n = (1.0 + discount_rate) ** max(0, forecast_years)

    if mode == "NO_TERMINAL_VALUE":
        return {
            "mode": mode, "status": "NOT_APPLICABLE",
            "tvUndiscountedUsd": 0.0, "tvDiscountedUsd": 0.0,
            "reinvestmentRatePct": None, "impliedGrowthRate": None,
            "runoffYears": 0, "warnings": ["Terminal value explicitly omitted."], "errorMessage": None,
        }

    if mode == "GORDON_GROWTH":
        if long_term_growth is None or not math.isfinite(long_term_growth):
            return {
                "mode": mode, "status": "MISSING_INPUTS",
                "tvUndiscountedUsd": None, "tvDiscountedUsd": None,
                "reinvestmentRatePct": None, "impliedGrowthRate": None,
                "runoffYears": 0, "warnings": warnings, "errorMessage": "longTermGrowthRate required.",
            }
        if discount_rate <= long_term_growth:
            return {
                "mode": mode, "status": "INVALID_WACC_LE_G",
                "tvUndiscountedUsd": None, "tvDiscountedUsd": None,
                "reinvestmentRatePct": None, "impliedGrowthRate": None,
                "runoffYears": 0, "warnings": ["WACC must be strictly > g."],
                "errorMessage": f"discount_rate ({discount_rate:.4f}) <= g ({long_term_growth:.4f})",
            }
        if long_term_growth > 0.04:
            warnings.append(f"HIGH_TERMINAL_GROWTH: {long_term_growth*100:.2f}% > 4%.")
        reinv_pct = (long_term_growth / terminal_roic) * 100.0 if (terminal_roic and terminal_roic > 0) else None
        if reinv_pct and reinv_pct > 90:
            warnings.append(f"HIGH_REINVESTMENT: {reinv_pct:.1f}%.")
        tv_u = (terminal_fcff * (1.0 + long_term_growth)) / (discount_rate - long_term_growth)
        return {
            "mode": mode, "status": "VALID",
            "tvUndiscountedUsd": tv_u, "tvDiscountedUsd": tv_u / df_n,
            "reinvestmentRatePct": reinv_pct, "impliedGrowthRate": long_term_growth,
            "runoffYears": 0, "warnings": warnings, "errorMessage": None,
        }

    if mode == "EXIT_MULTIPLE":
        mv = terminal_ebit if exit_metric == "EBIT" else terminal_ebitda
        if exit_multiple is None or mv is None or not math.isfinite(exit_multiple) or not math.isfinite(mv):
            return {
                "mode": mode, "status": "MISSING_INPUTS",
                "tvUndiscountedUsd": None, "tvDiscountedUsd": None,
                "reinvestmentRatePct": None, "impliedGrowthRate": None,
                "runoffYears": 0, "warnings": warnings, "errorMessage": "Exit multiple and EBITDA/EBIT required.",
            }
        if not exit_source:
            warnings.append("UNSOURCED_EXIT_MULTIPLE")
        tv_u = mv * exit_multiple
        denom = tv_u + terminal_fcff
        imp_g = (tv_u * discount_rate - terminal_fcff) / denom if denom > 0 else None
        return {
            "mode": mode, "status": "VALID",
            "tvUndiscountedUsd": tv_u, "tvDiscountedUsd": tv_u / df_n,
            "reinvestmentRatePct": None, "impliedGrowthRate": imp_g,
            "runoffYears": 0, "warnings": warnings, "errorMessage": None,
        }

    er = max(0.01, min(0.95, runoff_erosion))
    cum_u = 0.0
    cum_d = 0.0
    yrs = 0
    cf = terminal_fcff
    for k in range(1, max(1, min(40, runoff_max_years)) + 1):
        cf *= (1.0 - er)
        pv_k = cf / ((1.0 + discount_rate) ** k)
        cum_u += cf
        cum_d += pv_k
        yrs = k
        if cum_d > 0 and abs(pv_k) / abs(cum_d) < 0.005:
            break
        if abs(cf) < 1.0:
            break
    return {
        "mode": mode, "status": "VALID",
        "tvUndiscountedUsd": cum_u, "tvDiscountedUsd": cum_d / df_n,
        "reinvestmentRatePct": 0.0, "impliedGrowthRate": -er,
        "runoffYears": yrs, "warnings": ["Explicit product run-off omits perpetual pipeline replacement."], "errorMessage": None,
    }


def run_corporate_dcf(
    *,
    ticker: str,
    cash_flow_mode: str = "FCFF",
    discount_rate_basis: str = "WACC",
    discount_rate: float,
    base_revenue_usd: float,
    revenue_growth_rates: list[float],
    cogs_pct: float,
    rd_pct: float,
    sga_pct: float,
    other_opex_pct: float = 0.0,
    da_pct: float,
    capex_pct: float,
    nwc_pct_of_delta_rev: float,
    other_ocf_adj_per_year: float = 0.0,
    tax_rate: float = 0.21,
    initial_nol_usd: float = 0.0,
    interest_after_tax_per_year: float = 0.0,
    net_borrowing_per_year: float = 0.0,
    terminal_mode: str = "GORDON_GROWTH",
    long_term_growth: float | None = 0.02,
    terminal_roic: float | None = 0.14,
    exit_multiple: float | None = None,
    exit_metric: str = "EBITDA",
    exit_source: str | None = None,
    runoff_erosion: float = 0.25,
    eligible_cash_usd: float | None,
    non_op_investments_usd: float = 0.0,
    other_non_op_assets_usd: float = 0.0,
    financial_debt_usd: float | None,
    debt_status: str = "VERIFIED_POSITIVE",
    preferred_claims_usd: float = 0.0,
    minority_interest_usd: float = 0.0,
    other_senior_claims_usd: float = 0.0,
    basic_shares: float,
    diluted_shares: float,
    valuation_path: str = "PATH_A_INTEGRATED_CORPORATE_DCF",
    incremental_pipeline_rnpv_usd: float = 0.0,
    unverified_pipeline_count: int = 0,
    omitted_operating_assets_note: str | None = None,
    planned_equity_raise_usd: float = 0.0,
) -> dict[str, Any]:
    if cash_flow_mode == "FCFF" and discount_rate_basis != "WACC":
        raise ValueError("DISCOUNT_BASIS_MISMATCH: FCFF requires WACC.")
    if cash_flow_mode == "FCFE" and discount_rate_basis != "COST_OF_EQUITY":
        raise ValueError("DISCOUNT_BASIS_MISMATCH: FCFE requires COST_OF_EQUITY.")
    if not math.isfinite(discount_rate) or discount_rate <= -0.99:
        raise ValueError(f"INVALID_DISCOUNT_RATE: {discount_rate}")

    tax = max(0.0, min(0.6, tax_rate))
    nol = max(0.0, initial_nol_usd)
    prev_rev = max(0.0, base_revenue_usd)
    years = []
    explicit_pv = 0.0
    warnings = []

    for i, g in enumerate(revenue_growth_rates, start=1):
        rev = max(0.0, prev_rev * (1.0 + g))
        cogs = rev * cogs_pct
        gp = rev - cogs
        rd = rev * rd_pct
        sga = rev * sga_pct
        oth = rev * other_opex_pct
        ebit = gp - rd - sga - oth
        da = rev * da_pct
        ebitda = ebit + da
        if ebit > 0:
            nol_used = min(ebit, nol * 0.8)
            nol -= nol_used
            taxes = (ebit - nol_used) * tax
        else:
            nol_used = 0.0
            nol += abs(ebit)
            taxes = 0.0
        nopat = ebit - taxes
        capex = rev * capex_pct
        dnwc = (rev - prev_rev) * nwc_pct_of_delta_rev
        cf = nopat + da - capex - dnwc + other_ocf_adj_per_year
        if cash_flow_mode == "FCFE":
            cf = cf - interest_after_tax_per_year + net_borrowing_per_year
        df = 1.0 / ((1.0 + discount_rate) ** i)
        pv = cf * df
        explicit_pv += pv
        years.append({
            "year": i, "revenueUsd": rev, "cogsUsd": cogs, "grossProfitUsd": gp,
            "rdUsd": rd, "sgaUsd": sga, "otherOpExUsd": oth, "ebitUsd": ebit, "ebitdaUsd": ebitda,
            "nolUsedUsd": nol_used, "operatingTaxesUsd": taxes, "nopatUsd": nopat,
            "daUsd": da, "capexUsd": capex, "deltaNwcUsd": dnwc,
            "otherOcfAdjUsd": other_ocf_adj_per_year, "cashFlowUsd": cf,
            "discountFactor": df, "presentValueUsd": pv,
        })
        prev_rev = rev

    last = years[-1] if years else None
    term = compute_terminal_value(
        mode=terminal_mode,
        terminal_fcff=last["cashFlowUsd"] if last else 0.0,
        discount_rate=discount_rate,
        forecast_years=len(years),
        long_term_growth=long_term_growth,
        terminal_roic=terminal_roic,
        terminal_ebitda=last["ebitdaUsd"] if last else None,
        terminal_ebit=last["ebitUsd"] if last else None,
        exit_multiple=exit_multiple,
        exit_metric=exit_metric,
        exit_source=exit_source,
        runoff_erosion=runoff_erosion,
    )
    warnings.extend(term["warnings"])

    pipe_used = incremental_pipeline_rnpv_usd
    if valuation_path == "PATH_A_INTEGRATED_CORPORATE_DCF" and pipe_used > 0:
        warnings.append("OVERLAP_BLOCKED: Path A excludes standalone pipeline rNPV.")
        pipe_used = 0.0

    ev = (explicit_pv + term["tvDiscountedUsd"] + pipe_used) if (cash_flow_mode == "FCFF" and term["tvDiscountedUsd"] is not None) else None
    tv_share_pct = (term["tvDiscountedUsd"] / ev * 100.0) if (ev not in (None, 0.0) and term["tvDiscountedUsd"] is not None) else None
    if tv_share_pct is not None and tv_share_pct > 80.0:
        warnings.append(f"TERMINAL_VALUE_DOMINANT: {tv_share_pct:.1f}%")

    debt_valid = debt_status in ("VERIFIED_POSITIVE", "VERIFIED_ZERO")
    debt_used = (financial_debt_usd or 0.0) if debt_valid else None
    if cash_flow_mode == "FCFE":
        raw_eq = (explicit_pv + term["tvDiscountedUsd"]) if term["tvDiscountedUsd"] is not None else None
    elif ev is not None and eligible_cash_usd is not None and debt_used is not None:
        raw_eq = ev + eligible_cash_usd + non_op_investments_usd + other_non_op_assets_usd - debt_used - preferred_claims_usd - minority_interest_usd - other_senior_claims_usd
    else:
        raw_eq = None

    floor_eq = max(0.0, raw_eq) if raw_eq is not None else None
    ps_basic = (raw_eq / basic_shares) if (raw_eq is not None and basic_shares > 0) else None
    ps_dil_raw = (raw_eq / diluted_shares) if (raw_eq is not None and diluted_shares > 0) else None
    ps_dil_floor = (floor_eq / diluted_shares) if (floor_eq is not None and diluted_shares > 0) else None

    omitted = []
    if unverified_pipeline_count > 0 and valuation_path == "PATH_B_SOTP":
        omitted.append(f"{unverified_pipeline_count} trial(s) excluded (unverified economic rights)")
    if omitted_operating_assets_note:
        omitted.append(omitted_operating_assets_note)

    reasons = []
    if diluted_shares <= 0 or basic_shares <= 0 or eligible_cash_usd is None or not debt_valid or term["status"] in ("MISSING_INPUTS", "INVALID_WACC_LE_G"):
        status = "INSUFFICIENT_EVIDENCE"
        if not debt_valid:
            reasons.append(f"Debt status is {debt_status}; equity value suppressed.")
        if diluted_shares <= 0:
            reasons.append("Diluted shares <= 0.")
        if term.get("errorMessage"):
            reasons.append(term["errorMessage"])
    elif omitted and terminal_mode == "NO_TERMINAL_VALUE":
        status = "MISSING_OPERATING_ASSETS"
        reasons.append("Omitted terminal value and unverified operating/pipeline assets.")
    elif omitted or terminal_mode == "NO_TERMINAL_VALUE":
        status = "PARTIAL_VALUATION"
        reasons.append("Partial valuation: unverified assets or terminal value excluded.")
    elif raw_eq is not None and raw_eq < 0:
        status = "FINANCING_DEFICIT" if (ev is not None and ev < 0) else "DISTRESS_SCENARIO"
        reasons.append("Negative residual equity preserved untruncated; limited-liability floor reported separately.")
    else:
        status = "COMPLETE_SCENARIO"

    # 5x5 WACC x g matrix
    wacc_steps = [max(0.02, discount_rate + d) for d in (-0.015, -0.0075, 0.0, 0.0075, 0.015)]
    base_g = long_term_growth if long_term_growth is not None else 0.02
    g_steps = [base_g + d for d in (-0.01, -0.005, 0.0, 0.005, 0.01)]
    sens = []
    for ws in wacc_steps:
        row = []
        for gs in g_steps:
            if terminal_mode != "GORDON_GROWTH" or ws <= gs or cash_flow_mode != "FCFF":
                row.append({"wacc": ws, "g": gs, "evUsd": None, "perShareUsd": None, "valid": False})
            else:
                pv_e = sum(y["cashFlowUsd"] / ((1.0 + ws) ** y["year"]) for y in years)
                tv_d = (last["cashFlowUsd"] * (1.0 + gs)) / (ws - gs) / ((1.0 + ws) ** len(years)) if last else 0.0
                ev_s = pv_e + tv_d
                ps_s = (ev_s + eligible_cash_usd + non_op_investments_usd + other_non_op_assets_usd - debt_used - preferred_claims_usd - minority_interest_usd - other_senior_claims_usd) / diluted_shares if (eligible_cash_usd is not None and debt_used is not None and diluted_shares > 0) else None
                row.append({"wacc": ws, "g": gs, "evUsd": ev_s, "perShareUsd": ps_s, "valid": True})
        sens.append(row)

    return {
        "ticker": ticker,
        "cashFlowMode": cash_flow_mode,
        "discountRateBasis": discount_rate_basis,
        "discountRate": discount_rate,
        "valuationPath": valuation_path,
        "years": years,
        "explicitCashFlowPvUsd": explicit_pv,
        "terminal": term,
        "tvShareOfEvPct": tv_share_pct,
        "enterpriseValueUsd": ev,
        "rawResidualEquityUsd": raw_eq,
        "limitedLiabilityEquityFloorUsd": floor_eq,
        "basicPerShareRawUsd": ps_basic,
        "dilutedPerShareRawUsd": ps_dil_raw,
        "dilutedPerShareFloorUsd": ps_dil_floor,
        "outcomeStatus": status,
        "outcomeReasons": reasons,
        "omittedAssets": omitted,
        "sensitivityMatrix": sens,
        "warnings": warnings,
    }


def run_product_patent_dcf(
    *,
    drug_name: str,
    is_biologic: bool,
    hist_sales_usd: float | None,
    patent_expiry_year: int | None,
    reg_exclusivity_year: int | None,
    expected_entry_year: int | None,
    base_year: int,
    horizon_years: int,
    erosion_preset: str,
    pre_cliff_growth: float,
    op_margin: float,
    tax_rate: float,
    discount_rate: float,
    royalty_pct: float = 0.0,
) -> dict[str, Any]:
    if hist_sales_usd is None or not math.isfinite(hist_sales_usd) or hist_sales_usd <= 0:
        return {"drugName": drug_name, "status": "UNKNOWN_SALES_BASE", "totalPvUsd": None, "years": []}
    cands = [y for y in (expected_entry_year, reg_exclusivity_year, patent_expiry_year) if y is not None]
    loe = expected_entry_year if expected_entry_year is not None else (max(cands) if cands else None)
    if is_biologic:
        curves = {
            "BASE_EROSION": [0.18, 0.22, 0.16, 0.12, 0.08],
            "ACCELERATED_EROSION": [0.28, 0.30, 0.20, 0.14, 0.10],
            "DELAYED_COMPETITION": [0.05, 0.18, 0.20, 0.14, 0.09],
        }
    else:
        curves = {
            "BASE_EROSION": [0.45, 0.35, 0.22, 0.15, 0.10],
            "ACCELERATED_EROSION": [0.60, 0.40, 0.25, 0.15, 0.10],
            "DELAYED_COMPETITION": [0.10, 0.42, 0.32, 0.20, 0.12],
        }
    curve = curves.get(erosion_preset, curves["BASE_EROSION"])
    rev = hist_sales_usd
    rows = []
    tot_pv = 0.0
    for i in range(1, horizon_years + 1):
        yr = base_year + i
        if loe is not None and yr >= loe:
            idx = yr - loe
            rev *= (1.0 - curve[min(idx, len(curve) - 1)])
            phase = "TRANSITION" if idx == 0 else "POST_LOE_EROSION"
        else:
            rev *= (1.0 + pre_cliff_growth)
            phase = "PROTECTED"
        roy = rev * max(0.0, min(0.5, royalty_pct))
        atcf = (rev - roy) * op_margin * (1.0 - tax_rate)
        pv = atcf / ((1.0 + discount_rate) ** i)
        tot_pv += pv
        rows.append({"year": yr, "phase": phase, "revenueUsd": rev, "royaltyUsd": roy, "afterTaxCashFlowUsd": atcf, "pvUsd": pv})
    return {"drugName": drug_name, "status": "COMPUTED", "effectiveLoeYear": loe, "erosionCurve": curve, "totalPvUsd": tot_pv, "years": rows}


def solve_reverse_dcf_growth(
    target_price: float,
    horizon_years: int = 5,
    **base_kwargs: Any,
) -> dict[str, Any]:
    if target_price <= 0 or base_kwargs.get("diluted_shares", 0) <= 0:
        return {"impliedAnnualGrowthPct": None, "converged": False}

    def ev_ps(g: float) -> float | None:
        return run_corporate_dcf(revenue_growth_rates=[g] * horizon_years, **base_kwargs)["dilutedPerShareRawUsd"]

    lo, hi = -0.30, 0.60
    p_lo, p_hi = ev_ps(lo), ev_ps(hi)
    if p_lo is None or p_hi is None or target_price < p_lo or target_price > p_hi:
        return {"impliedAnnualGrowthPct": None, "converged": False}
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        pm = ev_ps(mid)
        if pm is None:
            break
        if abs(pm - target_price) < 0.01:
            return {"impliedAnnualGrowthPct": mid * 100.0, "converged": True}
        if pm < target_price:
            lo = mid
        else:
            hi = mid
    return {"impliedAnnualGrowthPct": 0.5 * (lo + hi) * 100.0, "converged": True}

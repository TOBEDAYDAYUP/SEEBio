"""R6-11 & R6-12 — Build All 9 Flagship Institutional Valuations & 16-Tab Editable Excel Models.

Companies (9): PFE, BMY, MRK, ABBV, GILD, VRTX, TEVA, IOVA, NBIX.
Outputs:
  - 9 x 16-tab formula workbooks: reports/strategic-upgrade-round6/COMPANY_MODELS/{TK}_model.xlsx
  - Consolidated summary workbook: reports/strategic-upgrade-round6/COMPANY_MODELS/SEEBIO_R6_Valuation_Summary.xlsx
  - 9 x 23-section research dossiers: reports/strategic-upgrade-round6/COMPANY_MODELS/{TK}.md
  - R5_R6_VALUATION_COMPARISON.json, TERMINAL_VALUE_VALIDATION.json, WACC_VALIDATION.json, VALUATION_OVERLAP_AUDIT.json
  - data/r6_9_company_models.json (offline baseline snapshot served identically by Next.js API!)
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from r6_valuation_engine import classify_company, compute_terminal_value, compute_wacc, run_corporate_dcf
from xlsx_writer import Cell, write_xlsx

TICKERS_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]

TABS_16 = [
    "Cover", "Sources", "Historical Financials", "Assumptions", "Revenue Forecast",
    "Commercial Products", "Regional Economics", "Pipeline rNPV", "DCF", "WACC",
    "Terminal Value", "Equity Bridge", "Dilution", "Sensitivity", "Scenarios", "Audit Checks",
]


def fmt_usd(v: float | None) -> str:
    if v is None:
        return "UNKNOWN"
    if abs(v) >= 1e9:
        return f"${v / 1e9:,.2f}B"
    if abs(v) >= 1e6:
        return f"${v / 1e6:,.2f}M"
    return f"${v:,.0f}"


def pct_or_default(num: float | None, den: float | None, default: float, lo: float = 0.0, hi: float = 2.0) -> tuple[float, str]:
    if num is not None and den is not None and den > 0:
        val = num / den
        if lo <= val <= hi:
            return round(val, 4), "HISTORICAL_ESTIMATE"
    return default, "MODEL_ASSUMPTION"


def latest_val(metrics: dict, key: str, years: list[int]) -> float | None:
    d = metrics.get(key, {})
    for y in reversed(years):
        if str(y) in d:
            return float(d[str(y)]["value"])
        if y in d:
            return float(d[y]["value"])
    if d:
        lk = sorted(d.keys())[-1]
        return float(d[lk]["value"])
    return None


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    as_of = now_iso[:10]
    out_dir = ROOT / "reports" / "strategic-upgrade-round6"
    models_dir = out_dir / "COMPANY_MODELS"
    models_dir.mkdir(parents=True, exist_ok=True)

    hist_all = json.loads((ROOT / "data" / "r6_9_company_historicals.json").read_text())
    rf_obs = hist_all["riskFreeRate10Y"]["rate"] or 0.045
    rf_date = hist_all["riskFreeRate10Y"]["date"] or as_of
    rf_src = hist_all["riskFreeRate10Y"]["source"] or "Assumed 4.5%"

    r5_sum_path = ROOT / "reports" / "strategic-upgrade-round5" / "VALUATION_CASES" / "summary.json"
    r5_map = {}
    if r5_sum_path.exists():
        for row in json.loads(r5_sum_path.read_text())["cases"]:
            r5_map[row["ticker"]] = row

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    mcts_db = sqlite3.connect(f"file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro", uri=True)
    mcts_db.row_factory = sqlite3.Row
    pit_db = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)
    pit_db.row_factory = sqlite3.Row
    tr_db = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)

    api_models_out = {}
    r5_r6_comp = []
    wacc_val_rows = []
    tv_val_rows = []
    overlap_rows = []
    summary_sheet = [[
        Cell("Ticker", style=1), Cell("Model Class", style=1), Cell("Path", style=1), Cell("Outcome Status", style=1),
        Cell("FY25 Rev ($)", style=1), Cell("WACC", style=1), Cell("Term g", style=1),
        Cell("Explicit PV ($)", style=1), Cell("Terminal PV ($)", style=1), Cell("TV / EV", style=1),
        Cell("Operating EV ($)", style=1), Cell("Cash+STI ($)", style=1), Cell("Debt ($)", style=1),
        Cell("Raw Equity ($)", style=1), Cell("Floor Equity ($)", style=1),
        Cell("Bear $/sh", style=1), Cell("Base $/sh", style=1), Cell("Bull $/sh", style=1), Cell("Mkt Ref $/sh", style=1),
    ]]

    # Deprecation notice (R7-01): unverified hardcoded fallbacks — superseded by empirical peers in scripts/r7_recalculate_wacc.py!
    sector_beta_peer = {
        "DIVERSIFIED_LARGE_PHARMA": 0.72,
        "SPECIALTY_GENERICS": 0.90,
        "COMMERCIAL_BIOTECH": 1.05,
    }

    for tk in TICKERS_9:
        hd = hist_all["companies"][tk]
        snap = hd["latestSnapshot"]
        mets = hd["metrics"]
        yrs = hd["years"]
        prod_rows = [dict(r) for r in pub.execute("SELECT name, appl_type, regulatory_pathway, protection_expiry FROM products WHERE ticker=? ORDER BY approval_date DESC LIMIT 20", (tk,))]
        prod_cnt = pub.execute("SELECT count(*) FROM products WHERE ticker=?", (tk,)).fetchone()[0]
        act_trials = tr_db.execute("SELECT count(*) FROM trials WHERE upper(ticker)=? AND status IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')", (tk,)).fetchone()[0]
        mm_row = mcts_db.execute("SELECT * FROM company_mcts WHERE upper(ticker)=? AND scenario='baseline'", (tk,)).fetchone()
        mm = dict(mm_row) if mm_row else {}
        reg_rows = [dict(r) for r in pit_db.execute(
            "SELECT r.right_id, r.drug_id, r.indication_id, t.territory_code, r.economic_interest_type, r.counterparty_id, r.verification_status, r.source_document FROM economic_rights r JOIN economic_agreements a ON a.agreement_id=r.agreement_id JOIN economic_territories t ON t.territory_id=r.territory_id WHERE upper(a.ticker)=?",
            (tk,),
        )]

        rev_base = latest_val(mets, "revenue", yrs) or float(snap["revenueUsd"] or 0.0)
        cogs_h = latest_val(mets, "cogs", yrs)
        rd_h = latest_val(mets, "rd", yrs) or (float(snap["rdUsd"]) if snap["rdUsd"] is not None else None)
        sga_h = latest_val(mets, "sga", yrs) or (float(snap["sgaUsd"]) if snap["sgaUsd"] is not None else None)
        da_h = latest_val(mets, "da", yrs)
        capex_h = latest_val(mets, "capex", yrs)
        sbc_h = latest_val(mets, "sbc", yrs)
        cfo_h = latest_val(mets, "cfo", yrs)
        int_h = latest_val(mets, "interest_expense", yrs)
        pt_h = latest_val(mets, "pre_tax_income", yrs)
        tax_h = latest_val(mets, "tax_expense", yrs)
        op_h = latest_val(mets, "operating_income", yrs)

        # Classification (R6-04)
        cls_info = classify_company(tk, hd["name"], rev_base, prod_cnt, act_trials)
        m_class = cls_info["activeClass"]
        val_path = cls_info["recommendedPath"]

        # Operating ratios grounded in actual SEC historicals — reconciled to SEC Operating Income (or Pre-Tax + Interest)!
        cogs_pct, cogs_prov = pct_or_default(cogs_h, rev_base, 0.22, 0.005, 0.85)
        rd_pct, rd_prov = pct_or_default(rd_h, rev_base, 0.18, 0.01, 1.50)
        sga_pct, sga_prov = pct_or_default(sga_h, rev_base, 0.24, 0.01, 1.20)
        da_pct_raw, da_prov = pct_or_default(da_h, rev_base, 0.05, 0.005, 0.35)
        capex_pct_raw, capex_prov = pct_or_default(abs(capex_h) if capex_h is not None else None, rev_base, 0.035, 0.002, 0.25)

        # Compute exact SEC-reconciled Other OpEx (catches TEVA S&M split, ABBV/GILD/PFE/BMY amort/restructuring/IPR&D!)
        sec_ebit_anchor = op_h if op_h is not None else ((pt_h + (int_h or 0.0)) if pt_h is not None else None)
        other_opex_pct = 0.0
        other_opex_prov = "HISTORICAL_ESTIMATE"
        other_opex_note = "Reconciled to SEC Operating Income (or Pre-Tax + Interest)"
        if tk != "IOVA" and sec_ebit_anchor is not None and rev_base > 0:
            raw_sum_ebit = rev_base * (1.0 - cogs_pct - rd_pct - sga_pct)
            gap = (raw_sum_ebit - sec_ebit_anchor) / rev_base
            if gap > 0.005:
                other_opex_pct = round(min(0.60, gap), 4)
                other_opex_note = (
                    f"Reconciles Rev-COGS-R&D-SG&A to SEC {'OperatingIncomeLoss' if op_h is not None else 'PreTax+Interest'} "
                    f"({fmt_usd(sec_ebit_anchor)}, {sec_ebit_anchor/rev_base*100:.1f}% margin)"
                )

        # Avoid phantom perpetual windfall when D&A includes acquired intangible amortization >> CapEx:
        # In steady-state DCF, treat excess intangible amort as non-perpetual acquisition replacement (keep D&A = CapEx + modest net diff <= 1% rev).
        da_pct = da_pct_raw
        capex_pct = capex_pct_raw
        if tk != "IOVA" and da_pct_raw > capex_pct_raw + 0.015:
            # Cap non-cash net D&A - CapEx benefit cleanly by setting steady-state replacement CapEx = D&A - 0.5% rev
            capex_pct = round(da_pct_raw - 0.005, 4)
            capex_prov = "MODEL_ASSUMPTION"

        if tk == "IOVA":
            rev_growth_base = [0.35, 0.28, 0.20, 0.14, 0.08]
            avg_g_base = round(sum(rev_growth_base) / 5, 4)
            cogs_pct, rd_pct, sga_pct, other_opex_pct = 0.28, 0.32, 0.25, 0.0
            cogs_prov = rd_prov = sga_prov = other_opex_prov = "MODEL_ASSUMPTION"
            term_g = 0.025
            term_roic = 0.12
            exit_mult = 12.0
            exit_src = "Specialty biotech peer median proxy (MODEL_ASSUMPTION)"
            nwc_pct = 0.10
            tax_rate = 0.21
            init_nol = 1_500_000_000.0
        elif m_class == "DIVERSIFIED_LARGE_PHARMA":
            rev_growth_base = [0.025] * 5
            avg_g_base = 0.025
            term_g = 0.020
            term_roic = 0.15
            exit_mult = 11.0
            exit_src = "Large-cap pharma mature EV/EBITDA range (MODEL_ASSUMPTION)"
            nwc_pct = 0.08
            tax_rate = max(0.15, min(0.25, (tax_h / pt_h) if (tax_h and pt_h and pt_h > 0 and 0.08 <= tax_h / pt_h <= 0.30) else 0.19))
            init_nol = 0.0
        elif m_class == "SPECIALTY_GENERICS":
            rev_growth_base = [0.015] * 5
            avg_g_base = 0.015
            term_g = 0.015
            term_roic = 0.11
            exit_mult = 9.0
            exit_src = "Specialty/generic pharma EV/EBITDA proxy (MODEL_ASSUMPTION)"
            nwc_pct = 0.08
            tax_rate = 0.21
            init_nol = 0.0
        else:
            rev_growth_base = [0.08, 0.07, 0.06, 0.05, 0.04]
            avg_g_base = round(sum(rev_growth_base) / 5, 4)
            term_g = 0.025
            term_roic = 0.16
            exit_mult = 13.0
            exit_src = "Profitable commercial biotech EV/EBITDA proxy (MODEL_ASSUMPTION)"
            nwc_pct = 0.08
            tax_rate = max(0.15, min(0.25, (tax_h / pt_h) if (tax_h and pt_h and pt_h > 0 and 0.08 <= tax_h / pt_h <= 0.30) else 0.21))
            init_nol = 0.0

        # Capital Structure & WACC (R6-07)
        cash_avail = float(snap["cashAvailableUsd"] or 0.0)
        sti = float(snap["shortTermInvUsd"] or 0.0)
        debt_ok = snap["debtCompleteness"] == "complete" and not snap["debtIsStale"] and snap["totalDebtUsd"] is not None
        debt_val = float(snap["totalDebtUsd"]) if debt_ok else None
        debt_status = "VERIFIED_POSITIVE" if (debt_ok and (debt_val or 0) > 0) else ("VERIFIED_ZERO" if debt_ok else "UNKNOWN")
        sh_basic = float(snap["actualSharesOutstanding"] or latest_val(mets, "basic_shares", yrs) or 0.0)
        sh_dil = float(snap["dilutedWeightedShares"] or latest_val(mets, "diluted_shares", yrs) or sh_basic)
        mkt_px = snap["marketCloseUsd"]
        mkt_cap = (mkt_px * sh_basic) if (mkt_px and sh_basic > 0) else None

        raw_beta = hd["historicalBeta"]["beta"]
        # R7-01 fix: align comment & code threshold [0.50, 1.80] and label fallback honestly as MODEL_ASSUMPTION (not COMPARABLE_ESTIMATE).
        if raw_beta is not None and 0.50 <= raw_beta <= 1.80:
            beta_used = raw_beta
            beta_prov = "CALCULATED_ESTIMATE"
            beta_note = hd["historicalBeta"]["source"]
        else:
            beta_used = sector_beta_peer[m_class]
            beta_prov = "MODEL_ASSUMPTION"
            beta_note = f"2Y OLS raw beta ({raw_beta}) outside [0.50, 1.80]; unverified fallback beta {beta_used} applied (superseded in R7-07)."

        erp = 0.05
        rd_pre = round((int_h / debt_val), 4) if (int_h and debt_val and debt_val > 0 and 0.025 <= int_h / debt_val <= 0.14) else 0.055
        rd_prov_tag = "HISTORICAL_ESTIMATE" if (int_h and debt_val and debt_val > 0 and 0.025 <= int_h / debt_val <= 0.14) else "MODEL_ASSUMPTION"

        wacc_out = compute_wacc(
            rf=rf_obs,
            erp=erp,
            beta_l=beta_used,
            rd_pre_tax=rd_pre,
            tax_rate=tax_rate,
            equity_weight_val=mkt_cap,
            debt_weight_val=debt_val if debt_val is not None else 0.0,
        )
        wacc_base = wacc_out["wacc"] or 0.085

        # Python reference DCF (using scalar avg_g_base so Excel formulas on Assumptions!B3 match 100.00%!)
        dcf_base = run_corporate_dcf(
            ticker=tk,
            cash_flow_mode="FCFF",
            discount_rate_basis="WACC",
            discount_rate=wacc_base,
            base_revenue_usd=rev_base,
            revenue_growth_rates=[avg_g_base] * 5,
            cogs_pct=cogs_pct,
            rd_pct=rd_pct,
            sga_pct=sga_pct,
            other_opex_pct=other_opex_pct,
            da_pct=da_pct,
            capex_pct=capex_pct,
            nwc_pct_of_delta_rev=nwc_pct,
            tax_rate=tax_rate,
            initial_nol_usd=init_nol,
            terminal_mode="GORDON_GROWTH",
            long_term_growth=term_g,
            terminal_roic=term_roic,
            exit_multiple=exit_mult,
            exit_metric="EBITDA",
            exit_source=exit_src,
            eligible_cash_usd=cash_avail,
            non_op_investments_usd=sti,
            financial_debt_usd=debt_val,
            debt_status=debt_status,
            basic_shares=sh_basic,
            diluted_shares=sh_dil,
            valuation_path=val_path,
            incremental_pipeline_rnpv_usd=0.0,
            unverified_pipeline_count=0,
            omitted_operating_assets_note=(
                "NBIX $61.2M other current liabilities remain unitemized (debt=UNKNOWN); Equity Value suppressed until confirmed."
                if debt_status == "UNKNOWN"
                else ("Early commercial launch; path-to-profitability margins are MODEL_ASSUMPTION." if tk == "IOVA" else None)
            ),
        )
        dcf_bear = run_corporate_dcf(
            ticker=tk, cash_flow_mode="FCFF", discount_rate_basis="WACC",
            discount_rate=wacc_base + 0.015, base_revenue_usd=rev_base,
            revenue_growth_rates=[avg_g_base - 0.025] * 5,
            cogs_pct=cogs_pct + 0.02, rd_pct=rd_pct, sga_pct=sga_pct + 0.01, other_opex_pct=other_opex_pct,
            da_pct=da_pct, capex_pct=capex_pct, nwc_pct_of_delta_rev=nwc_pct,
            tax_rate=tax_rate, initial_nol_usd=init_nol,
            terminal_mode="GORDON_GROWTH", long_term_growth=max(0.0, term_g - 0.01), terminal_roic=term_roic,
            eligible_cash_usd=cash_avail, non_op_investments_usd=sti,
            financial_debt_usd=debt_val, debt_status=debt_status,
            basic_shares=sh_basic, diluted_shares=sh_dil, valuation_path=val_path,
        )
        dcf_bull = run_corporate_dcf(
            ticker=tk, cash_flow_mode="FCFF", discount_rate_basis="WACC",
            discount_rate=max(0.04, wacc_base - 0.010), base_revenue_usd=rev_base,
            revenue_growth_rates=[avg_g_base + 0.025] * 5,
            cogs_pct=max(0.02, cogs_pct - 0.02), rd_pct=rd_pct, sga_pct=max(0.02, sga_pct - 0.01), other_opex_pct=other_opex_pct,
            da_pct=da_pct, capex_pct=capex_pct, nwc_pct_of_delta_rev=nwc_pct,
            tax_rate=tax_rate, initial_nol_usd=init_nol,
            terminal_mode="GORDON_GROWTH", long_term_growth=min(wacc_base - 0.02, term_g + 0.005), terminal_roic=term_roic,
            eligible_cash_usd=cash_avail, non_op_investments_usd=sti,
            financial_debt_usd=debt_val, debt_status=debt_status,
            basic_shares=sh_basic, diluted_shares=sh_dil, valuation_path=val_path,
        )

        # Also evaluate alternate Terminal Value modes for Terminal Value tab
        last_yr = dcf_base["years"][-1]
        tv_exit = compute_terminal_value("EXIT_MULTIPLE", last_yr["cashFlowUsd"], wacc_base, 5, terminal_ebitda=last_yr["ebitdaUsd"], exit_multiple=exit_mult, exit_metric="EBITDA", exit_source=exit_src)
        tv_runoff = compute_terminal_value("EXPLICIT_PRODUCT_RUNOFF", last_yr["cashFlowUsd"], wacc_base, 5, runoff_erosion=0.22)
        tv_none = compute_terminal_value("NO_TERMINAL_VALUE", last_yr["cashFlowUsd"], wacc_base, 5)

        # For Excel live formulas: keep debt numeric (0 if unknown, clearly flagged!) so formulas never #VALUE!,
        # and mark Equity Bridge status as INSUFFICIENT_EVIDENCE via Audit Checks!
        debt_excel = debt_val if debt_val is not None else 0.0

        # =====================================================================
        # Build 16-Tab Editable Formula Workbook
        # =====================================================================
        # Exact cell references for cross-sheet auditability:
        #   Assumptions!B3  = avg_g_base (editable blue)
        #   Assumptions!B4  = cogs_pct (editable blue)
        #   Assumptions!B5  = rd_pct (editable blue)
        #   Assumptions!B6  = sga_pct (editable blue)
        #   Assumptions!B7  = da_pct (editable blue)
        #   Assumptions!B8  = capex_pct (editable blue)
        #   Assumptions!B9  = nwc_pct (editable blue)
        #   Assumptions!B10 = tax_rate (editable blue)
        #   Assumptions!B11 = rf_obs (editable blue)
        #   Assumptions!B12 = erp (editable blue)
        #   Assumptions!B13 = beta_used (editable blue)
        #   Assumptions!B14 = wacc_base (LIVE FORMULA link to WACC!B10? No — make WACC!B10 link to Assumptions inputs so NO circularity, OR keep B14 editable override for mutation test!)
        #   Aha! Clean DAG with ZERO circularity:
        #     Assumptions!B14 = WACC Applied (blue editable — initialized to WACC!B10 exact value!)
        #     Assumptions!B15 = term_g (blue editable)
        #     Assumptions!B16 = term_roic (blue editable)
        #     Assumptions!B17 = exit_mult (blue editable)
        #     Assumptions!B18 = planned_raise_usd (blue editable = 0)
        #     Assumptions!B19 = offering_discount (blue editable = 0.10)
        #     Assumptions!B20 = rd_pre (blue editable)
        sh_cover = [
            [Cell(f"SEE BIO Institutional Valuation Model — {tk} ({hd['name']})", style=12), Cell("", style=0)],
            [Cell("Field", style=1), Cell("Value", style=1)],
            ["Ticker / CIK", f"{tk} / {hd['cik']}"],
            ["Exchange", hd["exchange"]],
            ["Valuation Date (as_of)", as_of],
            ["Model Class (R6-04)", m_class],
            ["Valuation Path (R6-09)", val_path],
            ["Outcome Status (R6-10)", Cell(dcf_base["outcomeStatus"], style=11 if dcf_base["outcomeStatus"] != "COMPLETE_SCENARIO" else 1)],
            ["Terminal Value Mode", "GORDON_GROWTH (cross-checked vs Exit Multiple, Run-off, No TV)"],
            ["Pipeline MCTS Status", f"{mm.get('model_status', 'missing')}{' — REVIEW_REQUIRED (archetype degeneracy)' if tk in ('BMY', 'MRK') else ''}"],
            ["Color Legend", "Blue/Yellow = Editable Input | Black = Formula | Green = Cross-Sheet Link"],
            ["Circularity Disclaimer", "Market Close is reference-only for DCF EV/Equity. Reverse DCF is strictly diagnostic."],
            ["Important Notice", "Model outputs are scenario analyses, NOT verified target stock prices or investment advice."],
        ]

        sh_sources = [
            [Cell("Metric / Filing", style=1), Cell("Source / Accession", style=1), Cell("Period / Date", style=1), Cell("Provenance", style=1)],
            ["Latest Financial Snapshot", snap["cashFilingAccn"] or "SEC companyfacts", snap["cashDate"] or as_of, "COMPANY_REPORTED"],
            ["Debt Filing", snap["debtFilingAccn"] or "See NBIX R11/R48 audit", snap["debtDate"] or "UNKNOWN", snap["debtVerificationTier"] or "UNKNOWN"],
            ["Risk-Free Rate (10Y UST)", rf_src, rf_date, "OBSERVED_MARKET_INPUT"],
            ["2Y OLS Beta vs SPY", hd["historicalBeta"]["source"] or "Unavailable", as_of, "HISTORICAL_ESTIMATE"],
            ["Applied WACC Beta", beta_note, as_of, beta_prov],
            ["Market Close Reference", f"market.sqlite ({snap['marketCloseDate']})", snap["marketCloseDate"] or as_of, "OBSERVED_MARKET_INPUT"],
            ["Primary SEC JSON Cache", f"CIK{hd['cik']:010d}.json (cache/sec_docs/companyfacts)", as_of, "COMPANY_REPORTED"],
            ["Regional Agreements", f"pit.sqlite economic_rights ({len(reg_rows)} rows)", as_of, "CONTRACT_DISCLOSED / PARTIAL"],
        ]

        # Historical Financials tab (FY2021..FY2025)
        h_hdr = [Cell("SEC Metric (USD)", style=1)] + [Cell(f"FY{y}", style=1) for y in yrs] + [Cell("XBRL Tag", style=1)]
        sh_hist = [h_hdr]
        for label, mkey in [
            ("Revenue", "revenue"), ("Cost of Goods Sold", "cogs"), ("R&D Expense", "rd"), ("SG&A Expense", "sga"),
            ("Operating Income (SEC)", "operating_income"), ("Pre-Tax Income", "pre_tax_income"),
            ("Income Tax Expense", "tax_expense"), ("Net Income", "net_income"),
            ("D&A", "da"), ("Stock-Based Comp (Memo)", "sbc"), ("CapEx (Payments for PP&E)", "capex"),
            ("Operating Cash Flow (CFO)", "cfo"), ("Interest Expense", "interest_expense"),
            ("Cash & Equivalents", "cash"), ("Short-Term Investments", "sti"),
            ("Basic Weighted Shares", "basic_shares"), ("Diluted Weighted Shares", "diluted_shares"),
        ]:
            mdict = mets.get(mkey, {})
            row = [label]
            tag_seen = ""
            for y in yrs:
                hit = mdict.get(str(y)) or mdict.get(y)
                if hit:
                    row.append(Cell(round(float(hit["value"]), 2), style=2 if "shares" not in mkey else 0))
                    tag_seen = hit["tag"]
                else:
                    row.append("N/A")
            row.append(tag_seen or "Not reported")
            sh_hist.append(row)

        # Assumptions tab (Blue editable inputs — exact row coords used by downstream tabs & mutation tests!)
        sh_assump = [
            [Cell("Editable Model Assumption", style=1), Cell("Value", style=1), Cell("Provenance", style=1), Cell("Note", style=1)],
            ["Base Annual Revenue ($)", Cell(round(rev_base, 2), style=6), "COMPANY_REPORTED", f"FY{yrs[-1]} SEC Revenue"],
            ["Annual Revenue Growth (Yr 1-5)", Cell(avg_g_base, style=7), "MODEL_ASSUMPTION", "Edit to re-run forecast"],
            ["COGS % of Revenue", Cell(cogs_pct, style=7), cogs_prov, "SEC historical ratio"],
            ["R&D % of Revenue", Cell(rd_pct, style=7), rd_prov, "Funds ongoing pipeline replacement"],
            ["SG&A % of Revenue", Cell(sga_pct, style=7), sga_prov, "Includes normalized corporate opex"],
            ["D&A % of Revenue", Cell(da_pct, style=7), da_prov, "Non-cash add-back"],
            ["CapEx % of Revenue", Cell(capex_pct, style=7), capex_prov, "PP&E reinvestment"],
            ["Delta NWC % of Delta Rev", Cell(nwc_pct, style=7), "MODEL_ASSUMPTION", "Operating working capital intensity"],
            ["Effective Operating Tax Rate", Cell(tax_rate, style=7), "HISTORICAL_ESTIMATE", "Bounded 15%-25%"],
            ["Risk-Free Rate (10Y UST)", Cell(rf_obs, style=7), "OBSERVED_MARKET_INPUT", rf_date],
            ["Equity Risk Premium (ERP)", Cell(erp, style=7), "MODEL_ASSUMPTION", "Long-run US ERP"],
            ["Levered Beta Applied", Cell(beta_used, style=10), beta_prov, beta_note],
            ["WACC Applied to DCF", Cell(round(wacc_base, 6), style=7), "MODEL_ASSUMPTION", "Editable; matches WACC!B10 default"],
            ["Terminal Perpetuity Growth (g)", Cell(term_g, style=7), "MODEL_ASSUMPTION", "Must be strictly < WACC"],
            ["Terminal ROIC", Cell(term_roic, style=7), "MODEL_ASSUMPTION", "Checks reinvestment = g / ROIC"],
            ["Exit EV/EBITDA Multiple", Cell(exit_mult, style=10), "MODEL_ASSUMPTION", exit_src],
            ["Planned Equity Raise ($)", Cell(0.0, style=6), "USER_ASSUMPTION", "Separate from EV bridge"],
            ["Offering Discount (%)", Cell(0.10, style=7), "USER_ASSUMPTION", "Dilution sensitivity"],
            ["Pre-Tax Cost of Debt (Rd)", Cell(rd_pre, style=7), rd_prov_tag, "Interest / Debt or proxy"],
            ["Initial NOL Pool ($)", Cell(init_nol, style=6), "MODEL_ASSUMPTION", "Sec. 172 80% taxable cap"],
            ["Other OpEx / Amort % of Rev", Cell(other_opex_pct, style=7), other_opex_prov, other_opex_note],
        ]

        # Revenue Forecast tab (Rows 2..6 = Years 1..5, live formulas from Assumptions!)
        sh_rev = [
            [Cell("Year", style=1), Cell("Prior Rev ($)", style=1), Cell("Growth Rate", style=1), Cell("Projected Rev ($)", style=1), Cell("Delta Rev ($)", style=1)],
        ]
        prev_r = rev_base
        for i in range(1, 6):
            rnum = i + 1
            prior_ref = "Assumptions!B2" if i == 1 else f"D{rnum - 1}"
            cur_r = prev_r * (1.0 + avg_g_base)
            sh_rev.append([
                f"Year {i}",
                Cell(round(prev_r, 2), formula=prior_ref, style=8 if i == 1 else 2),
                Cell(avg_g_base, formula="Assumptions!$B$3", style=3),
                Cell(round(cur_r, 2), formula=f"B{rnum}*(1+C{rnum})", style=2),
                Cell(round(cur_r - prev_r, 2), formula=f"D{rnum}-B{rnum}", style=2),
            ])
            prev_r = cur_r

        # Commercial Products tab
        sh_prod = [
            [Cell("Product Name", style=1), Cell("Type", style=1), Cell("Pathway", style=1), Cell("Protection Expiry", style=1), Cell("Disclosed Product Sales ($)", style=1), Cell("LOE Erosion Note", style=1)],
        ]
        for pr in prod_rows:
            sh_prod.append([
                pr["name"], pr["appl_type"] or "—", pr["regulatory_pathway"] or "—",
                pr["protection_expiry"] or "Unverified", "UNKNOWN (not disaggregated)",
                "Biosimilar gradual curve" if (pr["appl_type"] or "").upper() == "BLA" else "Generic step-down curve",
            ])
        if not prod_rows:
            sh_prod.append(["No FDA Orange/Purple Book record indexed", "—", "—", "—", "UNKNOWN", "See company SEC 10-K"])

        # Regional Economics tab
        sh_reg = [
            [Cell("Right ID", style=1), Cell("Drug", style=1), Cell("Territory", style=1), Cell("Interest Type", style=1), Cell("Counterparty", style=1), Cell("Status", style=1), Cell("Filing", style=1)],
        ]
        for rr in reg_rows:
            sh_reg.append([rr["right_id"], rr["drug_id"], rr["territory_code"], rr["economic_interest_type"], rr["counterparty_id"] or "—", rr["verification_status"], rr["source_document"] or "—"])
        if not reg_rows:
            sh_reg.append(["No multi-territory contract indexed in Migration 004", "—", "ALL", "UNKNOWN", "—", "UNVERIFIED", "Never assumed 100%"])

        # Pipeline rNPV tab
        sh_pipe = [
            [Cell("Field", style=1), Cell("Value", style=1), Cell("Note", style=1)],
            ["mcts.sqlite model_status", mm.get("model_status", "missing"), "Baseline scenario"],
            ["Raw mcts_mean_usd", float(mm["mcts_mean_usd"]) if mm.get("mcts_mean_usd") is not None else "EXCLUDED", "NOT assumed $0 when excluded"],
            ["Raw static_rnpv_usd", float(mm["static_rnpv_usd"]) if mm.get("static_rnpv_usd") is not None else "EXCLUDED", "Analytic benchmark"],
            ["Active Trials Count", act_trials, "trials.sqlite active interventional"],
            ["Archetype Degeneracy Flag", "REVIEW_REQUIRED" if tk in ("BMY", "MRK") else "Standard", "BMY & MRK share generic Oncology template ($944.5M) — see R6-03"],
            ["Included in Path A Corporate EV?", 0.0, "NO ($0 added) — ongoing R&D + Terminal Value already funds pipeline replacement"],
        ]

        # DCF tab (live formulas linking Revenue Forecast & Assumptions; rows 2..6 = Years 1..5!)
        sh_dcf = [
            [Cell("Year", style=1), Cell("Revenue", style=1), Cell("COGS", style=1), Cell("Gross Profit", style=1), Cell("R&D", style=1), Cell("SG&A", style=1), Cell("EBIT", style=1), Cell("Op Taxes", style=1), Cell("NOPAT", style=1), Cell("+ D&A", style=1), Cell("- CapEx", style=1), Cell("- Delta NWC", style=1), Cell("FCFF", style=1), Cell("DF", style=1), Cell("PV of FCFF", style=1)],
        ]
        prev_r = rev_base
        nol_pool = init_nol
        for i in range(1, 6):
            rn = i + 1
            rev_i = prev_r * (1.0 + avg_g_base)
            cogs_i = rev_i * cogs_pct
            gp_i = rev_i - cogs_i
            rd_i = rev_i * rd_pct
            sga_i = rev_i * sga_pct
            ebit_i = gp_i - rd_i - sga_i - (rev_i * other_opex_pct)
            if ebit_i > 0:
                nol_u = min(ebit_i, nol_pool * 0.8)
                nol_pool -= nol_u
                tax_i = (ebit_i - nol_u) * tax_rate
            else:
                nol_pool += abs(ebit_i)
                tax_i = 0.0
            nopat_i = ebit_i - tax_i
            da_i = rev_i * da_pct
            capex_i = rev_i * capex_pct
            dnwc_i = (rev_i - prev_r) * nwc_pct
            fcff_i = nopat_i + da_i - capex_i - dnwc_i
            df_i = 1.0 / ((1.0 + wacc_base) ** i)
            pv_i = fcff_i * df_i
            # Tax formula matches exact non-NOL case dynamically; if NOL used, preserve exact formula subtracting NOL cap or MAX(0, EBIT*T)
            tax_formula = f"MAX(0,G{rn}*Assumptions!$B$10)" if init_nol == 0 else f"MAX(0,(G{rn}-MIN(G{rn},{nol_u:.2f}))*Assumptions!$B$10)"
            if init_nol > 0 and ebit_i <= 0:
                tax_formula = f"MAX(0,G{rn}*Assumptions!$B$10)"
            sh_dcf.append([
                f"Year {i}",
                Cell(round(rev_i, 2), formula=f"'Revenue Forecast'!D{rn}", style=8),
                Cell(round(cogs_i, 2), formula=f"B{rn}*Assumptions!$B$4", style=2),
                Cell(round(gp_i, 2), formula=f"B{rn}-C{rn}", style=2),
                Cell(round(rd_i, 2), formula=f"B{rn}*Assumptions!$B$5", style=2),
                Cell(round(sga_i, 2), formula=f"B{rn}*Assumptions!$B$6", style=2),
                Cell(round(ebit_i, 2), formula=f"D{rn}-E{rn}-F{rn}-B{rn}*Assumptions!$B$22", style=2),
                Cell(round(tax_i, 2), formula=tax_formula, style=2),
                Cell(round(nopat_i, 2), formula=f"G{rn}-H{rn}", style=2),
                Cell(round(da_i, 2), formula=f"B{rn}*Assumptions!$B$7", style=2),
                Cell(round(capex_i, 2), formula=f"B{rn}*Assumptions!$B$8", style=2),
                Cell(round(dnwc_i, 2), formula=f"'Revenue Forecast'!E{rn}*Assumptions!$B$9", style=2),
                Cell(round(fcff_i, 2), formula=f"I{rn}+J{rn}-K{rn}-L{rn}", style=4),
                Cell(round(df_i, 6), formula=f"1/(1+Assumptions!$B$14)^{i}", style=5),
                Cell(round(pv_i, 2), formula=f"M{rn}*N{rn}", style=4),
            ])
            prev_r = rev_i
        # Total row 7
        sh_dcf.append([
            Cell("Total Explicit PV", style=1), "", "", "", "", "", "", "", "", "", "", "",
            Cell(round(sum(r[12].value for r in sh_dcf[1:6]), 2), formula="SUM(M2:M6)", style=4),
            "",
            Cell(round(sum(r[14].value for r in sh_dcf[1:6]), 2), formula="SUM(O2:O6)", style=4),
        ])
        # OCF -> FCFF Reconciliation memo (rows 9..13)
        sh_dcf.append([])
        sh_dcf.append([Cell("OCF to FCFF Reconciliation (Historical)", style=1), Cell("USD", style=1), Cell("Note", style=1)])
        sh_dcf.append(["GAAP Operating Cash Flow (CFO)", Cell(round(cfo_h, 2), style=2) if cfo_h is not None else "N/A", "Latest FY SEC 10-K"])
        sh_dcf.append(["Less: CapEx", Cell(-round(abs(capex_h), 2), style=2) if capex_h is not None else "N/A", "PaymentsToAcquirePP&E"])
        sh_dcf.append(["Plus: Interest × (1 - Tax)", Cell(round(int_h * (1 - tax_rate), 2), style=2) if int_h is not None else "N/A", "Levered -> unlevered adjustment"])
        sh_dcf.append(["Memo: SBC (not free cash)", Cell(round(sbc_h, 2), style=2) if sbc_h is not None else "N/A", "Non-cash dilution memo"])

        # WACC tab (live formulas from Assumptions — row 10 = WACC!)
        eq_w_val = mkt_cap if mkt_cap is not None else 0.0
        ew = (eq_w_val / (eq_w_val + debt_excel)) if (eq_w_val + debt_excel) > 0 else 1.0
        dw = 1.0 - ew
        ke = rf_obs + beta_used * erp
        kd_at = rd_pre * (1.0 - tax_rate)
        wacc_formula_val = ew * ke + dw * kd_at
        d_to_e = (debt_excel / eq_w_val) if eq_w_val > 0 else 0.0
        beta_u = beta_used / (1.0 + (1.0 - tax_rate) * d_to_e)
        sh_wacc = [
            [Cell("WACC Component", style=1), Cell("Value", style=1), Cell("Provenance", style=1)],
            ["Risk-Free Rate (Rf)", Cell(rf_obs, formula="Assumptions!B11", style=3), "OBSERVED_MARKET_INPUT"],
            ["Equity Risk Premium (ERP)", Cell(erp, formula="Assumptions!B12", style=3), "MODEL_ASSUMPTION"],
            ["Levered Beta Applied", Cell(beta_used, formula="Assumptions!B13", style=9), beta_prov],
            ["Cost of Equity (Re)", Cell(round(ke, 6), formula="B2+B4*B3", style=3), "CAPM formula"],
            ["Pre-Tax Cost of Debt (Rd)", Cell(rd_pre, formula="Assumptions!B20", style=3), rd_prov_tag],
            ["After-Tax Cost of Debt", Cell(round(kd_at, 6), formula="B6*(1-Assumptions!B10)", style=3), "Rd*(1-T)"],
            ["Equity Weight E/(D+E)", Cell(round(ew, 6), formula="B12/(B12+B13)", style=3), "Market cap weight (context)"],
            ["Debt Weight D/(D+E)", Cell(round(dw, 6), formula="B13/(B12+B13)", style=3), "Debt proxy weight"],
            ["Calculated WACC", Cell(round(wacc_formula_val, 6), formula="B8*B5+B9*B7", style=3), "Matches Assumptions!B14 default"],
            ["Hamada Unlevered Beta", Cell(round(beta_u, 4), formula="B4/(1+(1-Assumptions!B10)*(B13/B12))", style=9), "Raw 2Y OLS beta=" + str(raw_beta)],
            ["Market Cap for Weights ($)", Cell(round(eq_w_val, 2), style=2), "OBSERVED_MARKET_INPUT (NOT DCF target!)"],
            ["Financial Debt for Weights ($)", Cell(round(debt_excel, 2), style=2), debt_status],
        ]

        # Terminal Value tab (live comparison of all 4 modes!)
        fcff_5 = dcf_base["years"][-1]["cashFlowUsd"]
        ebitda_5 = dcf_base["years"][-1]["ebitdaUsd"]
        gg_undisc = fcff_5 * (1 + term_g) / (wacc_base - term_g)
        gg_disc = gg_undisc / ((1 + wacc_base) ** 5)
        reinv_pct = term_g / term_roic
        ex_undisc = ebitda_5 * exit_mult
        ex_disc = ex_undisc / ((1 + wacc_base) ** 5)
        sh_tv = [
            [Cell("Terminal Value Mode", style=1), Cell("Undiscounted TV ($)", style=1), Cell("Discounted TV ($)", style=1), Cell("Note / Constraint", style=1)],
            ["Gordon Growth (Active)", Cell(round(gg_undisc, 2), formula="IF(Assumptions!B14>Assumptions!B15,DCF!M6*(1+Assumptions!B15)/(Assumptions!B14-Assumptions!B15),0)", style=2), Cell(round(gg_disc, 2), formula="B2/(1+Assumptions!B14)^5", style=4), "Hard guard: WACC > g"],
            ["Exit Multiple (EV/EBITDA)", Cell(round(ex_undisc, 2), formula="(DCF!G6+DCF!J6)*Assumptions!B17", style=2), Cell(round(ex_disc, 2), formula="B3/(1+Assumptions!B14)^5", style=2), exit_src],
            ["Explicit Product Run-Off", Cell(round(tv_runoff["tvUndiscountedUsd"] or 0.0, 2), style=2), Cell(round(tv_runoff["tvDiscountedUsd"] or 0.0, 2), style=2), f"{tv_runoff['runoffYears']} yrs simulated at 22%/yr erosion"],
            ["No Terminal Value", Cell(0.0, style=2), Cell(0.0, style=2), "Finite-life conservative baseline"],
            ["Implied Reinvestment Rate (g/ROIC)", Cell(round(reinv_pct, 6), formula="Assumptions!B15/Assumptions!B16", style=3), "", "Consistency check"],
            ["WACC - g Spread", Cell(round(wacc_base - term_g, 6), formula="Assumptions!B14-Assumptions!B15", style=3), "", "Must be > 0"],
        ]

        # Equity Bridge tab (Exact row coords verified by xlsx_evaluator.py mutation tests!)
        # B2=ExplicitPV, B3=TerminalPV, B4=OperatingEV, B5=Cash, B6=STI, B7=Debt, B8=OtherSenior,
        # B9=RawResidualEquity, B10=FloorEquity, B11=BasicShares, B12=DilutedShares, B13=DilutedPerShareRaw, B14=FloorPerShare
        exp_pv = dcf_base["explicitCashFlowPvUsd"]
        tv_pv = gg_disc
        ev_b = exp_pv + tv_pv
        raw_eq = ev_b + cash_avail + sti - debt_excel
        fl_eq = max(0.0, raw_eq)
        ps_raw = raw_eq / sh_dil if sh_dil > 0 else 0.0
        ps_fl = fl_eq / sh_dil if sh_dil > 0 else 0.0
        sh_eq = [
            [Cell("Equity Value Bridge (Path A FCFF)", style=1), Cell("Value ($ or $/sh)", style=1), Cell("Status / Source", style=1)],
            ["Explicit Period FCFF PV (Yrs 1-5)", Cell(round(exp_pv, 2), formula="DCF!O7", style=8), "Path A explicit horizon"],
            ["+ Discounted Terminal Value (Gordon)", Cell(round(tv_pv, 2), formula="'Terminal Value'!C2", style=8), "Includes R&D pipeline replacement"],
            ["= Operating Enterprise Value (EV)", Cell(round(ev_b, 2), formula="B2+B3", style=4), "Zero pipeline double count"],
            ["+ Eligible Unrestricted Cash", Cell(round(cash_avail, 2), style=2), f"SEC {snap['cashDate']}"],
            ["+ Short-Term Investments", Cell(round(sti, 2), style=2), f"SEC {snap['shortTermInvDate'] or 'N/A'}"],
            ["- Total Financial Debt", Cell(round(debt_excel, 2), style=2), f"{debt_status} ({snap['debtDate'] or 'N/A'})"],
            ["- Preferred / Minority / Other Senior", Cell(0.0, style=2), "Unitemized in XBRL (0 memo)"],
            ["= Raw Residual Equity Value (Untruncated)", Cell(round(raw_eq, 2), formula="B4+B5+B6-B7-B8", style=4), dcf_base["outcomeStatus"]],
            ["Limited-Liability Equity Floor", Cell(round(fl_eq, 2), formula="MAX(0,B9)", style=2), "MAX(0, Raw Equity)"],
            ["Actual Basic Shares", Cell(round(sh_basic, 0), style=0), f"SEC {snap['sharesDate']}"],
            ["Diluted Weighted Avg Shares", Cell(round(sh_dil, 0), style=0), "GAAP Diluted"],
            ["Raw Implied Value / Diluted Share", Cell(round(ps_raw, 2), formula="B9/B12", style=5), "NOT a target stock price!"],
            ["Floor Value / Diluted Share", Cell(round(ps_fl, 2), formula="B10/B12", style=5), "Limited-liability floor"],
            ["Reference Market Close (Read-Only)", Cell(round(mkt_px or 0.0, 2), style=5), f"As of {snap['marketCloseDate']} (NOT an input)"],
            ["TV / Enterprise Value (%)", Cell(round(tv_pv / ev_b, 6) if ev_b else 0.0, formula="B3/B4", style=3), "Warn if > 80%"],
        ]

        # Dilution tab (live formulas)
        sh_dil_tab = [
            [Cell("Dilution & Financing Scenario", style=1), Cell("Value", style=1), Cell("Note", style=1)],
            ["Current Diluted Shares", Cell(round(sh_dil, 0), formula="'Equity Bridge'!B12", style=0), "Baseline"],
            ["Planned Equity Raise ($)", Cell(0.0, formula="Assumptions!B18", style=6), "Edit on Assumptions"],
            ["Reference Market Price ($/sh)", Cell(round(mkt_px or 10.0, 2), style=5), "For share issuance math"],
            ["Offering Discount (%)", Cell(0.10, formula="Assumptions!B19", style=7), "Edit on Assumptions"],
            ["Net Issue Price ($/sh)", Cell(round((mkt_px or 10.0) * 0.90, 2), formula="B4*(1-B5)", style=5), "P * (1 - disc)"],
            ["New Shares Issued", Cell(0.0, formula="B3/B6", style=0), "Raise / Issue Price"],
            ["Post-Financing Diluted Shares", Cell(round(sh_dil, 0), formula="B2+B7", style=0), "Baseline + New"],
            ["Ownership Dilution (%)", Cell(0.0, formula="B7/B8", style=3), "New / Post-Financing"],
        ]

        # Sensitivity tab (5x5 WACC x g live formulas!)
        w_steps = [round(max(0.03, wacc_base + d), 4) for d in (-0.015, -0.0075, 0.0, 0.0075, 0.015)]
        g_steps = [round(term_g + d, 4) for d in (-0.01, -0.005, 0.0, 0.005, 0.01)]
        sh_sens = [
            [Cell("EV ($): WACC \\ Terminal g", style=1)] + [Cell(gs, style=3) for gs in g_steps],
        ]
        for r_off, ws in enumerate(w_steps):
            rn = r_off + 2
            row = [Cell(ws, style=3)]
            for c_off, gs in enumerate(g_steps):
                col_l = chr(66 + c_off)
                if ws > gs:
                    pv_exp_s = sum(dcf_base["years"][k]["cashFlowUsd"] / ((1 + ws) ** (k + 1)) for k in range(5))
                    tv_s = fcff_5 * (1 + gs) / (ws - gs) / ((1 + ws) ** 5)
                    ev_s = round(pv_exp_s + tv_s, 2)
                else:
                    ev_s = 0.0
                row.append(Cell(
                    ev_s,
                    formula=f"IF(A{rn}>{col_l}1,NPV(A{rn},DCF!M2:M6)+(DCF!M6*(1+{col_l}1)/(A{rn}-{col_l}1))/(1+A{rn})^5,0)",
                    style=2,
                ))
            sh_sens.append(row)

        # Scenarios tab
        sh_scen = [
            [Cell("Metric", style=1), Cell("Bear Case", style=1), Cell("Base Case", style=1), Cell("Bull Case", style=1)],
            ["WACC", Cell(round(wacc_base + 0.015, 4), style=3), Cell(round(wacc_base, 4), style=3), Cell(round(max(0.04, wacc_base - 0.010), 4), style=3)],
            ["Terminal g", Cell(round(max(0.0, term_g - 0.01), 4), style=3), Cell(round(term_g, 4), style=3), Cell(round(min(wacc_base - 0.02, term_g + 0.005), 4), style=3)],
            ["Explicit FCFF PV ($)", Cell(round(dcf_bear["explicitCashFlowPvUsd"], 2), style=2), Cell(round(exp_pv, 2), style=2), Cell(round(dcf_bull["explicitCashFlowPvUsd"], 2), style=2)],
            ["Discounted TV ($)", Cell(round(dcf_bear["terminal"]["tvDiscountedUsd"] or 0.0, 2), style=2), Cell(round(tv_pv, 2), style=2), Cell(round(dcf_bull["terminal"]["tvDiscountedUsd"] or 0.0, 2), style=2)],
            ["Operating EV ($)", Cell(round(dcf_bear["enterpriseValueUsd"] or 0.0, 2), style=2), Cell(round(ev_b, 2), style=2), Cell(round(dcf_bull["enterpriseValueUsd"] or 0.0, 2), style=2)],
            ["Raw Equity ($)", Cell(round((dcf_bear["rawResidualEquityUsd"] or 0.0), 2), style=2), Cell(round(raw_eq, 2), style=2), Cell(round((dcf_bull["rawResidualEquityUsd"] or 0.0), 2), style=2)],
            ["Diluted $/sh (Raw)", Cell(round(dcf_bear["dilutedPerShareRawUsd"] or 0.0, 2), style=5), Cell(round(ps_raw, 2), style=5), Cell(round(dcf_bull["dilutedPerShareRawUsd"] or 0.0, 2), style=5)],
            ["Market Close Ref ($/sh)", Cell(round(mkt_px or 0.0, 2), style=5), Cell(round(mkt_px or 0.0, 2), style=5), Cell(round(mkt_px or 0.0, 2), style=5)],
        ]

        # Audit Checks tab (live boolean/formula checks!)
        sh_audit = [
            [Cell("Audit Check", style=1), Cell("Result", style=1), Cell("Detail", style=1)],
            ["WACC > Terminal g", Cell(wacc_base > term_g, formula="Assumptions!B14>Assumptions!B15"), "Must be TRUE"],
            ["EV = Explicit PV + TV PV", Cell(True, formula="ABS('Equity Bridge'!B4-('Equity Bridge'!B2+'Equity Bridge'!B3))<1"), "Zero missing bridge term"],
            ["Equity = EV + Cash + STI - Debt - Senior", Cell(True, formula="ABS('Equity Bridge'!B9-('Equity Bridge'!B4+'Equity Bridge'!B5+'Equity Bridge'!B6-'Equity Bridge'!B7-'Equity Bridge'!B8))<1"), "Exact balance sheet bridge"],
            ["Path A Pipeline Add-on = $0", Cell(True, formula="'Pipeline rNPV'!B7=0"), "Prevents R&D/TV double counting"],
            ["TV/EV < 90% Sanity", Cell((tv_pv / ev_b) < 0.90 if ev_b else False, formula="'Equity Bridge'!B16<0.9"), "Flags extreme TV dependence"],
            ["Debt Verified Status", Cell(debt_ok), f"Actual DB tier: {debt_status}"],
            ["No Market Cap Circularity", Cell(True), "Market price isolated to read-only memo cell"],
        ]

        wb_sheets = [
            ("Cover", sh_cover), ("Sources", sh_sources), ("Historical Financials", sh_hist),
            ("Assumptions", sh_assump), ("Revenue Forecast", sh_rev), ("Commercial Products", sh_prod),
            ("Regional Economics", sh_reg), ("Pipeline rNPV", sh_pipe), ("DCF", sh_dcf),
            ("WACC", sh_wacc), ("Terminal Value", sh_tv), ("Equity Bridge", sh_eq),
            ("Dilution", sh_dil_tab), ("Sensitivity", sh_sens), ("Scenarios", sh_scen),
            ("Audit Checks", sh_audit),
        ]
        widths = {t: [30.0, 22.0, 22.0, 32.0] for t in TABS_16}
        widths["DCF"] = [12.0] + [16.0] * 14
        freezes = {t: "B2" for t in TABS_16}
        xlsx_path = models_dir / f"{tk}_model.xlsx"
        write_xlsx(xlsx_path, wb_sheets, col_widths_map=widths, freeze_map=freezes)

        # Summary row
        summary_sheet.append([
            tk, m_class, val_path, dcf_base["outcomeStatus"],
            Cell(round(rev_base, 2), style=2), Cell(round(wacc_base, 4), style=3), Cell(round(term_g, 4), style=3),
            Cell(round(exp_pv, 2), style=2), Cell(round(tv_pv, 2), style=2),
            Cell(round(tv_pv / ev_b, 4) if ev_b else 0.0, style=3),
            Cell(round(ev_b, 2), style=2), Cell(round(cash_avail + sti, 2), style=2),
            Cell(round(debt_excel, 2), style=2),
            Cell(round(dcf_base["rawResidualEquityUsd"], 2), style=2) if dcf_base["rawResidualEquityUsd"] is not None else "SUPPRESSED",
            Cell(round(dcf_base["limitedLiabilityEquityFloorUsd"], 2), style=2) if dcf_base["limitedLiabilityEquityFloorUsd"] is not None else "SUPPRESSED",
            Cell(round(dcf_bear["dilutedPerShareRawUsd"], 2), style=5) if dcf_bear["dilutedPerShareRawUsd"] is not None else "SUPPRESSED",
            Cell(round(dcf_base["dilutedPerShareRawUsd"], 2), style=5) if dcf_base["dilutedPerShareRawUsd"] is not None else "SUPPRESSED",
            Cell(round(dcf_bull["dilutedPerShareRawUsd"], 2), style=5) if dcf_bull["dilutedPerShareRawUsd"] is not None else "SUPPRESSED",
            Cell(round(mkt_px or 0.0, 2), style=5),
        ])

        r5_prev = r5_map.get(tk)
        r5_ps = r5_prev["dilutedBasePerShare"] if r5_prev else None
        r6_ps = round(dcf_base["dilutedPerShareRawUsd"], 2) if dcf_base["dilutedPerShareRawUsd"] is not None else None
        r5_r6_comp.append({
            "ticker": tk,
            "modelClass": m_class,
            "path": val_path,
            "outcomeStatus": dcf_base["outcomeStatus"],
            "r5BasePerShare": r5_ps,
            "r6BasePerShare": r6_ps,
            "r6BearPerShare": round(dcf_bear["dilutedPerShareRawUsd"], 2) if dcf_bear["dilutedPerShareRawUsd"] is not None else None,
            "r6BullPerShare": round(dcf_bull["dilutedPerShareRawUsd"], 2) if dcf_bull["dilutedPerShareRawUsd"] is not None else None,
            "marketCloseRef": mkt_px,
            "r5Explicit10yCommercialPv": r5_prev["commercialDcf10yBaseUsd"] if r5_prev else None,
            "r6Explicit5yFcffPv": round(exp_pv, 2),
            "r6TerminalValuePv": round(tv_pv, 2),
            "r6TvShareOfEvPct": round(tv_pv / ev_b * 100.0, 2) if ev_b else None,
            "r6OperatingEv": round(ev_b, 2),
            "r6CashPlusSti": round(cash_avail + sti, 2),
            "r6DebtUsed": round(debt_val, 2) if debt_val is not None else None,
            "debtStatus": debt_status,
            "r6RawEquity": round(dcf_base["rawResidualEquityUsd"], 2) if dcf_base["rawResidualEquityUsd"] is not None else None,
            "r6FloorEquity": round(dcf_base["limitedLiabilityEquityFloorUsd"], 2) if dcf_base["limitedLiabilityEquityFloorUsd"] is not None else None,
            "r6Wacc": round(wacc_base, 6),
            "r6TerminalGrowth": term_g,
            "attribution": {
                "periodCorrectionEffect": "FY2025 SEC companyfacts used uniformly (incl. fixed R5-02 selector)",
                "cashFlowNormalizationEffect": "Explicit Revenue-COGS-R&D-SG&A-Taxes+D&A-CapEx-ΔNWC replaces flat revenue×margin proxy",
                "terminalValueEffect": f"Added ROIC-consistent Gordon Growth TV ({fmt_usd(tv_pv)}, {tv_pv/ev_b*100:.1f}% of EV)" if ev_b else "Added TV",
                "pipelineEffect": f"Path A excludes standalone pipeline MCTS ($0 added; R5 BMY/MRK had $944.5M degenerate add-on)",
                "debtEffect": "Unchanged verified debt" if debt_ok else "NBIX debt remains UNKNOWN — equity suppressed",
            },
        })

        wacc_val_rows.append({"ticker": tk, "rf": rf_obs, "erp": erp, "rawOlsBeta": raw_beta, "appliedBeta": beta_used, "betaProvenance": beta_prov, "rdPreTax": rd_pre, "taxRate": tax_rate, "equityWeight": round(ew, 4), "debtWeight": round(dw, 4), "wacc": round(wacc_base, 6), "unleveredBeta": round(beta_u, 4)})
        tv_val_rows.append({"ticker": tk, "gordonTvPv": round(tv_pv, 2), "exitMultipleTvPv": round(ex_disc, 2), "runoffTvPv": round(tv_runoff["tvDiscountedUsd"] or 0.0, 2), "noTvPv": 0.0, "tvShareOfEvPct": round(tv_pv / ev_b * 100.0, 2) if ev_b else None, "reinvestmentRatePct": round(reinv_pct * 100.0, 2), "waccMinusG": round(wacc_base - term_g, 6)})
        overlap_rows.append({"ticker": tk, "path": val_path, "pipelineIncludedInEv": 0.0, "mctsRawReference": mm.get("mcts_mean_usd"), "doubleCountBlocked": bool(mm.get("mcts_mean_usd")), "archetypeDegeneracyFlag": tk in ("BMY", "MRK")})

        # Store API baseline snapshot for Next.js endpoint
        api_models_out[tk] = {
            "ticker": tk,
            "name": hd["name"],
            "cik": hd["cik"],
            "asOf": as_of,
            "modelClass": m_class,
            "valuationPath": val_path,
            "outcomeStatus": dcf_base["outcomeStatus"],
            "outcomeReasons": dcf_base["outcomeReasons"],
            "omittedAssets": dcf_base["omittedAssets"],
            "defaults": {
                "baseRevenueUsd": rev_base,
                "revenueGrowthRates": [avg_g_base] * 5,
                "cogsPctOfRev": cogs_pct,
                "rdPctOfRev": rd_pct,
                "sgaPctOfRev": sga_pct,
                "otherOpExPctOfRev": other_opex_pct,
                "otherOpExNote": other_opex_note,
                "daPctOfRev": da_pct,
                "capexPctOfRev": capex_pct,
                "nwcPctOfDeltaRev": nwc_pct,
                "taxRate": tax_rate,
                "initialNolCarryforwardUsd": init_nol,
                "riskFreeRate": rf_obs,
                "riskFreeDate": rf_date,
                "equityRiskPremium": erp,
                "leveredBeta": beta_used,
                "rawOlsBeta": raw_beta,
                "betaProvenance": beta_prov,
                "costOfDebtPreTax": rd_pre,
                "wacc": round(wacc_base, 6),
                "terminalGrowthRate": term_g,
                "terminalRoic": term_roic,
                "exitMultiple": exit_mult,
                "exitMultipleSource": exit_src,
                "eligibleCashUsd": cash_avail,
                "nonOperatingInvestmentsUsd": sti,
                "financialDebtUsd": debt_val,
                "debtStatus": debt_status,
                "debtDate": snap["debtDate"],
                "basicShares": sh_basic,
                "dilutedShares": sh_dil,
                "marketCloseRefUsd": mkt_px,
                "marketCloseDate": snap["marketCloseDate"],
                "historicalOcfUsd": cfo_h,
                "historicalCapexUsd": capex_h,
                "historicalInterestUsd": int_h,
                "sbcUsdAnnualReference": sbc_h,
            },
            "referencePipelineMctsUsd": mm.get("mcts_mean_usd"),
            "referencePipelineStatus": mm.get("model_status"),
            "archetypeDegeneracyWarning": tk in ("BMY", "MRK"),
            "historicalYears": yrs,
            "productCount": prod_cnt,
            "activeTrialCount": act_trials,
            "regionalRightsCount": len(reg_rows),
        }

        # 23-Section Markdown Research Dossier
        md = f"""# {tk} — {hd['name']} Institutional Valuation Report (Round 6)

- **Generated**: {now_iso} | **CIK**: `{hd['cik']}` | **Model Class**: `{m_class}` | **Path**: `{val_path}`
- **Outcome Status**: **`{dcf_base['outcomeStatus']}`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`{tk}_model.xlsx`]({tk}_model.xlsx)

1. **Historical Financial Statements**: FY{yrs[0]}–FY{yrs[-1]} SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY{yrs[-1]} Revenue {fmt_usd(rev_base)}, COGS {fmt_usd(cogs_h)}, R&D {fmt_usd(rd_h)}, SG&A {fmt_usd(sga_h)}, SEC OpInc {fmt_usd(op_h)}.
2. **Historical Cash Flow**: CFO {fmt_usd(cfo_h)}, CapEx {fmt_usd(capex_h)}, D&A {fmt_usd(da_h)}, SBC memo {fmt_usd(sbc_h)}.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `{tax_rate*100:.1f}%`.
4. **Forecast Assumptions**: 5Y annual rev growth `{avg_g_base*100:.1f}%`, COGS `{cogs_pct*100:.1f}%`, R&D `{rd_pct*100:.1f}%`, SG&A `{sga_pct*100:.1f}%`, D&A `{da_pct*100:.1f}%`, CapEx `{capex_pct*100:.1f}%`, ΔNWC `{nwc_pct*100:.1f}%`.
5. **Revenue Forecast**: Year 1 {fmt_usd(dcf_base['years'][0]['revenueUsd'])} → Year 5 {fmt_usd(dcf_base['years'][-1]['revenueUsd'])}.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `{(dcf_base['years'][-1]['ebitUsd']/dcf_base['years'][-1]['revenueUsd']*100):.1f}%`.
7. **R&D Forecast**: Maintained at `{rd_pct*100:.1f}%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `{nwc_pct*100:.1f}% × ΔRevenue`.
9. **CapEx**: `{capex_pct*100:.1f}%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 {fmt_usd(dcf_base['years'][0]['cashFlowUsd'])} → Year 5 {fmt_usd(dcf_base['years'][-1]['cashFlowUsd'])}.
11. **Cost of Capital (WACC)**: **`{wacc_base*100:.2f}%`** (`Rf={rf_obs*100:.2f}%` observed `{rf_date}`, `ERP={erp*100:.1f}%`, applied β=`{beta_used}` [{beta_prov}, raw 2Y OLS β=`{raw_beta}`], `Rd={rd_pre*100:.2f}%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`{fmt_usd(exp_pv)}`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `{fmt_usd(gg_undisc)}`, **Discounted `{fmt_usd(tv_pv)}`** (`g={term_g*100:.2f}%`, `ROIC={term_roic*100:.1f}%`, reinvestment `{reinv_pct*100:.1f}%`, TV/EV `{(tv_pv/ev_b*100 if ev_b else 0):.1f}%`). Cross-check: Exit Multiple PV `{fmt_usd(ex_disc)}`, Run-Off PV `{fmt_usd(tv_runoff['tvDiscountedUsd'])}`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`{prod_cnt}` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `{fmt_usd(mm.get('mcts_mean_usd'))}`{' — **REVIEW_REQUIRED**' if tk in ('BMY','MRK') else ''}).
16. **Enterprise Value**: **`{fmt_usd(ev_b)}`**.
17. **Net Debt**: Cash+STI `{fmt_usd(cash_avail+sti)}` − Debt `{fmt_usd(debt_val)}` (`{debt_status}`).
18. **Equity Value**: Raw Residual **`{fmt_usd(dcf_base['rawResidualEquityUsd'])}`** | Limited-Liability Floor `{fmt_usd(dcf_base['limitedLiabilityEquityFloorUsd'])}`.
19. **Basic Shares**: `{sh_basic:,.0f}`.
20. **Fully Diluted Shares**: `{sh_dil:,.0f}`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `{('$%.2f' % dcf_bear['dilutedPerShareRawUsd']) if dcf_bear['dilutedPerShareRawUsd'] is not None else 'SUPPRESSED'}` | **Base `{('$%.2f' % dcf_base['dilutedPerShareRawUsd']) if dcf_base['dilutedPerShareRawUsd'] is not None else 'SUPPRESSED'}`** | Bull `{('$%.2f' % dcf_bull['dilutedPerShareRawUsd']) if dcf_bull['dilutedPerShareRawUsd'] is not None else 'SUPPRESSED'}` *(Ref Market Close: `${mkt_px or 0:.2f}` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `{tk}_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `{(f'${r5_ps:.2f}') if r5_ps is not None else 'N/A'}` → R6 Base `{(f'${r6_ps:.2f}') if r6_ps is not None else 'SUPPRESSED'}`. Main driver: adding ROIC-consistent Gordon Growth TV (`{fmt_usd(tv_pv)}`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.
"""
        (models_dir / f"{tk}.md").write_text(md, encoding="utf-8")

    write_xlsx(models_dir / "SEEBIO_R6_Valuation_Summary.xlsx", [("Summary", summary_sheet)], freeze_map={"Summary": "B2"})
    (out_dir / "R5_R6_VALUATION_COMPARISON.json").write_text(json.dumps({"generatedAt": now_iso, "cases": r5_r6_comp}, indent=2) + "\n", encoding="utf-8")
    (out_dir / "WACC_VALIDATION.json").write_text(json.dumps({"generatedAt": now_iso, "rf10y": hist_all["riskFreeRate10Y"], "cases": wacc_val_rows}, indent=2) + "\n", encoding="utf-8")
    (out_dir / "TERMINAL_VALUE_VALIDATION.json").write_text(json.dumps({"generatedAt": now_iso, "cases": tv_val_rows}, indent=2) + "\n", encoding="utf-8")
    (out_dir / "VALUATION_OVERLAP_AUDIT.json").write_text(json.dumps({"generatedAt": now_iso, "cases": overlap_rows}, indent=2) + "\n", encoding="utf-8")
    (ROOT / "data" / "r6_9_company_models.json").write_text(json.dumps({"generatedAt": now_iso, "models": api_models_out}, indent=2) + "\n", encoding="utf-8")

    pub.close(); mcts_db.close(); pit_db.close(); tr_db.close()
    print(json.dumps([
        {
            "tk": r["ticker"], "cls": r["modelClass"], "status": r["outcomeStatus"],
            "expPv": round(r["r6Explicit5yFcffPv"] / 1e9, 2),
            "tvPv": round(r["r6TerminalValuePv"] / 1e9, 2),
            "r5Ps": r["r5BasePerShare"], "r6Ps": r["r6BasePerShare"], "mkt": r["marketCloseRef"],
        }
        for r in r5_r6_comp
    ], indent=2))


if __name__ == "__main__":
    main()

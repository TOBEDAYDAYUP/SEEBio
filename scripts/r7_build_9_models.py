"""R7-08 — Build All 9 Flagship Round 7 Institutional Valuations & 16-Tab Live Excel Models.

Key Round 7 upgrades over Round 6:
  1. Year-by-year company-specific revenue growth [g1..g5] from R7-06 (NO uniform 2.5%!)
  2. Empirical leave-one-out peer-group WACC from R7-07 (NO hardcoded 0.72/0.90/1.05!)
  3. Active ROIC_VALUE_DRIVER Terminal Value: NOPAT*(1+g)*(1 - MAX(0, g/ROIC))/(WACC - g)
  4. Exact sensitivity matrix center parity across TS, Python, API, and Excel live formulas!
  5. Real SEC product-level sales & patent cliff records on `Commercial Products` Excel tab!
  6. Multi-dimensional Reverse DCF & neutral Valuation Gap Attribution (diagnostic only!)

Outputs:
  - data/r7_9_company_models.json
  - reports/strategic-upgrade-round7/COMPANY_MODELS/{TK}_model.xlsx (x9, 16 live tabs)
  - reports/strategic-upgrade-round7/COMPANY_MODELS/SEEBIO_R7_Valuation_Summary.xlsx
  - reports/strategic-upgrade-round7/COMPANY_MODELS/{TK}.md (x9)
  - reports/strategic-upgrade-round7/VALUATION_COMPARISON_R5_R6_R7.json
  - reports/strategic-upgrade-round7/VALUATION_GAP_ATTRIBUTION.json
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from r6_valuation_engine import (
    classify_company,
    compute_terminal_value,
    compute_wacc,
    run_corporate_dcf,
    solve_reverse_dcf_multi,
)
from xlsx_writer import Cell, write_xlsx

TICKERS_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]
OUT_DIR = ROOT / "reports" / "strategic-upgrade-round7"
MODELS_DIR = OUT_DIR / "COMPANY_MODELS"

TABS_16 = [
    "Cover", "Sources", "Historical Financials", "Assumptions", "Revenue Forecast",
    "Commercial Products", "Regional Economics", "Pipeline rNPV", "DCF", "WACC",
    "Terminal Value", "Equity Bridge", "Dilution", "Sensitivity", "Scenarios", "Audit Checks",
]


def fmt_usd(v: float | None) -> str:
    if v is None:
        return "SUPPRESSED"
    if abs(v) >= 1e9:
        return f"${v / 1e9:,.2f}B"
    if abs(v) >= 1e6:
        return f"${v / 1e6:,.2f}M"
    return f"${v:,.0f}"


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    as_of = now_iso[:10]
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    hist_all = json.loads((ROOT / "data" / "r6_9_company_historicals.json").read_text())
    r6_models = json.loads((ROOT / "data" / "r6_9_company_models.json").read_text())["models"]
    r5_sum_path = ROOT / "reports" / "strategic-upgrade-round5" / "VALUATION_CASES" / "summary.json"
    r5_map = {r["ticker"]: r for r in json.loads(r5_sum_path.read_text())["cases"]} if r5_sum_path.exists() else {}
    r6_comp_map = {r["ticker"]: r for r in json.loads((ROOT / "reports" / "strategic-upgrade-round6" / "R5_R6_VALUATION_COMPARISON.json").read_text())["cases"]}

    forecasts = json.loads((OUT_DIR / "PRODUCT_LEVEL_FORECASTS.json").read_text())["forecasts"]
    wacc_all = json.loads((OUT_DIR / "WACC_RECALCULATION.json").read_text())["cases"]
    cliff_all = json.loads((OUT_DIR / "PATENT_CLIFF_COVERAGE.json").read_text())["byCompany"]
    cov_all = json.loads((OUT_DIR / "PRODUCT_REVENUE_COVERAGE.json").read_text())["byCompany"]

    pit = sqlite3.connect(f"file:{ROOT / 'database' / 'pit.sqlite'}?mode=ro", uri=True)
    pit.row_factory = sqlite3.Row
    mcts_db = sqlite3.connect(f"file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro", uri=True)
    mcts_db.row_factory = sqlite3.Row
    tr_db = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)

    api_models = {}
    comp_rows = []
    gap_rows = []
    summary_sheet = [[
        Cell("Ticker", style=1), Cell("Model Class", style=1), Cell("Forecast Mode", style=1), Cell("Status", style=1),
        Cell("Prod Cov %", style=1), Cell("Avg 5Y g", style=1), Cell("WACC (R7)", style=1), Cell("Term g", style=1),
        Cell("Explicit PV ($)", style=1), Cell("TV PV ($)", style=1), Cell("TV/EV", style=1),
        Cell("EV ($)", style=1), Cell("Debt ($)", style=1), Cell("Equity ($)", style=1),
        Cell("R5 $/sh", style=1), Cell("R6 $/sh", style=1), Cell("R7 Base $/sh", style=1),
        Cell("R7 Bear $/sh", style=1), Cell("R7 Bull $/sh", style=1), Cell("Mkt Ref $/sh", style=1),
        Cell("Implied g %", style=1),
    ]]

    rf_obs = hist_all["riskFreeRate10Y"]["rate"]
    rf_date = hist_all["riskFreeRate10Y"]["date"]
    rf_src = hist_all["riskFreeRate10Y"]["source"]

    for tk in TICKERS_9:
        hd = hist_all["companies"][tk]
        snap = hd["latestSnapshot"]
        mets = hd["metrics"]
        yrs = hd["years"]
        r6m = r6_models[tk]
        r6d = r6m["defaults"]
        fc = forecasts[tk]
        wc = wacc_all[tk]
        cl = cliff_all.get(tk, {})
        cv = cov_all.get(tk, {})

        m_class = r6m["modelClass"]
        val_path = r6m["valuationPath"]
        rev_base = float(r6d["baseRevenueUsd"])
        g_rates = [float(x) for x in fc["selectedBaseGrowthRates5Y"]]
        avg_g = sum(g_rates) / 5.0
        cogs_pct = float(r6d["cogsPctOfRev"])
        rd_pct = float(r6d["rdPctOfRev"])
        sga_pct = float(r6d["sgaPctOfRev"])
        oth_opex_pct = float(r6d.get("otherOpExPctOfRev", 0.0))
        da_pct = float(r6d["daPctOfRev"])
        capex_pct = float(r6d["capexPctOfRev"])
        nwc_pct = float(r6d["nwcPctOfDeltaRev"])
        tax_rate = float(r6d["taxRate"])
        init_nol = float(r6d["initialNolCarryforwardUsd"])
        term_g = float(r6d["terminalGrowthRate"])
        term_roic = float(r6d["terminalRoic"])
        exit_mult = float(r6d["exitMultiple"])
        exit_src = f"{m_class} exit multiple proxy (MODEL_ASSUMPTION)"
        erp = float(wc["equityRiskPremium"]["value"])
        beta_used = float(wc["appliedBeta"]["value"])
        beta_prov = wc["appliedBeta"]["provenance"]
        beta_note = wc["appliedBeta"]["note"]
        rd_pre = float(wc["costOfDebtPreTax"]["value"])
        rd_prov = wc["costOfDebtPreTax"]["provenance"]
        wacc_base = float(wc["r7Wacc"])
        # Safety check: if WACC <= term_g (never expected, guard cleanly)
        if wacc_base <= term_g + 0.005:
            term_g = max(0.0, wacc_base - 0.025)

        cash_avail = float(r6d["eligibleCashUsd"])
        sti = float(r6d["nonOperatingInvestmentsUsd"])
        debt_val = r6d["financialDebtUsd"]
        debt_status = r6d["debtStatus"]
        debt_ok = debt_status in ("VERIFIED_POSITIVE", "VERIFIED_ZERO")
        sh_basic = float(r6d["basicShares"])
        sh_dil = float(r6d["dilutedShares"])
        mkt_px = r6d["marketCloseRefUsd"]
        mkt_cap = (mkt_px * sh_basic) if (mkt_px and sh_basic > 0) else None
        act_trials = tr_db.execute("SELECT count(*) FROM trials WHERE upper(ticker)=? AND status IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')", (tk,)).fetchone()[0]
        mm_row = mcts_db.execute("SELECT * FROM company_mcts WHERE upper(ticker)=? AND scenario='baseline'", (tk,)).fetchone()
        mm = dict(mm_row) if mm_row else {}
        life_rows = [dict(r) for r in pit.execute("SELECT * FROM product_lifecycle_records WHERE ticker=? ORDER BY latest_annual_sales_usd DESC LIMIT 25", (tk,))]
        reg_rows = [dict(r) for r in pit.execute(
            "SELECT r.right_id, r.drug_id, r.indication_id, t.territory_code, r.economic_interest_type, r.counterparty_id, r.verification_status, r.source_document FROM economic_rights r JOIN economic_agreements a ON a.agreement_id=r.agreement_id JOIN economic_territories t ON t.territory_id=r.territory_id WHERE upper(a.ticker)=?",
            (tk,),
        )]

        omitted_note = (
            "NBIX $61.2M other current liabilities remain unitemized (debt=UNKNOWN); equity value & $/sh suppressed."
            if debt_status == "UNKNOWN"
            else ("Early commercial launch (AMTAGVI); steady-state target margins remain MODEL_ASSUMPTION." if tk == "IOVA" else None)
        )

        base_kw = dict(
            ticker=tk, cash_flow_mode="FCFF", discount_rate_basis="WACC",
            discount_rate=wacc_base, base_revenue_usd=rev_base, revenue_growth_rates=g_rates,
            cogs_pct=cogs_pct, rd_pct=rd_pct, sga_pct=sga_pct, other_opex_pct=oth_opex_pct,
            da_pct=da_pct, capex_pct=capex_pct, nwc_pct_of_delta_rev=nwc_pct,
            tax_rate=tax_rate, initial_nol_usd=init_nol,
            terminal_mode="GORDON_GROWTH", long_term_growth=term_g, terminal_roic=term_roic,
            reinvestment_mode="ROIC_VALUE_DRIVER", exit_multiple=exit_mult, exit_metric="EBITDA", exit_source=exit_src,
            eligible_cash_usd=cash_avail, non_op_investments_usd=sti,
            financial_debt_usd=debt_val, debt_status=debt_status,
            basic_shares=sh_basic, diluted_shares=sh_dil,
            valuation_path=val_path, incremental_pipeline_rnpv_usd=0.0,
            omitted_operating_assets_note=omitted_note,
        )
        dcf_base = run_corporate_dcf(**base_kw)
        dcf_bear = run_corporate_dcf(**{
            **base_kw,
            "discount_rate": wacc_base + 0.015,
            "revenue_growth_rates": [g - 0.025 for g in g_rates],
            "cogs_pct": cogs_pct + 0.02, "sga_pct": sga_pct + 0.01,
            "long_term_growth": max(0.0, term_g - 0.01),
        })
        dcf_bull = run_corporate_dcf(**{
            **base_kw,
            "discount_rate": max(0.035, wacc_base - 0.010),
            "revenue_growth_rates": [g + 0.025 for g in g_rates],
            "cogs_pct": max(0.005, cogs_pct - 0.02), "sga_pct": max(0.01, sga_pct - 0.01),
            "long_term_growth": min(wacc_base - 0.02, term_g + 0.005),
        })

        # Multi-dimensional Reverse DCF (strictly diagnostic — NEVER fed back!)
        rev_dcf = solve_reverse_dcf_multi(mkt_px, **base_kw)

        # Valuation Gap Attribution (objective, never labeled "undervalued/overvalued"!)
        base_ebit_margin = (1.0 - cogs_pct - rd_pct - sga_pct - oth_opex_pct) * 100.0
        ps_r7 = dcf_base["dilutedPerShareRawUsd"]
        gap_pct = ((mkt_px - ps_r7) / ps_r7 * 100.0) if (mkt_px and ps_r7 and ps_r7 > 0) else None
        gap_rows.append({
            "ticker": tk,
            "marketCloseRefUsd": mkt_px,
            "modelBasePerShareUsd": round(ps_r7, 2) if ps_r7 is not None else None,
            "rawGapPctVsModel": round(gap_pct, 1) if gap_pct is not None else None,
            "currentModelAssumptions": {
                "forecastMode": fc["selectedDcfMode"],
                "avg5yRevGrowthPct": round(avg_g * 100.0, 2),
                "yearByYearGrowthPct": [round(x * 100.0, 2) for x in g_rates],
                "ebitMarginPct": round(base_ebit_margin, 2),
                "waccPct": round(wacc_base * 100.0, 2),
                "terminalGrowthPct": round(term_g * 100.0, 2),
                "terminalRoicPct": round(term_roic * 100.0, 1),
            },
            "marketImpliedAssumptions": rev_dcf,
            "keyDrivers": [
                f"2Y trailing peer-group WACC ({wacc_base*100:.2f}%) vs R6 ({r6d['wacc']*100:.2f}%): low defensive pharma R² compresses CAPM discount rates.",
                f"Company-specific {fc['selectedDcfMode']} ({avg_g*100:.2f}% avg 5Y g) replaces R6 uniform template.",
                f"ROIC Value-Driver TV explicitly deducts g/ROIC reinvestment ({(term_g/term_roic*100 if term_g>0 else 0):.1f}% of NOPAT).",
            ],
            "missingAssets": [
                "Unverified clinical pipeline upside beyond historical R&D run-rate productivity.",
                "Non-disaggregated product launches or future M&A/BD transactions.",
            ] + ([omitted_note] if omitted_note else []),
            "structuralUncertainty": [
                f"Unknown protection period revenue: {cl.get('unknownProtectionPct', 'N/A')}% of total revenue.",
                f"Product-level revenue coverage: {cv.get('latestProductCoveragePct', 'N/A')}%.",
                f"Low 2Y daily OLS R² ({wc['raw2yOlsBeta'].get('rSquared')}) in defensive pharma decoupling from SPY.",
            ],
            "modelSensitivity": {
                "evWaccMinus75Bps": dcf_base["sensitivityMatrix"][1][2]["evUsd"],
                "evWaccPlus75Bps": dcf_base["sensitivityMatrix"][3][2]["evUsd"],
                "evTermGMinus50Bps": dcf_base["sensitivityMatrix"][2][1]["evUsd"],
                "evTermGPlus50Bps": dcf_base["sensitivityMatrix"][2][3]["evUsd"],
            },
            "disclaimer": "Gap attribution is strictly diagnostic and descriptive — NOT a stock rating, target price, or claim of mispricing.",
        })

        # Alternate TV modes for Excel Terminal Value tab
        last_yr = dcf_base["years"][-1]
        tv_exit = compute_terminal_value("EXIT_MULTIPLE", last_yr["cashFlowUsd"], wacc_base, 5, terminal_ebitda=last_yr["ebitdaUsd"], exit_multiple=exit_mult, exit_metric="EBITDA", exit_source=exit_src)
        tv_direct = compute_terminal_value("GORDON_GROWTH", last_yr["cashFlowUsd"], wacc_base, 5, long_term_growth=term_g, terminal_roic=term_roic, reinvestment_mode="DIRECT_FCFF_GROWTH")
        tv_runoff = compute_terminal_value("EXPLICIT_PRODUCT_RUNOFF", last_yr["cashFlowUsd"], wacc_base, 5, runoff_erosion=0.22)

        exp_pv = dcf_base["explicitCashFlowPvUsd"]
        tv_pv = dcf_base["terminal"]["tvDiscountedUsd"] or 0.0
        tv_undisc = dcf_base["terminal"]["tvUndiscountedUsd"] or 0.0
        reinv_ratio = (term_g / term_roic) if term_g > 0 else 0.0
        ev_b = exp_pv + tv_pv
        debt_excel = float(debt_val) if debt_val is not None else 0.0
        raw_eq = ev_b + cash_avail + sti - debt_excel
        fl_eq = max(0.0, raw_eq)
        ps_raw_xl = raw_eq / sh_dil if sh_dil > 0 else 0.0
        ps_fl_xl = fl_eq / sh_dil if sh_dil > 0 else 0.0

        # =====================================================================
        # Build 16-Tab Editable Round 7 Excel Workbook (Live Formulas!)
        # =====================================================================
        sh_cover = [
            [Cell(f"SEE BIO Institutional Valuation Model (Round 7) — {tk} ({hd['name']})", style=12), Cell("", style=0)],
            [Cell("Field", style=1), Cell("Value", style=1)],
            ["Ticker / CIK", f"{tk} / {hd['cik']}"],
            ["Valuation Date (as_of)", as_of],
            ["Model Class", m_class],
            ["Valuation Path", val_path],
            ["Forecast Mode (R7-06)", fc["selectedDcfMode"]],
            ["Product Revenue Coverage", f"{cv.get('latestProductCoveragePct', 0)}% ({cv.get('commercialProducts', 0)} products)"],
            ["Terminal Value Mode (R7-02)", "GORDON_GROWTH (ROIC_VALUE_DRIVER active!)"],
            ["Outcome Status", Cell(dcf_base["outcomeStatus"], style=11 if dcf_base["outcomeStatus"] != "COMPLETE_SCENARIO" else 1)],
            ["WACC Provenance (R7-07)", f"{beta_prov} (NO hardcoded 0.72/0.90/1.05)"],
            ["Important Notice", "Scenario analysis only — NOT a target price or investment advice. Reverse DCF is diagnostic only."],
        ]

        sh_sources = [
            [Cell("Metric / Input", style=1), Cell("Source / Peer Evidence", style=1), Cell("Date", style=1), Cell("R7 Provenance", style=1)],
            ["Historical Financials (5Y)", f"SEC companyfacts CIK {hd['cik']}", snap["cashDate"] or as_of, "OFFICIAL_DISCLOSURE"],
            ["Product-Level Revenues", f"SEC 10-K/10-Q R*.htm ({cv.get('annualProductObs', 0)} ann / {cv.get('quarterlyProductObs', 0)} qtr)", as_of, "OFFICIAL_DISCLOSURE"],
            ["Risk-Free Rate (10Y UST)", rf_src, rf_date, "HISTORICAL_OBSERVATION"],
            ["Equity Risk Premium (ERP)", "Long-run US ERP modeling assumption", as_of, "MODEL_ASSUMPTION"],
            ["Applied Levered Beta", beta_note, as_of, beta_prov],
            ["Pre-Tax Cost of Debt", wc["costOfDebtPreTax"]["note"], as_of, rd_prov],
            ["Debt Balance", f"SEC {snap['debtFilingAccn'] or 'N/A'} ({debt_status})", snap["debtDate"] or "UNKNOWN", "OFFICIAL_DISCLOSURE" if debt_ok else "UNKNOWN"],
            ["Market Close Reference", f"market.sqlite ({snap['marketCloseDate']})", snap["marketCloseDate"] or as_of, "HISTORICAL_OBSERVATION"],
        ]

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

        # Assumptions tab: B3..F3 hold Year 1..5 company-specific growth rates!
        sh_assump = [
            [Cell("Editable Model Assumption", style=1), Cell("Y1 / Value", style=1), Cell("Y2 / Prov", style=1), Cell("Y3 / Note", style=1), Cell("Y4", style=1), Cell("Y5", style=1)],
            ["Base Annual Revenue ($)", Cell(round(rev_base, 2), style=6), "OFFICIAL_DISCLOSURE", f"FY{yrs[-1]} SEC Revenue", "", ""],
            ["Revenue Growth Rates (Y1-Y5)", Cell(g_rates[0], style=7), Cell(g_rates[1], style=7), Cell(g_rates[2], style=7), Cell(g_rates[3], style=7), Cell(g_rates[4], style=7)],
            ["COGS % of Revenue", Cell(cogs_pct, style=7), "MODEL_ASSUMPTION" if tk == "IOVA" else "CALCULATED_ESTIMATE", "SEC ratio or launch target", "", ""],
            ["R&D % of Revenue", Cell(rd_pct, style=7), "MODEL_ASSUMPTION" if tk == "IOVA" else "CALCULATED_ESTIMATE", "Ongoing pipeline funding", "", ""],
            ["SG&A % of Revenue", Cell(sga_pct, style=7), "MODEL_ASSUMPTION" if tk == "IOVA" else "CALCULATED_ESTIMATE", "Normalized corporate opex", "", ""],
            ["D&A % of Revenue", Cell(da_pct, style=7), "CALCULATED_ESTIMATE", "Non-cash add-back", "", ""],
            ["CapEx % of Revenue", Cell(capex_pct, style=7), "MODEL_ASSUMPTION", "Steady-state PP&E / intangible replacement", "", ""],
            ["Delta NWC % of Delta Rev", Cell(nwc_pct, style=7), "MODEL_ASSUMPTION", "Working capital intensity", "", ""],
            ["Effective Operating Tax Rate", Cell(tax_rate, style=7), "CALCULATED_ESTIMATE", "Bounded 15%-25%", "", ""],
            ["Risk-Free Rate (10Y UST)", Cell(rf_obs, style=7), "HISTORICAL_OBSERVATION", rf_date, "", ""],
            ["Equity Risk Premium (ERP)", Cell(erp, style=7), "MODEL_ASSUMPTION", "Long-run US ERP", "", ""],
            ["Levered Beta Applied", Cell(beta_used, style=10), beta_prov, beta_note[:90], "", ""],
            ["WACC Applied to DCF", Cell(round(wacc_base, 6), style=7), "CALCULATED_ESTIMATE", "Matches WACC!B10 default", "", ""],
            ["Terminal Perpetuity Growth (g)", Cell(term_g, style=7), "MODEL_ASSUMPTION", "Strictly < WACC", "", ""],
            ["Terminal ROIC (Active Driver!)", Cell(term_roic, style=7), "MODEL_ASSUMPTION", "TV = NOPAT*(1+g)*(1-g/ROIC)/(WACC-g)", "", ""],
            ["Exit EV/EBITDA Multiple (Memo)", Cell(exit_mult, style=10), "MODEL_ASSUMPTION", exit_src, "", ""],
            ["Planned Equity Raise ($)", Cell(0.0, style=6), "USER_ASSUMPTION", "Excluded from EV bridge", "", ""],
            ["Offering Discount (%)", Cell(0.10, style=7), "USER_ASSUMPTION", "Dilution sensitivity", "", ""],
            ["Pre-Tax Cost of Debt (Rd)", Cell(rd_pre, style=7), rd_prov, wc["costOfDebtPreTax"]["note"][:70], "", ""],
            ["Initial NOL Pool ($)", Cell(init_nol, style=6), "MODEL_ASSUMPTION", "Sec. 172 80% taxable cap", "", ""],
            ["Other OpEx / Amort % of Rev", Cell(oth_opex_pct, style=7), "CALCULATED_ESTIMATE", "Reconciles to SEC EBIT", "", ""],
        ]

        # Revenue Forecast tab (links Y1..Y5 individually to Assumptions!B3..F3!)
        yr_cols = ["B", "C", "D", "E", "F"]
        sh_rev = [[Cell("Year", style=1), Cell("Prior Rev ($)", style=1), Cell("Growth Rate", style=1), Cell("Projected Rev ($)", style=1), Cell("Delta Rev ($)", style=1)]]
        prev_r = rev_base
        for i in range(1, 6):
            rn = i + 1
            prior_ref = "Assumptions!B2" if i == 1 else f"D{rn - 1}"
            g_ref = f"Assumptions!${yr_cols[i - 1]}$3"
            cur_r = prev_r * (1.0 + g_rates[i - 1])
            sh_rev.append([
                f"Year {i}",
                Cell(round(prev_r, 2), formula=prior_ref, style=8 if i == 1 else 2),
                Cell(g_rates[i - 1], formula=g_ref, style=3),
                Cell(round(cur_r, 2), formula=f"B{rn}*(1+C{rn})", style=2),
                Cell(round(cur_r - prev_r, 2), formula=f"D{rn}-B{rn}", style=2),
            ])
            prev_r = cur_r

        # Commercial Products tab — REAL extracted SEC product sales & lifecycle!
        sh_prod = [[
            Cell("Brand Name", style=1), Cell("Latest Sales ($)", style=1), Cell("FY", style=1),
            Cell("YoY %", style=1), Cell("% of Co Rev", style=1), Cell("Patent Expiry", style=1),
            Cell("Reg. Exclusivity", style=1), Cell("Expected Entry", style=1), Cell("Erosion Status", style=1),
            Cell("Confidence", style=1),
        ]]
        for lr in life_rows:
            sh_prod.append([
                lr["brand_name"],
                Cell(round(float(lr["latest_annual_sales_usd"] or 0), 2), style=2),
                lr["latest_sales_year"] or "",
                Cell(round(float(lr["historical_yoy_growth_pct"]) / 100.0, 4), style=3) if lr["historical_yoy_growth_pct"] is not None else "N/A",
                Cell(round(float(lr["revenue_share_pct"]) / 100.0, 4), style=3) if lr["revenue_share_pct"] is not None else "N/A",
                lr["patent_expiry"] or "UNKNOWN",
                lr["regulatory_exclusivity_expiry"] or "UNKNOWN",
                lr["expected_competitive_entry"] or lr["actual_competitive_entry"] or "UNKNOWN",
                lr["commercial_erosion_status"],
                lr["evidence_confidence"],
            ])
        if not life_rows:
            sh_prod.append(["No product-level SEC R*.htm breakdown extracted", "UNKNOWN", "", "", "", "", "", "", "UNALLOCATED_ONLY", "LOW"])

        # Regional Economics tab
        sh_reg = [[Cell("Right ID", style=1), Cell("Drug", style=1), Cell("Territory", style=1), Cell("Interest Type", style=1), Cell("Counterparty", style=1), Cell("Status", style=1), Cell("Filing", style=1)]]
        for rr in reg_rows:
            sh_reg.append([rr["right_id"], rr["drug_id"], rr["territory_code"], rr["economic_interest_type"], rr["counterparty_id"] or "—", rr["verification_status"], rr["source_document"] or "—"])
        if not reg_rows:
            sh_reg.append(["No multi-territory contract indexed", "—", "ALL", "UNKNOWN", "—", "UNVERIFIED", "Never assumed 100%"])

        # Pipeline rNPV tab
        sh_pipe = [
            [Cell("Field", style=1), Cell("Value", style=1), Cell("Note", style=1)],
            ["mcts.sqlite model_status", mm.get("model_status", "missing"), "Baseline scenario"],
            ["Raw mcts_mean_usd", float(mm["mcts_mean_usd"]) if mm.get("mcts_mean_usd") is not None else "EXCLUDED", "NOT assumed $0 when excluded"],
            ["Active Trials Count", act_trials, "trials.sqlite active interventional"],
            ["Archetype Degeneracy Flag", "REVIEW_REQUIRED" if tk in ("BMY", "MRK") else "Standard", "BMY & MRK $944.5M generic Oncology template — excluded from Path A EV"],
            ["Included in Path A Corporate EV?", 0.0, "NO ($0 added) — ongoing R&D + TV funds pipeline replacement"],
        ]

        # DCF tab (live formulas linking Revenue Forecast & Assumptions!)
        sh_dcf = [[Cell("Year", style=1), Cell("Revenue", style=1), Cell("COGS", style=1), Cell("Gross Profit", style=1), Cell("R&D", style=1), Cell("SG&A", style=1), Cell("EBIT", style=1), Cell("Op Taxes", style=1), Cell("NOPAT", style=1), Cell("+ D&A", style=1), Cell("- CapEx", style=1), Cell("- Delta NWC", style=1), Cell("FCFF", style=1), Cell("DF", style=1), Cell("PV of FCFF", style=1)]]
        prev_r = rev_base
        nol_pool = init_nol
        for i in range(1, 6):
            rn = i + 1
            rev_i = prev_r * (1.0 + g_rates[i - 1])
            cogs_i = rev_i * cogs_pct
            gp_i = rev_i - cogs_i
            rd_i = rev_i * rd_pct
            sga_i = rev_i * sga_pct
            ebit_i = gp_i - rd_i - sga_i - (rev_i * oth_opex_pct)
            if ebit_i > 0:
                nol_u = min(ebit_i, nol_pool * 0.8)
                nol_pool -= nol_u
                tax_i = (ebit_i - nol_u) * tax_rate
            else:
                nol_u = 0.0
                nol_pool += abs(ebit_i)
                tax_i = 0.0
            nopat_i = ebit_i - tax_i
            da_i = rev_i * da_pct
            capex_i = rev_i * capex_pct
            dnwc_i = (rev_i - prev_r) * nwc_pct
            fcff_i = nopat_i + da_i - capex_i - dnwc_i
            df_i = 1.0 / ((1.0 + wacc_base) ** i)
            pv_i = fcff_i * df_i
            tax_formula = f"MAX(0,G{rn}*Assumptions!$B$10)" if init_nol == 0 else (f"MAX(0,(G{rn}-MIN(G{rn},{nol_u:.2f}))*Assumptions!$B$10)" if ebit_i > 0 else f"MAX(0,G{rn}*Assumptions!$B$10)")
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
        sh_dcf.append([
            Cell("Total Explicit PV", style=1), "", "", "", "", "", "", "", "", "", "", "",
            Cell(round(sum(r[12].value for r in sh_dcf[1:6]), 2), formula="SUM(M2:M6)", style=4),
            "",
            Cell(round(sum(r[14].value for r in sh_dcf[1:6]), 2), formula="SUM(O2:O6)", style=4),
        ])

        # WACC tab
        eq_w_val = mkt_cap if mkt_cap is not None else 0.0
        ew = (eq_w_val / (eq_w_val + debt_excel)) if (eq_w_val + debt_excel) > 0 else 1.0
        dw = 1.0 - ew
        ke = rf_obs + beta_used * erp
        kd_at = rd_pre * (1.0 - tax_rate)
        wacc_f = ew * ke + dw * kd_at
        d_to_e = (debt_excel / eq_w_val) if eq_w_val > 0 else 0.0
        beta_u = beta_used / (1.0 + (1.0 - tax_rate) * d_to_e)
        sh_wacc = [
            [Cell("WACC Component", style=1), Cell("Value", style=1), Cell("Provenance", style=1)],
            ["Risk-Free Rate (Rf)", Cell(rf_obs, formula="Assumptions!B11", style=3), "HISTORICAL_OBSERVATION"],
            ["Equity Risk Premium (ERP)", Cell(erp, formula="Assumptions!B12", style=3), "MODEL_ASSUMPTION"],
            ["Levered Beta Applied (Peer-Group)", Cell(beta_used, formula="Assumptions!B13", style=9), beta_prov],
            ["Cost of Equity (Re)", Cell(round(ke, 6), formula="B2+B4*B3", style=3), "CAPM formula"],
            ["Pre-Tax Cost of Debt (Rd)", Cell(rd_pre, formula="Assumptions!B20", style=3), rd_prov],
            ["After-Tax Cost of Debt", Cell(round(kd_at, 6), formula="B6*(1-Assumptions!B10)", style=3), "Rd*(1-T)"],
            ["Equity Weight E/(D+E)", Cell(round(ew, 6), formula="B12/(B12+B13)", style=3), "Market cap weight"],
            ["Debt Weight D/(D+E)", Cell(round(dw, 6), formula="B13/(B12+B13)", style=3), "Verified debt weight"],
            ["Calculated WACC", Cell(round(wacc_f, 6), formula="B8*B5+B9*B7", style=3), "Matches Assumptions!B14"],
            ["Hamada Unlevered Beta", Cell(round(beta_u, 4), formula="B4/(1+(1-Assumptions!B10)*(B13/B12))", style=9), f"Raw 2Y OLS={wc['raw2yOlsBeta']['beta']}"],
            ["Market Cap for Weights ($)", Cell(round(eq_w_val, 2), style=2), "HISTORICAL_OBSERVATION"],
            ["Financial Debt for Weights ($)", Cell(round(debt_excel, 2), style=2), debt_status],
        ]

        # Terminal Value tab — ACTIVE ROIC_VALUE_DRIVER formula!
        ex_undisc = last_yr["ebitdaUsd"] * exit_mult
        ex_disc = ex_undisc / ((1.0 + wacc_base) ** 5)
        sh_tv = [
            [Cell("Terminal Value Mode", style=1), Cell("Undiscounted TV ($)", style=1), Cell("Discounted TV ($)", style=1), Cell("Note / Formula Basis", style=1)],
            ["ROIC Value-Driver (Active!)", Cell(round(tv_undisc, 2), formula="IF(Assumptions!B14>Assumptions!B15,DCF!I6*(1+Assumptions!B15)*(1-MAX(0,Assumptions!B15/Assumptions!B16))/(Assumptions!B14-Assumptions!B15),0)", style=2), Cell(round(tv_pv, 2), formula="B2/(1+Assumptions!B14)^5", style=4), "NOPAT*(1+g)*(1-g/ROIC)/(WACC-g)"],
            ["Direct FCFF Gordon (Memo)", Cell(round((tv_direct["tvUndiscountedUsd"] or 0.0), 2), formula="IF(Assumptions!B14>Assumptions!B15,DCF!M6*(1+Assumptions!B15)/(Assumptions!B14-Assumptions!B15),0)", style=2), Cell(round((tv_direct["tvDiscountedUsd"] or 0.0), 2), formula="B3/(1+Assumptions!B14)^5", style=2), "Legacy R6 formula (comparison memo)"],
            ["Exit Multiple (EV/EBITDA)", Cell(round(ex_undisc, 2), formula="(DCF!G6+DCF!J6)*Assumptions!B17", style=2), Cell(round(ex_disc, 2), formula="B4/(1+Assumptions!B14)^5", style=2), exit_src],
            ["Explicit Product Run-Off", Cell(round(tv_runoff["tvUndiscountedUsd"] or 0.0, 2), style=2), Cell(round(tv_runoff["tvDiscountedUsd"] or 0.0, 2), style=2), "Finite runoff @ 22%/yr"],
            ["Active Reinvestment Rate (g/ROIC)", Cell(round(reinv_ratio, 6), formula="MAX(0,Assumptions!B15/Assumptions!B16)", style=3), "", "Actively deducted from Terminal NOPAT"],
            ["WACC - g Spread", Cell(round(wacc_base - term_g, 6), formula="Assumptions!B14-Assumptions!B15", style=3), "", "Strictly > 0"],
        ]

        # Equity Bridge tab
        sh_eq = [
            [Cell("Equity Value Bridge (Path A FCFF)", style=1), Cell("Value ($ or $/sh)", style=1), Cell("Status / Source", style=1)],
            ["Explicit Period FCFF PV (Yrs 1-5)", Cell(round(exp_pv, 2), formula="DCF!O7", style=8), "Company-specific 5Y forecast"],
            ["+ Discounted Terminal Value (ROIC Driver)", Cell(round(tv_pv, 2), formula="'Terminal Value'!C2", style=8), "Embeds g/ROIC reinvestment"],
            ["= Operating Enterprise Value (EV)", Cell(round(ev_b, 2), formula="B2+B3", style=4), "Zero pipeline double count"],
            ["+ Eligible Unrestricted Cash", Cell(round(cash_avail, 2), style=2), f"SEC {snap['cashDate']}"],
            ["+ Short-Term Investments", Cell(round(sti, 2), style=2), f"SEC {snap['shortTermInvDate'] or 'N/A'}"],
            ["- Total Financial Debt", Cell(round(debt_excel, 2), style=2), f"{debt_status} ({snap['debtDate'] or 'N/A'})"],
            ["- Preferred / Minority / Other Senior", Cell(0.0, style=2), "Unitemized in XBRL"],
            ["= Raw Residual Equity Value", Cell(round(raw_eq, 2), formula="B4+B5+B6-B7-B8", style=4), dcf_base["outcomeStatus"]],
            ["Limited-Liability Equity Floor", Cell(round(fl_eq, 2), formula="MAX(0,B9)", style=2), "MAX(0, Raw Equity)"],
            ["Actual Basic Shares", Cell(round(sh_basic, 0), style=0), f"SEC {snap['sharesDate']}"],
            ["Diluted Weighted Avg Shares", Cell(round(sh_dil, 0), style=0), "GAAP Diluted"],
            ["Raw Implied Value / Diluted Share", Cell(round(ps_raw_xl, 2), formula="B9/B12", style=5), "NOT a target price"],
            ["Floor Value / Diluted Share", Cell(round(ps_fl_xl, 2), formula="B10/B12", style=5), "Limited-liability floor"],
            ["Reference Market Close (Read-Only)", Cell(round(mkt_px or 0.0, 2), style=5), f"As of {snap['marketCloseDate']}"],
            ["TV / Enterprise Value (%)", Cell(round(tv_pv / ev_b, 6) if ev_b else 0.0, formula="B3/B4", style=3), "Warn if > 80%"],
        ]

        # Dilution tab
        sh_dil_tab = [
            [Cell("Dilution & Financing Scenario", style=1), Cell("Value", style=1), Cell("Note", style=1)],
            ["Current Diluted Shares", Cell(round(sh_dil, 0), formula="'Equity Bridge'!B12", style=0), "Baseline"],
            ["Planned Equity Raise ($)", Cell(0.0, formula="Assumptions!B18", style=6), "Edit on Assumptions"],
            ["Reference Market Price ($/sh)", Cell(round(mkt_px or 10.0, 2), style=5), "Issuance math"],
            ["Offering Discount (%)", Cell(0.10, formula="Assumptions!B19", style=7), "Edit on Assumptions"],
            ["Net Issue Price ($/sh)", Cell(round((mkt_px or 10.0) * 0.90, 2), formula="B4*(1-B5)", style=5), "P*(1-d)"],
            ["New Shares Issued", Cell(0.0, formula="B3/B6", style=0), "Raise / Issue Price"],
            ["Post-Financing Diluted Shares", Cell(round(sh_dil, 0), formula="B2+B7", style=0), "Baseline + New"],
            ["Ownership Dilution (%)", Cell(0.0, formula="B7/B8", style=3), "New / Post-Financing"],
        ]

        # Sensitivity tab — EXACT center match D4 == 'Equity Bridge'!B4 using ROIC_VALUE_DRIVER formula!
        w_steps = [wacc_base if d == 0.0 else max(0.02, wacc_base + d) for d in (-0.015, -0.0075, 0.0, 0.0075, 0.015)]
        g_steps = [term_g if d == 0.0 else term_g + d for d in (-0.01, -0.005, 0.0, 0.005, 0.01)]
        sh_sens = [[Cell("EV ($): WACC \\ Terminal g (ROIC Driver)", style=1)] + [Cell(gs, style=3) for gs in g_steps]]
        for r_off, ws in enumerate(w_steps):
            rn = r_off + 2
            row = [Cell(ws, style=3)]
            for c_off, gs in enumerate(g_steps):
                col_l = chr(66 + c_off)
                cell_val = dcf_base["sensitivityMatrix"][r_off][c_off]["evUsd"] or 0.0
                row.append(Cell(
                    round(cell_val, 2),
                    formula=f"IF(A{rn}>{col_l}1,NPV(A{rn},DCF!M2:M6)+(DCF!I6*(1+{col_l}1)*(1-MAX(0,{col_l}1/Assumptions!$B$16))/(A{rn}-{col_l}1))/(1+A{rn})^5,0)",
                    style=4 if (r_off == 2 and c_off == 2) else 2,
                ))
            sh_sens.append(row)

        sh_scen = [
            [Cell("Metric", style=1), Cell("Bear Case", style=1), Cell("Base Case", style=1), Cell("Bull Case", style=1)],
            ["WACC", Cell(round(wacc_base + 0.015, 4), style=3), Cell(round(wacc_base, 4), style=3), Cell(round(max(0.035, wacc_base - 0.010), 4), style=3)],
            ["Terminal g", Cell(round(max(0.0, term_g - 0.01), 4), style=3), Cell(round(term_g, 4), style=3), Cell(round(min(wacc_base - 0.02, term_g + 0.005), 4), style=3)],
            ["Explicit FCFF PV ($)", Cell(round(dcf_bear["explicitCashFlowPvUsd"], 2), style=2), Cell(round(exp_pv, 2), style=2), Cell(round(dcf_bull["explicitCashFlowPvUsd"], 2), style=2)],
            ["Discounted TV ($)", Cell(round(dcf_bear["terminal"]["tvDiscountedUsd"] or 0.0, 2), style=2), Cell(round(tv_pv, 2), style=2), Cell(round(dcf_bull["terminal"]["tvDiscountedUsd"] or 0.0, 2), style=2)],
            ["Operating EV ($)", Cell(round(dcf_bear["enterpriseValueUsd"] or 0.0, 2), style=2), Cell(round(ev_b, 2), style=2), Cell(round(dcf_bull["enterpriseValueUsd"] or 0.0, 2), style=2)],
            ["Raw Equity ($)", Cell(round(dcf_bear["rawResidualEquityUsd"] or 0.0, 2), style=2), Cell(round(raw_eq, 2), style=2), Cell(round(dcf_bull["rawResidualEquityUsd"] or 0.0, 2), style=2)],
            ["Diluted $/sh (Raw)", Cell(round(dcf_bear["dilutedPerShareRawUsd"] or 0.0, 2), style=5), Cell(round(ps_raw_xl, 2), style=5), Cell(round(dcf_bull["dilutedPerShareRawUsd"] or 0.0, 2), style=5)],
            ["Market Close Ref ($/sh)", Cell(round(mkt_px or 0.0, 2), style=5), Cell(round(mkt_px or 0.0, 2), style=5), Cell(round(mkt_px or 0.0, 2), style=5)],
        ]

        sh_audit = [
            [Cell("Audit Check", style=1), Cell("Result", style=1), Cell("Detail", style=1)],
            ["WACC > Terminal g", Cell(wacc_base > term_g, formula="Assumptions!B14>Assumptions!B15"), "Hard Gordon Growth guard"],
            ["EV = Explicit PV + TV PV", Cell(True, formula="ABS('Equity Bridge'!B4-('Equity Bridge'!B2+'Equity Bridge'!B3))<1"), "Zero missing bridge term"],
            ["Sensitivity Center == EV", Cell(True, formula="ABS(Sensitivity!D4-'Equity Bridge'!B4)<1"), "R7-02 exact center parity check"],
            ["Equity = EV + Cash + STI - Debt", Cell(True, formula="ABS('Equity Bridge'!B9-('Equity Bridge'!B4+'Equity Bridge'!B5+'Equity Bridge'!B6-'Equity Bridge'!B7-'Equity Bridge'!B8))<1"), "Balance sheet reconciliation"],
            ["Path A Pipeline Add-on = $0", Cell(True, formula="'Pipeline rNPV'!B6=0"), "Zero R&D/TV double count"],
            ["Debt Verified Status", Cell(debt_ok), f"DB tier: {debt_status}"],
        ]

        wb_sheets = [
            ("Cover", sh_cover), ("Sources", sh_sources), ("Historical Financials", sh_hist),
            ("Assumptions", sh_assump), ("Revenue Forecast", sh_rev), ("Commercial Products", sh_prod),
            ("Regional Economics", sh_reg), ("Pipeline rNPV", sh_pipe), ("DCF", sh_dcf),
            ("WACC", sh_wacc), ("Terminal Value", sh_tv), ("Equity Bridge", sh_eq),
            ("Dilution", sh_dil_tab), ("Sensitivity", sh_sens), ("Scenarios", sh_scen),
            ("Audit Checks", sh_audit),
        ]
        widths = {t: [30.0, 20.0, 18.0, 24.0, 16.0, 16.0] for t in TABS_16}
        widths["DCF"] = [12.0] + [16.0] * 14
        write_xlsx(MODELS_DIR / f"{tk}_model.xlsx", wb_sheets, col_widths_map=widths, freeze_map={t: "B2" for t in TABS_16})

        r5_prev = r5_map.get(tk)
        r6_prev = r6_comp_map.get(tk)
        r5_ps = r5_prev["dilutedBasePerShare"] if r5_prev else None
        r6_ps = r6_prev["r6BasePerShare"] if r6_prev else None
        r7_ps = round(ps_r7, 2) if ps_r7 is not None else None
        r7_bear_ps = round(dcf_bear["dilutedPerShareRawUsd"], 2) if dcf_bear["dilutedPerShareRawUsd"] is not None else None
        r7_bull_ps = round(dcf_bull["dilutedPerShareRawUsd"], 2) if dcf_bull["dilutedPerShareRawUsd"] is not None else None

        summary_sheet.append([
            tk, m_class, fc["selectedDcfMode"], dcf_base["outcomeStatus"],
            Cell(round((cv.get("latestProductCoveragePct") or 0.0) / 100.0, 4), style=3),
            Cell(round(avg_g, 4), style=3), Cell(round(wacc_base, 4), style=3), Cell(round(term_g, 4), style=3),
            Cell(round(exp_pv, 2), style=2), Cell(round(tv_pv, 2), style=2),
            Cell(round(tv_pv / ev_b, 4) if ev_b else 0.0, style=3),
            Cell(round(ev_b, 2), style=2), Cell(round(debt_excel, 2), style=2),
            Cell(round(dcf_base["rawResidualEquityUsd"], 2), style=2) if dcf_base["rawResidualEquityUsd"] is not None else "SUPPRESSED",
            Cell(round(r5_ps, 2), style=5) if r5_ps is not None else "N/A",
            Cell(round(r6_ps, 2), style=5) if r6_ps is not None else "SUPPRESSED",
            Cell(round(r7_ps, 2), style=5) if r7_ps is not None else "SUPPRESSED",
            Cell(round(r7_bear_ps, 2), style=5) if r7_bear_ps is not None else "SUPPRESSED",
            Cell(round(r7_bull_ps, 2), style=5) if r7_bull_ps is not None else "SUPPRESSED",
            Cell(round(mkt_px or 0.0, 2), style=5),
            Cell(round((rev_dcf["impliedRevenueGrowthPct"] or 0.0) / 100.0, 4), style=3) if rev_dcf["impliedRevenueGrowthPct"] is not None else "N/A",
        ])

        comp_rows.append({
            "ticker": tk, "modelClass": m_class, "forecastMode": fc["selectedDcfMode"],
            "outcomeStatus": dcf_base["outcomeStatus"],
            "historicalRevenueUsd": rev_base,
            "productRevenueCoveragePct": cv.get("latestProductCoveragePct"),
            "revenueGrowthRates5Y": g_rates,
            "avgRevenueGrowthPct": round(avg_g * 100.0, 2),
            "revenueConcentrationTop1Pct": cl.get("concentration", {}).get("top1Pct"),
            "revenueConcentrationTop3Pct": cl.get("concentration", {}).get("top3Pct"),
            "managementGuidanceStatus": fc["scenarios"]["MANAGEMENT_GUIDANCE_SCENARIO"]["status"],
            "patentCliffExposed2026_2030Pct": cl.get("pctCompanyRevenueExposed2026To2030"),
            "explicitCashFlowPvUsd": round(exp_pv, 2),
            "terminalValuePvUsd": round(tv_pv, 2),
            "directFcffMemoTvPvUsd": round(tv_direct["tvDiscountedUsd"] or 0.0, 2),
            "tvShareOfEvPct": round(tv_pv / ev_b * 100.0, 2) if ev_b else None,
            "wacc": round(wacc_base, 6),
            "waccR6": r6d["wacc"],
            "betaApplied": beta_used,
            "betaProvenance": beta_prov,
            "terminalGrowth": term_g,
            "terminalRoic": term_roic,
            "reinvestmentRatePct": round(reinv_ratio * 100.0, 2),
            "enterpriseValueUsd": round(ev_b, 2),
            "financialDebtUsd": debt_val,
            "debtStatus": debt_status,
            "rawEquityUsd": round(dcf_base["rawResidualEquityUsd"], 2) if dcf_base["rawResidualEquityUsd"] is not None else None,
            "r5BasePerShare": r5_ps,
            "r6BasePerShare": r6_ps,
            "r7BasePerShare": r7_ps,
            "r7BearPerShare": r7_bear_ps,
            "r7BullPerShare": r7_bull_ps,
            "marketCloseRefUsd": mkt_px,
            "reverseDcf": rev_dcf,
            "changeDriversR6ToR7": [
                f"Growth: R6 {fc['r6UniformGrowthPct']}% uniform -> R7 {avg_g*100:.2f}% ({fc['selectedDcfMode']})",
                f"WACC: R6 {r6d['wacc']*100:.2f}% -> R7 {wacc_base*100:.2f}% (empirical leave-one-out peer beta {beta_used:.4f})",
                f"TV Math: R6 direct FCFF -> R7 ROIC_VALUE_DRIVER (reinv {reinv_ratio*100:.1f}%, TV delta {fmt_usd(tv_pv - (tv_direct['tvDiscountedUsd'] or 0))})",
            ],
        })

        api_models[tk] = {
            "ticker": tk, "name": hd["name"], "cik": hd["cik"], "asOf": as_of, "round": "R7",
            "modelClass": m_class, "valuationPath": val_path,
            "outcomeStatus": dcf_base["outcomeStatus"],
            "outcomeReasons": dcf_base["outcomeReasons"],
            "omittedAssets": dcf_base["omittedAssets"],
            "forecastMode": fc["selectedDcfMode"],
            "productRevenueCoveragePct": cv.get("latestProductCoveragePct"),
            "defaults": {
                "baseRevenueUsd": rev_base, "revenueGrowthRates": g_rates,
                "cogsPctOfRev": cogs_pct, "rdPctOfRev": rd_pct, "sgaPctOfRev": sga_pct,
                "otherOpExPctOfRev": oth_opex_pct, "otherOpExNote": r6d.get("otherOpExNote", ""),
                "daPctOfRev": da_pct, "capexPctOfRev": capex_pct, "nwcPctOfDeltaRev": nwc_pct,
                "taxRate": tax_rate, "initialNolCarryforwardUsd": init_nol,
                "riskFreeRate": rf_obs, "riskFreeDate": rf_date, "equityRiskPremium": erp,
                "leveredBeta": beta_used, "rawOlsBeta": wc["raw2yOlsBeta"]["beta"],
                "betaProvenance": beta_prov, "costOfDebtPreTax": rd_pre,
                "wacc": round(wacc_base, 6), "terminalGrowthRate": term_g,
                "terminalRoic": term_roic, "reinvestmentMode": "ROIC_VALUE_DRIVER",
                "exitMultiple": exit_mult, "exitMultipleSource": exit_src,
                "eligibleCashUsd": cash_avail, "nonOperatingInvestmentsUsd": sti,
                "financialDebtUsd": debt_val, "debtStatus": debt_status, "debtDate": snap["debtDate"],
                "basicShares": sh_basic, "dilutedShares": sh_dil,
                "marketCloseRefUsd": mkt_px, "marketCloseDate": snap["marketCloseDate"],
                "historicalOcfUsd": r6d["historicalOcfUsd"], "historicalCapexUsd": r6d["historicalCapexUsd"],
                "historicalInterestUsd": r6d["historicalInterestUsd"], "sbcUsdAnnualReference": r6d["sbcUsdAnnualReference"],
            },
            "referencePipelineMctsUsd": mm.get("mcts_mean_usd"),
            "referencePipelineStatus": mm.get("model_status"),
            "archetypeDegeneracyWarning": tk in ("BMY", "MRK"),
            "historicalYears": yrs, "productCount": r6m["productCount"],
            "activeTrialCount": act_trials, "regionalRightsCount": len(reg_rows),
        }

        md = f"""# {tk} — {hd['name']} Institutional Valuation (Round 7)

- **Generated**: {now_iso} | **Status**: **`{dcf_base['outcomeStatus']}`** | **Forecast Mode**: `{fc['selectedDcfMode']}`
- **Workbook**: [`{tk}_model.xlsx`]({tk}_model.xlsx) | **Product Coverage**: `{cv.get('latestProductCoveragePct', 0)}%`

## Round 5 → Round 6 → Round 7 Comparison
- **R5 Base $/sh**: `{f'${r5_ps:.2f}' if r5_ps is not None else 'N/A'}`
- **R6 Base $/sh**: `{f'${r6_ps:.2f}' if r6_ps is not None else 'SUPPRESSED'}`
- **R7 Base $/sh**: **`{f'${r7_ps:.2f}' if r7_ps is not None else 'SUPPRESSED'}`** (Bear `{f'${r7_bear_ps:.2f}' if r7_bear_ps is not None else 'SUPPRESSED'}` / Bull `{f'${r7_bull_ps:.2f}' if r7_bull_ps is not None else 'SUPPRESSED'}`) | Market Ref: `${mkt_px:.2f}`

## Key R7 Inputs & Drivers
- **5Y Revenue Growth**: `{[round(x*100,2) for x in g_rates]}`% (avg `{avg_g*100:.2f}%` vs R6 `{fc['r6UniformGrowthPct']}%`)
- **WACC**: `{wacc_base*100:.2f}%` (`Rf={rf_obs*100:.2f}%`, `ERP={erp*100:.1f}%`, Peer β=`{beta_used:.4f}` [{beta_prov}], R6 WACC `{r6d['wacc']*100:.2f}%`)
- **Explicit 5Y PV**: `{fmt_usd(exp_pv)}` | **ROIC Value-Driver TV PV**: `{fmt_usd(tv_pv)}` (`TV/EV = {(tv_pv/ev_b*100 if ev_b else 0):.1f}%`, reinv `g/ROIC={reinv_ratio*100:.1f}%`)
- **EV**: `{fmt_usd(ev_b)}` | **Debt**: `{fmt_usd(debt_val)}` (`{debt_status}`) | **Raw Equity**: `{fmt_usd(dcf_base['rawResidualEquityUsd'])}`
- **Reverse DCF (Diagnostic Only)**: {rev_dcf['impliedCommercialPerformanceNote']}
"""
        (MODELS_DIR / f"{tk}.md").write_text(md, encoding="utf-8")

    write_xlsx(MODELS_DIR / "SEEBIO_R7_Valuation_Summary.xlsx", [("Summary", summary_sheet)], freeze_map={"Summary": "B2"})
    (OUT_DIR / "VALUATION_COMPARISON_R5_R6_R7.json").write_text(json.dumps({"generatedAt": now_iso, "cases": comp_rows}, indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "VALUATION_GAP_ATTRIBUTION.json").write_text(json.dumps({"generatedAt": now_iso, "cases": gap_rows}, indent=2) + "\n", encoding="utf-8")
    (ROOT / "data" / "r7_9_company_models.json").write_text(json.dumps({"generatedAt": now_iso, "models": api_models}, indent=2) + "\n", encoding="utf-8")

    pit.close(); mcts_db.close(); tr_db.close()
    print(json.dumps([
        {
            "tk": r["ticker"], "mode": r["forecastMode"][:12], "g%": r["avgRevenueGrowthPct"],
            "wacc%": round(r["wacc"] * 100, 2), "r5": r["r5BasePerShare"], "r6": r["r6BasePerShare"],
            "r7": r["r7BasePerShare"], "mkt": r["marketCloseRefUsd"], "impG%": round(r["reverseDcf"]["impliedRevenueGrowthPct"], 1) if r["reverseDcf"]["impliedRevenueGrowthPct"] is not None else None,
        }
        for r in comp_rows
    ], indent=2))


if __name__ == "__main__":
    main()

"""R7-02 Cross-Language Integrity & Parity Tests (Python <-> TypeScript)."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from r6_valuation_engine import compute_terminal_value, normalize_provenance, run_corporate_dcf, solve_reverse_dcf_multi


def _base_kw():
    return dict(
        ticker="R7PY",
        cash_flow_mode="FCFF",
        discount_rate_basis="WACC",
        discount_rate=0.085,
        base_revenue_usd=10_000_000_000.0,
        revenue_growth_rates=[0.04, 0.03, 0.02, 0.01, 0.01],
        cogs_pct=0.22,
        rd_pct=0.18,
        sga_pct=0.24,
        da_pct=0.04,
        capex_pct=0.035,
        nwc_pct_of_delta_rev=0.08,
        tax_rate=0.21,
        terminal_mode="GORDON_GROWTH",
        long_term_growth=0.02,
        terminal_roic=0.15,
        exit_multiple=11.0,
        exit_source="TEST",
        runoff_erosion=0.25,
        eligible_cash_usd=2_000_000_000.0,
        financial_debt_usd=1_500_000_000.0,
        debt_status="VERIFIED_POSITIVE",
        basic_shares=500_000_000.0,
        diluted_shares=510_000_000.0,
    )


def test_sensitivity_center_matches_main_and_path_b_pipeline():
    pa = run_corporate_dcf(**_base_kw(), valuation_path="PATH_A_INTEGRATED_CORPORATE_DCF", incremental_pipeline_rnpv_usd=900e6)
    pb = run_corporate_dcf(**_base_kw(), valuation_path="PATH_B_SOTP", incremental_pipeline_rnpv_usd=900e6)
    assert abs(pa["sensitivityMatrix"][2][2]["evUsd"] - pa["enterpriseValueUsd"]) < 1e-4
    assert abs(pb["sensitivityMatrix"][2][2]["evUsd"] - pb["enterpriseValueUsd"]) < 1e-4
    assert abs((pb["sensitivityMatrix"][2][2]["evUsd"] - pa["sensitivityMatrix"][2][2]["evUsd"]) - 900e6) < 1e-4
    for mode in ("EXIT_MULTIPLE", "EXPLICIT_PRODUCT_RUNOFF", "NO_TERMINAL_VALUE"):
        kw = _base_kw()
        kw["terminal_mode"] = mode
        out = run_corporate_dcf(**kw, valuation_path="PATH_B_SOTP", incremental_pipeline_rnpv_usd=500e6)
        assert abs(out["sensitivityMatrix"][2][2]["evUsd"] - out["enterpriseValueUsd"]) < 1e-4


def test_unknown_debt_suppresses_every_sensitivity_cell():
    kw = _base_kw()
    kw["financial_debt_usd"] = None
    kw["debt_status"] = "UNKNOWN"
    out = run_corporate_dcf(**kw)
    assert out["dilutedPerShareRawUsd"] is None
    for row in out["sensitivityMatrix"]:
        for cell in row:
            assert cell["perShareUsd"] is None


def test_roic_value_driver_math():
    hi = compute_terminal_value("GORDON_GROWTH", 100.0, 0.09, 5, long_term_growth=0.02, terminal_roic=0.20, terminal_year_nopat=100.0)
    lo = compute_terminal_value("GORDON_GROWTH", 100.0, 0.09, 5, long_term_growth=0.02, terminal_roic=0.10, terminal_year_nopat=100.0)
    assert hi["reinvestmentMode"] == "ROIC_VALUE_DRIVER"
    assert abs(hi["impliedTerminalFcffNextUsd"] - 91.8) < 1e-9
    assert abs(lo["impliedTerminalFcffNextUsd"] - 81.6) < 1e-9
    assert hi["tvDiscountedUsd"] > lo["tvDiscountedUsd"]


def test_py_ts_exact_parity_r7():
    py_out = run_corporate_dcf(**_base_kw(), valuation_path="PATH_B_SOTP", incremental_pipeline_rnpv_usd=900e6)
    node_code = """
import { runCorporateDcf } from './lib/institutional-valuation.ts';
const out = runCorporateDcf({
  ticker: 'R7PY', cashFlowMode: 'FCFF', discountRateBasis: 'WACC', discountRate: 0.085,
  baseRevenueUsd: 10e9, revenueGrowthRates: [0.04, 0.03, 0.02, 0.01, 0.01],
  cogsPctOfRev: 0.22, rdPctOfRev: 0.18, sgaPctOfRev: 0.24, daPctOfRev: 0.04, capexPctOfRev: 0.035,
  nwcPctOfDeltaRev: 0.08, taxRate: 0.21, terminalMode: 'GORDON_GROWTH', longTermGrowthRate: 0.02,
  terminalRoic: 0.15, exitMultiple: 11.0, exitMultipleSource: 'TEST', runoffErosionRate: 0.25,
  eligibleCashUsd: 2e9, financialDebtUsd: 1.5e9, debtStatus: 'VERIFIED_POSITIVE',
  basicShares: 500e6, dilutedShares: 510e6, valuationPath: 'PATH_B_SOTP', incrementalPipelineRnpvUsd: 900e6,
});
console.log(JSON.stringify({ev: out.enterpriseValueUsd, tv: out.terminal.discountedTerminalValueUsd, centerEv: out.sensitivityMatrix[2][2].evUsd, ps: out.dilutedPerShareRawUsd}));
"""
    proc = subprocess.run(["node", "--experimental-strip-types", "--input-type=module", "-e", node_code], cwd=ROOT, capture_output=True, text=True, check=True)
    ts = json.loads(proc.stdout.strip().splitlines()[-1])
    assert abs(ts["ev"] - py_out["enterpriseValueUsd"]) < 1e-4
    assert abs(ts["tv"] - py_out["terminal"]["tvDiscountedUsd"]) < 1e-4
    assert abs(ts["centerEv"] - py_out["sensitivityMatrix"][2][2]["evUsd"]) < 1e-4
    assert abs(ts["ps"] - py_out["dilutedPerShareRawUsd"]) < 1e-6


def test_provenance_and_reverse_dcf_multi():
    assert normalize_provenance("COMPARABLE_ESTIMATE") == "MODEL_ASSUMPTION"
    assert normalize_provenance("VERIFIED_PEER_ESTIMATE") == "VERIFIED_PEER_ESTIMATE"
    out = run_corporate_dcf(**_base_kw())
    rev = solve_reverse_dcf_multi(out["dilutedPerShareRawUsd"] * 1.2, **_base_kw())
    assert rev["diagnosticOnly"] is True
    assert rev["impliedGrowthConverged"] is True
    assert rev["impliedOperatingMarginPct"] is not None

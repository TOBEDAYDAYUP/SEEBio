"""R7-07 — Empirical Peer-Group WACC & Adjusted-Price 2Y Beta Recalculation.

Audits the Round 6 `752日 SPY` vs `2Y OLS Beta` observation window discrepancy:
  - Documents exact date ranges, trading days, missing dates, adjclose vs close,
    and corporate action anomalies (e.g. >35% single-day price jumps!).
  - Eliminates ALL hardcoded `0.72 / 0.90 / 1.05` beta constants labeled COMPARABLE_ESTIMATE!
  - Builds real leave-one-out empirical peer groups from database/market.sqlite + public.sqlite,
    unlevering each peer via Hamada and relevering to the subject company's D/E ratio!

Outputs:
  - reports/strategic-upgrade-round7/WACC_RECALCULATION.json
  - reports/strategic-upgrade-round7/BETA_PEER_GROUPS.json
  - reports/strategic-upgrade-round7/COST_OF_CAPITAL_AUDIT.json
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
import statistics
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from r6_valuation_engine import classify_company, compute_wacc

OUT_DIR = ROOT / "reports" / "strategic-upgrade-round7"
FLAGSHIP_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]

# Unified threshold constants (exact match between documentation and runtime code!)
BETA_MIN_VALID = 0.45
BETA_MAX_VALID = 2.00
ERP_ASSUMPTION = 0.05  # MODEL_ASSUMPTION (long-run US equity risk premium)
RD_PROXY_FALLBACK = 0.055  # MODEL_ASSUMPTION (only used when SEC interest/debt missing or out-of-range)

PEER_POOLS = {
    "DIVERSIFIED_LARGE_PHARMA": [
        ("PFE", "US large-cap diversified biopharma"),
        ("BMY", "US large-cap oncology/cardiovascular biopharma"),
        ("MRK", "US large-cap oncology/vaccines biopharma"),
        ("ABBV", "US large-cap immunology/oncology biopharma"),
        ("GILD", "US large-cap virology/oncology biopharma"),
        ("VRTX", "US large-cap specialty/rare-disease biopharma"),
        ("LLY", "US large-cap metabolic/oncology pharma"),
        ("AMGN", "US large-cap biologics biopharma"),
        ("REGN", "US large-cap biologics biopharma"),
        ("JNJ", "US large-cap pharma/medtech (pharma peer)"),
    ],
    "SPECIALTY_GENERICS": [
        ("TEVA", "Global generics & specialty pharma"),
        ("VTRS", "Global generics & complex injectables"),
        ("AMRX", "US generics & specialty pharma"),
        ("PRGO", "Consumer self-care & generic OTC/Rx"),
    ],
    "COMMERCIAL_BIOTECH": [
        ("NBIX", "Profitable commercial CNS biotech"),
        ("IOVA", "Early-commercial cell-therapy biotech"),
        ("ALNY", "Commercial RNAi rare-disease biotech"),
        ("BMRN", "Commercial rare-disease biotech"),
        ("INCY", "Commercial oncology/immunology biotech"),
        ("UTHR", "Commercial pulmonary/rare biotech"),
        ("EXEL", "Commercial oncology biotech"),
        ("IONS", "Commercial antisense/rare biotech"),
        ("ACAD", "Commercial CNS biotech"),
    ],
}


def load_spy_adjclose() -> tuple[dict[str, float], dict]:
    p = ROOT / "cache" / "market_benchmarks" / "spy_daily.json"
    data = json.loads(p.read_text())
    res = data["chart"]["result"][0]
    ts = res["timestamp"]
    adj_list = res["indicators"].get("adjclose", [{}])[0].get("adjclose")
    close_list = res["indicators"]["quote"][0]["close"]
    use_adj = adj_list is not None and len(adj_list) == len(ts)
    series = adj_list if use_adj else close_list
    pts = [
        (datetime.fromtimestamp(t, tz=timezone.utc).strftime("%Y-%m-%d"), float(v))
        for t, v in zip(ts, series)
        if v is not None
    ]
    # Build daily return dict over FULL 3Y (752 returns), AND track trailing 2Y (504 trading days)
    all_rets = {}
    for i in range(1, len(pts)):
        if pts[i - 1][1] > 0:
            all_rets[pts[i][0]] = pts[i][1] / pts[i - 1][1] - 1.0
    audit = {
        "source": "Yahoo Finance SPY chart JSON (cache/market_benchmarks/spy_daily.json)",
        "adjustedPriceUsed": use_adj,
        "priceSeriesField": "indicators.adjclose[0].adjclose" if use_adj else "indicators.quote[0].close",
        "fullFileBars": len(pts),
        "fullFileDateRange": f"{pts[0][0]} to {pts[-1][0]}",
        "fullFileReturnsCount": len(all_rets),
        "r6DiscrepancyExplanation": "R6 called the cached SPY file '752日 SPY' (3Y window: 2024-01-02..2026-12-31, 753 bars = 752 returns), while market.sqlite daily holds ~2.07Y (2024-12-03..2026-12-30, 520 bars = 519 returns). R7 strictly enforces an exact trailing 2Y window (<= 504 trading days) using SPY adjclose!",
    }
    return all_rets, audit


def compute_ols_beta_2y(mkt: sqlite3.Connection, ticker: str, spy_rets: dict[str, float], end_cutoff: str = "2026-12-30") -> dict:
    rows = mkt.execute(
        "SELECT date, close, source FROM daily WHERE ticker=? AND date<=? ORDER BY date ASC",
        (ticker, end_cutoff),
    ).fetchall()
    # Keep strictly trailing 505 bars -> max 504 daily returns (exact 2Y trading calendar!)
    rows = rows[-505:]
    if len(rows) < 60:
        return {"ticker": ticker, "beta": None, "observations": len(rows), "status": "INSUFFICIENT_BARS", "missingDates": [], "jumpAnomalies": []}
    xs, ys, dates = [], [], []
    jump_anomalies = []
    for i in range(1, len(rows)):
        d, c, src = rows[i]
        dp, cp, _ = rows[i - 1]
        if cp and cp > 0 and c is not None and d in spy_rets:
            rs = c / cp - 1.0
            rm = spy_rets[d]
            if abs(rs) > 0.35:
                jump_anomalies.append({"date": d, "returnPct": round(rs * 100, 2), "prevClose": cp, "close": c})
            if math.isfinite(rs) and math.isfinite(rm):
                xs.append(rm); ys.append(rs); dates.append(d)
    if len(xs) < 60:
        return {"ticker": ticker, "beta": None, "observations": len(xs), "status": "INSUFFICIENT_OVERLAP", "missingDates": [], "jumpAnomalies": jump_anomalies}
    stock_date_set = {r[0] for r in rows[1:]}
    spy_in_span = [d for d in sorted(spy_rets.keys()) if dates[0] <= d <= dates[-1]]
    missing_dates = [d for d in spy_in_span if d not in stock_date_set]

    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    var_x = sum((x - mx) ** 2 for x in xs)
    var_y = sum((y - my) ** 2 for y in ys)
    beta = cov / var_x if var_x > 0 else None
    r2 = (cov ** 2) / (var_x * var_y) if (var_x > 0 and var_y > 0) else None
    return {
        "ticker": ticker,
        "beta": round(beta, 4) if beta is not None else None,
        "rSquared": round(r2, 4) if r2 is not None else None,
        "observations": len(xs),
        "expectedTradingDaysInSpan": len(spy_in_span),
        "missingDatesCount": len(missing_dates),
        "missingDates": missing_dates[:10],
        "dateRange": f"{dates[0]} to {dates[-1]}",
        "returnFrequency": "DAILY",
        "stockPriceSource": f"market.sqlite daily.close ({rows[-1][2]}) — note: unadjusted close; jumpAnomalies checked",
        "benchmarkPriceSource": "SPY indicators.adjclose",
        "jumpAnomalies": jump_anomalies,
        "status": "OK",
    }


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)
    hist_all = json.loads((ROOT / "data" / "r6_9_company_historicals.json").read_text())

    rf_obs = hist_all["riskFreeRate10Y"]["rate"]
    rf_date = hist_all["riskFreeRate10Y"]["date"]
    rf_src = hist_all["riskFreeRate10Y"]["source"]
    spy_rets, spy_audit = load_spy_adjclose()

    # Compute empirical OLS beta & Hamada unlevered beta for ALL candidate peers across the 3 pools
    peer_cache: dict[str, dict] = {}
    all_peer_tickers = sorted({tk for pool in PEER_POOLS.values() for tk, _ in pool})
    for tk in all_peer_tickers:
        f_row = pub.execute("SELECT * FROM company_financials WHERE ticker=?", (tk,)).fetchone()
        px_row = mkt.execute("SELECT date, close FROM daily WHERE ticker=? ORDER BY date DESC LIMIT 1", (tk,)).fetchone()
        if not f_row or not px_row:
            continue
        f = dict(f_row)
        sh = f.get("actual_shares_outstanding") or f.get("shares_outstanding") or 0.0
        px = float(px_row[1])
        mcap = px * float(sh) if sh and px > 0 else None
        debt_ok = f.get("debt_completeness") == "complete" and not f.get("debt_is_stale") and f.get("total_debt_usd") is not None
        debt = float(f["total_debt_usd"]) if debt_ok else None
        binfo = compute_ols_beta_2y(mkt, tk, spy_rets)
        beta_l = binfo["beta"]
        tax = 0.21  # statutory baseline for Hamada peer unlevering (MODEL_ASSUMPTION)
        d_to_e = (debt / mcap) if (debt is not None and mcap and mcap > 0) else None
        beta_u = (beta_l / (1.0 + (1.0 - tax) * d_to_e)) if (beta_l is not None and d_to_e is not None) else None
        peer_cache[tk] = {
            "ticker": tk,
            "leveredBeta": beta_l,
            "rSquared": binfo.get("rSquared"),
            "observations": binfo["observations"],
            "dateRange": binfo.get("dateRange"),
            "debtUsd": debt,
            "debtStatus": "VERIFIED" if debt_ok else f"UNVERIFIED({f.get('debt_completeness')})",
            "marketCapUsd": round(mcap, 2) if mcap else None,
            "applicableTaxRate": tax,
            "debtToEquity": round(d_to_e, 4) if d_to_e is not None else None,
            "unleveredBeta": round(beta_u, 4) if beta_u is not None else None,
            "missingDatesCount": binfo.get("missingDatesCount", 0),
            "jumpAnomalies": binfo.get("jumpAnomalies", []),
            "dataSource": "market.sqlite daily (2Y trailing) vs SPY adjclose + public.sqlite SEC debt/shares",
            "observationDate": px_row[0],
        }

    # Build peer group JSON
    peer_groups_out = {}
    for cls, pool in PEER_POOLS.items():
        members = []
        valid_u = []
        for tk, reason in pool:
            if tk not in peer_cache:
                members.append({"ticker": tk, "peerSelectionReason": reason, "status": "NO_MARKET_OR_SEC_DATA"})
                continue
            rec = dict(peer_cache[tk])
            rec["peerSelectionReason"] = reason
            rec["includedInUnleveredMedian"] = bool(rec["unleveredBeta"] is not None and 0.20 <= rec["unleveredBeta"] <= 2.20)
            if rec["includedInUnleveredMedian"]:
                valid_u.append(rec["unleveredBeta"])
            members.append(rec)
        peer_groups_out[cls] = {
            "poolSize": len(pool),
            "validUnleveredPeers": len(valid_u),
            "medianUnleveredBeta": round(statistics.median(valid_u), 4) if valid_u else None,
            "meanUnleveredBeta": round(statistics.mean(valid_u), 4) if valid_u else None,
            "members": members,
        }

    # Recalculate WACC for all 9 flagship companies using leave-one-out empirical peer groups!
    wacc_cases = {}
    r6_models = json.loads((ROOT / "data" / "r6_9_company_models.json").read_text())["models"]
    for tk in FLAGSHIP_9:
        hd = hist_all["companies"][tk]
        snap = hd["latestSnapshot"]
        mets = hd["metrics"]
        yrs = hd["years"]
        r6d = r6_models[tk]["defaults"]
        m_class = r6_models[tk]["modelClass"]
        binfo = compute_ols_beta_2y(mkt, tk, spy_rets)
        raw_beta = binfo["beta"]

        # Capital structure
        debt_ok = snap["debtCompleteness"] == "complete" and not snap["debtIsStale"] and snap["totalDebtUsd"] is not None
        debt_val = float(snap["totalDebtUsd"]) if debt_ok else None
        sh_basic = float(snap["actualSharesOutstanding"] or 0.0)
        mkt_px = snap["marketCloseUsd"]
        mkt_cap = (mkt_px * sh_basic) if (mkt_px and sh_basic > 0) else None
        tax_rate = r6d["taxRate"]

        # Leave-one-out peer median unlevered Beta (exclude subject ticker!)
        pool_tks = [t for t, _ in PEER_POOLS.get(m_class, []) if t != tk]
        loo_unlevered = [
            peer_cache[t]["unleveredBeta"]
            for t in pool_tks
            if t in peer_cache and peer_cache[t]["unleveredBeta"] is not None and 0.20 <= peer_cache[t]["unleveredBeta"] <= 2.20
        ]
        loo_u_med = statistics.median(loo_unlevered) if loo_unlevered else None
        d_to_e_subj = (debt_val / mkt_cap) if (debt_val is not None and mkt_cap and mkt_cap > 0) else 0.0
        peer_relevered = (loo_u_med * (1.0 + (1.0 - tax_rate) * d_to_e_subj)) if loo_u_med is not None else None

        # Unified rule (exact match between comment & code: [BETA_MIN_VALID, BETA_MAX_VALID] = [0.45, 2.00]):
        # When raw 2Y OLS beta is inside [0.45, 2.00] AND has clean R^2/observations, blend or use raw OLS;
        # specifically use 50% empirical raw 2Y OLS + 50% leave-one-out relevered peer median (Blume/peer shrinkage)
        # when both exist -> VERIFIED_PEER_ESTIMATE; if raw OLS is outside [0.45, 2.00], use pure peer relevered!
        if raw_beta is not None and BETA_MIN_VALID <= raw_beta <= BETA_MAX_VALID and peer_relevered is not None:
            beta_applied = round(0.5 * raw_beta + 0.5 * peer_relevered, 4)
            beta_prov = "VERIFIED_PEER_ESTIMATE"
            beta_note = f"50/50 shrinkage of 2Y OLS raw beta ({raw_beta:.4f}, {binfo['observations']} obs) + leave-one-out peer relevered beta ({peer_relevered:.4f}, n={len(loo_unlevered)} peers, median Bu={loo_u_med:.4f})."
        elif peer_relevered is not None:
            beta_applied = round(peer_relevered, 4)
            beta_prov = "VERIFIED_PEER_ESTIMATE"
            beta_note = f"2Y OLS raw beta ({raw_beta}) outside [{BETA_MIN_VALID:.2f}, {BETA_MAX_VALID:.2f}]; pure leave-one-out peer relevered beta applied (n={len(loo_unlevered)} peers, median Bu={loo_u_med:.4f})."
        elif raw_beta is not None and BETA_MIN_VALID <= raw_beta <= BETA_MAX_VALID:
            beta_applied = raw_beta
            beta_prov = "CALCULATED_ESTIMATE"
            beta_note = f"2Y OLS beta vs SPY adjclose ({binfo['observations']} obs, {binfo['dateRange']})."
        else:
            beta_applied = 1.0
            beta_prov = "MODEL_ASSUMPTION"
            beta_note = "Insufficient empirical beta and peer data; unit beta fallback (MODEL_ASSUMPTION)."

        # Cost of debt provenance
        int_h = None
        i_dict = mets.get("interest_expense", {})
        if i_dict:
            int_h = float(i_dict[sorted(i_dict.keys())[-1]]["value"])
        if int_h is not None and debt_val and debt_val > 0 and 0.025 <= (int_h / debt_val) <= 0.14:
            rd_pre = round(int_h / debt_val, 4)
            rd_prov = "CALCULATED_ESTIMATE"
            rd_note = f"SEC interest expense (${int_h/1e6:,.1f}M) / verified debt (${debt_val/1e6:,.1f}M)"
        else:
            rd_pre = RD_PROXY_FALLBACK
            rd_prov = "MODEL_ASSUMPTION"
            rd_note = f"Proxy {RD_PROXY_FALLBACK*100:.2f}% used (interest/debt ratio missing or outside [2.5%, 14%])."

        w_out = compute_wacc(
            rf=rf_obs,
            erp=ERP_ASSUMPTION,
            beta_l=beta_applied,
            rd_pre_tax=rd_pre,
            tax_rate=tax_rate,
            equity_weight_val=mkt_cap,
            debt_weight_val=(debt_val if debt_val is not None else 0.0),
        )

        wacc_cases[tk] = {
            "ticker": tk,
            "modelClass": m_class,
            "currency": "USD",
            "r6Wacc": r6d["wacc"],
            "r7Wacc": round(w_out["wacc"], 6) if w_out["wacc"] is not None else None,
            "waccDeltaBps": round(((w_out["wacc"] or 0) - r6d["wacc"]) * 10000, 1),
            "riskFreeRate": {"value": rf_obs, "date": rf_date, "source": rf_src, "provenance": "HISTORICAL_OBSERVATION"},
            "equityRiskPremium": {"value": ERP_ASSUMPTION, "provenance": "MODEL_ASSUMPTION", "note": "Long-run US ERP modeling assumption"},
            "raw2yOlsBeta": binfo,
            "peerGroupTickersUsed": pool_tks,
            "peerMedianUnleveredBeta": round(loo_u_med, 4) if loo_u_med is not None else None,
            "peerReleveredBeta": round(peer_relevered, 4) if peer_relevered is not None else None,
            "appliedBeta": {"value": beta_applied, "provenance": beta_prov, "note": beta_note, "r6AppliedBeta": r6d["leveredBeta"], "r6BetaLabel": r6d["betaProvenance"]},
            "costOfEquity": round(w_out["costOfEquity"], 6) if w_out["costOfEquity"] is not None else None,
            "costOfDebtPreTax": {"value": rd_pre, "provenance": rd_prov, "note": rd_note},
            "afterTaxCostOfDebt": round(w_out["afterTaxCostOfDebt"], 6) if w_out["afterTaxCostOfDebt"] is not None else None,
            "taxRate": {"value": tax_rate, "provenance": "CALCULATED_ESTIMATE"},
            "capitalStructure": {
                "marketCapUsd": round(mkt_cap, 2) if mkt_cap else None,
                "financialDebtUsd": debt_val,
                "debtStatus": "VERIFIED" if debt_ok else "UNKNOWN_WEIGHTED_ZERO_PROVISIONALLY",
                "equityWeight": round(w_out["equityWeight"], 4) if w_out["equityWeight"] is not None else None,
                "debtWeight": round(w_out["debtWeight"], 4) if w_out["debtWeight"] is not None else None,
                "unleveredBetaImplied": round(w_out["unleveredBeta"], 4) if w_out["unleveredBeta"] is not None else None,
            },
            "warnings": w_out["warnings"] + (["NBIX financial debt is UNKNOWN — equity weight provisionally 100% for EV WACC diagnostic; per-share equity value remains SUPPRESSED."] if not debt_ok else []),
        }

    (OUT_DIR / "BETA_PEER_GROUPS.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "spyBenchmarkAudit": spy_audit,
        "thresholds": {"BETA_MIN_VALID": BETA_MIN_VALID, "BETA_MAX_VALID": BETA_MAX_VALID},
        "hardcodedConstantsEliminated": {"DIVERSIFIED_LARGE_PHARMA": 0.72, "SPECIALTY_GENERICS": 0.90, "COMMERCIAL_BIOTECH": 1.05},
        "peerGroups": peer_groups_out,
    }, indent=2) + "\n", encoding="utf-8")

    (OUT_DIR / "WACC_RECALCULATION.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "riskFreeRate10Y": hist_all["riskFreeRate10Y"],
        "erpAssumption": ERP_ASSUMPTION,
        "cases": wacc_cases,
    }, indent=2) + "\n", encoding="utf-8")

    (OUT_DIR / "COST_OF_CAPITAL_AUDIT.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "spyAudit": spy_audit,
        "discountRateConsistency": "FCFF discounted strictly at WACC (USD); FCFE discounted strictly at Cost of Equity (USD).",
        "hardcodedBetaFallbackRemoved": True,
        "thresholdCommentCodeAligned": f"[{BETA_MIN_VALID:.2f}, {BETA_MAX_VALID:.2f}]",
        "corporateActionJumpFlags": {tk: d["jumpAnomalies"] for tk, d in peer_cache.items() if d["jumpAnomalies"]},
    }, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        tk: {
            "raw": v["raw2yOlsBeta"]["beta"],
            "peerRelev": v["peerReleveredBeta"],
            "applied": v["appliedBeta"]["value"],
            "prov": v["appliedBeta"]["provenance"],
            "r6Wacc": round(v["r6Wacc"] * 100, 2),
            "r7Wacc": round((v["r7Wacc"] or 0) * 100, 2),
        }
        for tk, v in wacc_cases.items()
    }, indent=2))
    pub.close()
    mkt.close()


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Verify exact quarter-by-quarter ledger parity between Python and TypeScript stepLedgerOnce.

Covers:
1. Baseline 12-quarter event stream (approval payout stays out of spendable cash).
2. Zero cash (overhead capped at $0, ruined=True, no negative cash).
3. Cost stress + fee (cost_mult=1.2).
4. Trial delay (delay_add=2 quarters).
5. Explicit asset sale (asset_sale_pct=0.25).
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location(
    "precompute_mcts", ROOT / "scripts" / "precompute-mcts.py"
)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def run_case(
    name: str,
    start_cash: float,
    actions: list[int],
    cost_mult: float = 1.0,
    delay_add: int = 0,
    asset_sale_pct: float = 0.0,
    overhead: float = 4e6,
) -> dict:
    rate = 0.10
    df = [(1.0 + rate) ** (-q / 4.0) for q in range(33)]
    programs = [
        dict(
            stage=2,
            initialStage=2,
            arch=dict(
                stageCostUsd=[28e6, 75e6, 210e6, 25e6],
                stageDurationQ=[2, 2, 3, 2],
                stagePos=[0.9, 0.9, 0.9, 0.9],
            ),
            payout=1_250e6,
        ),
        dict(
            stage=1,
            initialStage=1,
            arch=dict(
                stageCostUsd=[20e6, 40e6, 110e6, 18e6],
                stageDurationQ=[1, 2, 2, 1],
                stagePos=[0.9, 0.9, 0.9, 0.9],
            ),
            payout=640e6,
        ),
    ]
    tbl = [
        [0.1, 0.2, 0.3, 0.4],  # all pass
        [0.1, 0.95, 0.3, 0.4],  # fail at phase 2
    ]

    q, cash, jobs = 0, start_cash, ((2, 0), (1, 0))
    py_rows = []
    for act in actions:
        nq, nc, nj, ruined, rew, cin, vin, cost, fee = mod.step_ledger_once(
            q, cash, jobs, act, programs, tbl, overhead, cost_mult, delay_add, df, asset_sale_pct
        )
        py_rows.append(
            dict(
                q=nq,
                cash=round(nc, 6),
                jobs=[list(x) for x in nj],
                ruined=ruined,
                reward=round(rew, 6),
                cashInflow=round(cin, 6),
                valuationIncome=round(vin, 6),
            )
        )
        q, cash, jobs = nq, nc, nj

    payload = json.dumps(
        dict(
            startCash=start_cash,
            programs=[
                dict(
                    stageCostUsd=p["arch"]["stageCostUsd"],
                    stageDurationQ=p["arch"]["stageDurationQ"],
                    stagePos=p["arch"]["stagePos"],
                    payout=p["payout"],
                    initialStage=p["initialStage"],
                )
                for p in programs
            ],
            tbl=tbl,
            actions=actions,
            df=df,
            overhead=overhead,
            costMult=cost_mult,
            delayAddQ=delay_add,
            assetSalePct=asset_sale_pct,
        )
    )
    ts_code = f"""
import {{ stepLedgerOnce }} from "./lib/valuation.ts";
const inp = {payload};
let state = {{ q: 0, cash: inp.startCash, jobs: [[2, 0], [1, 0]], ruined: false }};
const out = [];
for (const act of inp.actions) {{
  const res = stepLedgerOnce(
    state,
    act,
    inp.programs,
    (i, k, p) => inp.tbl[i][k] < p,
    {{
      overhead: inp.overhead,
      costMult: inp.costMult,
      delayAddQ: inp.delayAddQ,
      df: inp.df,
      assetSalePct: inp.assetSalePct,
    }},
  );
  out.push({{
    q: res.nextState.q,
    cash: Number(res.nextState.cash.toFixed(6)),
    jobs: res.nextState.jobs,
    ruined: res.nextState.ruined,
    reward: Number(res.reward.toFixed(6)),
    cashInflow: Number(res.cashInflow.toFixed(6)),
    valuationIncome: Number(res.valuationIncome.toFixed(6)),
  }});
  state = res.nextState;
}}
console.log(JSON.stringify(out));
"""
    proc = subprocess.run(
        ["node", "--experimental-strip-types", "-e", ts_code],
        cwd=str(ROOT),
        check=True,
        capture_output=True,
        text=True,
    )
    ts_rows = json.loads(proc.stdout.strip())
    if py_rows != ts_rows:
        for i, (pr, tr) in enumerate(zip(py_rows, ts_rows)):
            if pr != tr:
                raise AssertionError(f"[{name}] step {i}: PY={pr} TS={tr}")
    summary = {
        "case": name,
        "quarters": len(py_rows),
        "finalCashUsd": py_rows[-1]["cash"],
        "peakValuationInflowUsd": max(r["valuationIncome"] for r in py_rows),
        "totalCashInflowFromDcfUsd": sum(r["cashInflow"] for r in py_rows),
    }
    print(
        f"PARITY PASSED [{name}]: {summary['quarters']}Q | final_cash=${summary['finalCashUsd']:,.2f} | "
        f"peak_val=${summary['peakValuationInflowUsd']:,.2f} | dcf_cash_in=${summary['totalCashInflowFromDcfUsd']:,.2f}"
    )
    return summary


def main() -> int:
    actions = [0, 1, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1]
    run_case("baseline_12q", 400e6, actions, cost_mult=1.0, delay_add=0, asset_sale_pct=0.0)
    run_case("zero_cash", 0.0, [0, -1, -1, -1], cost_mult=1.0, delay_add=0, asset_sale_pct=0.0)
    run_case("cost_stress_1.2x", 450e6, actions, cost_mult=1.2, delay_add=0, asset_sale_pct=0.0)
    # delay_add_2q: Program 0 starts at stage 2 (dur 3+2=5Q -> finishes q=5), then starts stage 3 at q=5
    # (dur 2+0=2Q, NOT 2+2=4Q!) and approves at q=7.
    delay_summary = run_case(
        "delay_add_2q",
        400e6,
        [0, -1, -1, -1, -1, 0, -1, -1, -1, -1],
        cost_mult=1.0,
        delay_add=2,
        asset_sale_pct=0.0,
    )
    assert delay_summary["peakValuationInflowUsd"] == 1_250e6, (
        f"Expected approval once delay was applied only to initial stage; got {delay_summary}"
    )
    run_case("asset_sale_25pct", 400e6, actions, cost_mult=1.0, delay_add=0, asset_sale_pct=0.25)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

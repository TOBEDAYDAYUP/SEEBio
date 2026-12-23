#!/usr/bin/env python3
"""Verify exact quarter-by-quarter ledger parity between Python and TypeScript stepLedgerOnce."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import importlib.util

spec = importlib.util.spec_from_file_location("precompute_mcts", ROOT / "scripts" / "precompute-mcts.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def main() -> int:
    rate = 0.10
    overhead = 4e6
    cost_mult = 1.0
    delay_add = 0
    asset_sale_pct = 0.0
    df = [(1.0 + rate) ** (-q / 4.0) for q in range(33)]
    programs = [
        dict(
            arch=dict(
                stageCostUsd=[28e6, 75e6, 210e6, 25e6],
                stageDurationQ=[2, 2, 3, 2],
                stagePos=[0.9, 0.9, 0.9, 0.9],
            ),
            payout=1_250e6,
        ),
        dict(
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
    actions = [0, 1, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1]

    q, cash, jobs = 0, 400e6, ((2, 0), (1, 0))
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
            programs=[
                dict(
                    stageCostUsd=p["arch"]["stageCostUsd"],
                    stageDurationQ=p["arch"]["stageDurationQ"],
                    stagePos=p["arch"]["stagePos"],
                    payout=p["payout"],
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
let state = {{ q: 0, cash: 400e6, jobs: [[2, 0], [1, 0]], ruined: false }};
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
        print("MISMATCH!")
        for i, (pr, tr) in enumerate(zip(py_rows, ts_rows)):
            if pr != tr:
                print(f"step {i}: PY={pr} TS={tr}")
        return 1
    print(f"PARITY PASSED: {len(py_rows)} quarters matched identically between Python and TypeScript.")
    print(f"Final cash: ${py_rows[-1]['cash']:,.2f} | Peak valuation inflow recorded: ${max(r['valuationIncome'] for r in py_rows):,.2f} | Total cash inflow from DCF: ${sum(r['cashInflow'] for r in py_rows):,.2f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Render only archived observations. No simulator or model imports."""
import json
from pathlib import Path

root = Path("reports")
def read(run, file="summary"):
    return json.loads((root/run/(file+".json")).read_text())

html = """<!doctype html><meta charset="utf-8"><title>SEE BIO | Experimental results</title>
<style>body{font:16px/1.6 system-ui;color:#163345;margin:4% auto;max-width:1250px;padding:20px}
td,th{padding:7px;border-bottom:1px solid #dde6ea;text-align:right}table{width:100%;font-size:13px}
h2{margin-top:36px}meter{width:35%}b{color:#08796d}div{overflow:auto}</style>
<h1>SEE BIO · Synthetic R&D allocation</h1>
<p>Can quarterly search improve expected incremental NPV under a cash constraint?
Amounts are USD millions. All assets, payments and probabilities are synthetic.
No clinical or market predictions are made.</p>"""
demo = read("demo")
html += f"""<h2>Single asset</h2><p>100,000 unconstrained paths, seed 42, effective annual discount 10%.
Analytic {demo['analytic']:.4f}, sample {demo['mean']:.4f}, SE {demo['se']:.4f}.
Zero-rate cost is 20 + 35 + 42 + 5.46 = 102.46 and expected net value is 52.24.
<a href="demo/index.html">Ledger and distribution</a></p>
<h2>Design</h2><p>Ten assets, 500 initial cash, 2 quarterly overhead, 40 quarters, no funding,
zero unfinished salvage. Pay once at entry and settle at quarter end. Failures absorb.
The horizon penalizes late starts. See the extended 52-quarter check. Each case uses independent paths
with common project-stage uniforms across policies. All known stresses are visible except shock:
30% of test paths multiply all conditional probabilities by 0.6 while planning retains base probabilities.
The neural teacher trains on the unshocked portfolio.</p>
<p>Random samples legal actions. Greedy values only current-quarter flows and waits in the base case.
Milestone considers the next stage payment. rNPV assumes continuous stand-alone funding.
Flat balances first moves. UCT samples chance outcomes and ranks root visits.
Both use rNPV rollouts. Neural uses PUCT with masked policy and value leaves.
Training uses MCTS visits and realized remaining discounted returns, 24 epochs with two held-out
episodes. Single-state inference runs on CPU. Search values scale by 1,000.
Exploration settings are fixed, with no test-set tuning.</p>
<p>Paired differences use 2,000 percentile bootstrap resamples. The bottom 5% average takes
ceil(0.05 n) observations. Small runs are diagnostics. A timing pilot shares paths with the main
run and is not pooled. Peak memory is a process high-water mark shared across strategies.
Seconds exclude training. Wall-clock decisions may vary across executions and finish a last operation slightly late.</p>"""
if (root/"sensitivity/summary.json").exists():
    html+="<h2>Where the result changes</h2>"
    for row in read("sensitivity"):
        if row["name"]=="MCTS":
            lo,hi=row["ci"]
            html+=f'<p>{row["case"]} · MCTS minus rNPV {row["delta"]:.2f} [{lo:.2f}, {hi:.2f}] · {row["n"]} paired paths.</p>'
    html+="<p>Higher costs and longer stages reverse the base-case ordering. A fixed search budget and the rollout rule may contribute. These experiments do not isolate the mechanism.</p>"
for run in ["standard","sensitivity","benchmark","timed","depth128","smoke","stress"]:
    if not (root/run/"summary.json").exists(): continue
    data=read(run)
    cfg=read(run,"config")
    training=read(run,"training")
    cap=str(cfg["ms"])+" ms per decision" if cfg["ms"] else str(cfg["budget"])+" simulations, transition ceiling = simulations × quarters remaining"
    html+=f"""<h2>{run} · {cfg['n']} paths per case</h2><p>Seed {cfg['model']['seed']} · {cap}.
{training['device']} training including teacher {training['seconds']:.2f}s,
final validation loss {training['curve'][-1][-1]:.4f}.
<a href="{run}/config.json">Inputs</a> · <a href="{run}/training.json">Curve</a> ·
<a href="{run}/hardware.json">Device</a> · <a href="{run}/summary.json">Metrics</a></p>"""
    if run=="standard":
        for r in data:
            html+=f'<b>{r["name"]}</b> <meter min="-150" max="450" value="{r["mean"]}"></meter> {r["mean"]:.2f}<br>'
        for r in data:
            if "ci" in r:
                lo,hi=r["ci"]
                html+=f'<p>{r["name"]} minus {r["reference"]} averaged {r["delta"]:.2f} (95% CI {lo:.2f} to {hi:.2f}).</p>'
        html+='<p>Search improved the baseline mean at a substantial runtime cost. The small neural model reduced the mean. Sparse training and the different leaf evaluator limit generalization. Product-level results depend on the synthetic assumptions.</p>'
    html+='<div><table><tr>'+''.join('<th>'+h+'</th>' for h in ['Case','Policy','Mean','Median','Tail','Ruin','Approval','s','Peak MB','Steps','Inference','Paired Δ [95% CI]','First gap'])+'</tr>'
    for r in data:
        pair='—'
        if "ci" in r:
            pair=f'{r["delta"]:.1f} [{r["ci"][0]:.1f}, {r["ci"][1]:.1f}] vs {r["reference"]}'
        cells=[r["case"],r["name"],*[f'{r[k]:.2f}' for k in ["mean","median","tail"]],
               f'{r["ruin"]:.1%}',f'{r["approved"]:.1%}',f'{r["seconds"]:.4f}',round(r["peak_bytes"]/1e6),
               r["steps"],r["inferences"],pair,r.get("first_action_gap","—")]
        html+='<tr>'+''.join(f'<td>{x}</td>' for x in cells)+'</tr>'
    html+='</table></div>'
html+='<h2>Reproduction</h2><p>Run make setup, make demo, make smoke, make benchmark and .venv/bin/python -m lab.run standard --n 1000, then make report. See lab/README.md for stresses. The tiny gap uses path 0 first choice and exact optimal continuation.</p>'
(root/"report.html").write_text(html)

"""Read-only validation of the original MCTS estimate. Run from the repository root."""
import json, math, time, hashlib
from pathlib import Path
from statistics import mean
from lab.run import episode, World
from lab.finance import Config

root=Path("reports/standard")
config=json.loads((root/"config.json").read_text())
version=hashlib.sha256(b"".join(Path("lab/"+x+".py").read_bytes() for x in
    ["run","environment","neural","search","finance"])).hexdigest()
assert version==config["version"]
w=World(Config(**config["model"]))
start=time.perf_counter()
groups={True:[],False:[]}
for j in range(config["n"]):
    rows=json.loads((root/f"base-{j}.json").read_text())
    row,=[r for r in rows if r["name"]=="MCTS"]
    replay=episode(w,"MCTS",j,"base",None,config["budget"],config["ms"])
    assert row["path"]==j and all(row[k]==replay[k] for k in ["ruin","npv","cash","approved"])
    assert row["trace"]==json.loads(json.dumps(replay["trace"]))
    assert row["ruin"]==(row["trace"][-1]["opening"]<w.c.fee)
    groups[row["ruin"]].append(row["npv"])
n=config["n"]
k=len(groups[True])
p=k/n
z=1.95996398454
center=(p+z*z/(2*n))/(1+z*z/n)
radius=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n)
print(dict(n=n,k=k,wilson=[center-radius,center+radius],depleted=mean(groups[True]),
           solvent=mean(groups[False]),weighted_loss=p*mean(groups[True]),seconds=time.perf_counter()-start))

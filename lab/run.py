import json,time,random,resource,sys,hashlib
from pathlib import Path
import numpy as np
from .environment import World,base,tiny,exact
from .finance import stats
from .search import choose,NAMES
from .neural import train,load
from .device import info

SCENARIOS=["base","half","cost","delay","shock","extended"]

def scenario(c,name):
    c=c.model_copy(deep=True)
    if name=="half": c.cash/=2
    if name=="cost":
        for stage in c.stages: stage.cost*=1.25
    if name=="delay":
        for stage in c.stages: stage.duration+=2
    if name=="extended": c.horizon+=12
    return c

def events(seed,j,scenario):
    rng=random.Random(f"{seed}:test:{scenario}:{j}")
    common=rng.random()<.3 if scenario=="shock" else False
    table=[[rng.random() for k in range(4)] for i in range(10)]
    return lambda i,k,p:table[i][k]<p*(.6 if common else 1)

def episode(w,name,j,case,net,budget,ms):
    start=time.perf_counter()
    draw=events(w.c.seed,j,case)
    s=w.initial
    trace=[]
    value=0.
    steps=inferences=0
    while not w.done(s):
        rng=random.Random(f"{w.c.seed}:plan:{j}:{s.q}:{name}")
        a,record=choose(w,s,name,rng,budget,net,ms)
        steps+=record["transitions"]
        inferences+=record["inferences"]
        s,r=w.step(s,a,draw,record)
        value+=r
        trace.append(record)
    return dict(path=j,name=name,case=case,npv=value,cash=s.cash,ruin=s.ruined,approved=any(k==4 for k,n in s.jobs),
                steps=steps,inferences=inferences,seconds=time.perf_counter()-start,trace=trace,
                rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)

def summarize(rows,seed):
    result=[]
    for case in sorted(set(r["case"] for r in rows)):
        groups={}
        for r in rows:
            if r["case"]==case: groups.setdefault(r["name"],{})[r["path"]]=r
        for name,g in groups.items():
            values=[r["npv"] for r in g.values()]
            item=dict(case=case,name=name,n=len(g),**stats(values))
            for field in ["ruin","approved","seconds","steps","inferences"]:
                item[field]=sum(x[field] for x in g.values())/(len(g) if field in ("ruin","approved") else 1)
            item["peak_bytes"]=max(r["rss"] for r in g.values())
            ref={"MCTS":"rNPV","Neural":"MCTS"}.get(name)
            if ref in groups:
                d=np.array([g[j]["npv"]-groups[ref][j]["npv"] for j in sorted(g.keys()&groups[ref].keys())])
                if len(d):
                    rng=np.random.default_rng([seed,77])
                    means=rng.choice(d,(2000,len(d))).mean(1)
                    item.update(reference=ref,delta=float(d.mean()),ci=np.percentile(means,[2.5,97.5]).tolist())
            result.append(item)
    return result

def save(path,obj):
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj,ensure_ascii=False))
    tmp.replace(path)

def run(out,c,n,budget,cases,names,ms=0,device="auto"):
    out.mkdir(exist_ok=True,parents=True)
    config=dict(model=c.model_dump(),n=n,budget=budget,cases=cases,names=names,ms=ms,device=device,
        version=hashlib.sha256(b"".join(Path("lab/"+x+".py").read_bytes() for x in ["run","environment","neural","search","finance"])).hexdigest())
    if (out/"config.json").exists() and json.loads((out/"config.json").read_text())!=config:
        raise ValueError("Use a new run ID for changed inputs or code")
    save(out/"config.json",config)
    save(out/"hardware.json",info())
    if "Neural" in names:
        for case in cases:
            tag=None if case in ("base","shock") else case
            meta_name=f"training-{tag}.json" if tag else "training.json"
            if not (out/meta_name).exists():
                w_train=World(scenario(c,"base" if case=="shock" else case))
                train(w_train,out,12 if len(c.projects)==2 else 48,device,tag=tag)
        if not (out/"training.json").exists():
            first_tag=next((case for case in cases if case not in ("base","shock")),None)
            if first_tag and (out/f"training-{first_tag}.json").exists():
                save(out/"training.json",json.loads((out/f"training-{first_tag}.json").read_text()))
    rows=[]
    for case in cases:
        w=World(scenario(c,case))
        tag=None if case in ("base","shock") else case
        net=load(w,out,tag=tag) if "Neural" in names else None
        for j in range(n):
            file=out/f"{case}-{j}.json"
            if not file.exists():
                batch=[episode(w,name,j,case,net,budget,ms) for name in names]
                save(file,batch)
            for row in json.loads(file.read_text()):
                row.pop("trace")
                rows.append(row)
            save(out/"progress.json",dict(done=len(rows),total=n*len(cases)*len(names)))
            if (j+1)%10==0 or j==n-1: print(case,j+1,n,flush=True)
    summary=summarize(rows,c.seed)
    if len(c.projects)==2 and c.horizon<=6:
        opt=exact(World(c))
        for item in summary:
            if item["case"]=="base":
                a=json.loads((out/"base-0.json").read_text())[names.index(item["name"])]["trace"][0]["action"]
                item["first_action_gap"]=opt["value"]-opt["actions"][a]
    save(out/"summary.json",summary)
    return summary

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("id")
    parser.add_argument("--n",type=int)
    parser.add_argument("--budget",type=int,default=32)
    parser.add_argument("--ms",type=float,default=0)
    parser.add_argument("--cases",nargs="+",choices=SCENARIOS)
    parser.add_argument("--device",choices=["cpu","mps","auto"],default="auto")
    args=parser.parse_args()
    smoke=args.id=="smoke"
    out=Path("reports")/args.id
    run(out,tiny() if smoke else base(),args.n or (4 if smoke else 100),args.budget,
        args.cases or ["base"],NAMES+["Milestone"],args.ms,args.device)

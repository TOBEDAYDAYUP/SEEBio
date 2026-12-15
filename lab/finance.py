import json, math
from pathlib import Path
from typing import Annotated, Literal
import numpy as np
from pydantic import BaseModel, ConfigDict, Field

Amount=Annotated[float,Field(ge=0,le=1e8)]
Probability=Annotated[float,Field(ge=0,le=1)]
Duration=Annotated[int,Field(ge=1,le=120)]

class Model(BaseModel):
    model_config=ConfigDict(extra="forbid",allow_inf_nan=False,strict=True)

class Stage(Model):
    p:Probability
    cost:Amount
    duration:Duration

class Project(Model):
    stage:int=Field(ge=0,le=3)
    sale:Amount
    scale:float=Field(gt=0,le=100)
    delay:int=Field(ge=0,le=40)

class Config(Model):
    units:Literal["USD million / quarter"]
    cash:Amount
    fee:Amount
    rate:float=Field(ge=0,le=1)
    horizon:Duration
    paths:int=Field(ge=1,le=1000000)
    seed:int=Field(ge=0,le=2**32-1)
    mode:Literal["sale","dcf"]
    peak:Amount
    ramp:Duration
    margin:Probability
    exclusive:Duration
    decay:Probability
    stages:list[Stage]=Field(min_length=4,max_length=4)
    projects:list[Project]=Field(min_length=1,max_length=10)

def base():
    return Config.model_validate_json(Path("configs/base.json").read_text())

def payment(c,p):
    if c.mode=="sale": return p.sale
    return sum(c.peak*c.margin*min(y/c.ramp,1)*(1-c.decay)**max(0,y-c.exclusive)
               /(1+c.rate)**y for y in range(1,c.exclusive+11))

def analytic(c,p,stage,t=0,limit=math.inf):
    cost=prob=0.
    survival=1.
    for s in c.stages[stage:]:
        if t>=limit: return -cost, cost, 0.
        cost+=survival*s.cost*p.scale*(1+c.rate)**(-t/4)
        survival*=s.p
        t+=s.duration+p.delay
    prob=survival if t<=limit else 0.
    return prob*payment(c,p)*(1+c.rate)**(-t/4)-cost,cost,prob

def stats(values):
    v=np.sort(np.asarray(values,dtype=np.float64))
    se=float(v.std(ddof=1)/math.sqrt(len(v))) if len(v)>1 else None
    return dict(mean=float(v.mean()),se=se,negative=float((v<0).mean()),
                tail=float(v[:math.ceil(.05*len(v))].mean()),
                **dict(zip(["p5","p25","median","p75","p95"],np.percentile(v,[5,25,50,75,95]).tolist())))

def demo(c,out):
    out.mkdir(parents=True,exist_ok=True)
    p=c.projects[0]
    expected,cost,prob=analytic(c,p,p.stage)
    rng=np.random.default_rng(c.seed)
    values=np.zeros(c.paths)
    gap=np.zeros(c.paths,dtype=int)
    ledger=[]
    longest=-1
    for start in range(0,c.paths,8192):
        v=values[start:start+8192]
        short=gap[start:start+8192]
        cash=np.full(len(v),c.cash,dtype=float)
        alive=np.ones(len(v),bool)
        t=0
        flows=[]
        for i in range(p.stage,4):
            s=c.stages[i]
            amount=s.cost*p.scale
            cash[alive]-=amount
            short[alive & (cash<0) & (short==0)]=t+1
            v[alive]-=amount*(1+c.rate)**(-t/4)
            if alive.any():
                sample=start+int(alive.argmax())
                flows.append([t,-amount,float(v[sample-start])])
            t+=s.duration+p.delay
            alive &= rng.random(len(v))<s.p
        v[alive]+=payment(c,p)*(1+c.rate)**(-t/4)
        if alive.any():
            sample=start+int(alive.argmax())
            flows.append([t,payment(c,p),float(v[sample-start])])
        if len(flows)>longest:
            longest=len(flows)
            ledger=flows
            example=sample
    result=stats(values)
    count,edges=np.histogram(values,bins=24)
    result.update(analytic=expected,cost=cost,success=prob,difference=result["mean"]-expected,
                  histogram=count.tolist(),edges=edges.tolist(),cdf=(count.cumsum()/c.paths).tolist(),
                  funding_gap=[float(((gap>0)&(gap<=q)).mean()) for q in range(1,t+1)],ledger=ledger,example=example)
    np.savetxt(out/"paths.csv",np.column_stack((np.arange(c.paths),values,gap)),delimiter=",",
               header="path,npv,first_unfunded_quarter",comments="",fmt=["%d","%.17g","%d"])
    (out/"config.json").write_text(c.model_dump_json(indent=2))
    (out/"summary.json").write_text(json.dumps(result,indent=2))
    (out/"index.html").write_text('<meta charset="utf-8"><style>body{margin:5%;font:18px system-ui;color:#16354b}td{padding:6px 24px;border-bottom:1px solid #ddd}</style><h1>SEE BIO · Synthetic fixed plan</h1>'
        +f'<p>USD million · {c.paths:,} paths · seed {c.seed} · rate {c.rate:.1%} · {c.mode} · no overhead or funding constraint</p>'
        +'<table>'+''.join(f'<tr><td>{k}</td><td>{v:.6f}</td></tr>' for k,v in result.items() if isinstance(v,float))
        +f'</table><p>Outcome percentiles describe paths. SE measures uncertainty of the mean. At zero discount the specified costs sum to 102.46, yielding 52.24.</p><h2>Path {example} · quarter, flow, cumulative PV</h2>'+str(ledger)+'<p><a href="paths.csv">Download paths</a></p>')
    return result

if __name__=="__main__":
    print({k:v for k,v in demo(base(),Path("reports/demo")).items() if not isinstance(v,list)})

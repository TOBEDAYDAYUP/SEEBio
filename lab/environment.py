from functools import cache
from itertools import product
from typing import NamedTuple
from .finance import base,payment,analytic

class State(NamedTuple):
    q:int
    cash:float
    jobs:tuple # (stage, remaining), -1 failed, 4 approved, -2 terminated
    ruined:bool=False

def tiny():
    c=base()
    c.projects=c.projects[-2:]
    c.projects[0].scale=1
    c.cash=165
    c.horizon=4
    for stage in c.stages: stage.duration=1
    for p in c.projects: p.delay=0
    return c

class World:
    def __init__(self,c):
        self.c=c
        self.initial=State(0,c.cash,tuple((p.stage,0) for p in c.projects))
        self.payout=[payment(c,p) for p in c.projects]
        self.df=[(1+c.rate)**(-q/4) for q in range(c.horizon+1)]
        self.values={}

    def done(self,s):
        return s.ruined or s.q>=self.c.horizon

    def legal(self,s):
        if self.done(s): return []
        actions=[-1]
        for i,(k,n) in enumerate(s.jobs):
            if 0<=k<4 and not n and self.c.stages[k].cost*self.c.projects[i].scale<=s.cash-self.c.fee:
                actions.append(i)
        return actions

    def value(self,s,i):
        key=s.q,i,s.jobs[i][0]
        if key not in self.values:
            self.values[key]=analytic(self.c,self.c.projects[i],key[2],s.q,self.c.horizon)[0]
        return self.values[key]

    def step(self,s,a,draw,log=None):
        c=self.c
        if a not in self.legal(s): raise ValueError("Illegal action")
        fee=min(s.cash,c.fee)
        ruined=s.cash<c.fee
        jobs=list(s.jobs)
        cost=income=0.
        events=[]
        if a>=0:
            k=jobs[a][0]
            cost=c.stages[k].cost*c.projects[a].scale
            jobs[a]=(k,c.stages[k].duration+c.projects[a].delay)
        for i,(k,n) in enumerate(jobs):
            if not n or ruined: continue
            if n>1:
                jobs[i]=(k,n-1)
                continue
            ok=draw(i,k,c.stages[k].p)
            jobs[i]=(k+1 if ok else -1,0)
            if ok and k==3: income+=self.payout[i]
            if log is not None: events.append([i,k,bool(ok)])
        if ruined or s.q+1==c.horizon:
            jobs=[(-2,0) if 0<=k<4 else (k,n) for k,n in jobs]
        cash=s.cash-fee-cost+income
        assert cash>=-1e-8 and abs((cash-s.cash)-(income-cost-fee))<1e-5
        reward=income*self.df[s.q+1]-(fee+cost)*self.df[s.q]
        after=State(s.q+1,max(0.,cash),tuple(jobs),ruined)
        if log is not None:
            log.update(quarter=s.q+1,opening=s.cash,fee=fee,cost=cost,income=income,closing=after.cash,
                       events=events,jobs=jobs,action=a,legal=self.legal(s),pv=reward)
        return after,reward

def exact(w):
    if len(w.c.projects)>2 or w.c.horizon>6: raise ValueError("Tiny case only")
    @cache
    def solve(s):
        if w.done(s): return 0,{}
        values={}
        for a in w.legal(s):
            due=[]
            w.step(s,a,lambda i,k,p:due.append(p))
            total=0.
            for bits in product([False,True],repeat=len(due)):
                prob=1.
                for bit,p in zip(bits,due): prob*=p if bit else 1-p
                it=iter(bits)
                child,r=w.step(s,a,lambda *_:next(it))
                total+=prob*(r+solve(child)[0])
            values[a]=total
        return max(values.values()),values
    v,actions=solve(w.initial)
    return dict(value=v,actions=actions,optimal=[a for a,x in actions.items() if abs(x-v)<1e-8])

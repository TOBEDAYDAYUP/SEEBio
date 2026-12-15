import pytest
from lab.finance import base,analytic,demo,Config,payment

def test_hand(tmp_path):
    c=base()
    p=c.projects[0]
    c.rate=0
    assert analytic(c,p,0)==pytest.approx((52.24,102.46,.1547))
    c.paths=10
    c.stages[0].p=0
    assert analytic(c,p,0)[0]==demo(c,tmp_path)["mean"]==-20
    for s in c.stages: s.p=1
    assert analytic(c,p,0)[0]==demo(c,tmp_path)["mean"]==750
    c.rate=.1
    assert analytic(c,p,0)[0]==pytest.approx(-20-50/1.1-150/1.1**2.5-30/1.1**5+1000/1.1**6)
    c.mode="dcf"
    value=payment(c,p)
    p.sale=100
    assert payment(c,p)==value

def test_reject():
    for k,v in [("duration",-1),("p",1.1),("cost",float("nan"))]:
        raw=base().model_dump()
        raw["stages"][0][k]=v
        with pytest.raises(ValueError): Config(**raw)
    with pytest.raises(ValueError): Config(**(base().model_dump()|{"units":"USD"}))

from lab.environment import World,tiny,exact

def test_cash_and_timing():
    w=World(base())
    s=w.initial
    for q in range(4):
        s,r=w.step(s,0 if q==0 else -1,lambda *_:True)
        assert s.cash==500-20-2*(q+1)
        assert s.jobs[0]==((0,3-q) if q<3 else (1,0))
    assert w.legal(s._replace(cash=5))==[-1]
    poor,r=w.step(s._replace(cash=1),-1,lambda *_:True)
    assert poor.ruined and poor.cash==0 and not w.legal(poor)
    with pytest.raises(ValueError): w.step(w.initial,11,lambda *_:True)

def test_exact():
    w=World(tiny())
    assert set(exact(w)["actions"])=={-1,0,1}
    child,r=w.step(w.initial,1,lambda *_:True)
    assert child.cash==553 and child.jobs[1]==(4,0)
    assert r==pytest.approx(420/1.1**.25-32)

import random
from lab.search import choose,NAMES

def test_search():
    w=World(tiny())
    for name in NAMES[:-1]:
        a,info=choose(w,w.initial,name,random.Random(42))
        assert a in w.legal(w.initial)
        assert info["transitions"]<=128
        if name in ("Flat","MCTS"):
            assert all(b["visits"] for b in info["branches"].values())
    assert choose(w,w.initial,"MCTS",random.Random(42))[0]==1
    assert choose(World(base()),World(base()).initial,"Greedy",random.Random(1))[0]==-1

from lab.run import episode,run,events
import json

def test_hidden_and_chance():
    w=World(tiny())
    draws=[events(42,j,"base") for j in range(1000)]
    assert .8<sum(draw(1,3,.85) for draw in draws)/1000<.9
    assert {episode(w,"MCTS",1,case,None,32,0)["trace"][0]["action"] for case in ("base","shock")}=={1}
    assert any(draw(0,2,.65)!=events(42,j,"shock")(0,2,.65) for j,draw in enumerate(draws))

def test_resume(tmp_path):
    names=NAMES[:-1]
    run(tmp_path,tiny(),3,8,["base"],names)
    path=tmp_path/"base-1.json"
    original=json.loads(path.read_text())
    path.unlink()
    summary=run(tmp_path,tiny(),3,8,["base"],names)
    assert all(r["n"]==3 for r in summary)
    for a,b in zip(original,json.loads(path.read_text())):
        for key in ["npv","trace","cash","approved"]: assert a[key]==b[key]

def test_api():
    from fastapi.testclient import TestClient
    from lab.api import app
    client=TestClient(app)
    body=dict(config=base().model_dump(),kind="valuation",names=["Random"])
    assert client.post("/validate",json=body).status_code==200
    body["config"]["rate"]=-1
    assert client.post("/jobs",json=body).status_code==422
    assert client.get("/jobs/unknown").status_code==404

from lab.neural import train as train_net, load as load_net

def test_search_unvisited_order_and_truncation(tmp_path):
    w=World(base())
    seen=set()
    for seed in range(20):
        _,info=choose(w,w.initial,"MCTS",random.Random(seed),budget=8)
        for act,b in info["branches"].items():
            if b["visits"]: seen.add(act)
    assert {7,8,9}.issubset(seen)
    w_tiny=World(tiny())
    train_net(w_tiny,tmp_path,8,"cpu")
    net=load_net(w_tiny,tmp_path)
    a_tiny,info_tiny=choose(w_tiny,w_tiny.initial,"Neural",random.Random(42),budget=32,net=net,ms=0.001)
    assert a_tiny in w_tiny.legal(w_tiny.initial)
    net_dir=tmp_path/"base_net"
    net_dir.mkdir()
    train_net(w,net_dir,8,"cpu")
    net_base=load_net(w,net_dir)
    a_base,info_base=choose(w,w.initial,"Neural",random.Random(42),budget=32,net=net_base)
    assert a_base in w.legal(w.initial)
    assert sum(1 for b in info_base["branches"].values() if b["visits"]>0)>=8

def test_hidden_future_full_portfolio(tmp_path):
    w=World(base())
    train_net(w,tmp_path,8,"cpu")
    net=load_net(w,tmp_path)
    for name in ["Flat","MCTS","Neural"]:
        a0,b0=choose(w,w.initial,name,random.Random(99),budget=16,net=net if name=="Neural" else None)
        s_mid,_=w.step(w.initial,a0,lambda i,k,p:i%2==0)
        a_mid0,bm0=choose(w,s_mid,name,random.Random(101),budget=16,net=net if name=="Neural" else None)
        # Re-evaluating from identical observed state and planning RNG cannot see hidden draws
        a1,b1=choose(w,w.initial,name,random.Random(99),budget=16,net=net if name=="Neural" else None)
        s_mid_alt,_=w.step(w.initial,a1,lambda i,k,p:i%2==0)
        a_mid1,bm1=choose(w,s_mid_alt,name,random.Random(101),budget=16,net=net if name=="Neural" else None)
        assert a0==a1 and b0["branches"]==b1["branches"]
        assert a_mid0==a_mid1 and bm0["branches"]==bm1["branches"]

def test_neural_early_stopping(tmp_path):
    w=World(tiny())
    train_net(w,tmp_path,8,"cpu")
    meta=json.loads((tmp_path/"training.json").read_text())
    assert meta["best_val_loss"]<=meta["curve"][-1][2]+1e-12
    net=load_net(w,tmp_path)
    legal=w.legal(w.initial)
    probs,val=net(w.initial,legal)
    assert set(probs)==set(legal)
    assert abs(sum(probs.values())-1.0)<1e-6

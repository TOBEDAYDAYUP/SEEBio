import json,os,random,time
import torch
from torch import nn
from .device import device
from .search import choose,SCALE

FEATURE_DIM=116
TEACHER_BUDGET=24
TRAIN_EPOCHS=100
LR=3e-3
WEIGHT_DECAY=1e-4

def features(w,s):
    h=max(1,w.c.horizon)
    rem=max(0,h-s.q)
    legal=set(w.legal(s))
    x=[s.cash/1000.,s.q/h,rem/40.,w.c.fee*rem/1000.,min(s.cash/max(w.c.fee,1e-6)/40.,2.0),w.c.rate]
    for i,(k,n) in enumerate(s.jobs):
        p=w.c.projects[i]
        active=1.0 if (0<=k<4 and n>0) else 0.0
        ready=1.0 if (0<=k<4 and n==0) else 0.0
        approved=1.0 if k==4 else 0.0
        dead=1.0 if k<0 else 0.0
        can_start=1.0 if i in legal else 0.0
        cost=w.c.stages[k].cost*p.scale/1000. if 0<=k<4 else 0.0
        prob=w.c.stages[k].p if 0<=k<4 else 0.0
        val=w.value(s,i)/1000. if (0<=k<4 and n==0) else 0.0
        x.extend([k/4. if k>=0 else -0.5,n/12.,active,ready,approved,dead,can_start,cost,prob,val,w.payout[i]/1000.])
    return x+[0.]*(FEATURE_DIM-len(x))

class PolicyValueNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.trunk=nn.Sequential(nn.Linear(FEATURE_DIM,96),nn.Tanh(),nn.Linear(96,64),nn.Tanh())
        self.policy=nn.Linear(64,11)
        self.value=nn.Linear(64,1)
    def forward(self,x):
        h=self.trunk(x)
        return self.policy(h),self.value(h).squeeze(-1)

def model():
    return PolicyValueNet()

def _paths(out,tag=None):
    suffix=f"-{tag}" if tag else ""
    return out/f"model{suffix}.pt",out/f"training{suffix}.json"

def train(w,out,count,choice="auto",tag=None):
    start=time.perf_counter()
    seed=w.c.seed
    torch.manual_seed(seed)
    target=device(choice)
    val_count=max(4,count//4)
    rows=[]
    split=0
    for j in range(count+val_count):
        if j==count: split=len(rows)
        event=random.Random(f"{seed}:train-events:{j}")
        planning=random.Random(f"{seed}:teacher:{j}")
        s=w.initial
        episode=[]
        while not w.done(s):
            legal=w.legal(s)
            a,info=choose(w,s,"MCTS",planning,TEACHER_BUDGET)
            pi=[0.]*11
            sims=max(1,info["simulations"])
            tv=0.
            has_tv=bool(info["branches"]) and len(legal)>1
            for i in legal:
                if info["branches"]:
                    b=info["branches"][i]
                    w_i=b["visits"]/sims
                    pi[i+1]=w_i
                    if b["value"] is not None: tv+=w_i*b["value"]
                    else: has_tv=False
                else:
                    pi[i+1]=1.
            child,r=w.step(s,a,lambda i,k,p:event.random()<p)
            episode.append((features(w,s),pi,[i-1 in legal for i in range(11)],r,tv if has_tv else None,w.df[s.q]))
            s=child
        value=0.
        for x_row,pi,mask,r,tv,dfq in reversed(episode):
            value+=r
            target_v=(0.5*value+0.5*tv) if tv is not None else value
            rows.append((x_row,pi,mask,target_v/(SCALE*dfq)))
    x,pi,mask,y=[torch.tensor(col,device=target) for col in zip(*rows)]
    network=model().to(target)
    opt=torch.optim.AdamW(network.parameters(),lr=LR,weight_decay=WEIGHT_DECAY)
    curve=[]
    best_val=float("inf")
    best_epoch=0
    best_state=None
    for epoch in range(TRAIN_EPOCHS):
        network.train()
        logits,vpred=network(x[:split])
        logits=logits.masked_fill(~mask[:split],-1e6)
        loss=(-(pi[:split]*logits.log_softmax(1)).sum(1)+(vpred-y[:split])**2).mean()
        opt.zero_grad()
        loss.backward()
        opt.step()
        network.eval()
        with torch.inference_mode():
            t_log,t_val=network(x[:split])
            t_log=t_log.masked_fill(~mask[:split],-1e6)
            tloss=float((-(pi[:split]*t_log.log_softmax(1)).sum(1)+(t_val-y[:split])**2).mean())
            v_log,v_val=network(x[split:])
            v_log=v_log.masked_fill(~mask[split:],-1e6)
            vloss=float((-(pi[split:]*v_log.log_softmax(1)).sum(1)+(v_val-y[split:])**2).mean())
        curve.append([epoch,tloss,vloss])
        if vloss<best_val:
            best_val=vloss
            best_epoch=epoch
            best_state={k:v.detach().cpu().clone() for k,v in network.state_dict().items()}
    if target=="mps": torch.mps.synchronize()
    model_path,meta_path=_paths(out,tag)
    tmp_pt=model_path.with_suffix(".pt.tmp")
    torch.save(best_state,tmp_pt)
    os.replace(tmp_pt,model_path)
    meta=dict(device=target,seconds=time.perf_counter()-start,curve=curve,best_epoch=best_epoch,best_val_loss=best_val,
              train_rows=split,validation_rows=len(rows)-split,feature_dim=FEATURE_DIM,teacher_budget=TEACHER_BUDGET,epochs=TRAIN_EPOCHS,
              features="global[cash,q,rem,fee_rem,runway,rate] + 10x[stage,rem,active,ready,approved,dead,legal,cost,p,rnpv,payout]",value_scale=SCALE)
    tmp_meta=meta_path.with_suffix(".json.tmp")
    tmp_meta.write_text(json.dumps(meta))
    os.replace(tmp_meta,meta_path)

def load(w,out,tag=None):
    model_path,_=_paths(out,tag)
    net=model()
    net.load_state_dict(torch.load(model_path,map_location="cpu",weights_only=True))
    net.eval()
    @torch.inference_mode()
    def predict(s,legal):
        logits,val=net(torch.tensor(features(w,s)))
        probs=logits[[i+1 for i in legal]].softmax(0).tolist()
        return dict(zip(legal,probs)),val.item()*SCALE*w.df[s.q]
    return predict

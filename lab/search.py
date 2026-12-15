import math,time

NAMES=["Random","Greedy","rNPV","Flat","MCTS","Neural"]
SCALE=1000.
C_UCT=0.3
C_PUCT=1.0
ROLLOUT_MIX=0.5

def rule(w,s,name,rng):
    actions=w.legal(s)
    if name=="Random": return rng.choice(actions),{}
    scores={-1:0.}
    for i in actions[1:]:
        if name=="rNPV":
            scores[i]=w.value(s,i)
            continue
        k=s.jobs[i][0]
        stage=w.c.stages[k]
        p=w.c.projects[i]
        end=s.q+stage.duration+p.delay
        score=-stage.cost*p.scale*w.df[s.q]
        if k==3 and end<=w.c.horizon and (end==s.q+1 or name=="Milestone"):
            score+=stage.p*w.payout[i]*w.df[end]
        scores[i]=score
    return max(scores,key=scores.get),scores

def choose(w,root,name,rng,budget=32,net=None,ms=0):
    actions=w.legal(root)
    info=dict(transitions=0,inferences=0,branches={},simulations=0)
    if name in NAMES[:3]+["Milestone"] or len(actions)==1:
        a,info["scores"]=rule(w,root,name,rng)
        return a,info
    end=time.perf_counter()+ms/1000
    limit=budget*(w.c.horizon-root.q)
    tree={}
    def budget_left():
        return (time.perf_counter()<end) if ms else (info["transitions"]<limit)
    def expand(s):
        legal=w.legal(s).copy()
        rng.shuffle(legal)
        if name=="Neural":
            priors,value=net(s,legal)
            info["inferences"]+=1
        else:
            priors={i:1/len(legal) for i in legal}
            value=0.
        tree[s]={i:[0,0.,priors[i]] for i in legal}
        return value
    expand(root)
    n_proj=len(w.c.projects)
    plan_tables=[]
    ref_vals=[]
    def get_scenario(k):
        while len(plan_tables)<=k:
            if not budget_left(): return None,0.
            tbl=[[rng.random() for _ in range(4)] for _ in range(n_proj)]
            dr=lambda i,st,p,t=tbl:t[i][st]<p
            s_ref=root
            v_ref=0.
            while not w.done(s_ref):
                if not budget_left(): return None,0.
                a_ref,_=rule(w,s_ref,"rNPV",rng)
                info["transitions"]+=1
                s_ref,r_ref=w.step(s_ref,a_ref,dr)
                v_ref+=r_ref
            plan_tables.append(tbl)
            ref_vals.append(v_ref)
        tbl=plan_tables[k]
        return (lambda i,st,p,t=tbl:t[i][st]<p),ref_vals[k]
    def advance(s,a,draw):
        info["transitions"]+=1
        return w.step(s,a,draw)
    def select_action(s):
        node=tree[s]
        total=sum(x[0] for x in node.values())
        denom=SCALE*w.df[s.q]
        if name=="Neural":
            fpu=(sum(x[1] for x in node.values())/total) if total else 0.
            return max(node,key=lambda i:((node[i][1]/node[i][0] if node[i][0] else fpu)/denom+C_PUCT*node[i][2]*math.sqrt(total+1)/(1+node[i][0])))
        return max(node,key=lambda i:(node[i][1]/node[i][0]/denom+C_UCT*math.sqrt(math.log(total+1)/node[i][0])) if node[i][0] else math.inf)
    order=actions.copy()
    rng.shuffle(order)
    while budget_left() and info["simulations"]<budget:
        path=[]
        future=0.
        completed=False
        root_node=tree[root]
        total0=sum(x[0] for x in root_node.values())
        a0=order[total0%len(order)] if name=="Flat" else select_action(root)
        draw,v_ref=get_scenario(root_node[a0][0])
        if draw is None or not budget_left(): break
        s,r=advance(root,a0,draw)
        path.append((root_node[a0],r))
        if w.done(s):
            completed=True
        elif name=="Flat" or s not in tree:
            lv=0.
            if name!="Flat": lv=expand(s)
            roll=0.
            while not w.done(s) and budget_left():
                ra,_=rule(w,s,"rNPV",rng)
                s,rr=advance(s,ra,draw)
                roll+=rr
            if w.done(s):
                future=((1.-ROLLOUT_MIX)*lv+ROLLOUT_MIX*roll) if name=="Neural" else roll
                completed=True
        else:
            while not w.done(s):
                if not budget_left(): break
                a=select_action(s)
                child,r=advance(s,a,draw)
                path.append((tree[s][a],r))
                s=child
                if w.done(s):
                    completed=True
                    break
                if s not in tree:
                    lv=expand(s)
                    roll=0.
                    while not w.done(s) and budget_left():
                        ra,_=rule(w,s,"rNPV",rng)
                        s,rr=advance(s,ra,draw)
                        roll+=rr
                    if w.done(s):
                        future=((1.-ROLLOUT_MIX)*lv+ROLLOUT_MIX*roll) if name=="Neural" else roll
                        completed=True
                    break
        if not completed or not path: break
        future-=v_ref
        for edge,r in reversed(path):
            future+=r
            edge[0]+=1
            edge[1]+=future
        info["simulations"]+=1
    info["branches"]={i:dict(visits=n,value=((sum(ref_vals[:n])+v)/n) if n else None,prior=p) for i,(n,v,p) in tree[root].items()}
    def rank(i):
        n,v,p=tree[root][i]
        return (n if name!="Flat" else 0,v/n if n else -math.inf,p)
    return max(actions,key=rank),info

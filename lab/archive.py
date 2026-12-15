"""Versioned local experiments. The historical engine stays byte-identical."""
import argparse
import fcntl
import hashlib
import json
import subprocess
import time
import traceback
import uuid
from pathlib import Path

from handoff import now
from .device import info
from .environment import World, tiny
from .finance import Config, base, demo
from .neural import TEACHER_BUDGET, TRAIN_EPOCHS, train
from .run import NAMES, SCENARIOS, run, save
from .search import C_PUCT, C_UCT, ROLLOUT_MIX, SCALE

ROOT = Path("reports")

def fingerprint():
    files = sorted(Path("lab").glob("*.py")) + [Path("requirements.lock"), Path("handoff.py")]
    return {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}

def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()

def execute(folder, spec):
    with (folder/"writer.lock").open("a") as guard:
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        manifest = folder/"manifest.json"
        if manifest.exists():
            previous = json.loads(manifest.read_text())
            if (folder/"complete.json").exists() or previous["spec"] != spec or previous["sources"] != fingerprint():
                raise ValueError("Completed or incompatible run. Use a fresh ID.")
            if spec["kind"] != "experiment":
                raise ValueError("Only path batches support resume")
        else:
            lock = Path(".agent-lock")
            owner = json.loads(lock.read_text())["agent"] if lock.exists() else "local"
            save(manifest, dict(id=folder.name, created=now(), agent=owner,
                commit=git("rev-parse","HEAD"), changes=git("status","--short"),
                spec=spec, sources=fingerprint(), hardware=info(),
                reproduce=f".venv/bin/python -m lab.archive --repeat {folder.name}",
                algorithm=f"lab/search.py SCALE={int(SCALE)} UCT={C_UCT} PUCT={C_PUCT} mix={ROLLOUT_MIX} CRN-CV, teacher={TEACHER_BUDGET}, epochs={TRAIN_EPOCHS}"))
            source = folder/"source"
            source.mkdir()
            for path in fingerprint():
                (source/Path(path).name).write_bytes(Path(path).read_bytes())
        start = time.perf_counter()
        with (folder/"attempts.log").open("a") as log:
            print(now(),"started",file=log,flush=True)
            try:
                c = Config(**spec["config"])
                if spec["kind"]=="valuation":
                    result = demo(c,folder)
                    analysis = f"n={c.paths}, mean minus analytic {result['difference']}, SE {result['se']}"
                elif spec["kind"]=="train":
                    train(World(c),folder,spec["n"],spec["device"])
                    result=json.loads((folder/"training.json").read_text())
                    analysis=f"Last epoch, train and validation losses {result['curve'][-1]}"
                else:
                    result=run(folder,c,spec["n"],spec["budget"],spec["cases"],
                               spec["names"],spec["ms"],spec["device"])
                    analysis="\n".join(f"{r['case']} {r['name']} mean {r['mean']:.3f}, depletion {r['ruin']:.2%}, paired interval {r.get('ci','n/a')}" for r in result)
                (folder/"analysis.md").write_text(analysis+"\n")
                save(folder/"complete.json",dict(end=now(),attempt_seconds=time.perf_counter()-start))
            except BaseException:
                traceback.print_exc(file=log)
                raise
            finally:
                print(now(),"elapsed",time.perf_counter()-start,file=log)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("kind",nargs="?",choices=["experiment","train","valuation","smoke","benchmark"],default="experiment")
    parser.add_argument("--n",type=int)
    parser.add_argument("--budget",type=int,default=32)
    parser.add_argument("--ms",type=float,default=0)
    parser.add_argument("--cases",choices=SCENARIOS,nargs="+",default=["base"])
    parser.add_argument("--device",choices=["auto","cpu","mps"],default="auto")
    parser.add_argument("--seed",type=int,default=None)
    parser.add_argument("--purpose",default="local reproducibility check")
    action=parser.add_mutually_exclusive_group()
    action.add_argument("--resume")
    action.add_argument("--repeat")
    args=parser.parse_args()
    key=args.resume or args.repeat
    if key:
        if not key.isalnum(): parser.error("Invalid ID")
        spec=json.loads((ROOT/key/"manifest.json").read_text())["spec"]
    else:
        c=tiny() if args.kind=="smoke" else base()
        if args.seed is not None: c.seed=args.seed
        n=args.n if args.n is not None else {"train":48,"smoke":4,"benchmark":100,"valuation":c.paths}.get(args.kind,10)
        if n<1 or args.budget<1 or not 0<=args.ms<=60000 or len(set(args.cases))!=len(args.cases):
            parser.error("Invalid budget, path count or repeated case")
        if args.kind=="valuation": c.paths=n
        spec=dict(kind=args.kind if args.kind in ("train","valuation") else "experiment",
                  config=c.model_dump(),purpose=args.kind+" "+args.purpose,n=n,budget=args.budget,
                  names=NAMES+["Milestone"],cases=args.cases,device=args.device,ms=args.ms)
    folder=ROOT/(args.resume or uuid.uuid4().hex)
    if not args.resume: folder.mkdir(parents=True)
    print(folder,flush=True)
    execute(folder,spec)

if __name__=="__main__":
    main()

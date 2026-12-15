import json,subprocess,sys,uuid,zipfile,tempfile
from typing import Literal
from pathlib import Path
from fastapi import FastAPI,HTTPException,BackgroundTasks
from fastapi.responses import FileResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from pydantic import Field
from .finance import Config,Model,base

app=FastAPI()
app.add_middleware(TrustedHostMiddleware,allowed_hosts=["localhost","127.0.0.1","testserver"])
ROOT=Path("reports")
jobs={}
class Request(Model):
    config:Config
    kind:Literal["valuation","experiment"]
    scenario:Literal["base","half","cost","delay","shock","extended"]="base"
    budget:Literal[8,32,128]=32
    n:int=Field(default=10,ge=1,le=1000)
    names:list[Literal["Random","Greedy","rNPV","Flat","MCTS","Neural","Milestone"]]=Field(min_length=1,max_length=7)
    ms:Literal[0,3,10]=0

def directory(key):
    if not key.isalnum() or not (ROOT/key).is_dir(): raise HTTPException(404)
    return ROOT/key

@app.get("/")
def index(): return FileResponse("lab/index.html")

@app.get("/default")
def default(): return base()

@app.post("/validate")
def validate(req:Request): return req

@app.post("/jobs")
def create(req:Request):
    if len(set(req.names))!=len(req.names): raise HTTPException(422,"Duplicate strategy")
    if sum(p.poll() is None for p in jobs.values())>=2: raise HTTPException(429,"Two active jobs")
    key=uuid.uuid4().hex
    folder=ROOT/key
    folder.mkdir(parents=True)
    (folder/"request.json").write_text(req.model_dump_json())
    with (folder/"run.log").open("w") as log:
        jobs[key]=subprocess.Popen([sys.executable,"-m","lab.api",key],stdout=log,stderr=log)
    return {"id":key}

@app.get("/jobs/{key}")
def status(key:str):
    folder=directory(key)
    def read(name):
        path=folder/(name+".json")
        if path.exists(): return json.loads(path.read_text())
    active=key in jobs and jobs[key].poll() is None
    state="running" if active else "cancelled" if (folder/"cancel").exists() else "complete" if (folder/"summary.json").exists() else "failed"
    return dict(state=state,progress=read("progress"),summary=read("summary") if state=="complete" else None,
                config=read("config") if not active else None,request=read("request"),
                error=(folder/"run.log").read_text()[-500:] if state=="failed" and (folder/"run.log").exists() else "")

@app.delete("/jobs/{key}")
def cancel(key:str):
    folder=directory(key)
    if key in jobs and jobs[key].poll() is None:
        (folder/"cancel").touch()
        jobs[key].terminate()
    return status(key)

@app.get("/jobs/{key}/trace/{case}/{j}")
def trace(key:str,case:str,j:int):
    path=directory(key)/f"{case}-{j}.json"
    if not case.isalpha() or not path.is_file(): raise HTTPException(404)
    return json.loads(path.read_text())

@app.get("/jobs/{key}/export")
def export(key:str,background_tasks:BackgroundTasks):
    folder=directory(key)
    if status(key)["state"]!="complete": raise HTTPException(409)
    with tempfile.NamedTemporaryFile(suffix=".zip",delete=False) as tmp:
        with zipfile.ZipFile(tmp,"w",zipfile.ZIP_DEFLATED) as z:
            for path in folder.iterdir():
                if path.is_file() and path.name not in {"manifest.json","writer.lock","attempts.log","run.log"}: z.write(path,path.name)
    background_tasks.add_task(Path(tmp.name).unlink)
    return FileResponse(tmp.name,filename=f"SEE-BIO-{key}.zip",background=background_tasks)

if __name__=="__main__":
    folder=directory(sys.argv[1])
    req=Request.model_validate_json((folder/"request.json").read_text())
    from .archive import execute
    execute(folder,dict(kind=req.kind, config=req.config.model_dump(), purpose="Local UI "+req.kind,
        n=req.config.paths if req.kind=="valuation" else req.n, budget=req.budget,
        cases=[req.scenario], names=req.names, ms=req.ms, device="auto"))

import json
import pytest
from lab import archive
from lab.environment import tiny

def test_archive_resume(tmp_path,monkeypatch):
    spec=dict(kind="experiment",config=tiny().model_dump(),n=2,names=["MCTS","rNPV"],
              cases=["base"],ms=0,budget=8,device="cpu",purpose="interruption")
    real=archive.run
    def interrupted(*args):
        real(*args)
        raise InterruptedError
    monkeypatch.setattr(archive,"run",interrupted)
    with pytest.raises(InterruptedError):
        archive.execute(tmp_path,spec)
    first=tmp_path/"base-0.json"
    stamp=first.stat().st_mtime_ns
    monkeypatch.setattr(archive,"run",real)
    with pytest.raises(ValueError): archive.execute(tmp_path,spec|{"budget":9})
    archive.execute(tmp_path,spec)
    assert first.stat().st_mtime_ns==stamp
    assert json.loads((tmp_path/"progress.json").read_text())["done"]==4
    assert "InterruptedError" in (tmp_path/"attempts.log").read_text()
    with pytest.raises(ValueError): archive.execute(tmp_path,spec)

def test_job_archive(tmp_path,monkeypatch):
    import subprocess
    import sys
    import os
    from lab.api import Request
    from lab.finance import base
    from pathlib import Path
    key="isolated"
    folder=tmp_path/"reports"/key
    folder.mkdir(parents=True)
    c=base()
    c.paths=12
    request=Request(config=c,kind="valuation",names=["Random"])
    (folder/"request.json").write_text(request.model_dump_json())
    for name in ["lab","handoff.py","requirements.lock"]:
        (tmp_path/name).symlink_to(Path(name).resolve())
    env=dict(os.environ,GIT_DIR=str(Path(".git").resolve()),GIT_WORK_TREE=str(Path.cwd()))
    subprocess.run([sys.executable,"-m","lab.api",key],cwd=tmp_path,check=True,env=env)
    assert (folder/"complete.json").exists()
    assert len((folder/"paths.csv").read_text().splitlines())==13

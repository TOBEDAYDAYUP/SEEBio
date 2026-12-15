from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import shutil
import subprocess
import sys

def test_lease(tmp_path):
    script=shutil.copy("handoff.py",tmp_path)
    def call(*args):
        return subprocess.run([sys.executable,script,*args],text=True,capture_output=True)
    assert json.loads(call("review").stdout)["state"]=="free"
    agents=["codex","antigravity"]
    with ThreadPoolExecutor(2) as pool:
        results=list(pool.map(lambda agent:call("start",agent),agents))
    assert sorted(r.returncode for r in results)==[0,1]
    winner=next(i for i,r in enumerate(results) if r.returncode==0)
    owner=agents[winner]
    other=agents[1-winner]
    token=results[winner].stdout.strip()
    review=call("review").stdout
    assert token not in review and token not in (tmp_path/".agent-lock").read_text()
    lease=json.loads(review)["lease"]
    assert call("check",owner,token).returncode==0
    assert call("finish",other,token).returncode
    assert call("finish",owner,"bad").returncode
    assert call("recover",owner,lease).returncode
    assert call("recover",owner,lease,"--confirmed-stopped").returncode==0
    new=call("start",owner).stdout.strip()
    assert call("recover",owner,lease,"--confirmed-stopped").returncode
    assert call("finish",owner,token).returncode
    assert call("finish",owner,new).returncode==0
    assert call("start",other).returncode==0

import json, platform, subprocess, time
from pathlib import Path
import torch

def device(choice="auto"):
    return "mps" if choice!="cpu" and torch.backends.mps.is_available() else "cpu"

def info():
    def read(*cmd):
        try:
            return subprocess.check_output(cmd, text=True).strip()
        except (OSError, subprocess.CalledProcessError):
            return "unavailable"
    return dict(chip=read("sysctl","-n","machdep.cpu.brand_string"), memory=read("sysctl","-n","hw.memsize"),
                system=platform.mac_ver()[0], arch=platform.machine(), python=platform.python_version(),
                node=read("node","-v"), npm=read("npm","-v"), torch=torch.__version__, device=device(),
                fallback="" if device()=="mps" else "torch.backends.mps.is_available() returned False")

if __name__=="__main__":
    details=info()
    torch.manual_seed(42)
    x=torch.randn(1024,64,dtype=torch.float64)
    reference=x@x.T
    for target in {"cpu",device()}:
        for i in range(12):
            start=time.perf_counter()
            a=x.float().to(target)
            result=(a@a.T).cpu()
            if target=="mps": torch.mps.synchronize()
            if i==1: warm=time.perf_counter()
        details[target]=dict(batch=1024,warmups=2,transfer_included=True,
            seconds_per_batch=(time.perf_counter()-warm)/10,max_abs_error=(result-reference).abs().max().item())
    Path("reports").mkdir(exist_ok=True)
    Path("reports/device.json").write_text(json.dumps(details,indent=2))
    print(details)

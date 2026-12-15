"""Check archived ledgers independently of the search engine."""
import json
from math import isclose
from pathlib import Path

def audit(folder):
    cfg=json.loads((folder/"config.json").read_text())
    model=cfg["model"]
    quarters=0
    for case in cfg["cases"]:
        for j in range(cfg["n"]):
            rows=json.loads((folder/f"{case}-{j}.json").read_text())
            assert [r["name"] for r in rows]==cfg["names"]
            for row in rows:
                assert row["path"]==j and row["case"]==case
                cash=model["cash"]/(2 if case=="half" else 1)
                value=0
                for q,t in enumerate(row["trace"]):
                    assert t["action"] in t["legal"] and t["quarter"]==q+1
                    assert isclose(cash,t["opening"],abs_tol=1e-7)
                    cash+=t["income"]-t["cost"]-t["fee"]
                    assert cash>=-1e-7 and isclose(cash,t["closing"],abs_tol=1e-7)
                    value+=t["income"]/(1+model["rate"])**((q+1)/4)
                    value-=(t["cost"]+t["fee"])/(1+model["rate"])**(q/4)
                    quarters+=1
                assert isclose(value,row["npv"],abs_tol=1e-7)
                assert isclose(cash,row["cash"],abs_tol=1e-7)
    return quarters

if __name__=="__main__":
    result={path.name:audit(path) for path in Path("reports").iterdir()
            if (path/"training.json").exists() and (path/"summary.json").exists()}
    print(result,sum(result.values()))
    Path("reports/audit.json").write_text(json.dumps(result,indent=2))

"""Create a compact tracked index without modifying archived files."""
import json
from pathlib import Path

index={}
for folder in sorted(Path("reports").iterdir()):
    if not folder.is_dir(): continue
    record={}
    for name in ["progress","complete","config","training","summary","manifest"]:
        file=folder/(name+".json")
        if not file.is_file(): continue
        data=json.loads(file.read_text())
        if name=="manifest":
            data={k:data[k] for k in ["id","created","agent","commit","spec","reproduce"]}
        if name=="training": data={k:v for k,v in data.items() if k!="curve"}
        if name=="summary" and isinstance(data,dict):
            data={k:v for k,v in data.items() if not isinstance(v,list)}
        record[name]=data
    record["cancelled"]=(folder/"cancel").exists()
    record["raw_batches"]=sum(1 for p in folder.glob("*-*.json"))
    index[folder.name]=record
Path("experiments/index.json").write_text(json.dumps(index,ensure_ascii=False,indent=2))
print(len(index),"directories")

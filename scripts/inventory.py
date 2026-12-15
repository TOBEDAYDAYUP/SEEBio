"""Local source inventory and read-only database integrity check."""
import ast
import hashlib
import json
import sqlite3
from pathlib import Path

files={}
for folder in ["app","pages","scripts","lib","components","types","database","tests","lab","configs"]:
    for path in sorted(Path(folder).rglob("*")):
        if not path.is_file() or path.suffix not in {".py",".ts",".tsx",".css",".js",".mjs",".html",".sql",".json"}: continue
        body=path.read_bytes()
        if path.suffix==".py": ast.parse(body)
        files[str(path)]=[len(body.splitlines()),hashlib.sha256(body).hexdigest()]
for path in [Path(x) for x in ["handoff.py","Makefile","requirements.lock","package.json","package-lock.json","next.config.mjs","tsconfig.json"]]:
    body=path.read_bytes()
    files[str(path)]=[len(body.splitlines()),hashlib.sha256(body).hexdigest()]
dbs={}
for path in Path("database").glob("*.sqlite"):
    with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True) as db:
        tables=[r[0] for r in db.execute("select name from sqlite_master where type='table'")]
        dbs[path.name]={"integrity":db.execute("pragma quick_check").fetchone()[0],
                        "rows":{t:db.execute('select count(*) from "'+t.replace('"','""')+'"').fetchone()[0] for t in tables}}
print(len(files),dbs)
Path("docs/INVENTORY.json").write_text(json.dumps(dict(files=files,databases=dbs),indent=2))

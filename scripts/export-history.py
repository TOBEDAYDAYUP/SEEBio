"""Export individually addressable chart histories for static hosting."""
import json,sqlite3
from pathlib import Path
root=Path(__file__).resolve().parents[1];target=root/'out/history';target.mkdir(exist_ok=True)
def series(file,query):
    values={}
    with sqlite3.connect(root/'database'/file) as db:
        for symbol,day,close,source in db.execute(query):
            entry=values.setdefault(symbol,dict(source=source,closes=[]));entry['closes'].append([day,close])
    return values
rows=series('prices.sqlite','select symbol,day,close,source from closes join releases using(version) order by symbol,day')
rows.update({k:v for k,v in series('market.sqlite','select ticker,date,close,source from daily order by ticker,date').items() if len(v['closes'])>1})
for k,v in rows.items():
    v['closes']=v['closes'][-252:];(target/(k.lower()+'.json')).write_text(json.dumps(v,separators=(',',':')))

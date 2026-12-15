"""Build a local report from completed archives without touching original reports."""
import html
import json
from pathlib import Path

rows=[]
for path in sorted(Path("reports").glob("*/summary.json")):
    data=json.loads(path.read_text())
    for r in data if isinstance(data,list) else [data]:
        cells=[path.parent.name,r.get("case","fixed"),r.get("name","valuation"),
               r.get("n","see config"),round(r["mean"],3),
               f'{r["ruin"]:.2%}' if "ruin" in r else "—",round(r["tail"],3)]
        rows.append("<tr>"+"".join("<td>"+html.escape(str(v))+"</td>" for v in cells)+
                    f'<td><meter min="-500" max="800" value="{r["mean"]}"></meter></td></tr>')
Path("reports/archive.html").write_text("""<!doctype html><meta charset="utf-8">
<title>SEE BIO archived experiments</title><style>body{font:16px system-ui;color:#153549;margin:4%}
td,th{padding:8px;text-align:right;border-bottom:1px solid #ddd}</style>
<h1>SEE BIO · Synthetic experiments</h1><p>USD millions. Compare only matching inputs and budgets.
The tail is the average of the lowest 5% of paths. Depletion requires insufficient overhead cash.
Training-only and incomplete runs are excluded.</p>
<table><tr><th>ID</th><th>Case</th><th>Policy</th><th>Paths</th><th>Mean</th><th>Depletion</th><th>Tail</th><th>Mean NPV</th></tr>"""
+"".join(rows)+"</table>")

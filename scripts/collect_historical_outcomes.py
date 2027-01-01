"""Collect real historical regulatory & clinical registry outcomes into database/pit.sqlite.

Strictly sources official public government records:
- FDA Drugs@FDA approvals (public.sqlite products table, NDA/BLA approvals with exact approval_date)
- ClinicalTrials.gov v2 registry terminal outcomes (trials.sqlite: TERMINATED, WITHDRAWN, COMPLETED)

Explicitly distinguishes `fda_approval` vs `registry_status_terminated` vs `registry_status_completed`
— NEVER labeling trial completion as clinical efficacy success!
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def _hid(*parts: object) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str("" if p is None else p).encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:22]


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    pit_path = ROOT / "database" / "pit.sqlite"
    pit = sqlite3.connect(str(pit_path))
    pit.executescript((ROOT / "scripts" / "migrations" / "002_r2_expansion.sql").read_text(encoding="utf-8"))

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)
    tr.row_factory = sqlite3.Row

    added = {"fda_approval": 0, "registry_terminated": 0, "registry_withdrawn": 0, "registry_completed": 0}
    with pit:
        # 1. Verified FDA NDA / BLA approvals (exclude ANDA generics from novel clinical PoS outcomes)
        for p in pub.execute(
            """SELECT ticker, name, application, appl_type, regulatory_pathway, approval_date, applicant
               FROM products
               WHERE appl_type IN ('NDA', 'BLA') AND approval_date IS NOT NULL AND approval_date >= '1990-01-01'"""
        ):
            appl_num = re.sub(r"[^0-9]", "", str(p["application"] or ""))
            oid = "out:fda:" + _hid(p["ticker"], p["application"], p["approval_date"])
            src_url = f"https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo={appl_num}"
            cur = pit.execute(
                """INSERT OR IGNORE INTO historical_clinical_outcomes(
                     outcome_id, ticker, entity_id, drug_name, indication, nct_id,
                     outcome_type, announcement_date, source_type, source_url,
                     evidence_text, confidence, label_definition, captured_at
                   ) VALUES (?, ?, ?, ?, NULL, NULL, 'fda_approval', ?, 'openfda_drugs', ?, ?, 0.95, ?, ?)""",
                (
                    oid,
                    str(p["ticker"]).upper(),
                    f"ent:issuer:{str(p['ticker']).upper()}",
                    str(p["name"]),
                    str(p["approval_date"])[:10],
                    src_url,
                    f"FDA {p['regulatory_pathway'] or p['appl_type']} {p['application']} approved {p['approval_date']} ({p['applicant']}).",
                    "Official regulatory approval record (NDA/BLA). Does not measure commercial success.",
                    now_iso,
                ),
            )
            added["fda_approval"] += cur.rowcount

        # 2. ClinicalTrials.gov registry terminal statuses (NEVER labeled positive readout!)
        for t in tr.execute(
            """SELECT nct, ticker, title, status, conditions, interventions, updated, sponsor
               FROM trials
               WHERE upper(status) IN ('TERMINATED', 'WITHDRAWN', 'COMPLETED')"""
        ):
            st = str(t["status"]).upper()
            otype = {
                "TERMINATED": "registry_status_terminated",
                "WITHDRAWN": "registry_status_withdrawn",
                "COMPLETED": "registry_status_completed",
            }[st]
            label_def = {
                "TERMINATED": "Trial stopped early per CT.gov registry. Reason may be safety, futility, enrollment, or business reprioritization — NOT automatically efficacy failure.",
                "WITHDRAWN": "Trial withdrawn prior to enrollment per CT.gov registry.",
                "COMPLETED": "Primary data collection completed per CT.gov registry. Completion NEVER implies positive clinical readout.",
            }[st]
            oid = "out:ct:" + _hid(t["nct"], st, t["updated"])
            tk = str(t["ticker"]).upper() if t["ticker"] else None
            conds = t["conditions"]
            try:
                c_list = json.loads(conds) if conds and conds.startswith("[") else [conds]
                ind = str(c_list[0])[:120] if c_list else None
            except Exception:
                ind = None
            cur = pit.execute(
                """INSERT OR IGNORE INTO historical_clinical_outcomes(
                     outcome_id, ticker, entity_id, drug_name, indication, nct_id,
                     outcome_type, announcement_date, source_type, source_url,
                     evidence_text, confidence, label_definition, captured_at
                   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'clinicaltrials_v2', ?, ?, 0.9, ?, ?)""",
                (
                    oid,
                    tk,
                    f"ent:trial:{str(t['nct']).upper()}",
                    str(t["interventions"] or "")[:120] or None,
                    ind,
                    str(t["nct"]).upper(),
                    otype,
                    str(t["updated"])[:10] if t["updated"] else None,
                    f"https://clinicaltrials.gov/study/{str(t['nct']).upper()}",
                    f"CT.gov status={st} updated={t['updated']} sponsor={t['sponsor']}: {str(t['title'] or '')[:180]}",
                    label_def,
                    now_iso,
                ),
            )
            key = {"TERMINATED": "registry_terminated", "WITHDRAWN": "registry_withdrawn", "COMPLETED": "registry_completed"}[st]
            added[key] += cur.rowcount

    total = pit.execute("SELECT count(*) FROM historical_clinical_outcomes").fetchone()[0]
    by_type = dict(pit.execute("SELECT outcome_type, count(*) FROM historical_clinical_outcomes GROUP BY 1").fetchall())
    pub.close()
    tr.close()
    pit.close()
    print(json.dumps({"added": added, "totalOutcomes": total, "byType": by_type}, indent=2))


if __name__ == "__main__":
    main()

"""Refresh the public ClinicalTrials.gov sponsor sample. Each successful sponsor is replaced atomically."""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "database" / "trials.sqlite"
# Ticker to documented registry lead-sponsor names. Collaborators are excluded.
SPONSORS = {
    "lly": "Eli Lilly and Company", "pfe": "Pfizer", "abbv": "AbbVie",
    "amgn": "Amgen", "gild": "Gilead Sciences", "regn": "Regeneron Pharmaceuticals",
    "vrtx": "Vertex Pharmaceuticals Incorporated", "bmy": "Bristol-Myers Squibb",
    "mrk": "Merck Sharp & Dohme LLC", "biib": "Biogen", "gsk": "GlaxoSmithKline",
    "azn": "AstraZeneca", "nvs": "Novartis Pharmaceuticals",
    "sny": "Sanofi", "nvo": "Novo Nordisk A/S", "tak": "Takeda",
    "alny": "Alnylam Pharmaceuticals", "incy": "Incyte Corporation",
    "bmrn": "BioMarin Pharmaceutical", "ions": "Ionis Pharmaceuticals, Inc.",
    "exel": "Exelixis", "nbix": "Neurocrine Biosciences",
    "uthr": "United Therapeutics", "bntx": "BioNTech SE",
    "bcrx": "BioCryst Pharmaceuticals", "srpt": "Sarepta Therapeutics, Inc.",
    "bbio": "BridgeBio Pharma, Inc.", "rare": "Ultragenyx Pharmaceutical Inc",
    "halo": "Halozyme Therapeutics", "axsm": "Axsome Therapeutics, Inc.",
    "jnj": "Janssen Research & Development, LLC", "mrna": "ModernaTX, Inc.",
    "teva": "Teva Branded Pharmaceutical Products R&D, Inc.", "jazz": "Jazz Pharmaceuticals",
}
# Restrict displayed information to registered study metadata.
FIELDS = "NCTId,BriefTitle,LeadSponsorName,Condition,Phase,OverallStatus,LastUpdatePostDate,PrimaryCompletionDate,PrimaryCompletionDateType,InterventionName,InterventionType"

def fetch(ticker, sponsor):
    query = urllib.parse.urlencode({"query.term": 'AREA[LeadSponsorName]"' + sponsor + '"', "pageSize": 15,
                                    "sort": "LastUpdatePostDate:desc", "fields": FIELDS})
    payload = subprocess.check_output(["curl", "-fsS", "--retry", "2", "--max-time", "35",
                                       "https://clinicaltrials.gov/api/v2/studies?" + query])
    data = json.loads(payload)
    results = []
    for study in data["studies"]:
        p = study["protocolSection"]; sponsor_name = p["sponsorCollaboratorsModule"]["leadSponsor"]["name"]
        if sponsor.casefold() != sponsor_name.casefold(): continue
        identity, status = p["identificationModule"], p["statusModule"]
        end = status.get("primaryCompletionDateStruct") or {}
        interventions = sorted({x["name"] for x in p.get("armsInterventionsModule", {}).get("interventions", [])
                                if x.get("type") in {"DRUG", "BIOLOGICAL"} and "placebo" not in x["name"].lower()})
        results.append((identity["nctId"], ticker, sponsor_name, identity["briefTitle"],
                        status["lastUpdatePostDateStruct"]["date"], status["overallStatus"],
                        ", ".join(p.get("designModule", {}).get("phases", [])),
                        json.dumps(p.get("conditionsModule", {}).get("conditions", [])), json.dumps(interventions),
                        end.get("date"), end.get("type")))
    return results

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tickers", nargs="*", choices=None)
    args = parser.parse_args()
    selected = args.tickers or list(SPONSORS)
    if any(x not in SPONSORS for x in selected): parser.error("Unmapped ticker")
    fd,path=tempfile.mkstemp(prefix=".trials-",dir=DB.parent); os.close(fd)
    failures=[]
    try:
        with sqlite3.connect(path) as db:
            if DB.exists():
                with sqlite3.connect(DB) as old: old.backup(db)
            db.execute("create table if not exists trials(nct text primary key,ticker text,sponsor text,title text,updated text,status text,phase text,conditions text,interventions text,completion text,certainty text)")
            db.execute("create index if not exists idx_trial_company on trials(ticker,updated)")
            for ticker in selected:
                try: rows=fetch(ticker, SPONSORS[ticker])
                except (subprocess.SubprocessError,KeyError,ValueError) as e:
                    failures.append(ticker); print(ticker, str(e)[:150],flush=True); continue
                db.execute("delete from trials where ticker=?",(ticker,))
                db.executemany("insert into trials values(?,?,?,?,?,?,?,?,?,?,?)", rows)
                print(ticker,len(rows),flush=True); time.sleep(.15)
            if len(failures)==len(selected): raise RuntimeError("No upstream request succeeded")
        os.replace(path,DB)
    finally:
        if os.path.exists(path): os.unlink(path)
    if failures: raise SystemExit("Kept previous rows for "+", ".join(failures))
if __name__=="__main__": main()

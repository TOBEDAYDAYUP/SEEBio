"""Refresh ClinicalTrials.gov active & flagship sponsor trials across covered biopharma issuers."""
import argparse
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "database" / "trials.sqlite"
PUB_DB = ROOT / "database" / "public.sqlite"

SPONSORS = {
    "lly": "Eli Lilly and Company",
    "pfe": "Pfizer",
    "abbv": "AbbVie",
    "amgn": "Amgen",
    "gild": "Gilead Sciences",
    "regn": "Regeneron Pharmaceuticals",
    "vrtx": "Vertex Pharmaceuticals Incorporated",
    "bmy": "Bristol-Myers Squibb",
    "mrk": "Merck Sharp & Dohme LLC",
    "biib": "Biogen",
    "gsk": "GlaxoSmithKline",
    "azn": "AstraZeneca",
    "nvs": "Novartis Pharmaceuticals",
    "sny": "Sanofi",
    "nvo": "Novo Nordisk A/S",
    "tak": "Takeda",
    "alny": "Alnylam Pharmaceuticals",
    "incy": "Incyte Corporation",
    "bmrn": "BioMarin Pharmaceutical",
    "ions": "Ionis Pharmaceuticals, Inc.",
    "exel": "Exelixis",
    "nbix": "Neurocrine Biosciences",
    "uthr": "United Therapeutics",
    "bntx": "BioNTech SE",
    "bcrx": "BioCryst Pharmaceuticals",
    "srpt": "Sarepta Therapeutics, Inc.",
    "bbio": "BridgeBio Pharma, Inc.",
    "rare": "Ultragenyx Pharmaceutical Inc",
    "halo": "Halozyme Therapeutics",
    "axsm": "Axsome Therapeutics, Inc.",
    "jnj": "Janssen Research & Development, LLC",
    "mrna": "ModernaTX, Inc.",
    "teva": "Teva Branded Pharmaceutical Products R&D, Inc.",
    "jazz": "Jazz Pharmaceuticals",
}

EXTRA_ALIASES = {
    "jnj": [
        "Janssen Research & Development, LLC",
        "Janssen Biotech, Inc.",
        "Janssen Pharmaceutica N.V.",
        "Janssen Pharmaceutica",
        "Janssen Sciences Ireland Unlimited Company",
        "Janssen-Cilag International NV",
        "Actelion",
    ],
    "pfe": ["Pfizer", "Pfizer Inc", "Seagen Inc.", "Wyeth", "Hospira, Inc."],
    "bmy": ["Bristol-Myers Squibb", "Celgene", "Celgene Corporation"],
    "sny": ["Sanofi", "Sanofi-Aventis", "Genzyme, a Sanofi Company", "Genzyme"],
    "amgn": ["Amgen", "Horizon Therapeutics USA, Inc."],
    "azn": ["AstraZeneca", "Alexion Pharmaceuticals, Inc.", "MedImmune LLC"],
    "nvs": ["Novartis Pharmaceuticals", "Novartis"],
    "mrk": ["Merck Sharp & Dohme LLC", "Merck Sharp & Dohme Corp."],
    "tak": ["Takeda", "Takeda Development Center Americas, Inc."],
    "gsk": ["GlaxoSmithKline", "ViiV Healthcare"],
    "abbv": ["AbbVie", "Allergan"],
    "roche": ["Hoffmann-La Roche", "Genentech, Inc."],
    "gild": ["Gilead Sciences", "Kite, A Gilead Company"],
}

BACKBONE_COMPARATORS = {
    "cyclophosphamide",
    "doxorubicin",
    "cisplatin",
    "carboplatin",
    "paclitaxel",
    "docetaxel",
    "gemcitabine",
    "oxaliplatin",
    "prednisone",
    "dexamethasone",
    "methotrexate",
    "fluorouracil",
    "5-fluorouracil",
    "leucovorin",
    "etoposide",
    "vincristine",
    "rituximab",
    "standard of care",
    "methylprednisolone",
    "acetaminophen",
    "saline",
    "normal saline",
    "sodium chloride",
}

FIELDS = (
    "NCTId,BriefTitle,LeadSponsorName,Condition,Phase,OverallStatus,"
    "LastUpdatePostDate,PrimaryCompletionDate,PrimaryCompletionDateType,"
    "InterventionName,InterventionType"
)

ACTIVE_STATUSES = {
    "RECRUITING",
    "NOT_YET_RECRUITING",
    "ACTIVE_NOT_RECRUITING",
    "ENROLLING_BY_INVITATION",
}


def norm_sponsor(text: str) -> str:
    words = re.findall(r"[A-Z0-9]+", text.upper())
    while words and words[-1] in {
        "INC",
        "PLC",
        "LLC",
        "CORP",
        "LTD",
        "LIMITED",
        "CORPORATION",
        "COMPANY",
        "CO",
        "NV",
        "SA",
        "SE",
        "AG",
        "AB",
        "BV",
        "GMBH",
        "USA",
        "US",
        "THE",
    }:
        words.pop()
    return " ".join(words)


def build_sponsor_map() -> dict[str, str]:
    owners: dict[str, set[str]] = {}
    if PUB_DB.exists():
        with sqlite3.connect(PUB_DB) as pdb:
            for ticker, name in pdb.execute("SELECT ticker, name FROM companies"):
                tid = str(ticker).lower()
                n = norm_sponsor(str(name))
                if n:
                    owners.setdefault(n, set()).add(tid)
    for tid, s in SPONSORS.items():
        n = norm_sponsor(s)
        if n:
            owners.setdefault(n, set()).add(tid)
    for tid, names in EXTRA_ALIASES.items():
        for alias in names:
            n = norm_sponsor(alias)
            if n:
                owners.setdefault(n, set()).add(tid)
    return {k: next(iter(v)) for k, v in owners.items() if len(v) == 1}


def parse_study(study: dict, ticker: str):
    p = study["protocolSection"]
    sponsor_name = p["sponsorCollaboratorsModule"]["leadSponsor"]["name"]
    identity, status = p["identificationModule"], p["statusModule"]
    end = status.get("primaryCompletionDateStruct") or {}
    raw_iv = sorted(
        {
            x["name"].strip()
            for x in p.get("armsInterventionsModule", {}).get("interventions", [])
            if x.get("type") in {"DRUG", "BIOLOGICAL"}
            and "placebo" not in x["name"].lower()
            and x["name"].strip()
        }
    )
    # Place novel experimental assets before common chemotherapy/steroid comparators
    interventions = sorted(
        raw_iv,
        key=lambda name: (
            1 if any(b in name.lower() for b in BACKBONE_COMPARATORS) else 0,
            name.lower(),
        ),
    )
    return (
        identity["nctId"],
        ticker,
        sponsor_name,
        identity["briefTitle"],
        status["lastUpdatePostDateStruct"]["date"],
        status["overallStatus"],
        ", ".join(p.get("designModule", {}).get("phases", [])),
        json.dumps(p.get("conditionsModule", {}).get("conditions", [])),
        json.dumps(interventions),
        end.get("date"),
        end.get("type"),
    )


def phase_priority(phase: str, status: str) -> tuple[int, int]:
    active_rank = 2 if status in ACTIVE_STATUSES else 0
    if "PHASE3" in phase:
        p_rank = 4
    elif "PHASE2" in phase:
        p_rank = 3
    elif "PHASE1" in phase:
        p_rank = 2
    elif "PHASE4" in phase:
        p_rank = 1
    else:
        p_rank = 0
    return (active_rank, p_rank)


def fetch_sponsor(ticker: str, sponsor: str, limit: int = 30):
    query = urllib.parse.urlencode(
        {
            "query.term": 'AREA[LeadSponsorName]"' + sponsor + '"',
            "pageSize": str(limit),
            "sort": "LastUpdatePostDate:desc",
            "fields": FIELDS,
        }
    )
    payload = subprocess.check_output(
        [
            "curl",
            "-fsS",
            "--retry",
            "2",
            "--max-time",
            "35",
            "https://clinicaltrials.gov/api/v2/studies?" + query,
        ]
    )
    data = json.loads(payload)
    results = []
    for study in data.get("studies", []):
        sponsor_name = study["protocolSection"]["sponsorCollaboratorsModule"]["leadSponsor"]["name"]
        if sponsor.casefold() != sponsor_name.casefold():
            continue
        results.append(parse_study(study, ticker))
    return results


def bulk_sweep(sponsor_map: dict[str, str], max_pages: int = 18) -> dict[str, dict[str, tuple]]:
    per_ticker: dict[str, dict[str, tuple]] = {}
    token = None
    for page in range(max_pages):
        params = {
            "query.term": "AREA[LeadSponsorClass]INDUSTRY AND AREA[StudyType]INTERVENTIONAL",
            "filter.overallStatus": "|".join(sorted(ACTIVE_STATUSES)),
            "pageSize": "1000",
            "sort": "LastUpdatePostDate:desc",
            "fields": FIELDS,
        }
        if token:
            params["pageToken"] = token
        url = "https://clinicaltrials.gov/api/v2/studies?" + urllib.parse.urlencode(params)
        payload = subprocess.check_output(
            ["curl", "-fsS", "--retry", "2", "--max-time", "35", url]
        )
        data = json.loads(payload)
        for study in data.get("studies", []):
            p = study["protocolSection"]
            sponsor_name = p["sponsorCollaboratorsModule"]["leadSponsor"]["name"]
            ticker = sponsor_map.get(norm_sponsor(sponsor_name))
            if not ticker:
                continue
            row = parse_study(study, ticker)
            per_ticker.setdefault(ticker, {})[row[0]] = row
        token = data.get("nextPageToken")
        print(f"Bulk sweep page {page + 1}: matched {len(per_ticker)} tickers", flush=True)
        if not token:
            break
        time.sleep(0.1)
    return per_ticker


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tickers", nargs="*")
    parser.add_argument("--no-bulk", action="store_true")
    args = parser.parse_args()

    fd, path = tempfile.mkstemp(prefix=".trials-", dir=DB.parent)
    os.close(fd)
    failures = []
    try:
        with sqlite3.connect(path) as db:
            if DB.exists():
                with sqlite3.connect(DB) as old:
                    old.backup(db)
            db.execute(
                "create table if not exists trials(nct text primary key,ticker text,sponsor text,title text,updated text,status text,phase text,conditions text,interventions text,completion text,certainty text)"
            )
            db.execute("create index if not exists idx_trial_company on trials(ticker,updated)")

            if args.tickers:
                for ticker in args.tickers:
                    if ticker not in SPONSORS:
                        parser.error("Unmapped ticker: " + ticker)
                    try:
                        rows = fetch_sponsor(ticker, SPONSORS[ticker], limit=30)
                    except (subprocess.SubprocessError, KeyError, ValueError) as e:
                        failures.append(ticker)
                        print(ticker, str(e)[:150], flush=True)
                        continue
                    db.execute("delete from trials where ticker=?", (ticker,))
                    db.executemany("insert or replace into trials values(?,?,?,?,?,?,?,?,?,?,?)", rows)
                    print(ticker, len(rows), flush=True)
                    time.sleep(0.12)
            else:
                collected: dict[str, dict[str, tuple]] = {}
                if not args.no_bulk:
                    sponsor_map = build_sponsor_map()
                    try:
                        collected = bulk_sweep(sponsor_map)
                    except (subprocess.SubprocessError, KeyError, ValueError) as e:
                        print("Bulk sweep interrupted:", str(e)[:150], flush=True)

                for ticker, sponsor in SPONSORS.items():
                    cur = collected.setdefault(ticker, {})
                    if len(cur) < 25:
                        try:
                            for row in fetch_sponsor(ticker, sponsor, limit=30):
                                cur.setdefault(row[0], row)
                        except (subprocess.SubprocessError, KeyError, ValueError) as e:
                            if not cur:
                                failures.append(ticker)
                                print(ticker, str(e)[:150], flush=True)
                        time.sleep(0.1)

                if not collected:
                    raise RuntimeError("No upstream trial records fetched")

                db.execute("delete from trials")
                total_rows = 0
                for ticker, nct_map in collected.items():
                    ranked = sorted(
                        nct_map.values(),
                        key=lambda r: (
                            *phase_priority(r[6], r[5]),
                            r[4],
                            r[0],
                        ),
                        reverse=True,
                    )[:30]
                    db.executemany(
                        "insert or replace into trials values(?,?,?,?,?,?,?,?,?,?,?)",
                        ranked,
                    )
                    total_rows += len(ranked)
                print(
                    f"Stored {total_rows} clinical studies across {len(collected)} covered companies",
                    flush=True,
                )
        os.replace(path, DB)
        # Preserve Round 4.1 CT.gov v2 structural arms & ownership audit columns on every refresh
        enricher = ROOT / "scripts" / "enrich-trials-ownership.py"
        if enricher.exists():
            subprocess.run(["python3", str(enricher), "--db", str(DB)], check=False)
    finally:
        if os.path.exists(path):
            os.unlink(path)
    if failures and len(failures) == len(SPONSORS):
        raise SystemExit("All sponsor queries failed: " + ", ".join(failures))


if __name__ == "__main__":
    main()

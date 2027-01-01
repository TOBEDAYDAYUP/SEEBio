"""Refresh ClinicalTrials.gov active & flagship sponsor trials atomically with schema compatibility, ownership re-verification, and MCTS version synchronization (Round 4.3)."""
from __future__ import annotations

import argparse
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "database" / "trials.sqlite"
PUB_DB = ROOT / "database" / "public.sqlite"
MCTS_DB = ROOT / "database" / "mcts.sqlite"
DEFAULT_BACKUP_DIR = ROOT / "database" / ".backups"
DEFAULT_LOG_DIR = ROOT / "database" / ".refresh-logs"

CORE_COLUMNS = (
    "nct",
    "ticker",
    "sponsor",
    "title",
    "updated",
    "status",
    "phase",
    "conditions",
    "interventions",
    "completion",
    "certainty",
)
OWNERSHIP_COLUMNS = (
    "lead_sponsor_class",
    "collaborators_json",
    "org_study_id",
    "arms_json",
    "interventions_detail_json",
    "ownership_audit_json",
)
ALL_COLUMNS = CORE_COLUMNS + OWNERSHIP_COLUMNS

VALID_TRIAL_RIGHTS_TIERS = {
    "verified_economic_rights",
    "verified_asset_association",
    "inferred_sponsor_association",
    "unknown_economic_rights",
    "excluded_non_sponsor",
}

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
    "teva": "Teva Branded Pharmaceutical Products R&D LLC",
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
    "teva": [
        "Teva Branded Pharmaceutical Products R&D LLC",
        "Teva Branded Pharmaceutical Products R&D, Inc.",
    ],
    # Round 5 verified CT.gov v2 INDUSTRY leadSponsor aliases (R5-03)
    "alxo": ["ALX Oncology Inc."],
    "arct": ["Arcturus Therapeutics, Inc."],
    "crbp": ["Corbus Pharmaceuticals Inc."],
    "cytk": ["Cytokinetics"],
    "hrmy": ["Harmony Biosciences Management, Inc."],
    "mane": ["Veradermics, Inc."],
    "supn": [
        "Supernus Pharmaceuticals, Inc.",
        "MDD US Operations, LLC a subsidiary of Supernus Pharmaceuticals",
    ],
    "tnxp": ["Tonix Pharmaceuticals, Inc."],
    "tvrd": ["Tvardi Therapeutics, Incorporated"],
    "zntl": [
        "K-Group, Beta, Inc., a wholly owned subsidiary of Zentalis Pharmaceuticals, Inc",
    ],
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

_MODULE_CACHE: dict[str, object] = {}


def _load_script_module(name: str, filename: str):
    if name in _MODULE_CACHE:
        return _MODULE_CACHE[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    _MODULE_CACHE[name] = mod
    return mod


def _sha256(path: Path) -> str | None:
    if not path.exists():
        return None
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _utc_stamp() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ")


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


def build_sponsor_map(pub_db: Path = PUB_DB) -> dict[str, str]:
    owners: dict[str, set[str]] = {}
    if pub_db.exists():
        with sqlite3.connect(pub_db) as pdb:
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


def parse_study(study: dict, ticker: str) -> tuple:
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


def fetch_sponsor(ticker: str, sponsor: str, limit: int = 30) -> list[tuple]:
    """Fetch active interventional studies first across sponsor aliases, then fill up to limit with recent studies."""
    candidates = list(dict.fromkeys([sponsor, *EXTRA_ALIASES.get(ticker, [])]))

    def _query_once(sp_name: str, active_only: bool) -> list[tuple]:
        params = {
            "query.term": 'AREA[LeadSponsorName]"' + sp_name + '"',
            "pageSize": str(limit),
            "sort": "LastUpdatePostDate:desc",
            "fields": FIELDS,
        }
        if active_only:
            params["filter.overallStatus"] = "|".join(sorted(ACTIVE_STATUSES))
        payload = subprocess.check_output(
            [
                "curl",
                "-fsS",
                "--retry",
                "2",
                "--max-time",
                "35",
                "https://clinicaltrials.gov/api/v2/studies?" + urllib.parse.urlencode(params),
            ]
        )
        data = json.loads(payload)
        out = []
        for study in data.get("studies", []):
            sponsor_name = study["protocolSection"]["sponsorCollaboratorsModule"]["leadSponsor"]["name"]
            if sp_name.casefold() != sponsor_name.casefold():
                continue
            out.append(parse_study(study, ticker))
        return out

    merged: dict[str, tuple] = {}
    for sp_name in candidates:
        for row in _query_once(sp_name, active_only=True):
            merged.setdefault(row[0], row)
    if len(merged) < limit:
        for sp_name in candidates:
            for row in _query_once(sp_name, active_only=False):
                merged.setdefault(row[0], row)
    ranked = sorted(
        merged.values(),
        key=lambda r: (*phase_priority(str(r[6] or ""), str(r[5] or "")), str(r[4] or ""), r[0]),
        reverse=True,
    )
    return ranked[:limit]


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


def ensure_trials_schema(db: sqlite3.Connection) -> list[str]:
    """Ensure 17-column trials schema, migrating legacy 11-column databases cleanly."""
    db.execute(
        """CREATE TABLE IF NOT EXISTS trials(
            nct TEXT PRIMARY KEY,
            ticker TEXT,
            sponsor TEXT,
            title TEXT,
            updated TEXT,
            status TEXT,
            phase TEXT,
            conditions TEXT,
            interventions TEXT,
            completion TEXT,
            certainty TEXT,
            lead_sponsor_class TEXT,
            collaborators_json TEXT,
            org_study_id TEXT,
            arms_json TEXT,
            interventions_detail_json TEXT,
            ownership_audit_json TEXT
        )"""
    )
    cols = [r[1] for r in db.execute("PRAGMA table_info(trials)")]
    col_set = set(cols)
    for col in OWNERSHIP_COLUMNS:
        if col not in col_set:
            db.execute(f"ALTER TABLE trials ADD COLUMN {col} TEXT")
            cols.append(col)
            col_set.add(col)
    db.execute("CREATE INDEX IF NOT EXISTS idx_trial_company ON trials(ticker, updated)")
    return cols


def dedupe_trial_rows(rows: list[tuple]) -> list[tuple]:
    """Deterministically deduplicate incoming rows by NCT, preferring higher priority & newer update."""
    best: dict[str, tuple] = {}
    for row in rows:
        if len(row) != len(CORE_COLUMNS):
            raise ValueError(f"Expected {len(CORE_COLUMNS)} core columns per trial row, got {len(row)}")
        nct = row[0]
        rank = (*phase_priority(str(row[6] or ""), str(row[5] or "")), str(row[4] or ""), nct)
        prev = best.get(nct)
        if prev is None:
            best[nct] = row
        else:
            prev_rank = (*phase_priority(str(prev[6] or ""), str(prev[5] or "")), str(prev[4] or ""), prev[0])
            if rank > prev_rank:
                best[nct] = row
    return sorted(best.values(), key=lambda r: r[0])


def upsert_trials_batch(db: sqlite3.Connection, rows: list[tuple]) -> dict[str, int]:
    """Explicit 17-column UPSERT that preserves ownership columns on unchanged rows
    and invalidates (resets to NULL) all 6 ownership columns on changed rows."""
    deduped = dedupe_trial_rows(rows)
    if not deduped:
        return {"added": 0, "updated": 0, "unchanged": 0, "duplicatesDropped": 0}

    existing: dict[str, tuple] = {}
    ncts = [r[0] for r in deduped]
    for i in range(0, len(ncts), 500):
        chunk = ncts[i : i + 500]
        ph = ",".join("?" * len(chunk))
        for rec in db.execute(
            f"SELECT {', '.join(CORE_COLUMNS)} FROM trials WHERE nct IN ({ph})",
            chunk,
        ):
            existing[rec[0]] = rec

    added = 0
    updated = 0
    unchanged = 0
    for r in deduped:
        prev = existing.get(r[0])
        if prev is None:
            added += 1
        elif prev == r:
            unchanged += 1
        else:
            updated += 1

    non_pk_core = CORE_COLUMNS[1:]
    core_match_expr = " AND ".join(f"trials.{c} IS excluded.{c}" for c in non_pk_core)
    core_set_expr = ", ".join(f"{c} = excluded.{c}" for c in non_pk_core)
    ownership_set_expr = ", ".join(
        f"{c} = CASE WHEN ({core_match_expr}) THEN trials.{c} ELSE NULL END"
        for c in OWNERSHIP_COLUMNS
    )
    sql = (
        f"INSERT INTO trials ({', '.join(ALL_COLUMNS)}) "
        f"VALUES ({', '.join('?' * len(CORE_COLUMNS))}, NULL, NULL, NULL, NULL, NULL, NULL) "
        f"ON CONFLICT(nct) DO UPDATE SET {core_set_expr}, {ownership_set_expr}"
    )
    db.executemany(sql, deduped)
    return {
        "added": added,
        "updated": updated,
        "unchanged": unchanged,
        "duplicatesDropped": len(rows) - len(deduped),
    }


def _prune_missing_trials(
    db: sqlite3.Connection,
    keep_ncts: set[str],
    scoped_ticker: str | None = None,
) -> int:
    if scoped_ticker is not None:
        existing_ncts = [
            r[0] for r in db.execute("SELECT nct FROM trials WHERE lower(ticker) = ?", (scoped_ticker.lower(),))
        ]
    else:
        existing_ncts = [r[0] for r in db.execute("SELECT nct FROM trials")]
    to_delete = [n for n in existing_ncts if n not in keep_ncts]
    for i in range(0, len(to_delete), 500):
        chunk = to_delete[i : i + 500]
        ph = ",".join("?" * len(chunk))
        db.execute(f"DELETE FROM trials WHERE nct IN ({ph})", chunk)
    return len(to_delete)


def validate_staged_trials_db(
    trials_db: Path,
    *,
    expected_min_rows: int = 1,
    require_non_empty_tickers: list[str] | None = None,
) -> dict:
    """Validate schema, SQLite integrity, ownership audit completeness, and Round 4.2 rules."""
    own_mod = _load_script_module("enrich_own_validate", "enrich-trials-ownership.py")
    mcts_mod = _load_script_module("precompute_mcts_validate", "precompute-mcts.py")

    with sqlite3.connect(trials_db.resolve().as_uri() + "?mode=ro", uri=True) as db:
        qc = db.execute("PRAGMA quick_check").fetchall()
        if qc != [("ok",)]:
            raise ValueError(f"trials DB quick_check failed: {qc}")
        cols = [r[1] for r in db.execute("PRAGMA table_info(trials)")]
        if set(cols) != set(ALL_COLUMNS) or len(cols) != len(ALL_COLUMNS):
            raise ValueError(f"trials schema mismatch: got {len(cols)} cols ({cols}), expected 17 cols")
        total = int(db.execute("SELECT COUNT(*) FROM trials").fetchone()[0])
        if total < expected_min_rows:
            raise ValueError(f"trials row count regression: {total} < minimum {expected_min_rows}")
        if require_non_empty_tickers:
            for tk in require_non_empty_tickers:
                cnt = int(db.execute("SELECT COUNT(*) FROM trials WHERE lower(ticker)=?", (tk.lower(),)).fetchone()[0])
                if cnt == 0:
                    raise ValueError(f"Refreshed ticker {tk} has 0 rows after staging")

        missing_audit = int(
            db.execute(
                "SELECT COUNT(*) FROM trials WHERE ownership_audit_json IS NULL OR trim(ownership_audit_json) = ''"
            ).fetchone()[0]
        )
        if missing_audit > 0:
            raise ValueError(f"{missing_audit} trial row(s) missing ownership_audit_json after enrichment")

        eligible_cnt = 0
        for nct, oa_j in db.execute("SELECT nct, ownership_audit_json FROM trials"):
            try:
                oa = json.loads(oa_j)
            except Exception as e:
                raise ValueError(f"Corrupt ownership_audit_json on {nct}: {e}") from e
            if not isinstance(oa, dict) or not isinstance(oa.get("eligibleForValuation"), bool):
                raise ValueError(f"Invalid eligibleForValuation on {nct}")
            tier = oa.get("trialRightsTier")
            if tier not in VALID_TRIAL_RIGHTS_TIERS:
                raise ValueError(f"Invalid trialRightsTier {tier!r} on {nct}")
            for iv in oa.get("interventions") or []:
                url = iv.get("sourceUrl")
                if url is not None and not own_mod.is_valid_specific_source_url(url):
                    raise ValueError(f"Invalid/generic sourceUrl on {nct}: {url!r}")
            if oa["eligibleForValuation"]:
                eligible_cnt += 1
                chk = mcts_mod.evaluate_trial_ownership_eligibility({"id": nct, "ownershipAudit": oa})
                if not chk["eligible"]:
                    raise ValueError(f"Eligible trial {nct} failed Round 4.2 eligibility gate: {chk['reason']}")

    return {
        "totalTrials": total,
        "columns": len(cols),
        "eligibleTrials": eligible_cnt,
        "missingAudit": missing_audit,
        "quickCheck": "ok",
    }


def validate_staged_mcts_db(
    mcts_db: Path,
    *,
    required_tickers: list[str] | None = None,
) -> dict:
    """Validate SQLite integrity, single model_version, budget/ruin invariants, and verified rights."""
    own_mod = _load_script_module("enrich_own_validate", "enrich-trials-ownership.py")
    mcts_mod = _load_script_module("precompute_mcts_validate", "precompute-mcts.py")
    expected_version = mcts_mod.MODEL_VERSION

    with sqlite3.connect(mcts_db.resolve().as_uri() + "?mode=ro", uri=True) as db:
        qc = db.execute("PRAGMA quick_check").fetchall()
        if qc != [("ok",)]:
            raise ValueError(f"mcts DB quick_check failed: {qc}")
        versions = {r[0] for r in db.execute("SELECT DISTINCT model_version FROM company_mcts")}
        if versions != {expected_version}:
            raise ValueError(f"mcts model_version mismatch: got {sorted(str(v) for v in versions)}, expected {{{expected_version}}}")
        bad_budget = int(
            db.execute("SELECT COUNT(*) FROM company_mcts WHERE cash_budget_usd > cash_available_usd + 1e-6").fetchone()[0]
        )
        if bad_budget > 0:
            raise ValueError(f"mcts budget exceeds available cash on {bad_budget} row(s)")
        bad_ruin = int(
            db.execute("SELECT COUNT(*) FROM company_mcts WHERE model_status != 'completed' AND ruin_pct IS NOT NULL").fetchone()[0]
        )
        if bad_ruin > 0:
            raise ValueError(f"mcts non-completed row(s) have non-null ruin_pct: {bad_ruin}")
        bad_sale = int(
            db.execute("SELECT COUNT(*) FROM company_mcts WHERE asset_sale_pct != 0").fetchone()[0]
        )
        if bad_sale > 0:
            raise ValueError(f"mcts row(s) have non-zero asset_sale_pct: {bad_sale}")

        total_rows = 0
        for tk, sc, prog_j in db.execute("SELECT ticker, scenario, programs_json FROM company_mcts"):
            total_rows += 1
            for p in json.loads(prog_j):
                if p.get("rightsEvidenceTier") != "verified_economic_rights" or p.get("evidenceStatus") != "verified":
                    raise ValueError(f"Unverified program in mcts {tk}/{sc}: {p.get('canonicalAsset')}")
                if not own_mod.is_valid_specific_source_url(p.get("ownershipSourceUrl")):
                    raise ValueError(f"Invalid sourceUrl in mcts {tk}/{sc}: {p.get('ownershipSourceUrl')!r}")
                if p.get("isHypotheticalAssumption") is not False:
                    raise ValueError(f"Hypothetical assumption leaked into mcts {tk}/{sc}")

        if required_tickers:
            for tk in required_tickers:
                cnt = int(db.execute("SELECT COUNT(*) FROM company_mcts WHERE lower(ticker)=?", (tk.lower(),)).fetchone()[0])
                if cnt == 0:
                    raise ValueError(f"Refreshed ticker {tk} missing from staged mcts.sqlite")

    return {
        "totalRows": total_rows,
        "modelVersion": expected_version,
        "quickCheck": "ok",
    }


def _atomic_restore(backup_path: Path, live_path: Path) -> None:
    fd, tmp_name = tempfile.mkstemp(prefix=".rollback-", dir=live_path.parent)
    os.close(fd)
    try:
        shutil.copy2(backup_path, tmp_name)
        os.replace(tmp_name, live_path)
    finally:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)


def _rollback_live_db(
    replaced: bool,
    existed_before: bool,
    backup_path: Path | None,
    live_path: Path,
    label: str,
    errors: list[str],
) -> bool:
    if not replaced:
        return False
    try:
        if existed_before:
            if backup_path is not None and backup_path.exists():
                _atomic_restore(backup_path, live_path)
                return True
            errors.append(f"Missing backup for {label}: {backup_path}")
            return False
        live_path.unlink(missing_ok=True)
        return True
    except Exception as rb_err:
        errors.append(f"Failed to roll back {label}: {rb_err}")
        return False


def _write_manifest(log_dir: Path, prefix: str, payload: dict) -> Path:
    log_dir.mkdir(parents=True, exist_ok=True)
    out = log_dir / f"{prefix}_{_utc_stamp()}.json"
    out.write_text(json.dumps(payload, indent=2) + "\n")
    return out


def refresh_trials(
    *,
    tickers: list[str] | None = None,
    db_path: Path = DB,
    mcts_db_path: Path = MCTS_DB,
    pub_db_path: Path = PUB_DB,
    backup_dir: Path = DEFAULT_BACKUP_DIR,
    log_dir: Path = DEFAULT_LOG_DIR,
    no_bulk: bool = False,
    skip_mcts: bool = False,
    audit_only_enrichment: bool = False,
    allow_shrink: bool = False,
    allow_empty: bool = False,
    fetch_fn=fetch_sponsor,
    bulk_fn=bulk_sweep,
    enrich_fn=None,
    mcts_fn=None,
    publish_hook=None,
) -> dict:
    """Execute full or incremental refresh strictly inside staging DBs with validation and rollback."""
    db_path = Path(db_path)
    mcts_db_path = Path(mcts_db_path)
    pub_db_path = Path(pub_db_path)
    backup_dir = Path(backup_dir)
    log_dir = Path(log_dir)
    db_path.parent.mkdir(parents=True, exist_ok=True)

    norm_tickers = [t.strip().lower() for t in (tickers or []) if t.strip()]
    for tk in norm_tickers:
        if tk not in SPONSORS:
            raise ValueError(f"Unmapped ticker: {tk}")

    stamp = _utc_stamp()
    stage = "init"
    staging_trials: Path | None = None
    staging_mcts: Path | None = None
    trials_backup: Path | None = None
    mcts_backup: Path | None = None
    live_trials_replaced = False
    live_mcts_replaced = False
    trials_existed_before = db_path.exists()
    mcts_existed_before = mcts_db_path.exists()

    def default_enrich(staging_db: Path, only_missing: bool, strict: bool, audit_only: bool) -> None:
        enricher = ROOT / "scripts" / "enrich-trials-ownership.py"
        cmd = [sys.executable, str(enricher), "--db", str(staging_db), "--pub-db", str(pub_db_path)]
        if only_missing:
            cmd.append("--only-missing")
        if strict:
            cmd.append("--strict")
        if audit_only:
            cmd.append("--audit-only")
        subprocess.run(cmd, check=True)

    def default_mcts(staging_tri: Path, staging_out: Path, scoped_tickers: list[str] | None, partial: bool) -> None:
        script = ROOT / "scripts" / "precompute-mcts.py"
        cmd = [
            sys.executable,
            str(script),
            "--tri-db",
            str(staging_tri),
            "--pub-db",
            str(pub_db_path),
            "--out-db",
            str(staging_out),
            "--strict-version",
        ]
        if partial and scoped_tickers:
            cmd.extend(["--tickers", ",".join(scoped_tickers)])
        subprocess.run(cmd, check=True)

    run_enrich = enrich_fn or default_enrich
    run_mcts = mcts_fn or default_mcts

    try:
        stage = "stage_trials_copy"
        fd, t_name = tempfile.mkstemp(prefix=".trials-stage-", dir=db_path.parent)
        os.close(fd)
        staging_trials = Path(t_name)

        old_total = 0
        old_ticker_counts: dict[str, int] = {}
        with sqlite3.connect(staging_trials) as sdb:
            if db_path.exists():
                with sqlite3.connect(db_path) as old:
                    old.backup(sdb)
            ensure_trials_schema(sdb)
            old_total = int(sdb.execute("SELECT COUNT(*) FROM trials").fetchone()[0])
            for tk_val, cnt in sdb.execute("SELECT lower(ticker), COUNT(*) FROM trials GROUP BY lower(ticker)"):
                old_ticker_counts[str(tk_val)] = int(cnt)

        # Fetch upstream records
        stage = "fetch_upstream"
        diff_totals = {"added": 0, "updated": 0, "unchanged": 0, "deleted": 0, "duplicatesDropped": 0}
        if norm_tickers:
            fetched_by_ticker: dict[str, list[tuple]] = {}
            for ticker in norm_tickers:
                rows = fetch_fn(ticker, SPONSORS[ticker], limit=30)
                if not rows and old_ticker_counts.get(ticker, 0) > 0 and not allow_empty:
                    raise RuntimeError(
                        f"Empty upstream response for {ticker} (existing DB has {old_ticker_counts[ticker]} rows)"
                    )
                if not rows and not allow_empty:
                    raise RuntimeError(f"Empty upstream response for {ticker}")
                fetched_by_ticker[ticker] = rows
                if len(norm_tickers) > 1 and fetch_fn is fetch_sponsor:
                    time.sleep(0.12)

            stage = "upsert_trials"
            with sqlite3.connect(staging_trials) as sdb:
                for ticker, rows in fetched_by_ticker.items():
                    stats = upsert_trials_batch(sdb, rows)
                    keep = {r[0] for r in dedupe_trial_rows(rows)}
                    deleted = _prune_missing_trials(sdb, keep, scoped_ticker=ticker)
                    for k in ("added", "updated", "unchanged", "duplicatesDropped"):
                        diff_totals[k] += stats[k]
                    diff_totals["deleted"] += deleted
                    print(
                        f"{ticker}: rows={len(keep)} added={stats['added']} updated={stats['updated']} unchanged={stats['unchanged']} deleted={deleted}",
                        flush=True,
                    )
                sdb.commit()
            expected_min = 1
        else:
            collected: dict[str, dict[str, tuple]] = {}
            bulk_failed = False
            if not no_bulk:
                sponsor_map = build_sponsor_map(pub_db_path)
                try:
                    collected = bulk_fn(sponsor_map)
                except Exception as e:
                    bulk_failed = True
                    print("Bulk sweep failed:", str(e)[:200], flush=True)

            failures: list[str] = []
            for ticker, sponsor in SPONSORS.items():
                cur = collected.setdefault(ticker, {})
                if len(cur) < 25:
                    try:
                        for row in fetch_fn(ticker, sponsor, limit=30):
                            cur.setdefault(row[0], row)
                    except Exception as e:
                        if not cur:
                            failures.append(f"{ticker}: {e}")
                    if fetch_fn is fetch_sponsor:
                        time.sleep(0.1)

            if bulk_failed and failures:
                raise RuntimeError("Bulk sweep failed and sponsor fallback errored: " + "; ".join(failures[:5]))
            if failures:
                raise RuntimeError("Upstream fetch failed for sponsor(s): " + "; ".join(failures[:5]))

            all_ranked: list[tuple] = []
            for ticker, nct_map in collected.items():
                ranked = sorted(
                    nct_map.values(),
                    key=lambda r: (*phase_priority(str(r[6] or ""), str(r[5] or "")), str(r[4] or ""), r[0]),
                    reverse=True,
                )[:30]
                all_ranked.extend(ranked)

            if not all_ranked:
                raise RuntimeError("Empty upstream response: 0 trial records fetched")
            if old_total >= 20 and len(all_ranked) < int(0.5 * old_total) and not allow_shrink:
                raise RuntimeError(
                    f"Shrink guard triggered: fetched {len(all_ranked)} rows vs existing {old_total} rows (<50%)"
                )

            stage = "upsert_trials"
            with sqlite3.connect(staging_trials) as sdb:
                stats = upsert_trials_batch(sdb, all_ranked)
                keep = {r[0] for r in dedupe_trial_rows(all_ranked)}
                deleted = _prune_missing_trials(sdb, keep, scoped_ticker=None)
                for k in ("added", "updated", "unchanged", "duplicatesDropped"):
                    diff_totals[k] = stats[k]
                diff_totals["deleted"] = deleted
                sdb.commit()
            expected_min = 1 if (allow_shrink or old_total < 20) else int(0.5 * old_total)

        # Ownership enrichment STRICTLY in staging DB with strict failure checking
        stage = "enrich_ownership_missing"
        if not audit_only_enrichment:
            run_enrich(staging_trials, True, True, False)

        stage = "enrich_ownership_audit"
        run_enrich(staging_trials, False, False, True)

        # Pre-publish validation of staging trials DB
        stage = "validate_trials"
        trials_val = validate_staged_trials_db(
            staging_trials,
            expected_min_rows=expected_min,
            require_non_empty_tickers=norm_tickers or None,
        )

        # Synchronized MCTS staging & validation
        mcts_val = None
        if not skip_mcts and pub_db_path.exists():
            stage = "stage_mcts"
            mcts_mod = _load_script_module("precompute_mcts_validate", "precompute-mcts.py")
            mcts_db_path.parent.mkdir(parents=True, exist_ok=True)
            fd_m, m_name = tempfile.mkstemp(prefix=".mcts-stage-", dir=mcts_db_path.parent)
            os.close(fd_m)
            staging_mcts = Path(m_name)

            can_partial = False
            if norm_tickers and mcts_db_path.exists():
                with sqlite3.connect(mcts_db_path.resolve().as_uri() + "?mode=ro", uri=True) as mdb:
                    has_tbl = mdb.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='company_mcts'").fetchone()
                    if has_tbl:
                        vers = {r[0] for r in mdb.execute("SELECT DISTINCT model_version FROM company_mcts")}
                        if vers == {mcts_mod.MODEL_VERSION}:
                            can_partial = True
                if can_partial:
                    shutil.copy2(mcts_db_path, staging_mcts)
            if not can_partial:
                # Start fresh when performing full recompute or upgrading mismatched version
                staging_mcts.unlink(missing_ok=True)

            stage = "recompute_mcts"
            run_mcts(staging_trials, staging_mcts, norm_tickers if can_partial else None, can_partial)

            stage = "validate_mcts"
            mcts_val = validate_staged_mcts_db(
                staging_mcts,
                required_tickers=norm_tickers or None,
            )

        # Create recoverable backup snapshots prior to publishing
        stage = "backup_live"
        backup_dir.mkdir(parents=True, exist_ok=True)
        if db_path.exists():
            trials_backup = backup_dir / f"trials_{stamp}.sqlite"
            shutil.copy2(db_path, trials_backup)
        if staging_mcts is not None and mcts_db_path.exists():
            mcts_backup = backup_dir / f"mcts_{stamp}.sqlite"
            shutil.copy2(mcts_db_path, mcts_backup)

        # Atomic publish (with rollback if second replace fails)
        stage = "publish_trials"
        os.replace(staging_trials, db_path)
        live_trials_replaced = True
        staging_trials = None

        if staging_mcts is not None:
            stage = "publish_mcts"
            if publish_hook is not None:
                publish_hook("before_mcts_replace")
            os.replace(staging_mcts, mcts_db_path)
            live_mcts_replaced = True
            staging_mcts = None

        stage = "post_publish"
        if publish_hook is not None:
            publish_hook("after_publish")

        manifest = {
            "status": "ok",
            "timestamp": stamp,
            "mode": "incremental" if norm_tickers else "full",
            "tickers": norm_tickers or None,
            "diff": diff_totals,
            "trialsValidation": trials_val,
            "mctsValidation": mcts_val,
            "backups": {
                "trials": str(trials_backup) if trials_backup else None,
                "mcts": str(mcts_backup) if mcts_backup else None,
            },
            "checksumsAfter": {
                "trialsSha256": _sha256(db_path),
                "mctsSha256": _sha256(mcts_db_path) if mcts_db_path.exists() else None,
            },
        }
        stage = "write_manifest"
        log_path = _write_manifest(log_dir, "refresh_ok", manifest)
        manifest["logPath"] = str(log_path)
        return manifest
    except BaseException as exc:
        rollback_errors: list[str] = []
        rolled_back_trials = _rollback_live_db(
            live_trials_replaced,
            trials_existed_before,
            trials_backup,
            db_path,
            "trials",
            rollback_errors,
        )
        rolled_back_mcts = _rollback_live_db(
            live_mcts_replaced,
            mcts_existed_before,
            mcts_backup,
            mcts_db_path,
            "mcts",
            rollback_errors,
        )
        fail_payload = {
            "status": "failed",
            "timestamp": stamp,
            "stage": stage,
            "errorType": type(exc).__name__,
            "errorMessage": str(exc),
            "mode": "incremental" if norm_tickers else "full",
            "tickers": norm_tickers or None,
            "rolledBackTrials": rolled_back_trials,
            "rolledBackMcts": rolled_back_mcts,
            "rollbackErrors": rollback_errors,
            "backups": {
                "trials": str(trials_backup) if trials_backup else None,
                "mcts": str(mcts_backup) if mcts_backup else None,
            },
            "liveChecksums": {
                "trialsSha256": _sha256(db_path),
                "mctsSha256": _sha256(mcts_db_path),
            },
        }
        try:
            _write_manifest(log_dir, "refresh_failure", fail_payload)
        except Exception as log_err:
            print(
                f"Warning: failed to write refresh failure manifest: {log_err}",
                file=sys.stderr,
                flush=True,
            )
        raise
    finally:
        for tmp in (staging_trials, staging_mcts):
            if tmp is not None and tmp.exists():
                tmp.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tickers", nargs="*")
    parser.add_argument("--db", default=str(DB))
    parser.add_argument("--mcts-db", default=str(MCTS_DB))
    parser.add_argument("--pub-db", default=str(PUB_DB))
    parser.add_argument("--backup-dir", default=str(DEFAULT_BACKUP_DIR))
    parser.add_argument("--log-dir", default=str(DEFAULT_LOG_DIR))
    parser.add_argument("--no-bulk", action="store_true")
    parser.add_argument("--skip-mcts", action="store_true")
    parser.add_argument("--audit-only-enrichment", action="store_true")
    parser.add_argument("--allow-shrink", action="store_true")
    parser.add_argument("--allow-empty", action="store_true")
    args = parser.parse_args()

    manifest = refresh_trials(
        tickers=args.tickers or None,
        db_path=Path(args.db),
        mcts_db_path=Path(args.mcts_db),
        pub_db_path=Path(args.pub_db),
        backup_dir=Path(args.backup_dir),
        log_dir=Path(args.log_dir),
        no_bulk=args.no_bulk,
        skip_mcts=args.skip_mcts,
        audit_only_enrichment=args.audit_only_enrichment,
        allow_shrink=args.allow_shrink,
        allow_empty=args.allow_empty,
    )
    print(json.dumps(manifest, indent=2), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

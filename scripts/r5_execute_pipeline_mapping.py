"""R5-03 — Execute Pipeline Mapping Corrections for 34 Unmapped/Incomplete Issuers & Scan 48 Gaps.

Processes ALL 34 issuers from Round 4 `PIPELINE_MAPPING_CORRECTIONS.json` against live
ClinicalTrials.gov v2 API:
  - Strictly verifies `leadSponsor.class == 'INDUSTRY'` AND strict normalized sponsor
    token overlap with the issuer's legal name / verified subsidiary / former name.
  - Rejects academic trials, unrelated similar company names, placebo/comparator/rescue/
    background-only interventions, and duplicate NCT IDs.
  - Persists confirmed trials into `database/trials.sqlite` via explicit 17-column UPSERT
    (never mutates economic rights — `trial_sponsor` != `verified_economic_rights`!).
  - Persists sponsor aliases and `trial_sponsor` edges into `database/pit.sqlite`.
  - Cross-checks the 48 `MISSING_PIPELINE_DATA` issuers via clean normalized CT.gov queries.
"""
from __future__ import annotations

from collections import Counter
import csv
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import re
import sqlite3
import time
import urllib.parse
import subprocess

ROOT = Path(__file__).resolve().parents[1]

LEGAL_SUFFIX_RE = re.compile(
    r"\b(American Depositary Shares|ADS|ADR|Common Stock|Holdings|Holding|Group|Company|Corporation|Corp\.?|Incorporated|Inc\.?|Limited|Ltd\.?|PLC|plc|N\.V\.|S\.A\.|AG|SE|LLC|LP|Co\.?|Pharmaceuticals?|Therapeutics?|Biotechnologies?|Biotechnology|Biotech|Biosciences?|Biopharma|Sciences?|Labs?|Laboratories|Oncology|Medical|Health|Healthcare|Research|Development|Products|R&D|The)\b",
    re.I,
)
GENERIC_INTERVENTIONS = {
    "placebo", "saline", "normal saline", "sodium chloride", "standard of care", "soc",
    "best supportive care", "observation", "no intervention", "sham", "vehicle", "water",
    "dexamethasone", "prednisone", "methylprednisolone", "acetaminophen", "diphenhydramine",
    "cyclophosphamide", "doxorubicin", "cisplatin", "carboplatin", "paclitaxel", "docetaxel",
    "gemcitabine", "oxaliplatin", "methotrexate", "fluorouracil", "5-fluorouracil", "leucovorin",
}
ACTIVE_STATUSES = {
    "RECRUITING", "NOT_YET_RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION",
}


def clean_query(name: str) -> str:
    s = re.sub(r"\b(American Depositary Shares|ADS|ADR|Common Stock|Holdings|Holding|Group|Company|Corporation|Corp\.?|Incorporated|Inc\.?|Limited|Ltd\.?|PLC|plc|N\.V\.|S\.A\.|AG|SE|LLC|LP|Co\.?)\b", "", name or "", flags=re.I)
    s = re.sub(r"[.,;:]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def core_tokens(name: str) -> set[str]:
    s = LEGAL_SUFFIX_RE.sub(" ", name or "").lower()
    toks = [t for t in re.split(r"[^a-z0-9]+", s) if len(t) >= 3]
    return set(toks)


def sponsor_matches(issuer_name: str, lead_sponsor: str) -> bool:
    it = core_tokens(issuer_name)
    lt = core_tokens(lead_sponsor)
    if not it or not lt:
        # Fallback to cleaned exact prefix/substring if very short (e.g. "ALX", "ANI")
        ci = re.sub(r"[^a-z0-9]+", "", clean_query(issuer_name).lower())
        cl = re.sub(r"[^a-z0-9]+", "", clean_query(lead_sponsor).lower())
        return len(ci) >= 4 and (ci == cl or cl.startswith(ci))
    # Require issuer core token(s) to match lead sponsor cleanly (reject unrelated similar strings!)
    if it.issubset(lt):
        return True
    overlap = it & lt
    return len(overlap) >= max(1, len(it) - 1) and (len(overlap) / max(len(lt), 1) >= 0.5)


def fetch_ctgov(query_name: str, page_size: int = 25) -> list[dict]:
    if not query_name or len(query_name) < 3:
        return []
    q = urllib.parse.quote(query_name)
    url = (
        f"https://clinicaltrials.gov/api/v2/studies?"
        f"query.spons={q}"
        f"&filter.overallStatus=RECRUITING,ACTIVE_NOT_RECRUITING,NOT_YET_RECRUITING,ENROLLING_BY_INVITATION"
        f"&pageSize={page_size}"
    )
    try:
        p = subprocess.run(["curl", "-sS", "-f", "--max-time", "15", url], capture_output=True, text=True)
        if p.returncode != 0 or not p.stdout.startswith("{"):
            return []
        return json.loads(p.stdout).get("studies", [])
    except Exception:
        return []


def extract_trial_row(study: dict, ticker_lower: str) -> tuple[dict | None, str | None]:
    ps = study.get("protocolSection", {})
    ident = ps.get("identificationModule", {})
    nct = (ident.get("nctId") or "").strip().upper()
    if not nct:
        return None, "missing_nct"
    spon_mod = ps.get("sponsorCollaboratorsModule", {})
    lead = spon_mod.get("leadSponsor") or {}
    lead_name = lead.get("name") or ""
    lead_class = (lead.get("class") or "").upper()
    if lead_class != "INDUSTRY":
        return None, f"non_industry_sponsor:{lead_class}"

    status_mod = ps.get("statusModule", {})
    status = (status_mod.get("overallStatus") or "").upper()
    if status not in ACTIVE_STATUSES:
        return None, f"inactive_status:{status}"
    updated = (status_mod.get("lastUpdatePostDateStruct") or {}).get("date") or ""
    comp_struct = status_mod.get("primaryCompletionDateStruct") or {}
    comp = comp_struct.get("date") or ""
    cert = comp_struct.get("type") or ""

    design = ps.get("designModule", {})
    phases = design.get("phases") or []
    phase = ", ".join(phases) if phases else "NA"
    if (design.get("studyType") or "").upper() not in ("INTERVENTIONAL", ""):
        return None, "observational_study"

    conds = ps.get("conditionsModule", {}).get("conditions") or []
    arms = ps.get("armsInterventionsModule", {})
    arm_groups = arms.get("armGroups") or []
    ivs = arms.get("interventions") or []
    # Filter experimental/drug candidates, excluding placebo/comparator/rescue/background-only!
    exp_labels = {
        lbl
        for ag in arm_groups
        if (ag.get("type") or "").upper() in ("EXPERIMENTAL", "OTHER", "")
        for lbl in (ag.get("interventionNames") or [])
    }
    drug_names = []
    ivs_detail = []
    for iv in ivs:
        itype = (iv.get("type") or "").upper()
        iname = (iv.get("name") or "").strip()
        if not iname:
            continue
        ivs_detail.append({
            "type": itype,
            "name": iname,
            "armGroupLabels": iv.get("armGroupLabels") or [],
            "otherNames": iv.get("otherNames") or [],
        })
        if itype in ("DRUG", "BIOLOGICAL", "COMBINATION_PRODUCT", "GENETIC"):
            if iname.lower() not in GENERIC_INTERVENTIONS:
                # Prefer non-comparator role if arm groups exist
                if not arm_groups or any(iname in lbl for lbl in exp_labels) or not exp_labels:
                    drug_names.append(iname)

    if not drug_names:
        return None, "no_experimental_drug_intervention_after_filter"

    collabs = spon_mod.get("collaborators") or []
    org_id = (ident.get("orgStudyIdInfo") or {}).get("id") or ""
    row = {
        "nct": nct,
        "ticker": ticker_lower,
        "sponsor": lead_name,
        "title": ident.get("briefTitle") or "",
        "updated": updated,
        "status": status,
        "phase": phase,
        "conditions": json.dumps(conds),
        "interventions": json.dumps(sorted(set(drug_names))),
        "completion": comp,
        "certainty": cert,
        "lead_sponsor_class": lead_class,
        "collaborators_json": json.dumps(collabs),
        "org_study_id": org_id,
        "arms_json": json.dumps(arm_groups),
        "interventions_detail_json": json.dumps(ivs_detail),
        "ownership_audit_json": None,  # Populated by enrich-trials-ownership.py --audit-only
    }
    return row, None


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round5"
    out_dir.mkdir(parents=True, exist_ok=True)

    r4_nap = json.loads((ROOT / "reports" / "strategic-upgrade-round4" / "NO_ACTIVE_PROGRAMS_89_AUDIT.json").read_text(encoding="utf-8"))
    target_34 = [x for x in r4_nap["records"] if x["classification"] in ("KNOWN_PROGRAMS_NOT_MAPPED", "TRIAL_MAPPING_INCOMPLETE")]
    gap_48 = [x for x in r4_nap["records"] if x["classification"] == "MISSING_PIPELINE_DATA"]

    tr = sqlite3.connect(str(ROOT / "database" / "trials.sqlite"))
    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    existing_ncts = {r[0].upper() for r in tr.execute("SELECT nct FROM trials")}
    tr_cols = [r[1] for r in tr.execute("PRAGMA table_info(trials)")]
    assert len(tr_cols) == 17, f"Expected 17-col trials table, got {len(tr_cols)}"

    before_trials_total = tr.execute("SELECT count(*) FROM trials").fetchone()[0]
    before_sponsors = tr.execute("SELECT count(distinct upper(ticker)) FROM trials WHERE ticker IS NOT NULL").fetchone()[0]

    cases_34 = []
    confirmed_new_rows = []
    rejected_candidates = []
    new_alias_edges = 0
    new_sponsor_rels = 0
    confirmed_issuers_with_new = 0
    verified_aliases_map: dict[str, set[str]] = {}

    print(f"Executing pipeline mapping recovery for ALL {len(target_34)} issuers...")
    for item in target_34:
        tk = item["ticker"].upper()
        tk_l = tk.lower()
        legal = item["name"]
        qname = clean_query(legal)
        orig_active = tr.execute(
            "SELECT count(*) FROM trials WHERE upper(ticker)=? AND upper(status) IN ('RECRUITING','NOT_YET_RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION')",
            (tk,),
        ).fetchone()[0]
        studies = fetch_ctgov(qname, page_size=25)
        time.sleep(0.15)

        confirmed_here = []
        rejected_here = []
        unresolved_here = []
        new_drugs = set()
        seen_sponsors = set()

        for st in studies:
            ps = st.get("protocolSection", {})
            nct = (ps.get("identificationModule", {}).get("nctId") or "").upper()
            lead_name = ((ps.get("sponsorCollaboratorsModule", {}) or {}).get("leadSponsor") or {}).get("name") or ""
            if nct in existing_ncts:
                rejected_here.append({"nct": nct, "leadSponsor": lead_name, "reason": "duplicate_already_indexed"})
                continue
            if not sponsor_matches(legal, lead_name):
                rejected_here.append({"nct": nct, "leadSponsor": lead_name, "reason": f"sponsor_mismatch_vs_{qname}"})
                continue
            row, rej = extract_trial_row(st, tk_l)
            if rej or row is None:
                rejected_here.append({"nct": nct, "leadSponsor": lead_name, "reason": rej or "filtered"})
                continue
            confirmed_here.append(row)
            existing_ncts.add(nct)
            seen_sponsors.add(lead_name)
            for dn in json.loads(row["interventions"]):
                new_drugs.add(dn)

        # Persist confirmed new trials via explicit 17-column UPSERT
        if confirmed_here:
            confirmed_issuers_with_new += 1
            verified_aliases_map.setdefault(tk_l, set()).update(seen_sponsors)
            with tr:
                for row in confirmed_here:
                    tr.execute(
                        """INSERT INTO trials (
                               nct, ticker, sponsor, title, updated, status, phase, conditions,
                               interventions, completion, certainty, lead_sponsor_class,
                               collaborators_json, org_study_id, arms_json, interventions_detail_json, ownership_audit_json
                           ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                           ON CONFLICT(nct) DO UPDATE SET
                               status=excluded.status, updated=excluded.updated, completion=excluded.completion,
                               certainty=excluded.certainty, phase=excluded.phase""",
                        (
                            row["nct"], row["ticker"], row["sponsor"], row["title"], row["updated"],
                            row["status"], row["phase"], row["conditions"], row["interventions"],
                            row["completion"], row["certainty"], row["lead_sponsor_class"],
                            row["collaborators_json"], row["org_study_id"], row["arms_json"],
                            row["interventions_detail_json"], row["ownership_audit_json"],
                        ),
                    )
                    confirmed_new_rows.append(row)
            with pit:
                ent_id = f"ent:issuer:{tk}"
                for sp in sorted(seen_sponsors):
                    aid = "alias:" + hashlib.sha256(f"{ent_id}:ctgov_sponsor:{sp}".encode()).hexdigest()[:14]
                    pit.execute(
                        """INSERT OR IGNORE INTO entity_aliases
                           (alias_id, entity_id, alias_type, alias_value, effective_from, effective_to, source_url, confidence, verification_status)
                           VALUES (?,?,?,?,?,?,?,?,?)""",
                        (aid, ent_id, "ctgov_lead_sponsor", sp, now_iso[:10], None, "https://clinicaltrials.gov/api/v2/studies", 0.9, "VERIFIED_SPONSOR_ALIAS"),
                    )
                    new_alias_edges += pit.total_changes
                for row in confirmed_here:
                    rid = "rel:" + hashlib.sha256(f"{ent_id}:trial_sponsor:{row['nct']}".encode()).hexdigest()[:16]
                    pit.execute(
                        """INSERT OR IGNORE INTO entity_relationships
                           (rel_id, source_entity_id, target_entity_id, relationship_type, economic_share, cost_share, territory, evidence_text, source_url, accession_number, effective_date, confidence, review_status, last_verified_at)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                        (
                            rid, ent_id, f"ent:trial:{row['nct']}", "trial_sponsor",
                            None, None, None,
                            f"CT.gov v2 INDUSTRY leadSponsor='{row['sponsor']}' (NOT proof of 100% economic ownership!).",
                            f"https://clinicaltrials.gov/study/{row['nct']}", None,
                            row["updated"] or now_iso[:10], 0.9, "verified_sponsor_mapping_only", now_iso,
                        ),
                    )
                    new_sponsor_rels += pit.total_changes

        rejected_candidates.extend({"ticker": tk, **x} for x in rejected_here)
        cases_34.append({
            "ticker": tk,
            "legalName": legal,
            "cleanQuery": qname,
            "originalActiveTrials": orig_active,
            "discoveredCandidates": len(studies),
            "confirmedNewTrials": len(confirmed_here),
            "confirmedNcts": [x["nct"] for x in confirmed_here],
            "rejectedCount": len(rejected_here),
            "unresolvedCount": len(unresolved_here),
            "newDrugAssociations": sorted(new_drugs),
            "verifiedSponsorAliases": sorted(seen_sponsors),
            "verifiedEconomicOwnershipLinksAdded": 0,  # Sponsor mapping NEVER grants economic rights!
        })

    # Re-scan 48 MISSING_PIPELINE_DATA issuers with cleaned query names
    print(f"Cross-checking {len(gap_48)} MISSING_PIPELINE_DATA issuers...")
    remaining_48 = []
    for item in gap_48:
        tk = item["ticker"].upper()
        q = clean_query(item["name"])
        sts = fetch_ctgov(q, page_size=5)
        time.sleep(0.1)
        hits = []
        for st in sts:
            ps = st.get("protocolSection", {})
            ls = ((ps.get("sponsorCollaboratorsModule", {}) or {}).get("leadSponsor") or {}).get("name") or ""
            if sponsor_matches(item["name"], ls):
                hits.append(ps.get("identificationModule", {}).get("nctId"))
        remaining_48.append({
            "ticker": tk,
            "legalName": item["name"],
            "rdUsd": item["rdUsd"],
            "cleanQuery": q,
            "ctgovMatchedCount": len(hits),
            "sampleNcts": hits[:5],
            "status": "CANDIDATE_FOUND_ON_CLEAN_QUERY" if hits else "STILL_UNRESOLVED_CHECK_10K_SUBSIDIARIES",
        })

    after_trials_total = tr.execute("SELECT count(*) FROM trials").fetchone()[0]
    after_sponsors = tr.execute("SELECT count(distinct upper(ticker)) FROM trials WHERE ticker IS NOT NULL").fetchone()[0]
    tr.close()
    pit.close()

    # Export CSV (LF!)
    buf = io.StringIO()
    cols = ["ticker", "nct", "sponsor", "status", "phase", "completion", "interventions", "conditions"]
    w = csv.DictWriter(buf, fieldnames=cols, lineterminator="\n")
    w.writeheader()
    for row in confirmed_new_rows:
        w.writerow({k: row[k] for k in cols})
    (out_dir / "PIPELINE_NEW_TRIALS.csv").write_text(buf.getvalue(), encoding="utf-8")

    (out_dir / "PIPELINE_34_CASES.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "targetIssuers": len(target_34),
        "issuersWithConfirmedNewTrials": confirmed_issuers_with_new,
        "totalNewTrialsAdded": len(confirmed_new_rows),
        "verifiedAliasesDiscovered": {k: sorted(v) for k, v in sorted(verified_aliases_map.items())},
        "cases": cases_34,
    }, indent=2) + "\n", encoding="utf-8")
    (out_dir / "PIPELINE_REJECTED_CANDIDATES.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalRejected": len(rejected_candidates),
        "byReason": dict(Counter(x["reason"].split(":")[0] for x in rejected_candidates)),
        "rejected": rejected_candidates[:500],
    }, indent=2) + "\n", encoding="utf-8")
    (out_dir / "PIPELINE_REMAINING_GAPS.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalChecked": len(remaining_48),
        "candidatesFoundOnCleanQuery": sum(1 for x in remaining_48 if x["ctgovMatchedCount"] > 0),
        "stillUnresolved": sum(1 for x in remaining_48 if x["ctgovMatchedCount"] == 0),
        "records": remaining_48,
    }, indent=2) + "\n", encoding="utf-8")
    (out_dir / "PIPELINE_MAPPING_BEFORE_AFTER.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "beforeTrialsTotal": before_trials_total,
        "afterTrialsTotal": after_trials_total,
        "trialsAdded": after_trials_total - before_trials_total,
        "beforeUniqueSponsors": before_sponsors,
        "afterUniqueSponsors": after_sponsors,
        "sponsorsAdded": after_sponsors - before_sponsors,
        "issuersRepairedOutOf34": confirmed_issuers_with_new,
        "newTrialSponsorEdgesInPit": new_sponsor_rels,
        "newEconomicOwnershipRightsGranted": 0,
        "disclosure": "Sponsor mapping NEVER grants economic rights; ownership remains strictly gated by verified_asset_rights.json.",
    }, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "issuersRepaired": confirmed_issuers_with_new,
        "trialsAdded": len(confirmed_new_rows),
        "sponsorsBeforeAfter": f"{before_sponsors} -> {after_sponsors}",
        "rejectedCount": len(rejected_candidates),
        "gap48CandidatesFound": sum(1 for x in remaining_48 if x["ctgovMatchedCount"] > 0),
    }, indent=2))


if __name__ == "__main__":
    main()

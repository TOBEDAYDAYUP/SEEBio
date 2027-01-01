"""R4-06 — Investigate ALL 89 `no_active_programs` Issuers from Round 2 Bridges.

Checks ClinicalTrials.gov v2 API live using normalized legal sponsor names (stripping
Holdings/Inc./Corp./plc/ADS/Ltd./Pharmaceuticals suffixes) + cross-checks FDA products,
R&D expense, revenue, and existing trials.sqlite records. NEVER labels
CONFIRMED_NO_ACTIVE_PROGRAMS from zero DB rows alone!
"""
from __future__ import annotations

from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]


def normalize_sponsor(name: str) -> str:
    s = re.sub(r"\b(American Depositary Shares|ADS|ADR|Common Stock|Holdings|Holding|Group|Company|Corporation|Corp\.?|Incorporated|Inc\.?|Limited|Ltd\.?|PLC|plc|N\.V\.|S\.A\.|AG|SE|LLC)\b", "", name or "", flags=re.I)
    s = re.sub(r"[,]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def ctgov_active_count(query_name: str) -> tuple[int, list[str]]:
    if not query_name or len(query_name) < 3:
        return 0, []
    q = urllib.parse.quote(query_name)
    url = f"https://clinicaltrials.gov/api/v2/studies?query.spons={q}&filter.overallStatus=RECRUITING,ACTIVE_NOT_RECRUITING,NOT_YET_RECRUITING,ENROLLING_BY_INVITATION&pageSize=5"
    try:
        p = subprocess.run(["curl", "-sS", "-f", "--max-time", "12", url], capture_output=True, text=True)
        if p.returncode != 0 or not p.stdout.startswith("{"):
            return -1, []
        d = json.loads(p.stdout)
        studies = d.get("studies", [])
        ncts = [st.get("protocolSection", {}).get("identificationModule", {}).get("nctId") for st in studies]
        return len(studies), [n for n in ncts if n]
    except Exception:
        return -1, []


def check_one(item: dict) -> dict:
    tk = item["ticker"]
    raw_name = item["name"]
    norm = normalize_sponsor(raw_name)
    live_cnt, sample_ncts = ctgov_active_count(norm)
    time.sleep(0.12)

    has_drugs = item["drugCount"] > 0
    has_rd = (item["rdUsd"] or 0) > 1_000_000
    has_rev = (item["revenueUsd"] or 0) > 10_000_000
    has_db_trial = item["dbTrialCount"] > 0

    if live_cnt > 0:
        status = "KNOWN_PROGRAMS_NOT_MAPPED" if not has_db_trial else "TRIAL_MAPPING_INCOMPLETE"
        reason = f"CT.gov v2 returned >= {live_cnt} active studies under normalized sponsor '{norm}' (e.g. {','.join(sample_ncts[:3])}), missed by current trials.sqlite!"
    elif live_cnt == -1:
        status = "UNKNOWN"
        reason = "CT.gov v2 query failed/timed out; cannot confirm zero programs."
    elif has_drugs and has_rev and not has_rd:
        status = "COMMERCIAL_ONLY"
        reason = "Commercial marketed products & revenue with ~0 R&D spend and 0 CT.gov active studies."
    elif has_rd:
        status = "MISSING_PIPELINE_DATA"
        reason = f"Significant R&D spend (${item['rdUsd']:,.0f}) despite 0 CT.gov active matches for '{norm}'; check subsidiary/partner sponsor names & 10-K pipeline."
    elif not has_drugs and not has_rev and not has_rd:
        status = "UNKNOWN"
        reason = "No R&D, no revenue, no CT.gov matches — requires 10-K review before declaring CONFIRMED_NO_ACTIVE_PROGRAMS."
    else:
        status = "COMMERCIAL_ONLY" if has_drugs else "MISSING_PIPELINE_DATA"
        reason = f"0 active CT.gov matches for '{norm}'; products={item['drugCount']}, rev=${item['revenueUsd'] or 0:,.0f}, rd=${item['rdUsd'] or 0:,.0f}."

    return {
        "ticker": tk,
        "name": raw_name,
        "normalizedSponsor": norm,
        "dbTrialCount": item["dbTrialCount"],
        "liveCtGovActiveFound": live_cnt,
        "sampleLiveNcts": sample_ncts,
        "drugCount": item["drugCount"],
        "revenueUsd": item["revenueUsd"],
        "rdUsd": item["rdUsd"],
        "classification": status,
        "reason": reason,
    }


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round4"
    out_dir.mkdir(parents=True, exist_ok=True)

    eb = json.loads((ROOT / "reports" / "strategic-upgrade-round3" / "EQUITY_BRIDGE_91_AUDIT.json").read_text(encoding="utf-8"))
    nap89 = [x["ticker"] for x in eb["audited91"] if x["mctsModelStatus"] == "no_active_programs"]

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)

    inputs = []
    for tk in nap89:
        c = pub.execute("SELECT name FROM companies WHERE upper(ticker)=?", (tk,)).fetchone()
        f = pub.execute("SELECT revenue_usd, rd_usd FROM company_financials WHERE upper(ticker)=?", (tk,)).fetchone()
        dc = pub.execute("SELECT count(*) FROM products WHERE upper(ticker)=?", (tk,)).fetchone()[0]
        tc = tr.execute("SELECT count(*) FROM trials WHERE upper(ticker)=?", (tk,)).fetchone()[0]
        inputs.append({
            "ticker": tk,
            "name": c[0] if c else tk,
            "revenueUsd": f[0] if f else None,
            "rdUsd": f[1] if f else None,
            "drugCount": dc,
            "dbTrialCount": tc,
        })

    print(f"Checking ALL {len(inputs)} `no_active_programs` issuers against live ClinicalTrials.gov v2...")
    results = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(check_one, x) for x in inputs]
        done = 0
        for fut in as_completed(futs):
            results.append(fut.result())
            done += 1
            if done % 25 == 0 or done == len(inputs):
                print(f"  Checked: {done}/{len(inputs)}")
    results.sort(key=lambda x: x["ticker"])

    cls_counts = Counter(r["classification"] for r in results)
    mapping_failures = [r for r in results if r["classification"] in ("KNOWN_PROGRAMS_NOT_MAPPED", "TRIAL_MAPPING_INCOMPLETE")]

    # Full 670-company pipeline DB summary
    total_cos = pub.execute("SELECT count(*) FROM companies").fetchone()[0]
    cos_with_any_trial = tr.execute("SELECT count(distinct upper(ticker)) FROM trials WHERE ticker IS NOT NULL").fetchone()[0]
    cos_with_active_trial = tr.execute("SELECT count(distinct upper(ticker)) FROM trials WHERE ticker IS NOT NULL AND upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')").fetchone()[0]
    pub.close(); tr.close()

    (out_dir / "NO_ACTIVE_PROGRAMS_89_AUDIT.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalAudited": len(results),
        "classificationCounts": dict(cls_counts),
        "confirmedNoActiveProgramsCount": cls_counts.get("CONFIRMED_NO_ACTIVE_PROGRAMS", 0),
        "missedActiveProgramsOnCtGovCount": len(mapping_failures),
        "records": results,
    }, indent=2) + "\n", encoding="utf-8")
    (out_dir / "PIPELINE_MAPPING_FAILURES.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "count": len(mapping_failures),
        "failures": mapping_failures,
    }, indent=2) + "\n", encoding="utf-8")
    (out_dir / "COMPANY_PIPELINE_COVERAGE.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalCompanies": total_cos,
        "companiesWithAnyIndexedTrial": cos_with_any_trial,
        "companiesWithActiveIndexedTrial": cos_with_active_trial,
        "companiesZeroIndexedTrials": total_cos - cos_with_any_trial,
        "audit89Counts": dict(cls_counts),
    }, indent=2) + "\n", encoding="utf-8")
    (out_dir / "PIPELINE_MAPPING_CORRECTIONS.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "sponsorNormalizationProposed": [{"ticker": r["ticker"], "legalName": r["name"], "normalizedQuery": r["normalizedSponsor"], "liveCtGovActiveFound": r["liveCtGovActiveFound"], "sampleNcts": r["sampleLiveNcts"]} for r in mapping_failures],
        "note": "Exact sponsor alias corrections identified; full trials.sqlite ingestion deferred to dedicated refresh-trials.py run so ownership audit parity stays deterministic.",
    }, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"classificationCounts": dict(cls_counts), "missedActiveOnCtGov": len(mapping_failures)}, indent=2))


if __name__ == "__main__":
    main()

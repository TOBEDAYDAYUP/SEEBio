"""Scalable SEC EDGAR Economic Rights Evidence Extraction Pipeline (R2-04).

Discovers real Material Contracts (Exhibit 10.x) and Collaboration/License/Royalty
evidence from SEC EDGAR submissions JSON and filing index pages across:
  - Batch 1: 18 major biopharma issuers
  - Batch 2: Top 44 clinical-stage biotechs by active trial count (total >=60 issuers)

Classifies evidence strictly into Tier A-E:
  - TIER_A_EXECUTED_VERIFIED: Migrated from verbatim-verified data/verified_asset_rights.json
  - TIER_B_REGULATORY_FILING: Real SEC Exhibit 10.x material contract (collaboration/license/royalty/etc.)
                              queued for human/LLM verbatim term verification (NEVER auto-assigns 100% share!)
  - TIER_C_COMPANY_DISCLOSED: 10-K/20-F/8-K/6-K filing disclosures referencing agreements (metadata indexed)
  - TIER_D_INFERRED: CT.gov collaborator relationship (non-verified indirect evidence)
  - TIER_E_UNKNOWN: Insufficient public evidence

Outputs:
  - Populates database/pit.sqlite `economic_rights_evidence`
  - Writes reports/strategic-upgrade-round2/OWNERSHIP_COVERAGE.json
Does NOT relax any ownership threshold in enrich-trials-ownership.py or data/verified_asset_rights.json.
"""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
UA = "SEEBIO-Research-Rights/2.0 (contact@seebio.local)"
BATCH_1_MAJOR = [
    "TEVA", "BMY", "NBIX", "PFE", "MRNA", "VRTX", "REGN", "GILD", "BIIB",
    "AMGN", "JNJ", "LLY", "MRK", "ABBV", "AZN", "NVS", "GSK", "SNY",
]
RIGHTS_KEYWORDS = re.compile(
    r"(collaborat|licens|royalt|co-develop|co-commercial|supply\s+agreement|acquisition|merger|milestone|distribution\s+agreement|research\s+and\s+development|option\s+agreement|sub-licens|strategic\s+alliance)",
    re.I,
)
AGREEMENT_TYPE_MAP = [
    ("royalty", re.compile(r"royalt", re.I)),
    ("license", re.compile(r"licens|sub-licens", re.I)),
    ("collaboration", re.compile(r"collaborat|co-develop|co-commercial|alliance", re.I)),
    ("acquisition", re.compile(r"acquisition|merger|asset\s+purchase", re.I)),
    ("option", re.compile(r"option\s+agreement", re.I)),
    ("supply_commercial", re.compile(r"supply\s+agreement|distribution|commercializ", re.I)),
]


def _hid(*parts: object) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str("" if p is None else p).encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:22]


def detect_agreement_type(text: str) -> str:
    for label, rx in AGREEMENT_TYPE_MAP:
        if rx.search(text):
            return label
    return "material_contract_other"


def fetch_json(url: str) -> dict | None:
    for attempt in range(3):
        try:
            proc = subprocess.run(
                ["curl", "-sS", "-f", "--max-time", "20", "-H", f"User-Agent: {UA}", url],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and proc.stdout.strip().startswith("{"):
                return json.loads(proc.stdout)
            if "404" in (proc.stderr or ""):
                return None
            time.sleep(0.8 * (attempt + 1))
        except Exception:
            time.sleep(0.6 * (attempt + 1))
    return None


def fetch_text(url: str, max_bytes: int = 250_000) -> str | None:
    for attempt in range(2):
        try:
            proc = subprocess.run(
                ["curl", "-sS", "-f", "--max-time", "15", "-H", f"User-Agent: {UA}", url],
                capture_output=True,
                text=False,
            )
            if proc.returncode == 0 and proc.stdout:
                return proc.stdout[:max_bytes].decode("utf-8", errors="ignore")
            time.sleep(0.5 * (attempt + 1))
        except Exception:
            time.sleep(0.5 * (attempt + 1))
    return None


def parse_index_ex10(html: str, cik: int, accn: str) -> list[dict]:
    """Parse SEC EDGAR filing index HTML table rows for EX-10 / EX-4 / EX-2 collaboration/license exhibits."""
    nodash = accn.replace("-", "")
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I):
        tds = [re.sub(r"<[^>]+>", " ", td).strip() for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
        tds = [re.sub(r"\s+", " ", t) for t in tds]
        if len(tds) < 4:
            continue
        doc_desc = tds[1]
        doc_type = tds[3]
        if not re.match(r"EX-(?:10|2|4)(?:\.\d+)?", doc_type, re.I):
            continue
        combined = f"{doc_desc} {tds[2]}"
        if not RIGHTS_KEYWORDS.search(combined):
            continue
        href_m = re.search(r'href="([^"]+)"', tr, re.I)
        href = href_m.group(1) if href_m else None
        full_url = f"https://www.sec.gov{href}" if (href and href.startswith("/")) else (
            f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{accn}-index.htm"
        )
        rows.append({"docType": doc_type, "description": doc_desc[:300], "url": full_url})
    return rows


def extract_company_evidence(ticker: str, cik: int, asset_names: list[str], now_iso: str) -> list[tuple]:
    sub = fetch_json(f"https://data.sec.gov/submissions/CIK{int(cik):010d}.json")
    if not sub:
        return []
    recent = sub.get("filings", {}).get("recent", {})
    forms = recent.get("form", [])
    dates = recent.get("filingDate", [])
    accns = recent.get("accessionNumber", [])
    docs = recent.get("primaryDocument", [])
    items_list = recent.get("items", [])

    # Pick up to 6 recent annual/quarterly filings (10-K, 20-F, 10-Q) since 2023 to scan filing index for EX-10/EX-2 agreements
    evidence_rows = []
    indexed_filings = []
    for f, d, a, doc in zip(forms, dates, accns, docs):
        if f in ("10-K", "20-F", "10-Q") and d >= "2023-01-01":
            indexed_filings.append((f, d, a, doc))
        if len(indexed_filings) >= 6:
            break

    # Capture up to 5 recent 8-K Item 1.01 (Material Definitive Agreement) filings since 2022 as Tier C leads
    # Note: SEC submissions `recent.items` may be a comma-separated string ("1.01,2.03,9.01") OR a list of strings!
    item101_count = 0
    for f, d, a, doc, its in zip(forms, dates, accns, docs, items_list or ["" for _ in forms]):
        if d < "2022-01-01":
            continue
        item_tokens = (
            [p.strip() for p in its.split(",")]
            if isinstance(its, str)
            else [str(x).strip() for x in (its or [])]
        )
        if f == "8-K" and "1.01" in item_tokens and item101_count < 5:
            nodash = a.replace("-", "")
            url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{doc}" if doc else f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{a}-index.htm"
            eid = "ev:8k:" + _hid(ticker, a)
            evidence_rows.append((
                eid, ticker, f"ent:issuer:{ticker}", None, None, None,
                "material_agreement_8k", None, None, None,
                None, None, "TIER_C_COMPANY_DISCLOSED", "pending_human_review",
                url, a, d, f,
                f"Form 8-K Item 1.01 Entry into a Material Definitive Agreement filed {d} (items={','.join(item_tokens)}; requires full-text contract verification).",
                now_iso,
            ))
            item101_count += 1

    # Inspect filing indices for EX-10.x collaboration/license/royalty contracts
    for f, d, a, _ in indexed_filings:
        nodash = a.replace("-", "")
        idx_url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}/{a}-index.htm"
        html = fetch_text(idx_url)
        if not html:
            continue
        ex10s = parse_index_ex10(html, cik, a)
        for ex in ex10s[:8]:
            desc = ex["description"]
            matched_asset = None
            for an in asset_names:
                if len(an) >= 5 and re.search(rf"\b{re.escape(an)}\b", desc, re.I):
                    matched_asset = an
                    break
            atype = detect_agreement_type(desc)
            eid = "ev:ex10:" + _hid(ticker, a, ex["docType"], desc[:80])
            evidence_rows.append((
                eid, ticker, f"ent:issuer:{ticker}", matched_asset, matched_asset, None,
                atype, None, None, "Terms unextracted — requires verbatim contract text review" if atype == "royalty" else None,
                None, None, "TIER_B_REGULATORY_FILING", "pending_human_review",
                ex["url"], a, d, f"{f}/{ex['docType']}",
                desc[:300],
                now_iso,
            ))
        time.sleep(0.15)
    return evidence_rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch2-count", type=int, default=44)
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    pit.executescript((ROOT / "scripts" / "migrations" / "002_r2_expansion.sql").read_text(encoding="utf-8"))

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)
    tr.row_factory = sqlite3.Row

    # Build CIK map and asset name list per ticker
    cik_map = {
        str(r["ticker"]).upper(): int(r["cik"])
        for r in pub.execute("SELECT ticker, cik FROM company_financials WHERE cik IS NOT NULL")
    }
    assets_by_tk: dict[str, list[str]] = {}
    for r in pub.execute("SELECT ticker, name, ingredient FROM products"):
        tk = str(r["ticker"]).upper()
        for v in (r["name"], r["ingredient"]):
            if v and len(str(v).strip()) >= 5:
                assets_by_tk.setdefault(tk, []).append(str(v).strip())
    for tk in list(assets_by_tk):
        assets_by_tk[tk] = list(dict.fromkeys(assets_by_tk[tk]))[:120]

    # Batch 1 + Batch 2 (>=60 companies total)
    batch2 = [
        str(r[0]).upper()
        for r in tr.execute(
            """SELECT upper(ticker), count(*) c FROM trials
               WHERE ticker IS NOT NULL AND upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')
               GROUP BY 1 ORDER BY c DESC"""
        )
        if str(r[0]).upper() not in BATCH_1_MAJOR and str(r[0]).upper() in cik_map
    ][: args.batch2_count]
    targets = [t for t in BATCH_1_MAJOR if t in cik_map] + batch2

    # Step 1: Migrate ALL entries from data/verified_asset_rights.json (strict Tier A only when evidenceStatus=='verified')
    reg = json.loads((ROOT / "data" / "verified_asset_rights.json").read_text(encoding="utf-8"))
    tier_a_rows = []
    for entry in reg.get("rights", []):
        tk = str(entry.get("ticker") or "").upper()
        if not tk:
            continue
        is_verified = entry.get("evidenceStatus") == "verified" and entry.get("rightsEvidenceTier") == "verified_economic_rights"
        tier = "TIER_A_EXECUTED_VERIFIED" if is_verified else "TIER_E_UNKNOWN"
        status = "verified" if is_verified else "unverified_downgraded"
        eid = "ev:reg:" + _hid(tk, entry.get("canonicalAsset"), entry.get("accessionNumber"), status)
        tier_a_rows.append((
            eid, tk, f"ent:issuer:{tk}",
            entry.get("canonicalAsset"), entry.get("canonicalAsset"),
            entry.get("partner"), entry.get("ownershipStatus"),
            entry.get("territory"), None, None,
            entry.get("economicShare") if is_verified else None,
            entry.get("costShare") if is_verified else None,
            tier, status,
            entry.get("sourceUrl"), entry.get("accessionNumber"),
            entry.get("disclosureDate"), "verified_registry",
            str(entry.get("relevantSection") or entry.get("rationale") or "")[:350],
            now_iso,
        ))

    # Step 2: Live SEC EDGAR EX-10 / 8-K discovery across Batch 1 + Batch 2
    print(f"Scanning SEC EDGAR exhibits & Item 1.01 filings across {len(targets)} companies (Batch1={len([t for t in BATCH_1_MAJOR if t in cik_map])}, Batch2={len(batch2)})...")
    discovered_rows: list[tuple] = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {
            ex.submit(extract_company_evidence, tk, cik_map[tk], assets_by_tk.get(tk, []), now_iso): tk
            for tk in targets
        }
        for fut in as_completed(futs):
            discovered_rows.extend(fut.result())

    # Step 3: Insert CT.gov collaborator relationships as Tier D (NEVER verified economic rights!)
    tier_d_rows = []
    for r in tr.execute(
        """SELECT nct, upper(ticker) tk, interventions, sponsor, ownership_audit_json
           FROM trials
           WHERE upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')
             AND ownership_audit_json IS NOT NULL"""
    ):
        aud = json.loads(r["ownership_audit_json"])
        if aud.get("trialRightsTier") == "inferred_sponsor_association" and r["tk"] in targets:
            eid = "ev:ct:" + _hid(r["tk"], r["nct"])
            tier_d_rows.append((
                eid, r["tk"], f"ent:trial:{r['nct']}",
                str(r["interventions"] or "")[:120] or None, None,
                r["sponsor"], "clinical_trial_sponsor_only",
                None, None, None, None, None,
                "TIER_D_INFERRED", "excluded_insufficient_economic_proof",
                f"https://clinicaltrials.gov/study/{r['nct']}", None, None, "CT.gov",
                "Sponsor/intervention association only; NOT proof of 100% economic ownership.",
                now_iso,
            ))

    with pit:
        sql = """INSERT OR REPLACE INTO economic_rights_evidence(
            evidence_id, ticker, entity_id, drug_name, canonical_asset, partner,
            agreement_type, territory, indication, royalty_disclosure,
            economic_share, cost_share, verification_tier, review_status,
            source_url, accession_number, filing_date, form, excerpt, extracted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"""
        pit.executemany(sql, tier_a_rows + discovered_rows + tier_d_rows[:400])

    # Compute all 7 separate ownership coverage metrics
    by_tier = dict(pit.execute("SELECT verification_tier, count(*) FROM economic_rights_evidence GROUP BY 1").fetchall())
    by_status = dict(pit.execute("SELECT review_status, count(*) FROM economic_rights_evidence GROUP BY 1").fetchall())
    distinct_ev_cos = pit.execute("SELECT count(distinct ticker) FROM economic_rights_evidence WHERE verification_tier IN ('TIER_A_EXECUTED_VERIFIED','TIER_B_REGULATORY_FILING','TIER_C_COMPANY_DISCLOSED')").fetchone()[0]
    active_trials = tr.execute("SELECT count(*) FROM trials WHERE upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')").fetchone()[0]
    tier_counts_tr = Counter()
    for (raw,) in tr.execute("SELECT ownership_audit_json FROM trials WHERE upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')"):
        tier_counts_tr[json.loads(raw).get("trialRightsTier") if raw else "missing_audit"] += 1

    pub_cov_companies = pub.execute("SELECT count(*) FROM companies").fetchone()[0]
    mcts = sqlite3.connect(f"file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro", uri=True)
    mcts_completed = mcts.execute("SELECT count(*) FROM company_mcts WHERE scenario='baseline' AND model_status='completed'").fetchone()[0]
    mcts_paused = mcts.execute("SELECT count(*) FROM company_mcts WHERE scenario='baseline' AND model_status='unverified_pipeline_rights'").fetchone()[0]
    verified_with_pct = pit.execute("SELECT count(*) FROM economic_rights_evidence WHERE verification_tier='TIER_A_EXECUTED_VERIFIED' AND economic_share IS NOT NULL").fetchone()[0]
    verified_with_territory = pit.execute("SELECT count(*) FROM economic_rights_evidence WHERE verification_tier='TIER_A_EXECUTED_VERIFIED' AND territory IS NOT NULL AND trim(territory)!=''").fetchone()[0]

    report = {
        "generatedAt": now_iso,
        "companiesScanned": len(targets),
        "batch1Major": [t for t in BATCH_1_MAJOR if t in cik_map],
        "batch2ClinicalCount": len(batch2),
        "evidenceRowsByTier": by_tier,
        "evidenceRowsByReviewStatus": by_status,
        "sevenSeparateCoverageMetrics": {
            "1_company_evidence_coverage": {"num": distinct_ev_cos, "den": pub_cov_companies, "pct": round(100.0 * distinct_ev_cos / pub_cov_companies, 2)},
            "2_active_trial_verified_economic_rights": {"num": tier_counts_tr.get("verified_economic_rights", 0), "den": active_trials, "pct": round(100.0 * tier_counts_tr.get("verified_economic_rights", 0) / max(1, active_trials), 2)},
            "3_verified_asset_association_trials": {"num": tier_counts_tr.get("verified_asset_association", 0), "den": active_trials, "pct": round(100.0 * tier_counts_tr.get("verified_asset_association", 0) / max(1, active_trials), 2)},
            "4_disclosed_agreement_leads_ex10_8k": {"num": by_tier.get("TIER_B_REGULATORY_FILING", 0) + by_tier.get("TIER_C_COMPANY_DISCLOSED", 0), "den": None, "note": "Real SEC EX-10 contracts & 8-K Item 1.01 disclosures pending verbatim term extraction"},
            "5_verified_economic_share_records": {"num": verified_with_pct, "den": None},
            "6_verified_territory_records": {"num": verified_with_territory, "den": None},
            "7_pipeline_mcts_completed_vs_paused": {"completed": mcts_completed, "paused_unverified_rights": mcts_paused, "totalCompanies": pub_cov_companies},
        },
        "integrityNote": "Zero synthetic ownership shares created. EX-10/8-K/CT.gov discoveries remain excluded from default proprietary valuation until verbatim contract terms are verified.",
    }
    out = ROOT / "reports" / "strategic-upgrade-round2" / "OWNERSHIP_COVERAGE.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    pub.close()
    tr.close()
    mcts.close()
    pit.close()
    print(json.dumps(report["evidenceRowsByTier"], indent=2))
    print(json.dumps({"totalEvidence": sum(by_tier.values()), "distinctCosWithSecEvidence": distinct_ev_cos}, indent=2))


if __name__ == "__main__":
    main()

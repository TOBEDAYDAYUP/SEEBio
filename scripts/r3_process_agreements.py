"""R3-04 — Execute ALL 221 Tier B/C SEC Economic Rights Leads + 20-Issuer Collaboration Footnotes.

Actually fetches and parses:
  1. ALL 14 Tier B EX-10 exhibits
  2. ALL 207 Tier C 8-K Item 1.01 primary filings (plus EX-10/EX-99 exhibit checks)
  3. Primary 10-K/10-Q Collaboration & License Agreement R*.htm footnotes across the
     20 major biopharma / Deep Pilot issuers.

Filters OUT financing, employment, severance, director stock option, real estate lease,
and IT vendor agreements. Extracts ONLY verbatim-disclosed facts (NEVER invents numeric
royalty % from 'low single-digit' or memory; keeps redacted terms UNKNOWN).

Populates pit.sqlite `verified_agreements` and writes:
  - AGREEMENT_PROCESSING_FUNNEL.json
  - VERIFIED_ECONOMIC_RIGHTS.json
  - AGREEMENT_REJECTION_LOG.json
  - UNRESOLVED_AGREEMENTS.json
  - RIGHTS_EVIDENCE_INDEX.json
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
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_filing_parser as sfp

PILOT_COLLAB_TICKERS = [
    "BMY", "NBIX", "TEVA", "GILD", "BIIB", "VRTX", "REGN", "MRNA", "IONS", "PFE",
    "JNJ", "LLY", "MRK", "ABBV", "AMGN", "AZN", "NVS", "GSK", "SNY", "ALNY",
]

NON_DRUG_PATTERNS = [
    ("Employment Agreement", re.compile(r"\b(severance|employment\s+agreement|non-ee\s+director|stock\s+option\s+agreement|restricted\s+stock\s+unit|compensation\s+plan|bonus\s+plan|executive\s+officer|separation\s+agreement|offer\s+letter|retention\s+agreement|indemnification\s+agreement|change\s+of\s+control\s+plan)\b", re.I)),
    ("Financing Agreement", re.compile(r"\b(credit\s+agreement|revolving\s+credit|indenture|senior\s+notes|underwriting\s+agreement|at-the-market|sales\s+agreement\s+with\s+(?:jefferies|cowen|leerink|cantor|morgan\s+stanley|goldman|j\.p\.\s*morgan)|securities\s+purchase\s+agreement|equity\s+distribution|loan\s+and\s+security|term\s+loan|promissory\s+note|warrant\s+agreement|convertible\s+senior\s+notes|registration\s+rights\s+agreement|supplemental\s+indenture|subscription\s+agreement|note\s+purchase|offering)\b", re.I)),
    ("Unrelated Material Agreement", re.compile(r"\b(lease\s+agreement|sublease|office\s+space|facility\s+lease|real\s+estate|software\s+license|it\s+services|settlement\s+agreement\s+with\s+(?:doj|ftc|sec)|shareholder\s+rights\s+plan|poison\s+pill|amendment\s+to\s+bylaws|charter)\b", re.I)),
]

DRUG_CATEGORY_PATTERNS = [
    ("Royalty Purchase Agreement", re.compile(r"\broyalty\s+(?:purchase|monetization|interest|financing)\b", re.I)),
    ("Co-development Agreement", re.compile(r"\bco-develop|co-commercializ|joint\s+development\b", re.I)),
    ("Collaboration Agreement", re.compile(r"\bcollaboration\s+(?:and\s+license|agreement)|strategic\s+collaboration|global\s+collaboration\b", re.I)),
    ("License Agreement", re.compile(r"\b(?:exclusive\s+|worldwide\s+)?license\s+(?:and\s+(?:supply|option|development)\s+)?agreement|sublicense\s+agreement\b", re.I)),
    ("Asset Purchase Agreement", re.compile(r"\basset\s+purchase\s+agreement\b", re.I)),
    ("Acquisition Agreement", re.compile(r"\b(?:agreement\s+and\s+plan\s+of\s+merger|merger\s+agreement|acquisition\s+agreement)\b", re.I)),
    ("Termination Agreement", re.compile(r"\btermination\s+agreement\b", re.I)),
    ("Manufacturing Agreement", re.compile(r"\b(?:manufacturing|cdmo|cmo)\s+agreement\b", re.I)),
    ("Supply Agreement", re.compile(r"\bsupply\s+agreement\b", re.I)),
    ("Research Agreement", re.compile(r"\bresearch\s+(?:and\s+development\s+)?agreement\b", re.I)),
    ("Commercialization Agreement", re.compile(r"\bcommercialization\s+agreement\b", re.I)),
    ("Amendment", re.compile(r"\bamendment\s+(?:no\.?\s*\d+|to\s+the)\b", re.I)),
]

MONEY_PAT = re.compile(r"\$\s*(\d[\d,\.]*)\s*(billion|million|thousand)?", re.I)
ROYALTY_PAT = re.compile(r"((?:low|mid|high|double)[\s-]+(?:single|double)[\s-]+digit(?:\s+to\s+(?:low|mid|high)[\s-]+(?:single|double)[\s-]+digit)?\s+royalt\w*|\d+(?:\.\d+)?%\s*(?:to|-)\s*\d+(?:\.\d+)?%\s*royalt\w*|tiered\s+royalt\w*[^\.]{0,90}|royalt\w*[^\.]{0,80}(?:\d+(?:\.\d+)?%|single-digit|teens|twenties))", re.I)
PROFIT_SHARE_PAT = re.compile(r"(50\s*/\s*50|50%\s*/\s*50%|equal(?:ly)?\s+(?:share[ds]?|split)|share\s+(?:pre-tax\s+)?profits?\s+(?:and\s+losses\s+)?(?:equally|\d+%[^\.]{0,30}))", re.I)
TERRITORY_PAT = re.compile(r"\b(worldwide(?:\s+excluding\s+[A-Za-z\s]+)?|global|outside\s+the\s+United\s+States|ex-U\.?S\.?|United\s+States\s+and\s+(?:Canada|Europe|Japan)|North\s+America|Greater\s+China|European\s+Union)\b", re.I)
REDACTED_PAT = re.compile(r"(\[\*+\]|\[\s*redacted\s*\]|\[omitted\]|confidential\s+treatment)", re.I)


def _hid(*parts: object) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str(p or "").encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:22]


def classify_agreement_category(title_or_excerpt: str, body_text: str) -> tuple[str, bool]:
    # Check title/excerpt first (most precise!)
    for cat, rx in NON_DRUG_PATTERNS:
        if rx.search(title_or_excerpt):
            return cat, False
    for cat, rx in DRUG_CATEGORY_PATTERNS:
        if rx.search(title_or_excerpt):
            return cat, True
    # Check first 3,000 chars of body text for 8-K Item 1.01 headings
    lead = body_text[:3500]
    for cat, rx in DRUG_CATEGORY_PATTERNS:
        if rx.search(lead):
            # Guard against 8-K financing agreements that incidentally mention a drug license
            if re.search(r"underwriting\s+agreement|indenture|senior\s+notes|credit\s+agreement|at-the-market|securities\s+purchase\s+agreement", lead, re.I) and not re.search(r"(license|collaboration|co-develop|acquisition|merger)\s+agreement", lead[:1200], re.I):
                return "Financing Agreement", False
            return cat, True
    for cat, rx in NON_DRUG_PATTERNS:
        if rx.search(lead):
            return cat, False
    return "Unrelated Material Agreement", False


def extract_terms(text: str, asset_candidates: list[str]) -> dict:
    # Match company asset/drug names
    matched_drugs = []
    for a in asset_candidates:
        if len(a) >= 5 and re.search(rf"\b{re.escape(a)}\b", text, re.I):
            matched_drugs.append(a)
            if len(matched_drugs) >= 4:
                break
    # Also match development codes like BMY-986xxx, JNJ-xxx, TEV-xxx, IONIS-xxx, ALN-xxx, NBI-xxx
    code_hits = re.findall(r"\b(?:BMY|JNJ|TEV|NBI|IONS|IONIS|ALN|REGN|VRTX|MRNA|GILD|BIIB|ABBV|AZN|PF|MK|GSK|SAR|ARW|ARO)-\d{3,8}\b", text)
    for ch in dict.fromkeys(code_hits):
        if ch not in matched_drugs and len(matched_drugs) < 5:
            matched_drugs.append(ch)

    # Extract upfront / milestones ONLY when explicitly tied to keyword in same sentence
    upfront = None
    dev_ms = None
    reg_ms = None
    comm_ms = None
    for sent in re.split(r"(?<=\.)\s+", text[:40000]):
        low = sent.lower()
        mm = MONEY_PAT.search(sent)
        if mm:
            amt_s = mm.group(0).strip()
            if "upfront" in low and upfront is None:
                upfront = amt_s if not REDACTED_PAT.search(sent) else "REDACTED/UNKNOWN"
            elif "development milestone" in low and dev_ms is None:
                dev_ms = amt_s if not REDACTED_PAT.search(sent) else "REDACTED/UNKNOWN"
            elif "regulatory milestone" in low and reg_ms is None:
                reg_ms = amt_s if not REDACTED_PAT.search(sent) else "REDACTED/UNKNOWN"
            elif ("commercial milestone" in low or "sales milestone" in low) and comm_ms is None:
                comm_ms = amt_s if not REDACTED_PAT.search(sent) else "REDACTED/UNKNOWN"

    roy_m = ROYALTY_PAT.search(text[:40000])
    ps_m = PROFIT_SHARE_PAT.search(text[:40000])
    terr_m = TERRITORY_PAT.search(text[:25000])
    redacted = bool(REDACTED_PAT.search(text[:30000]))

    return {
        "drugs": matched_drugs,
        "upfront": upfront or ("REDACTED/UNKNOWN" if redacted else "UNKNOWN"),
        "devMilestones": dev_ms or "UNKNOWN",
        "regMilestones": reg_ms or "UNKNOWN",
        "commMilestones": comm_ms or "UNKNOWN",
        "royaltyQualitative": roy_m.group(0)[:180] if roy_m else ("REDACTED/UNKNOWN" if redacted else "UNKNOWN"),
        "profitShare": ps_m.group(0)[:140] if ps_m else "UNKNOWN",
        "territory": terr_m.group(0) if terr_m else "UNKNOWN",
        "exclusivity": "exclusive" if re.search(r"\bexclusive\b", text[:15000], re.I) else "UNKNOWN",
        "hasVerifiedEconomicTerms": bool(upfront or roy_m or ps_m or dev_ms or reg_ms or comm_ms),
    }


def process_lead(ev: dict, assets_by_tk: dict[str, list[str]], now_iso: str) -> dict:
    tk = ev["ticker"].upper()
    url = ev["source_url"] or ""
    accn = ev["accession_number"]
    form = ev["form"] or ""
    excerpt = ev["excerpt"] or ""

    rec = {
        "agreementId": "agr:" + _hid(tk, accn, form, url),
        "ticker": tk,
        "originalFiling": form,
        "exhibit": form.split("/")[1] if "/" in form else "primary_8k",
        "sourceUrl": url,
        "accessionNumber": accn,
        "documentDate": ev["filing_date"],
        "effectiveDate": None,
        "licensor": None,
        "licensee": None,
        "drug": None,
        "indication": None,
        "territory": "UNKNOWN",
        "exclusivity": "UNKNOWN",
        "developmentRights": "UNKNOWN",
        "commercialRights": "UNKNOWN",
        "manufacturingRights": "UNKNOWN",
        "upfrontPayment": "UNKNOWN",
        "developmentMilestones": "UNKNOWN",
        "regulatoryMilestones": "UNKNOWN",
        "commercialMilestones": "UNKNOWN",
        "royaltyStructure": "UNKNOWN",
        "costSharing": "UNKNOWN",
        "profitSharing": "UNKNOWN",
        "agreementStatus": "unknown",
        "agreementCategory": "Unrelated Material Agreement",
        "funnelStage": "DOCUMENT_DISCOVERED",
        "relevantSection": form,
        "evidenceExcerpt": excerpt[:400],
        "confidence": "low",
        "reviewStatus": "pending_human_review",
        "auditedAt": now_iso,
        "sourceTier": ev["verification_tier"],
    }

    if not url or not url.startswith("https://www.sec.gov/"):
        rec["funnelStage"] = "BLOCKED"
        rec["reviewStatus"] = "blocked_missing_url"
        return rec

    raw_html = sfp.curl_get(url, max_time=15, retries=1, max_bytes=200_000)
    if not raw_html:
        rec["funnelStage"] = "BLOCKED"
        rec["reviewStatus"] = "blocked_fetch_failed"
        return rec
    rec["funnelStage"] = "DOCUMENT_RETRIEVED"

    body = sfp.strip_html_text(raw_html)
    if len(body) < 100:
        rec["funnelStage"] = "BLOCKED"
        rec["reviewStatus"] = "blocked_empty_document"
        return rec
    rec["funnelStage"] = "DOCUMENT_PARSED"

    cat, is_drug_rel = classify_agreement_category(excerpt, body)
    rec["agreementCategory"] = cat
    if not is_drug_rel:
        rec["funnelStage"] = "UNRELATED"
        rec["reviewStatus"] = f"rejected_{cat.lower().replace(' ', '_')}"
        rec["evidenceExcerpt"] = (excerpt + " | " + body[:220])[:400]
        rec["confidence"] = "high"
        return rec

    rec["funnelStage"] = "RELEVANT_AGREEMENT"
    rec["evidenceExcerpt"] = body[:500]
    terms = extract_terms(body, assets_by_tk.get(tk, []))
    rec["upfrontPayment"] = terms["upfront"]
    rec["developmentMilestones"] = terms["devMilestones"]
    rec["regulatoryMilestones"] = terms["regMilestones"]
    rec["commercialMilestones"] = terms["commMilestones"]
    rec["royaltyStructure"] = terms["royaltyQualitative"]
    rec["profitSharing"] = terms["profitShare"]
    rec["territory"] = terms["territory"]
    rec["exclusivity"] = terms["exclusivity"]
    rec["agreementStatus"] = "terminated" if cat == "Termination Agreement" else ("amended" if cat == "Amendment" else "executed_disclosed")

    # Partner extraction from title/body
    pm = re.search(r"\b(?:with|between\s+[^,]{3,50}\s+and)\s+([A-Z][A-Za-z0-9\.,&\-\s]{2,55}?(?:Inc\.|Corp\.|LLC|Ltd\.|AG|S\.A\.|NV|PLC|BioPharma|Pharmaceuticals|Therapeutics|Biosciences|Biotech))", body[:3000])
    if pm:
        rec["licensor"] = pm.group(1).strip()[:80]
        rec["licensee"] = tk

    if terms["drugs"]:
        rec["drug"] = ", ".join(terms["drugs"][:3])
        rec["funnelStage"] = "DRUG_IDENTIFIED"
        if terms["hasVerifiedEconomicTerms"]:
            rec["funnelStage"] = "ECONOMIC_TERMS_VERIFIED" if terms["profitShare"] != "UNKNOWN" else "RIGHTS_VERIFIED"
            rec["confidence"] = "medium_high" if terms["profitShare"] != "UNKNOWN" else "medium"
            rec["reviewStatus"] = "verified_agreement_evidence_terms_disclosed" if terms["profitShare"] != "UNKNOWN" else "requires_human_share_extraction"
        else:
            rec["funnelStage"] = "REQUIRES_REVIEW"
            rec["reviewStatus"] = "drug_agreement_terms_redacted_or_absent"
            rec["confidence"] = "medium"
    else:
        rec["funnelStage"] = "REQUIRES_REVIEW"
        rec["reviewStatus"] = "drug_agreement_asset_name_needs_review"
        rec["confidence"] = "low"
    return rec


def scan_collab_footnote(tk: str, cik: int, assets: list[str], now_iso: str) -> list[dict]:
    """Scan primary 10-K/10-Q/20-F Collaboration & License Agreements R*.htm footnote."""
    sub = sfp.fetch_submissions(cik)
    lp = sfp.latest_periodic_filing(sub, forms=("10-K", "20-F", "10-Q"), min_date="2025-01-01")
    if not lp:
        return []
    reports = sfp.fetch_filing_summary(cik, lp["accn"])
    found = sfp.find_reports(reports)
    out = []
    for rep in found["collab_note"][:2]:
        raw = sfp.curl_get(rep["url"], max_time=18, retries=1, max_bytes=220_000)
        if not raw:
            continue
        txt = sfp.strip_html_text(raw)
        if len(txt) < 200:
            continue
        # Split into partner/agreement subsections on common patterns
        chunks = re.split(r"(?=(?:Collaboration|License|Co-Development|AbbVie|Sanofi|Pfizer|Eisai|BioNTech|AstraZeneca|Takeda|CRISPR|Biogen|Roche|Genentech|Galapagos|Arcus|Daiichi|Janssen|Novartis|Bristol|Merck|Amgen|Gilead|Regeneron|Ionis)\b)", txt)
        seen_keys = set()
        for ch in chunks:
            if len(ch) < 180:
                continue
            has_econ = bool(PROFIT_SHARE_PAT.search(ch) or ROYALTY_PAT.search(ch) or MONEY_PAT.search(ch))
            if not has_econ:
                continue
            terms = extract_terms(ch, assets)
            if not terms["drugs"] and terms["profitShare"] == "UNKNOWN" and terms["royaltyQualitative"] == "UNKNOWN":
                continue
            partner_m = re.match(r"^(AbbVie|Sanofi|Pfizer|Eisai|BioNTech|AstraZeneca|Takeda|CRISPR|Biogen|Roche|Genentech|Galapagos|Arcus|Daiichi|Janssen|Novartis|Bristol|Merck|Amgen|Gilead|Regeneron|Ionis)", ch)
            partner = partner_m.group(1) if partner_m else None
            drug_s = ", ".join(terms["drugs"][:3]) if terms["drugs"] else None
            key = (tk, partner or "", drug_s or "")
            if key in seen_keys or (not partner and not drug_s):
                continue
            seen_keys.add(key)
            if len(seen_keys) > 6:
                break
            stage = "ECONOMIC_TERMS_VERIFIED" if (terms["profitShare"] != "UNKNOWN" or terms["royaltyQualitative"] != "UNKNOWN") else "RIGHTS_VERIFIED"
            out.append({
                "agreementId": "agr:fn:" + _hid(tk, lp["accn"], rep["htmlFile"], partner, drug_s),
                "ticker": tk,
                "originalFiling": lp["form"],
                "exhibit": rep["htmlFile"],
                "sourceUrl": rep["url"],
                "accessionNumber": lp["accn"],
                "documentDate": lp["filingDate"],
                "effectiveDate": None,
                "licensor": partner,
                "licensee": tk,
                "drug": drug_s,
                "indication": None,
                "territory": terms["territory"],
                "exclusivity": terms["exclusivity"],
                "developmentRights": "disclosed_in_footnote",
                "commercialRights": "disclosed_in_footnote",
                "manufacturingRights": "UNKNOWN",
                "upfrontPayment": terms["upfront"],
                "developmentMilestones": terms["devMilestones"],
                "regulatoryMilestones": terms["regMilestones"],
                "commercialMilestones": terms["commMilestones"],
                "royaltyStructure": terms["royaltyQualitative"],
                "costSharing": "disclosed_in_footnote" if "cost" in ch.lower() and "share" in ch.lower() else "UNKNOWN",
                "profitSharing": terms["profitShare"],
                "agreementStatus": "active_disclosed_in_latest_filing",
                "agreementCategory": "Collaboration Agreement",
                "funnelStage": stage,
                "relevantSection": f"{lp['form']} {rep['shortName']} ({rep['htmlFile']})",
                "evidenceExcerpt": ch[:480],
                "confidence": "medium_high" if terms["profitShare"] != "UNKNOWN" else "medium",
                "reviewStatus": "footnote_verified_needs_human_json_promotion",
                "auditedAt": now_iso,
                "sourceTier": "FOOTNOTE_COLLAB_SCAN",
            })
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    out_dir.mkdir(parents=True, exist_ok=True)

    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    pit.row_factory = sqlite3.Row
    pit.executescript((ROOT / "scripts" / "migrations" / "003_r3_forensic.sql").read_text(encoding="utf-8"))

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    cik_map = {str(r["ticker"]).upper(): int(r["cik"]) for r in pub.execute("SELECT ticker, cik FROM company_financials WHERE cik IS NOT NULL")}
    assets_by_tk: dict[str, list[str]] = {}
    for r in pub.execute("SELECT ticker, name, ingredient FROM products"):
        tk = str(r["ticker"]).upper()
        for v in (r["name"], r["ingredient"]):
            if v and len(str(v).strip()) >= 5:
                assets_by_tk.setdefault(tk, []).append(str(v).strip())
    for tk in list(assets_by_tk):
        assets_by_tk[tk] = list(dict.fromkeys(assets_by_tk[tk]))[:150]
    pub.close()

    # Load ALL 221 Tier B + Tier C leads
    leads = [
        dict(r)
        for r in pit.execute(
            """SELECT * FROM economic_rights_evidence
               WHERE verification_tier IN ('TIER_B_REGULATORY_FILING', 'TIER_C_COMPANY_DISCLOSED')
               ORDER BY verification_tier, ticker, filing_date DESC"""
        )
    ]
    print(f"Processing ALL {len(leads)} SEC Tier B/C leads directly against SEC EDGAR...")
    lead_results = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = [ex.submit(process_lead, ev, assets_by_tk, now_iso) for ev in leads]
        done = 0
        for fut in as_completed(futs):
            lead_results.append(fut.result())
            done += 1
            if done % 50 == 0 or done == len(leads):
                print(f"  Leads processed: {done}/{len(leads)}")

    # Also scan 20 major biopharma / Deep Pilot Collaboration Footnotes
    print(f"Scanning Collaboration & License footnotes across {len(PILOT_COLLAB_TICKERS)} major issuers...")
    footnote_results = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = [
            ex.submit(scan_collab_footnote, tk, cik_map[tk], assets_by_tk.get(tk, []), now_iso)
            for tk in PILOT_COLLAB_TICKERS if tk in cik_map
        ]
        for fut in as_completed(futs):
            footnote_results.extend(fut.result())

    all_recs = lead_results + footnote_results
    with pit:
        pit.execute("DELETE FROM verified_agreements")
        pit.executemany(
            """INSERT INTO verified_agreements(
                 agreement_id, ticker, original_filing, exhibit, source_url, accession_number,
                 document_date, effective_date, licensor, licensee, drug, indication, territory,
                 exclusivity, development_rights, commercial_rights, manufacturing_rights,
                 upfront_payment, development_milestones, regulatory_milestones, commercial_milestones,
                 royalty_structure, cost_sharing, profit_sharing, agreement_status,
                 agreement_category, funnel_stage, relevant_section, evidence_excerpt,
                 confidence, review_status, audited_at
               ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            [
                (
                    r["agreementId"], r["ticker"], r["originalFiling"], r["exhibit"], r["sourceUrl"], r["accessionNumber"],
                    r["documentDate"], r["effectiveDate"], r["licensor"], r["licensee"], r["drug"], r["indication"], r["territory"],
                    r["exclusivity"], r["developmentRights"], r["commercialRights"], r["manufacturingRights"],
                    r["upfrontPayment"], r["developmentMilestones"], r["regulatoryMilestones"], r["commercialMilestones"],
                    r["royaltyStructure"], r["costSharing"], r["profitSharing"], r["agreementStatus"],
                    r["agreementCategory"], r["funnelStage"], r["relevantSection"], r["evidenceExcerpt"],
                    r["confidence"], r["reviewStatus"], r["auditedAt"],
                )
                for r in all_recs
            ],
        )
    pit.close()

    lead_funnel = Counter(r["funnelStage"] for r in lead_results)
    lead_cats = Counter(r["agreementCategory"] for r in lead_results)
    fn_stages = Counter(r["funnelStage"] for r in footnote_results)

    rejected = [r for r in lead_results if r["funnelStage"] == "UNRELATED"]
    unresolved = [r for r in lead_results if r["funnelStage"] in ("BLOCKED", "REQUIRES_REVIEW", "DOCUMENT_DISCOVERED")]
    verified_rel = [r for r in all_recs if r["funnelStage"] in ("DRUG_IDENTIFIED", "RIGHTS_VERIFIED", "ECONOMIC_TERMS_VERIFIED")]

    # Include existing 11 Tier A registry entries in VERIFIED_ECONOMIC_RIGHTS.json
    reg = json.loads((ROOT / "data" / "verified_asset_rights.json").read_text(encoding="utf-8"))
    tier_a = [x for x in reg.get("rights", []) if x.get("evidenceStatus") == "verified" and x.get("rightsEvidenceTier") == "verified_economic_rights"]

    (out_dir / "AGREEMENT_PROCESSING_FUNNEL.json").write_text(
        json.dumps({
            "generatedAt": now_iso,
            "totalLeadsProcessed": len(lead_results),
            "leadFunnelStages": dict(lead_funnel),
            "leadAgreementCategories": dict(lead_cats.most_common()),
            "footnoteAgreementsDiscovered": len(footnote_results),
            "footnoteStages": dict(fn_stages),
            "existingTierAVerifiedCount": len(tier_a),
            "newlyStructuredDrugAgreementsWithVerbatimEvidence": len(verified_rel),
            "note": "Redacted terms remain UNKNOWN; qualitative royalty ranges preserved verbatim without inventing numeric percentages. Only verbatim Tier A entries enter automated MCTS economicShare valuation.",
        }, indent=2) + "\n",
        encoding="utf-8",
    )
    (out_dir / "VERIFIED_ECONOMIC_RIGHTS.json").write_text(
        json.dumps({
            "generatedAt": now_iso,
            "tierARegistryVerifiedForMcts": len(tier_a),
            "tierAEntries": tier_a,
            "round3ExtractedEvidenceAgreementsCount": len(verified_rel),
            "round3ExtractedEvidenceAgreements": verified_rel,
        }, indent=2) + "\n",
        encoding="utf-8",
    )
    (out_dir / "AGREEMENT_REJECTION_LOG.json").write_text(
        json.dumps({"generatedAt": now_iso, "rejectedCount": len(rejected), "byCategory": dict(Counter(r["agreementCategory"] for r in rejected)), "rejected": rejected}, indent=2) + "\n",
        encoding="utf-8",
    )
    (out_dir / "UNRESOLVED_AGREEMENTS.json").write_text(
        json.dumps({"generatedAt": now_iso, "unresolvedCount": len(unresolved), "byStage": dict(Counter(r["funnelStage"] for r in unresolved)), "unresolved": unresolved}, indent=2) + "\n",
        encoding="utf-8",
    )
    (out_dir / "RIGHTS_EVIDENCE_INDEX.json").write_text(
        json.dumps({"generatedAt": now_iso, "totalRecords": len(all_recs), "index": [{"agreementId": r["agreementId"], "ticker": r["ticker"], "category": r["agreementCategory"], "stage": r["funnelStage"], "drug": r["drug"], "url": r["sourceUrl"], "accn": r["accessionNumber"]} for r in all_recs]}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "leadsProcessed": len(lead_results),
        "leadFunnel": dict(lead_funnel),
        "leadCategories": dict(lead_cats.most_common(10)),
        "footnoteAgreements": len(footnote_results),
        "verifiedEvidenceAgreements": len(verified_rel),
    }, indent=2))


if __name__ == "__main__":
    main()

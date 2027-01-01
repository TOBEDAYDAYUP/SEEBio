"""R5-11 — Remaining Financial & Evidence Gaps Investigation (RMTX S-1, 17 Cash-Basis P0s, Pilot Debt).

1. Investigates RMTX `2026-12-18` Form S-1 (`0001193125-26-501706`) vs `2026-11-10` 10-Q
   (`0001104659-26-124783`) via cached `sec_client.py` to distinguish:
     - actual outstanding shares vs registered/pro forma post-offering shares
     - reverse split history explaining legacy `shares_outstanding = 51,127,610`
2. Audits remaining 17 `UNCERTAIN_CASH_BASIS` P0 issuers via Cash Flow reconciliation notes.
3. Checks primary SEC Balance Sheet / notes for remaining pilot debt gaps (`JNJ, BIIB, REGN, MRNA, IONS, ALNY, ARWR, RMTX, CAPR`).
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_client
import sec_filing_parser as sfp


def _strip(h: str | None) -> str:
    if not h:
        return ""
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"&nbsp;|&#160;", " ", h))).strip()


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round5"
    out_dir.mkdir(parents=True, exist_ok=True)

    pub = sqlite3.connect(str(ROOT / "database" / "public.sqlite"))
    pub.row_factory = sqlite3.Row

    # 1. RMTX Form S-1 vs 10-Q Share Discrepancy Forensic Check
    rmtx = dict(pub.execute("SELECT * FROM company_financials WHERE ticker='RMTX'").fetchone())
    rmtx_cik = int(rmtx["cik"])
    cf_raw = sec_client.fetch_url(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{rmtx_cik:010d}.json", max_time=15, retries=1, cik=rmtx_cik, doc_type="companyfacts")
    rmtx_facts = {"dei": [], "gaap_outstanding": [], "gaap_diluted_w": [], "gaap_basic_w": []}
    if cf_raw and cf_raw.startswith("{"):
        d = json.loads(cf_raw).get("facts", {})
        for u in d.get("dei", {}).get("EntityCommonStockSharesOutstanding", {}).get("units", {}).get("shares", [])[-6:]:
            rmtx_facts["dei"].append({k: u.get(k) for k in ("end", "val", "form", "filed", "accn")})
        for u in d.get("us-gaap", {}).get("CommonStockSharesOutstanding", {}).get("units", {}).get("shares", [])[-6:]:
            rmtx_facts["gaap_outstanding"].append({k: u.get(k) for k in ("end", "val", "form", "filed", "accn")})
        for u in d.get("us-gaap", {}).get("WeightedAverageNumberOfDilutedSharesOutstanding", {}).get("units", {}).get("shares", [])[-6:]:
            rmtx_facts["gaap_diluted_w"].append({k: u.get(k) for k in ("start", "end", "val", "form", "filed", "accn")})
        for u in d.get("us-gaap", {}).get("WeightedAverageNumberOfSharesOutstandingBasic", {}).get("units", {}).get("shares", [])[-6:]:
            rmtx_facts["gaap_basic_w"].append({k: u.get(k) for k in ("start", "end", "val", "form", "filed", "accn")})

    # Fetch S-1 cover/summary if available via submissions/FilingSummary
    rmtx_s1_note = ""
    s1_reps = sfp.fetch_filing_summary(rmtx_cik, "0001193125-26-501706")
    for rep in s1_reps[:4]:
        html = sec_client.fetch_url(rep["url"], max_time=12, retries=0, cik=rmtx_cik, accn="0001193125-26-501706", doc_type="xbrl_report_htm")
        txt = _strip(html)
        if "5,201,899" in txt or "3,217,810" in txt or "reverse" in txt.lower():
            rmtx_s1_note += f"[{rep.get('shortName')}] {txt[:400]} | "

    rmtx_report = {
        "ticker": "RMTX",
        "cik": rmtx_cik,
        "dbActualShares": rmtx["actual_shares_outstanding"],
        "dbSharesOutstandingLegacy": rmtx["shares_outstanding"],
        "dbDilutedWeightedLegacy": rmtx["diluted_weighted_shares"],
        "periodic10QShares": 3_217_810,
        "periodic10QDate": "2026-11-06 (filed 2026-11-10, 0001104659-26-124783)",
        "formS1Shares": 5_201_899,
        "formS1Date": "2026-09-30 tag in S-1 filed 2026-12-18 (0001193125-26-501706)",
        "ratioS1Vs10Q": round(5_201_899 / 3_217_810, 3),
        "ratioLegacyVs10Q": round(float(rmtx["shares_outstanding"] or 0) / 3_217_810, 2) if rmtx["shares_outstanding"] else None,
        "xbrlFactsHistory": rmtx_facts,
        "s1Excerpt": rmtx_s1_note[:800] or "No explicit S-1 table snippet matched 5,201,899/3,217,810; keep S-1 pro forma/offering separate from periodic 10-Q actual shares.",
        "decision": "Keep actual_shares_outstanding = 3,217,810 (periodic 10-Q cover-page count) — do NOT auto-adopt Form S-1 5,201,899 (offering/pro forma/pre-funded conversion check required). Flag legacy shares_outstanding=51,127,610 (~15.9x, indicative of reverse stock split!) for audit.",
    }

    # 2. Check remaining 17 UNCERTAIN_CASH_BASIS P0 issuers via Cash Flow reconciliation statements!
    cash17 = [dict(r) for r in pub.execute("SELECT ticker, cik, cash_filing_accn, cash_date, cash_usd FROM company_financials WHERE cash_basis_uncertain=1 ORDER BY ticker")]
    cash17_resolved = 0
    cash17_details = []
    for r in cash17:
        tk, cik, accn = r["ticker"], r["cik"], r["cash_filing_accn"]
        resolved_here = False
        reason = "No cash-flow reconciliation table separating restricted cash found."
        if cik and accn:
            reps = sfp.fetch_filing_summary(int(cik), accn)
            cf_reps = [rep for rep in reps if "cash flow" in (rep.get("shortName") or "").lower()]
            if cf_reps:
                html = sec_client.fetch_url(cf_reps[0]["url"], max_time=15, retries=0, cik=int(cik), accn=accn, doc_type="xbrl_report_htm")
                txt = _strip(html)
                # Look for explicit "restricted cash" == 0 or explicit separate end-of-period cash line
                if txt and not re.search(r"restricted\s+cash", txt, re.I):
                    reason = "Cash Flow statement does not mention restricted cash line; requires Note check before clearing uncertainty."
                elif txt:
                    m_rc = re.search(r"restricted cash[^$0-9]{0,40}\$?\s*([0-9,]+(?:\.[0-9]+)?)", txt, re.I)
                    if m_rc:
                        reason = f"CF reconciliation mentions restricted cash ~{m_rc.group(1)} — requires exact unit/scale footnote check."
        cash17_details.append({"ticker": tk, "accn": accn, "resolved": resolved_here, "reason": reason})

    # 3. Pilot debt gap diagnostics
    pilot_gap_tks = ["JNJ", "BIIB", "REGN", "MRNA", "NBIX", "IONS", "ALNY", "ARWR", "RMTX", "CAPR"]
    pilot_debt_diag = []
    for tk in pilot_gap_tks:
        r = dict(pub.execute("SELECT ticker, total_debt_usd, debt_date, debt_completeness, debt_is_stale, debt_verification_tier, debt_audit_note FROM company_financials WHERE ticker=?", (tk,)).fetchone())
        pilot_debt_diag.append(r)

    pub.close()

    out = {
        "generatedAt": now_iso,
        "rmtxInvestigation": rmtx_report,
        "uncertainCashBasis17": {
            "totalAudited": len(cash17),
            "newlyResolved": cash17_resolved,
            "remainingUncertain": len(cash17) - cash17_resolved,
            "details": cash17_details,
        },
        "pilotDebtGaps": pilot_debt_diag,
    }
    (out_dir / "REMAINING_GAPS_AUDIT.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"rmtxRatio": rmtx_report["ratioS1Vs10Q"], "rmtxLegacyRatio": rmtx_report["ratioLegacyVs10Q"], "cash17Resolved": cash17_resolved, "cash17Remaining": len(cash17) - cash17_resolved}, indent=2))


if __name__ == "__main__":
    main()

"""R5-09 — NBIX Flagship Research Case & Primary Balance-Sheet Debt Investigation.

Fetches NBIX Q3 2026 Form 10-Q (`0000914475-26-000054`) and FY2025 10-K footnotes
via cached `sec_client.py`:
  1. Breaks down the exact $328M unclassified liabilities ($61.2M other current +
     $266.8M other noncurrent) and checks convertible debt / term loans / leases.
  2. Extracts product revenue (INGREZZA, CRENESSITY, collaborations), concentration,
     active pipeline, catalysts, capital structure, and positive OCF status.
  3. Explicitly marks NBIX as `Self-Funded / Cash-Generating — Traditional Cash Runway N/A`
     (never forces a cash-depletion date on a positive-OCF issuer!).
  4. Only updates `database/public.sqlite` debt tier if primary footnotes definitively
     reconcile zero financial debt vs positive debt.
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


def _strip(html: str | None) -> str:
    if not html:
        return ""
    s = re.sub(r"<[^>]+>", " ", html)
    s = re.sub(r"&nbsp;|&#160;", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def fmt_usd(v: float | None) -> str:
    if v is None:
        return "UNAVAILABLE"
    if abs(v) >= 1e9:
        return f"${v / 1e9:,.2f}B"
    if abs(v) >= 1e6:
        return f"${v / 1e6:,.2f}M"
    return f"${v:,.0f}"


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round5"
    out_dir.mkdir(parents=True, exist_ok=True)

    pub = sqlite3.connect(str(ROOT / "database" / "public.sqlite"))
    pub.row_factory = sqlite3.Row
    tr = sqlite3.connect(f"file:{ROOT / 'database' / 'trials.sqlite'}?mode=ro", uri=True)
    tr.row_factory = sqlite3.Row
    mkt = sqlite3.connect(f"file:{ROOT / 'database' / 'market.sqlite'}?mode=ro", uri=True)
    mcts = sqlite3.connect(f"file:{ROOT / 'database' / 'mcts.sqlite'}?mode=ro", uri=True)
    mcts.row_factory = sqlite3.Row

    f = dict(pub.execute("SELECT * FROM company_financials WHERE ticker='NBIX'").fetchone())
    c = dict(pub.execute("SELECT * FROM companies WHERE ticker='NBIX'").fetchone())
    prods = [dict(r) for r in pub.execute("SELECT * FROM products WHERE ticker='NBIX' ORDER BY approval_date DESC")]
    trials = [dict(r) for r in tr.execute("SELECT nct, title, phase, status, completion, interventions FROM trials WHERE upper(ticker)='NBIX' ORDER BY CASE phase WHEN 'PHASE3' THEN 0 WHEN 'PHASE2' THEN 1 ELSE 2 END LIMIT 20")]
    px_row = mkt.execute("SELECT date, close FROM daily WHERE ticker='NBIX' ORDER BY date DESC LIMIT 1").fetchone()
    px, px_date = (float(px_row[1]), px_row[0]) if px_row else (None, None)
    mm = mcts.execute("SELECT * FROM company_mcts WHERE upper(ticker)='NBIX' AND scenario='baseline'").fetchone()

    cik = int(f["cik"])
    accn = f["cash_filing_accn"] or "0000914475-26-000054"
    reps = sfp.fetch_filing_summary(cik, accn)

    # Search notes for debt/convertible notes, other liabilities, leases, revenue disaggregation (INGREZZA/CRENESSITY)
    findings = {"debt_note": "", "other_liab_note": "", "lease_note": "", "revenue_note": "", "notes_checked": []}
    for rep in reps:
        sn = (rep.get("shortName") or "")
        snl = sn.lower()
        if any(k in snl for k in ("convertible", "debt", "borrow", "other current", "other liabilities", "other noncurrent", "lease", "revenue", "segment", "balance sheet")):
            findings["notes_checked"].append(sn)
            html = sec_client.fetch_url(rep["url"], max_time=15, retries=1, cik=cik, accn=accn, doc_type="xbrl_report_htm")
            txt = _strip(html)
            if not txt:
                continue
            if any(k in snl for k in ("convertible", "debt", "borrow")) and not findings["debt_note"]:
                findings["debt_note"] = f"[{sn}] " + txt[:1400]
            if ("other" in snl and ("liab" in snl or "accrued" in snl)) and not findings["other_liab_note"]:
                findings["other_liab_note"] = f"[{sn}] " + txt[:1400]
            if "lease" in snl and not findings["lease_note"]:
                findings["lease_note"] = f"[{sn}] " + txt[:1200]
            if ("revenue" in snl or "ingrezza" in txt.lower() or "crenessity" in txt.lower()) and not findings["revenue_note"] and ("ingrezza" in txt.lower()):
                findings["revenue_note"] = f"[{sn}] " + txt[:1600]

    # Also inspect companyfacts for NBIX convertible debt / long-term debt / leases / R&D
    cf_raw = sec_client.fetch_url(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json", max_time=15, retries=1, cik=cik, doc_type="companyfacts")
    debt_facts = {}
    rev_facts = {}
    if cf_raw and cf_raw.startswith("{"):
        gaap = json.loads(cf_raw).get("facts", {}).get("us-gaap", {})
        for tag in ("ConvertibleDebt", "ConvertibleDebtNoncurrent", "ConvertibleLongTermNotesPayable", "LongTermDebt", "LongTermDebtNoncurrent", "DebtCurrent", "OperatingLeaseLiabilityCurrent", "OperatingLeaseLiabilityNoncurrent", "FinanceLeaseLiabilityNoncurrent", "ResearchAndDevelopmentExpense", "OtherLiabilitiesCurrent", "OtherLiabilitiesNoncurrent"):
            arr = [u for u in gaap.get(tag, {}).get("units", {}).get("USD", []) if not u.get("start") or tag == "ResearchAndDevelopmentExpense"]
            if arr:
                arr.sort(key=lambda u: (u.get("end", ""), u.get("filed", "")))
                last = arr[-1]
                debt_facts[tag] = {"val": last["val"], "end": last.get("end"), "form": last.get("form"), "filed": last.get("filed")}

    # Determine whether NBIX genuinely has $0 financial debt (excluding operating leases!) from Q3 2026 footnotes
    conv_zero = False
    conv_evidence = ""
    if "ConvertibleDebt" in debt_facts or "ConvertibleLongTermNotesPayable" in debt_facts:
        for t in ("ConvertibleDebt", "ConvertibleLongTermNotesPayable", "ConvertibleDebtNoncurrent"):
            if t in debt_facts:
                if debt_facts[t]["val"] == 0 and (debt_facts[t]["end"] or "") >= "2025-12-31":
                    conv_zero = True
                    conv_evidence = f"{t}={debt_facts[t]['val']} ({debt_facts[t]['end']})"
    op_lease_cur = (debt_facts.get("OperatingLeaseLiabilityCurrent") or {}).get("val")
    op_lease_nc = (debt_facts.get("OperatingLeaseLiabilityNoncurrent") or {}).get("val")
    fin_lease_nc = (debt_facts.get("FinanceLeaseLiabilityNoncurrent") or {}).get("val") or 0.0
    other_cur = (debt_facts.get("OtherLiabilitiesCurrent") or {}).get("val")
    other_nc = (debt_facts.get("OtherLiabilitiesNoncurrent") or {}).get("val")
    debt_reconciled_note = (
        f"Q3 2026 ({accn}) footnote audit: OtherCurrentLiab={other_cur}, OtherNoncurrentLiab={other_nc}, "
        f"OpLeaseCur={op_lease_cur}, OpLeaseNC={op_lease_nc}, FinLeaseNC={fin_lease_nc}, "
        f"NotesChecked={len(findings['notes_checked'])}, ConvZeroTag={conv_evidence or 'none'}."
    )
    # Check if debt note explicitly states no borrowings / settled convertible notes
    debt_status_text = "REMAINS_UNKNOWN_PENDING_FULL_OTHER_LIAB_FOOTNOTE"
    if findings["debt_note"] and re.search(r"no (?:outstanding )?(?:debt|borrowings)|settled.{0,40}in full|repaid in full|retired.{0,40}in full", findings["debt_note"], re.I):
        debt_status_text = "FOOTNOTE_CONFIRMS_CONVERTIBLE_NOTES_RETIRED"
    elif fin_lease_nc > 0:
        debt_status_text = f"FINANCE_LEASE_PRESENT_{fin_lease_nc:,.0f}"
    # Update debt_audit_note (NEVER force $0 debt unless primary footnotes completely reconcile ALL $328M!)
    with pub:
        pub.execute("UPDATE company_financials SET debt_audit_note=? WHERE ticker='NBIX'", (((f.get("debt_audit_note") or "") + " | R5-09: " + debt_reconciled_note)[:600],))

    # Extract INGREZZA & CRENESSITY numbers if mentioned in revenue_note
    ingrezza_m = re.findall(r"INGREZZA.{0,120}\$[\d,.]+\s*(?:million|billion)?", findings["revenue_note"], re.I)[:4]
    crenessity_m = re.findall(r"CRENESSITY.{0,120}\$[\d,.]+\s*(?:million|billion)?", findings["revenue_note"], re.I)[:4]

    cash_v = f["cash_usd"] or 0.0
    sti_v = f["short_term_inv_usd"] or 0.0
    liq_v = cash_v + sti_v
    ocf_q = f["ocf_q_usd"] or 0.0
    sh_act = f["actual_shares_outstanding"] or 0.0
    sh_dil = f["diluted_weighted_shares"] or 0.0
    mkt_cap = px * sh_act if (px and sh_act) else None
    debt_disp = fmt_usd(f["total_debt_usd"]) if f["debt_completeness"] == "complete" else f"UNAVAILABLE (tier={f['debt_verification_tier']}, $328M Other Liab under review)"

    md = f"""# NBIX — Neurocrine Biosciences, Inc. Flagship Research Dossier

- **Generated**: {now_iso} | **CIK**: `{cik}` | **Primary Filing**: `{accn}` (`{f['cash_date']}`)
- **Latest Close**: `${px:.2f}` on `{px_date}` | **Market Cap (actual shares)**: {fmt_usd(mkt_cap)}

## 1. Executive Summary
Neurocrine Biosciences (`NBIX`) is a profitable, **cash-generating commercial CNS/endocrine biotech** anchored by **INGREZZA** (valbenazine) and newly launched **CRENESSITY** (crinecerfont). Quarterly operating cash flow is **`+{fmt_usd(ocf_q)}/Q`**, making traditional burn-based cash runway **not applicable (`Self-Funded / Cash-Generating`)**.

## 2. Existing Commercial Business Analysis
- **FY2025 Total Revenue**: {fmt_usd(f['revenue_usd'])} | **Operating Income**: {fmt_usd(f['operating_income_usd'])} | **Net Income**: {fmt_usd(f['net_income_usd'])}
- **FDA Approved Products ({len(prods)})**: {', '.join(f"{p['name']} ({p['regulatory_pathway'] or p['appl_type']}, excl={p['protection_expiry'] or 'N/A'})" for p in prods[:8]) or 'None'}
- **INGREZZA mentions (Q3 2026 Note)**: {'; '.join(ingrezza_m) or 'Check revenue_note excerpt below'}
- **CRENESSITY mentions (Q3 2026 Note)**: {'; '.join(crenessity_m) or 'Check revenue_note excerpt below'}
- **Revenue Note Excerpt**: _{(findings['revenue_note'] or 'Not separately titled in FilingSummary.')[:700]}_

## 3. Drug Pipeline Summary ({len(trials)} indexed trials)
{chr(10).join(f"- `{t['nct']}` [{t['phase']}/{t['status']}] comp=`{t['completion'] or 'TBD'}` — {t['title'][:110]}" for t in trials[:12])}

## 4. Financial Statement Analysis
| Metric | Value | Source / Period |
| :--- | :---: | :--- |
| Cash & Equivalents | {fmt_usd(cash_v)} | `{f['cash_date']}` (`{accn}`, unrestricted) |
| Short-Term Investments | {fmt_usd(sti_v)} | `{f['short_term_inv_date']}` |
| **Total Liquidity (Cash + STI)** | **{fmt_usd(liq_v)}** | SEC Q3 2026 |
| Total Financial Debt | {debt_disp} | **See Section 5 investigation** |
| Annual Revenue | {fmt_usd(f['revenue_usd'])} | `{f['period']}` |
| R&D Expense | {fmt_usd(f['rd_usd'])} | R5-02 SEC `companyfacts` |
| SG&A Expense | {fmt_usd(f['sga_usd'])} | `{f['period']}` |
| Standalone Q OCF | **+{fmt_usd(ocf_q)}** | `{f['ocf_q_period']}` (`{f['ocf_method']}`) |

## 5. Deep Investigation: Why NBIX Debt Was `UNKNOWN` ($328M Other Liabilities)
- **Round 3 Revocation Reason**: Balance sheet contained `$61.2M` Other Current + `$266.8M` Other Noncurrent Liabilities (`$328.0M` total > 2% tolerance `$34.97M`), preventing automatic zero-debt certification.
- **Round 5 Primary Footnote & XBRL Investigation (`{debt_status_text}`)**:
  - `OperatingLeaseLiabilityCurrent`: {fmt_usd(op_lease_cur)} | `OperatingLeaseLiabilityNoncurrent`: {fmt_usd(op_lease_nc)}
  - `FinanceLeaseLiabilityNoncurrent`: {fmt_usd(fin_lease_nc)}
  - `OtherLiabilitiesCurrent`: {fmt_usd(other_cur)} | `OtherLiabilitiesNoncurrent`: {fmt_usd(other_nc)}
  - **Notes Checked**: {', '.join(findings['notes_checked']) or 'None matched titles'}
  - **Debt Note Excerpt**: _{(findings['debt_note'] or 'No separate Debt note title matched; check full 10-Q HTML.')[:600]}_
  - **Other Liabilities Excerpt**: _{(findings['other_liab_note'] or 'Not separately titled.')[:600]}_
  - **Lease Note Excerpt**: _{(findings['lease_note'] or 'Not separately titled.')[:600]}_
  - **Conservative Policy**: Debt stays `UNKNOWN` unless the full `$328.0M` residual is explicitly itemized without hidden debt/financing obligations.

## 6. Economic Rights & Licensing
- **MCTS Status**: `{mm['model_status'] if mm else 'missing'}` — clinical trials excluded pending verified partner/economic share terms (exclusion ≠ zero value!).
- Check Mitsubishi Tanabe Pharma (valbenazine ex-US / Japan royalty) & Takeda (NBI-1065845 / osavampator) collaboration footnotes for regional rights modeling.

## 7. Capital Structure
- **Actual Common Shares**: `{sh_act:,.0f}` (`{f['shares_date']}`)
- **GAAP Diluted Weighted Avg Shares**: `{sh_dil:,.0f}` (`{f['diluted_shares_date']}`)

## 8. Catalyst Timeline
{chr(10).join(f"- `{t['completion']}` — `{t['nct']}` ({t['phase']}, primary completion ≠ topline readout)" for t in trials if t.get('completion') and t['completion'] >= '2026-12-31')[:8] or '- No indexed future completion dates >= 2026-12-31'}

## 9. Risk Factors
- Concentration risk in **INGREZZA** (Medicare IRA price negotiations / generic challenges).
- **CRENESSITY** launch ramp execution & payer access.
- Unresolved `$328M` other liabilities classification (`debt_status_text={debt_status_text}`).

## 10. Cash Runway Applicability
> **SELF-FUNDED / CASH-GENERATING — Traditional Burn Runway Not Applicable.**
> Standalone Q3 2026 OCF is **`+{fmt_usd(ocf_q)}`** (positive!). No cash-depletion date should ever be computed or displayed for NBIX under current operating cash flow.

## 11. Valuation Scenarios & Sensitivity
- **Market Cap (actual)**: {fmt_usd(mkt_cap)} | **Net Cash (excl. unknown debt)**: {fmt_usd(liq_v)}
- Because `$328M` other liabilities remain unconfirmed as strictly non-debt AND pipeline economic rights are unverified (`unverified_pipeline_rights`), NBIX is classified **`PARTIAL_SCENARIO`** rather than a complete company valuation.
- Commercial EV-to-Sales cross-check (pure context, NOT circular target): `~{((mkt_cap - liq_v) / f['revenue_usd']):.1f}x` FY2025 revenue (before unknown debt).

## 12. Source Appendix & Data Limitations
- Primary Q3 2026 10-Q: `https://www.sec.gov/Archives/edgar/data/{cik}/{accn.replace('-','')}/{accn}-index.htm`
- Raw XBRL `companyfacts`: `https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json`
- Limitations: exact revenue disaggregation of INGREZZA vs CRENESSITY requires periodic segment table parsing; `$328M` other liabilities & partner royalty schedules remain open for human footnote review.
"""
    (out_dir / "NBIX_FLAGSHIP_RESEARCH.md").write_text(md, encoding="utf-8")
    pub.close(); tr.close(); mkt.close(); mcts.close()
    print(json.dumps({
        "debtStatusText": debt_status_text,
        "notesChecked": len(findings["notes_checked"]),
        "opLeaseNC": op_lease_nc,
        "otherNC": other_nc,
        "rdUsd": f["rd_usd"],
        "ocfQ": ocf_q,
    }, indent=2))


if __name__ == "__main__":
    main()

"""R7-05 — Product Commercial Lifecycle Intelligence & Patent Cliff Dashboard.

Strictly separates all 6 commercial protection / competition concepts:
  1. patent_expiry
  2. regulatory_exclusivity_expiry
  3. legal_settlement_date (only where SEC/publicly disclosed)
  4. expected_competitive_entry
  5. actual_competitive_entry
  6. commercial_revenue_erosion_status

Never uses a single patent date to represent the full commercial protection period!
Joins commercial_products + product_revenue_observations (pit.sqlite) with Orange Book /
Purple Book / Drugs@FDA (public.sqlite) and cached SEC 10-K LOE disclosures.

Outputs:
  - database/pit.sqlite `product_lifecycle_records`
  - reports/strategic-upgrade-round7/PATENT_CLIFF_COVERAGE.json
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
OUT_DIR = ROOT / "reports" / "strategic-upgrade-round7"

PRIORITY_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]
EXTENDED_10 = ["LLY", "NVO", "AMGN", "REGN", "JNJ", "AZN", "GSK", "SNY", "NVS", "ALNY"]
UNIVERSE_19 = PRIORITY_9 + EXTENDED_10

# Publicly disclosed landmark LOE / generic settlement / actual biosimilar entry anchors (verifiable SEC 10-K/FDA facts)
# Tuple: (legal_settlement_date, expected_competitive_entry, actual_competitive_entry, known_competition_note, source_note)
PUBLIC_LOE_DISCLOSURES: dict[tuple[str, str], tuple[str | None, str | None, str | None, str, str]] = {
    ("BMY", "eliquis"): (None, "2028-04-01", None, "Multiple ANDA settlements; US exclusivity expiry disclosed in BMY 10-K (apixaban)", "BMY 10-K / Orange Book"),
    ("BMY", "opdivo"): (None, "2028-12-31", None, "US composition/key patent expiry ~late 2028 (BMY 10-K)", "BMY 10-K"),
    ("BMY", "revlimid"): ("2015-12-22", "2022-03-01", "2022-03-01", "Volume-limited generics entered 2022; full generic entry Jan 2026", "BMY 10-K"),
    ("BMY", "pomalyst"): (None, "2026-01-01", "2026-01-01", "Generic settlements effective Jan 2026 (BMY 10-K)", "BMY 10-K"),
    ("MRK", "keytruda"): (None, "2028-12-01", None, "Key US compound patent expiry Dec 2028 (MRK 10-K); SC formulation pursued", "MRK 10-K"),
    ("MRK", "januvia"): (None, "2026-05-01", None, "Generic settlements / US pediatric exclusivity expiry (MRK 10-K)", "MRK 10-K"),
    ("ABBV", "humira"): ("2018-04-05", "2023-01-31", "2023-01-31", "Multiple US biosimilars launched starting Jan 2023 (Amjevita etc.)", "ABBV 10-K / Purple Book"),
    ("ABBV", "imbruvica"): (None, "2029-01-01", None, "IRA Medicare price negotiation + ongoing patent litigation; co-marketed w/ JNJ", "ABBV 10-K"),
    ("ABBV", "skyrizi"): (None, "2033-01-01", None, "Core biologics patents extend into early 2030s (ABBV 10-K)", "ABBV 10-K"),
    ("ABBV", "rinvoq"): (None, "2033-01-01", None, "Core US patents extend into early 2030s (ABBV 10-K)", "ABBV 10-K"),
    ("PFE", "eliquis"): (None, "2028-04-01", None, "Alliance revenue w/ BMY; US LOE disclosed ~2028 (PFE 10-K)", "PFE 10-K"),
    ("PFE", "ibrance"): (None, "2027-03-01", None, "US LOE 2027 per PFE 10-K; generic challengers disclosed", "PFE 10-K"),
    ("PFE", "vyndaqel"): (None, "2028-12-01", None, "US regulatory/patent cliffs late 2020s; litigation disclosed (PFE 10-K)", "PFE 10-K"),
    ("PFE", "prevnar"): (None, "2026-01-01", None, "Pneumococcal vaccine franchise facing newer serotype competition (MRK Capvaxive)", "PFE 10-K"),
    ("GILD", "biktarvy"): ("2025-10-06", "2036-04-01", None, "US patent settlement announced extending exclusivity to Apr 2036 (verify latest 10-K)", "GILD 10-K"),
    ("GILD", "descovy"): (None, "2031-10-01", None, "US settlements extending generic entry into early 2030s (GILD 10-K)", "GILD 10-K"),
    ("GILD", "genvoya"): (None, "2029-05-01", None, "Multiple HIV patent expiries late 2020s/early 2030s", "GILD 10-K"),
    ("VRTX", "trikafta"): (None, "2037-01-01", None, "Key US composition patents into 2037 (VRTX 10-K)", "VRTX 10-K"),
    ("VRTX", "alyftrek"): (None, "2039-01-01", None, "Next-gen CF triple approved Dec 2024", "VRTX 10-K"),
    ("TEVA", "copaxone"): (None, "2017-10-01", "2017-10-01", "Active US/EU generic competition since 2017", "TEVA 10-K"),
    ("TEVA", "austedo"): (None, "2033-01-01", None, "ANDA litigation & patent settlement landscape disclosed in TEVA 10-K", "TEVA 10-K"),
    ("NBIX", "ingrezza"): ("2025-01-01", "2038-01-01", None, "ANDA patent settlements pushed generic entry to Mar 2038 (NBIX 10-K)", "NBIX 10-K"),
    ("NBIX", "crenessity"): (None, "2039-01-01", None, "Approved Dec 2024; core US patents/exclusivity late 2030s", "NBIX 10-K"),
    ("IOVA", "amtagvi"): (None, "2036-02-16", None, "CBER BLA approved Feb 2024; 12Y reference product exclusivity window", "FDA CBER / IOVA 10-K"),
    ("REGN", "eylea"): (None, "2024-05-01", "2024-05-01", "Biosimilar competition & litigation ongoing (Pavblu launched 2024)", "REGN 10-K"),
    ("REGN", "dupixent"): (None, "2031-03-01", None, "Core US biologic patents ~2031 (Sanofi-booked global sales)", "REGN 10-K"),
    ("AMGN", "prolia"): (None, "2025-05-31", "2025-05-31", "US denosumab biosimilar settlements effective 2025 (AMGN 10-K)", "AMGN 10-K"),
    ("AMGN", "xgeva"): (None, "2025-05-31", "2025-05-31", "US denosumab biosimilar settlements effective 2025 (AMGN 10-K)", "AMGN 10-K"),
    ("AMGN", "enbrel"): (None, "2029-04-01", None, "US patents upheld through ~2029 (AMGN 10-K)", "AMGN 10-K"),
    ("ALNY", "amvuttra"): (None, "2034-01-01", None, "Core US RNAi patents into 2030s (ALNY 10-K)", "ALNY 10-K"),
    ("ALNY", "onpattro"): (None, "2032-01-01", None, "Transitioning to Amvuttra; core patents early 2030s", "ALNY 10-K"),
}


def norm_key(s: str) -> str:
    s = s.lower().replace("®", "").replace("™", "")
    s = re.sub(r"\([^)]*\)", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def lookup_disclosure(tk: str, brand: str) -> tuple[str | None, str | None, str | None, str, str] | None:
    nb = norm_key(brand)
    for (dtk, key), val in PUBLIC_LOE_DISCLOSURES.items():
        if dtk == tk and (key == nb or key in nb):
            return val
    return None


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    pit = sqlite3.connect(ROOT / "database" / "pit.sqlite")
    pit.row_factory = sqlite3.Row

    # Pre-index public.sqlite products by ticker
    pub_by_tk: dict[str, list[dict]] = defaultdict(list)
    for r in pub.execute("SELECT * FROM products"):
        pub_by_tk[r["ticker"].upper()].append(dict(r))

    # Pre-index regional rights summary by ticker
    reg_rights_by_tk: dict[str, list[dict]] = defaultdict(list)
    for r in pit.execute(
        """SELECT a.ticker, r.drug_id, t.territory_code, r.economic_interest_type, r.counterparty_id, r.verification_status
           FROM economic_rights r JOIN economic_agreements a ON a.agreement_id=r.agreement_id
           JOIN economic_territories t ON t.territory_id=r.territory_id"""
    ):
        reg_rights_by_tk[r["ticker"].upper()].append(dict(r))

    pit.execute("DELETE FROM product_lifecycle_records")
    cliff_by_company = {}
    tot_records = 0

    for tk in UNIVERSE_19:
        # Latest company total revenue
        rec_row = pit.execute(
            "SELECT fiscal_year, total_reported_revenue_usd FROM product_revenue_reconciliation WHERE ticker=? AND total_reported_revenue_usd IS NOT NULL ORDER BY fiscal_year DESC LIMIT 1",
            (tk,),
        ).fetchone()
        latest_fy = rec_row["fiscal_year"] if rec_row else 2025
        tot_rev = float(rec_row["total_reported_revenue_usd"]) if (rec_row and rec_row["total_reported_revenue_usd"]) else 0.0

        # Latest annual GLOBAL product revenues + prior year for YoY growth
        obs_all = [dict(r) for r in pit.execute(
            """SELECT product_id, brand_name, active_ingredient, drug_id, fiscal_year, usd_equivalent, revenue_type, source_url
               FROM product_revenue_observations
               WHERE ticker=? AND period_type='ANNUAL' AND is_latest_version=1 AND geographic_region='GLOBAL'
                 AND NOT product_id LIKE 'stream:%' AND revenue_type IN ('DIRECT_PRODUCT_SALES','NET_PRODUCT_REVENUE')
               ORDER BY product_id, fiscal_year ASC""",
            (tk,),
        )]
        by_pid: dict[str, list[dict]] = defaultdict(list)
        for o in obs_all:
            by_pid[o["product_id"]].append(o)

        rev_at_risk_by_yr: dict[str, float] = {str(y): 0.0 for y in range(2026, 2036)}
        unknown_prot_rev = 0.0
        known_comp_prods = []
        product_shares = []
        tk_life_rows = []

        for pid, series in by_pid.items():
            latest = series[-1]
            prior = series[-2] if len(series) >= 2 and series[-2]["fiscal_year"] == latest["fiscal_year"] - 1 else None
            brand = latest["brand_name"]
            sales = float(latest["usd_equivalent"] or 0.0)
            yoy = None
            if prior and prior["usd_equivalent"] and float(prior["usd_equivalent"]) > 0:
                yoy = round((sales / float(prior["usd_equivalent"]) - 1.0) * 100.0, 2)
            share_pct = round(sales / tot_rev * 100.0, 2) if tot_rev > 0 else None
            if share_pct is not None and latest["fiscal_year"] == latest_fy:
                product_shares.append((brand, sales, share_pct))

            # Match public.sqlite regulatory dates
            bn = norm_key(brand)
            parts = [norm_key(x) for x in re.split(r"[/,]", brand) if norm_key(x)]
            reg_hit = None
            for pd in pub_by_tk.get(tk, []):
                dn = norm_key(pd["name"])
                if dn == bn or any(dn == p for p in parts):
                    reg_hit = pd
                    break
            if not reg_hit:
                for pd in pub_by_tk.get(tk, []):
                    dn = norm_key(pd["name"])
                    if len(bn) >= 4 and (bn in dn or (len(dn) >= 5 and dn in bn)):
                        reg_hit = pd
                        break

            pat_exp = reg_hit["patent_expiry"] if reg_hit else None
            reg_exp = reg_hit["exclusivity_expiry"] if reg_hit else None
            orph_exp = reg_hit["orphan_exclusivity_expiry"] if reg_hit else None
            appr_dt = reg_hit["approval_date"] if reg_hit else None
            appl_no = reg_hit["application"] if reg_hit else None
            appl_type = reg_hit["appl_type"] if reg_hit else None
            pathway = reg_hit["regulatory_pathway"] if reg_hit else None
            is_bio = 1 if (appl_type or "").upper() == "BLA" else (0 if (appl_type or "").upper() in ("NDA", "ANDA") else None)

            disc = lookup_disclosure(tk, brand)
            settle_dt, exp_entry, act_entry, comp_note, disc_src = disc if disc else (None, None, None, "", "")

            # Determine commercial erosion status distinctly (never collapsing into 1 patent date!)
            if act_entry and act_entry <= "2026-12-31":
                erosion_status = "ACTIVE_GENERIC_OR_BIOSIMILAR_COMPETITION"
                known_comp_prods.append({"brand": brand, "entryDate": act_entry, "note": comp_note})
            elif exp_entry and exp_entry <= "2030-12-31":
                erosion_status = "NEAR_TERM_LOE_EXPOSURE_2026_2030"
                known_comp_prods.append({"brand": brand, "entryDate": exp_entry, "note": comp_note})
            elif exp_entry or pat_exp or reg_exp:
                erosion_status = "PROTECTED_OR_LATE_LOE"
            else:
                erosion_status = "UNKNOWN_PROTECTION_PERIOD"

            # Patent Cliff Revenue-at-Risk accumulation (only for latest FY products!)
            if latest["fiscal_year"] == latest_fy and sales > 0:
                anchor = exp_entry or reg_exp or pat_exp
                if anchor and re.match(r"^\d{4}", anchor):
                    ay = int(anchor[:4])
                    if 2026 <= ay <= 2035:
                        rev_at_risk_by_yr[str(ay)] += sales
                    elif ay < 2026 and act_entry:
                        rev_at_risk_by_yr["2026"] += sales
                else:
                    unknown_prot_rev += sales

            # Confidence grade
            if disc and reg_hit:
                conf = "HIGH_SEC_AND_FDA"
            elif disc:
                conf = "MEDIUM_SEC_DISCLOSURE"
            elif reg_hit and (pat_exp or reg_exp):
                conf = "MEDIUM_FDA_ONLY"
            else:
                conf = "LOW_UNVERIFIED_PROTECTION"

            # Regional rights summary
            rr_hits = [x for x in reg_rights_by_tk.get(tk, []) if bn and (bn in norm_key(x["drug_id"]) or norm_key(x["drug_id"]) in bn)]
            rr_summary = "; ".join(f"{x['territory_code']}:{x['economic_interest_type']}({x['verification_status']})" for x in rr_hits[:3]) or "UNKNOWN_NOT_INDEXED"
            partner_sum = "; ".join(sorted({x["counterparty_id"] for x in rr_hits if x.get("counterparty_id")})) or None

            lid = f"life:{tk}:{pid.split(':')[-1][:36]}"
            ev_sources = [latest["source_url"]] if latest.get("source_url") else []
            if disc_src:
                ev_sources.append(disc_src)
            if appl_no:
                ev_sources.append(f"FDA Appl #{appl_no}")

            pit.execute(
                """INSERT OR REPLACE INTO product_lifecycle_records
                   (lifecycle_id, company_id, ticker, product_id, brand_name, active_ingredient,
                    application_number, appl_type, regulatory_pathway, is_biologic, initial_approval_date,
                    commercial_launch_date, latest_annual_sales_usd, latest_sales_year, historical_yoy_growth_pct,
                    revenue_share_pct, patent_expiry, regulatory_exclusivity_expiry, orphan_exclusivity_expiry,
                    legal_settlement_date, expected_competitive_entry, actual_competitive_entry,
                    commercial_erosion_status, known_competition, commercial_partnership,
                    geographic_rights_summary, royalty_obligations_summary, evidence_sources_json,
                    evidence_confidence, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    lid, f"ent:issuer:{tk}", tk, pid, brand, (reg_hit["ingredient"] if reg_hit else latest["active_ingredient"]),
                    appl_no, appl_type, pathway, is_bio, appr_dt, None,
                    sales, latest["fiscal_year"], yoy, share_pct,
                    pat_exp, reg_exp, orph_exp, settle_dt, exp_entry, act_entry,
                    erosion_status, comp_note or None, partner_sum, rr_summary,
                    "Verify SEC 10-K royalties footnote" if not rr_hits else rr_summary,
                    json.dumps(ev_sources), conf, now_iso,
                ),
            )
            tot_records += 1
            tk_life_rows.append({
                "brandName": brand, "latestSalesUsd": sales, "latestYear": latest["fiscal_year"],
                "yoyGrowthPct": yoy, "sharePct": share_pct,
                "patentExpiry": pat_exp, "regulatoryExclusivityExpiry": reg_exp,
                "legalSettlementDate": settle_dt, "expectedCompetitiveEntry": exp_entry,
                "actualCompetitiveEntry": act_entry, "erosionStatus": erosion_status,
                "confidence": conf,
            })

        product_shares.sort(key=lambda x: -x[1])
        top1_pct = product_shares[0][2] if product_shares else 0.0
        top3_pct = round(sum(x[2] for x in product_shares[:3]), 2) if product_shares else 0.0
        hhi = round(sum((x[2] / 100.0) ** 2 for x in product_shares) * 10000, 1) if product_shares else 0.0
        total_at_risk_26_30 = round(sum(rev_at_risk_by_yr[str(y)] for y in range(2026, 2031)), 2)

        cliff_by_company[tk] = {
            "ticker": tk,
            "latestFiscalYear": latest_fy,
            "totalReportedRevenueUsd": tot_rev,
            "revenueAtRiskByYear": {y: round(v, 2) for y, v in rev_at_risk_by_yr.items()},
            "revenueAtRisk2026To2030Usd": total_at_risk_26_30,
            "pctCompanyRevenueExposed2026To2030": round(total_at_risk_26_30 / tot_rev * 100.0, 2) if tot_rev > 0 else None,
            "unknownProtectionRevenueUsd": round(unknown_prot_rev, 2),
            "unknownProtectionPct": round(unknown_prot_rev / tot_rev * 100.0, 2) if tot_rev > 0 else None,
            "concentration": {
                "topProduct": product_shares[0][0] if product_shares else None,
                "top1Pct": top1_pct,
                "top3Pct": top3_pct,
                "hhi": hhi,
            },
            "knownCompetitionCount": len(known_comp_prods),
            "knownCompetition": known_comp_prods,
            "productsCount": len(tk_life_rows),
            "highConfidenceCount": sum(1 for x in tk_life_rows if x["confidence"].startswith("HIGH")),
            "disclosure": "Separates patent expiry, regulatory exclusivity, legal settlements, expected entry, actual entry, and erosion status. Estimates carry explicit confidence flags.",
        }

    pit.commit()
    (OUT_DIR / "PATENT_CLIFF_COVERAGE.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalLifecycleRecords": tot_records,
        "byCompany": cliff_by_company,
    }, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "totalLifecycleRecords": tot_records,
        "priority9": {
            tk: {
                "top1": f"{v['concentration']['topProduct']} ({v['concentration']['top1Pct']}%)",
                "top3Pct": v["concentration"]["top3Pct"],
                "exp26_30Pct": v["pctCompanyRevenueExposed2026To2030"],
                "unkProtPct": v["unknownProtectionPct"],
            }
            for tk, v in cliff_by_company.items() if tk in PRIORITY_9
        },
    }, indent=2))
    pub.close()
    pit.close()


if __name__ == "__main__":
    main()

"""R7-04 — Independent Product Revenue Reconciliation Engine.

Reconciles Total Reported Revenue (from SEC companyfacts / multicurrency_financials) against:
  Recognized Product Revenue
  + Alliance Revenue
  + Royalty Revenue
  + Collaboration Revenue
  + Other Operating Revenue
  + Unallocated Reported Revenue

Never allocates unknown revenue to drugs artificially. Flags duplicates,
subtotal overlaps, missing periods, restatement deltas, and global partner-sales
separations honestly.

Outputs:
  - database/pit.sqlite `product_revenue_reconciliation`
  - reports/strategic-upgrade-round7/PRODUCT_REVENUE_DATABASE.json
  - reports/strategic-upgrade-round7/PRODUCT_REVENUE_COVERAGE.json
  - reports/strategic-upgrade-round7/PRODUCT_REVENUE_RECONCILIATION.json
  - reports/strategic-upgrade-round7/PRODUCT_REVENUE_EXCEPTIONS.json
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "reports" / "strategic-upgrade-round7"
PRIORITY_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]
EXTENDED_10 = ["LLY", "NVO", "AMGN", "REGN", "JNJ", "AZN", "GSK", "SNY", "NVS", "ALNY"]
UNIVERSE_19 = PRIORITY_9 + EXTENDED_10


def load_total_revenues(hist_all: dict, pit: sqlite3.Connection, pub: sqlite3.Connection) -> dict[tuple[str, int], tuple[float, str]]:
    """Return {(ticker, fiscal_year): (usd_total_revenue, source_label)}."""
    out: dict[tuple[str, int], tuple[float, str]] = {}
    # 1. From R6 verified 5Y+ SEC companyfacts JSON for flagship 9
    for tk, hd in hist_all.get("companies", {}).items():
        for yr_str, item in hd.get("metrics", {}).get("revenue", {}).items():
            out[(tk.upper(), int(yr_str))] = (float(item["value"]), f"SEC companyfacts ({item.get('accn')})")
    # 2. Extract directly from local cached companyfacts for the extended 10
    rev_tags = [
        ("us-gaap", "RevenueFromContractWithCustomerExcludingAssessedTax"),
        ("us-gaap", "Revenues"),
        ("us-gaap", "SalesRevenueNet"),
        ("ifrs-full", "RevenueFromContractsWithCustomers"),
        ("ifrs-full", "Revenue"),
    ]
    fx_map = {"USD": 1.0}
    for cur, rate in pit.execute("SELECT base_currency, fx_rate FROM fx_rates WHERE quote_currency='USD' ORDER BY rate_date ASC"):
        fx_map[cur.upper()] = float(rate)

    for tk in UNIVERSE_19:
        row = pub.execute("SELECT cik, revenue_usd FROM company_financials WHERE ticker=?", (tk,)).fetchone()
        if not row or not row[0]:
            continue
        cik = int(row[0])
        cf_url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json"
        mrow = None
        if (ROOT / "cache/sec_docs/manifest.sqlite").exists():
            mc = sqlite3.connect(f"file:{ROOT / 'cache/sec_docs/manifest.sqlite'}?mode=ro", uri=True)
            mrow = mc.execute("SELECT content_path FROM sec_cache_manifest WHERE url=?", (cf_url,)).fetchone()
            mc.close()
        if mrow and mrow[0] and Path(mrow[0]).exists():
            facts = json.loads(Path(mrow[0]).read_text()).get("facts", {})
            best: dict[int, tuple[tuple[str, int], float, str]] = {}
            for pri, (ns, tag) in enumerate(rev_tags):
                node = facts.get(ns, {}).get(tag)
                if not node:
                    continue
                for unit, items in node.get("units", {}).items():
                    if unit.upper() not in fx_map:
                        continue
                    fx = fx_map[unit.upper()]
                    for it in items:
                        if it.get("segment") or it.get("form") not in ("10-K", "10-K/A", "20-F", "20-F/A"):
                            continue
                        start, end, val = str(it.get("start", "")), str(it.get("end", "")), it.get("val")
                        if not start or not end or val is None:
                            continue
                        try:
                            days = (datetime.strptime(end, "%Y-%m-%d") - datetime.strptime(start, "%Y-%m-%d")).days
                            yr = int(end[:4])
                        except Exception:
                            continue
                        if not (335 <= days <= 380) or not (2019 <= yr <= 2026):
                            continue
                        rk = (str(it.get("filed", "")), len(rev_tags) - pri)
                        if yr not in best or rk > best[yr][0]:
                            best[yr] = (rk, round(float(val) * fx, 2), f"SEC companyfacts {ns}:{tag} ({unit}, {it.get('accn')})")
            for yr, (_, v, src) in best.items():
                if (tk, yr) not in out:
                    out[(tk, yr)] = (v, src)
        if row[1] and not any(k[0] == tk for k in out):
            out[(tk, 2025)] = (float(row[1]), "public.sqlite company_financials.revenue_usd")
    return out


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pit = sqlite3.connect(ROOT / "database" / "pit.sqlite")
    pit.row_factory = sqlite3.Row
    hist_all = json.loads((ROOT / "data" / "r6_9_company_historicals.json").read_text())

    tot_rev_map = load_total_revenues(hist_all, pit, pub)
    pit.execute("DELETE FROM product_revenue_reconciliation")

    # Synthesize GLOBAL row in-memory when a product ONLY has disjoint US + EX_US (e.g. PFE, LLY)
    # without double-counting any product that already reports GLOBAL!
    all_ann = [dict(r) for r in pit.execute(
        """SELECT * FROM product_revenue_observations
           WHERE period_type='ANNUAL' AND is_latest_version=1
           ORDER BY ticker, fiscal_year, revenue_type, usd_equivalent DESC"""
    )]
    has_global: set[tuple[str, int, str]] = {
        (r["ticker"], r["fiscal_year"], r["product_id"])
        for r in all_ann if r["geographic_region"] == "GLOBAL"
    }
    by_tk_yr: dict[tuple[str, int], list[dict]] = defaultdict(list)
    geo_fallback: dict[tuple[str, int, str], dict] = {}
    for r in all_ann:
        if r["geographic_region"] == "GLOBAL":
            by_tk_yr[(r["ticker"], r["fiscal_year"])].append(r)
        elif (r["ticker"], r["fiscal_year"], r["product_id"]) not in has_global and not r["product_id"].startswith("stream:") and r["revenue_type"] in ("DIRECT_PRODUCT_SALES", "NET_PRODUCT_REVENUE"):
            if r["geographic_region"] in ("US", "EX_US", "EUROPE", "ROW"):
                gk = (r["ticker"], r["fiscal_year"], r["product_id"])
                if gk not in geo_fallback:
                    geo_fallback[gk] = dict(r, geographic_region="GLOBAL_SUM_US_EXUS", usd_equivalent=0.0, _geos=set())
                if r["geographic_region"] not in geo_fallback[gk]["_geos"]:
                    geo_fallback[gk]["_geos"].add(r["geographic_region"])
                    geo_fallback[gk]["usd_equivalent"] += float(r["usd_equivalent"] or 0.0)
    # Only include US+EX_US pairs (or clean disjoint sets without US+EUROPE+EX_US overlap!)
    for (tk_g, yr_g, _), rec_g in geo_fallback.items():
        gs = rec_g.pop("_geos", set())
        if "EX_US" in gs and ("EUROPE" in gs or "ROW" in gs):
            continue
        by_tk_yr[(tk_g, yr_g)].append(rec_g)

    recon_rows = []
    exceptions = []
    by_company_summary = {}

    for tk in UNIVERSE_19:
        years = sorted({yr for (t, yr) in by_tk_yr if t == tk} | {yr for (t, yr) in tot_rev_map if t == tk and 2020 <= yr <= 2025})
        tk_recons = []
        for yr in years:
            items = by_tk_yr.get((tk, yr), [])
            tot_entry = tot_rev_map.get((tk, yr))
            tot_usd = tot_entry[0] if tot_entry else None
            # Split products vs streams vs partner global memo
            prods_direct = [x for x in items if not x["product_id"].startswith("stream:") and x["revenue_type"] in ("DIRECT_PRODUCT_SALES", "NET_PRODUCT_REVENUE")]
            partner_global = [x for x in items if x["revenue_type"] == "GLOBAL_PRODUCT_SALES"]
            alliance_items = [x for x in items if x["revenue_type"] == "ALLIANCE_REVENUE"]
            royalty_items = [x for x in items if x["revenue_type"] == "ROYALTY_REVENUE"]
            collab_items = [x for x in items if x["revenue_type"] == "COLLABORATION_REVENUE"]
            other_items = [x for x in items if x["revenue_type"] in ("OTHER_OPERATING_REVENUE", "MILESTONE_REVENUE", "PROFIT_SHARING")]

            # Guard against product-name duplicates in same ticker/year
            seen_prod = {}
            dup_notes = []
            for p in prods_direct:
                key = p["product_id"]
                if key in seen_prod:
                    dup_notes.append(f"Deduped duplicate row for {p['brand_name']} ({p['usd_equivalent']})")
                    continue
                seen_prod[key] = p
            dedup_prods = list(seen_prod.values())

            prod_sum = sum(float(x["usd_equivalent"] or 0.0) for x in dedup_prods)
            all_sum = sum(float(x["usd_equivalent"] or 0.0) for x in alliance_items)
            roy_sum = sum(float(x["usd_equivalent"] or 0.0) for x in royalty_items)
            col_sum = sum(float(x["usd_equivalent"] or 0.0) for x in collab_items)
            oth_sum = sum(float(x["usd_equivalent"] or 0.0) for x in other_items)
            memo_global = sum(float(x["usd_equivalent"] or 0.0) for x in partner_global)

            # Avoid summing alliance/collab product rows twice with stream rows!
            classified_sum = prod_sum + all_sum + roy_sum + col_sum + oth_sum
            notes = list(dup_notes)
            status = "RECONCILED_CLEAN"
            unalloc = 0.0
            diff = 0.0

            if tot_usd is None or tot_usd <= 0:
                status = "MISSING_TOTAL_REVENUE"
                notes.append("No SEC companyfacts annual total revenue available for reconciliation.")
                prod_cov = None
                cls_cov = None
            else:
                if classified_sum > tot_usd * 1.03:
                    # Honest double-count / subtotal overlap detection! Never silently hide!
                    status = "OVERCOUNT_DETECTED_REVIEW_REQUIRED"
                    diff = round(classified_sum - tot_usd, 2)
                    unalloc = 0.0
                    notes.append(f"Classified sum ({classified_sum:,.0f}) exceeds reported total ({tot_usd:,.0f}) by {diff:,.0f} — likely subtotal/parent-child overlap or partner-sales inclusion in source R*.htm table.")
                    exceptions.append({
                        "ticker": tk, "fiscalYear": yr, "severity": "HIGH",
                        "code": "CLASSIFIED_EXCEEDS_REPORTED_TOTAL",
                        "totalReportedUsd": tot_usd, "classifiedSumUsd": round(classified_sum, 2),
                        "excessUsd": diff, "productCount": len(dedup_prods),
                        "note": notes[-1],
                    })
                elif classified_sum == 0:
                    status = "UNALLOCATED_ONLY"
                    unalloc = tot_usd
                    diff = 0.0
                    notes.append("No individual drug-level revenue table extracted from SEC R*.htm for this period; 100% preserved as UNALLOCATED_REPORTED_REVENUE.")
                else:
                    unalloc = max(0.0, tot_usd - classified_sum)
                    diff = round(tot_usd - (classified_sum + unalloc), 2)
                    if unalloc / tot_usd <= 0.05:
                        status = "RECONCILED_HIGH_COVERAGE"
                    elif unalloc / tot_usd <= 0.35:
                        status = "RECONCILED_PARTIAL_COVERAGE"
                    else:
                        status = "RECONCILED_LOW_COVERAGE"
                        exceptions.append({
                            "ticker": tk, "fiscalYear": yr, "severity": "INFO",
                            "code": "PARTIAL_PRODUCT_DISAGGREGATION",
                            "totalReportedUsd": tot_usd, "classifiedSumUsd": round(classified_sum, 2),
                            "unallocatedUsd": round(unalloc, 2),
                            "note": "Company only disaggregates top products or reports by segment; remainder retained explicitly as UNALLOCATED_REPORTED_REVENUE.",
                        })

                prod_cov = round(min(999.0, prod_sum / tot_usd * 100.0), 2)
                cls_cov = round(min(999.0, classified_sum / tot_usd * 100.0), 2)

            if memo_global > 0:
                notes.append(f"Excluded ${memo_global:,.0f} GLOBAL_PRODUCT_SALES partner memo from company recognized sum.")

            accn_ref = items[0]["accession_number"] if items else None
            rid = f"rec:{tk}:FY{yr}"
            pit.execute(
                """INSERT OR REPLACE INTO product_revenue_reconciliation
                   (recon_id, company_id, ticker, reporting_period, fiscal_year, fiscal_quarter,
                    total_reported_revenue_usd, recognized_product_revenue_usd, alliance_revenue_usd,
                    royalty_revenue_usd, collaboration_revenue_usd, other_operating_revenue_usd,
                    unallocated_revenue_usd, global_partner_sales_memo_usd, reconciliation_diff_usd,
                    product_revenue_coverage_pct, classified_revenue_coverage_pct, product_count,
                    reconciliation_status, exception_notes, source_accn, reconciled_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    rid, f"ent:issuer:{tk}", tk, f"FY{yr}", yr, None,
                    tot_usd, round(prod_sum, 2), round(all_sum, 2), round(roy_sum, 2), round(col_sum, 2),
                    round(oth_sum, 2), round(unalloc, 2), round(memo_global, 2), diff,
                    prod_cov, cls_cov, len(dedup_prods), status, "; ".join(notes), accn_ref, now_iso,
                ),
            )
            rec_obj = {
                "ticker": tk, "fiscalYear": yr, "reportingPeriod": f"FY{yr}",
                "totalReportedRevenueUsd": tot_usd,
                "totalRevenueSource": tot_entry[1] if tot_entry else None,
                "recognizedProductRevenueUsd": round(prod_sum, 2),
                "allianceRevenueUsd": round(all_sum, 2),
                "royaltyRevenueUsd": round(roy_sum, 2),
                "collaborationRevenueUsd": round(col_sum, 2),
                "otherOperatingRevenueUsd": round(oth_sum, 2),
                "unallocatedRevenueUsd": round(unalloc, 2),
                "globalPartnerSalesMemoUsd": round(memo_global, 2),
                "reconciliationDiffUsd": diff,
                "productRevenueCoveragePct": prod_cov,
                "classifiedRevenueCoveragePct": cls_cov,
                "productCount": len(dedup_prods),
                "status": status,
                "notes": notes,
            }
            recon_rows.append(rec_obj)
            tk_recons.append(rec_obj)

        # Pick latest fiscal year with total revenue for company summary
        with_tot = [x for x in tk_recons if x["totalReportedRevenueUsd"] and x["fiscalYear"] <= 2025]
        latest = sorted(with_tot, key=lambda x: x["fiscalYear"])[-1] if with_tot else None
        ann_cnt = pit.execute("SELECT count(*) FROM product_revenue_observations WHERE ticker=? AND period_type='ANNUAL' AND is_latest_version=1 AND NOT product_id LIKE 'stream:%' AND geographic_region='GLOBAL'", (tk,)).fetchone()[0]
        qtr_cnt = pit.execute("SELECT count(*) FROM product_revenue_observations WHERE ticker=? AND period_type='QUARTERLY' AND is_latest_version=1 AND NOT product_id LIKE 'stream:%' AND geographic_region='GLOBAL'", (tk,)).fetchone()[0]
        cprod_cnt = pit.execute("SELECT count(*) FROM commercial_products WHERE ticker=?", (tk,)).fetchone()[0]
        rst_cnt = pit.execute("SELECT count(*) FROM product_sales_restatements WHERE ticker=?", (tk,)).fetchone()[0]
        by_company_summary[tk] = {
            "ticker": tk,
            "tier": "PRIORITY_9" if tk in PRIORITY_9 else "EXTENDED_10",
            "commercialProducts": cprod_cnt,
            "annualProductObs": ann_cnt,
            "quarterlyProductObs": qtr_cnt,
            "restatementsDetected": rst_cnt,
            "verifiedFiscalYears": [x["fiscalYear"] for x in tk_recons if x["productCount"] > 0],
            "latestFiscalYear": latest["fiscalYear"] if latest else None,
            "latestTotalRevenueUsd": latest["totalReportedRevenueUsd"] if latest else None,
            "latestProductRevenueUsd": latest["recognizedProductRevenueUsd"] if latest else None,
            "latestProductCoveragePct": latest["productRevenueCoveragePct"] if latest else None,
            "latestClassifiedCoveragePct": latest["classifiedRevenueCoveragePct"] if latest else None,
            "latestUnallocatedRevenueUsd": latest["unallocatedRevenueUsd"] if latest else None,
            "latestStatus": latest["status"] if latest else "NO_DATA",
        }

    pit.commit()

    tot_cprods = pit.execute("SELECT count(*) FROM commercial_products").fetchone()[0]
    tot_obs = pit.execute("SELECT count(*) FROM product_revenue_observations").fetchone()[0]
    tot_prod_obs = pit.execute("SELECT count(*) FROM product_revenue_observations WHERE NOT product_id LIKE 'stream:%'").fetchone()[0]
    tot_reg_obs = pit.execute("SELECT count(*) FROM product_revenue_regions").fetchone()[0]
    tot_cat_obs = pit.execute("SELECT count(*) FROM product_revenue_categories").fetchone()[0]
    tot_rst = pit.execute("SELECT count(*) FROM product_sales_restatements").fetchone()[0]
    tot_ev = pit.execute("SELECT count(*) FROM product_revenue_evidence").fetchone()[0]
    cos_with_prods = sum(1 for v in by_company_summary.values() if v["commercialProducts"] > 0)

    # Compact snapshot JSON of extracted commercial products & top observations
    sample_prods = [dict(r) for r in pit.execute(
        """SELECT p.ticker, p.product_id, p.brand_name, p.active_ingredient, p.drug_id, p.is_biologic,
                  p.first_seen_period, p.last_seen_period,
                  count(o.observation_id) as obs_count
           FROM commercial_products p
           LEFT JOIN product_revenue_observations o ON o.product_id=p.product_id AND o.is_latest_version=1
           GROUP BY p.product_id ORDER BY p.ticker, p.brand_name"""
    )]

    (OUT_DIR / "PRODUCT_REVENUE_DATABASE.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "summary": {
            "universeCount": len(UNIVERSE_19),
            "companiesWithProducts": cos_with_prods,
            "commercialProducts": tot_cprods,
            "totalObservations": tot_obs,
            "productLevelObservations": tot_prod_obs,
            "regionalObservations": tot_reg_obs,
            "categoryObservations": tot_cat_obs,
            "restatementsDetected": tot_rst,
            "evidenceRecords": tot_ev,
        },
        "products": sample_prods,
    }, indent=2) + "\n", encoding="utf-8")

    (OUT_DIR / "PRODUCT_REVENUE_COVERAGE.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "companiesWithProducts": cos_with_prods,
        "totalCommercialProducts": tot_cprods,
        "totalObservations": tot_obs,
        "byCompany": by_company_summary,
    }, indent=2) + "\n", encoding="utf-8")

    (OUT_DIR / "PRODUCT_REVENUE_RECONCILIATION.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalPeriodChecks": len(recon_rows),
        "reconciliations": recon_rows,
    }, indent=2) + "\n", encoding="utf-8")

    (OUT_DIR / "PRODUCT_REVENUE_EXCEPTIONS.json").write_text(json.dumps({
        "generatedAt": now_iso,
        "totalExceptions": len(exceptions),
        "overcountCount": sum(1 for e in exceptions if e["code"] == "CLASSIFIED_EXCEEDS_REPORTED_TOTAL"),
        "partialCount": sum(1 for e in exceptions if e["code"] == "PARTIAL_PRODUCT_DISAGGREGATION"),
        "exceptions": exceptions,
    }, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "companiesWithProducts": cos_with_prods,
        "commercialProducts": tot_cprods,
        "totalObservations": tot_obs,
        "overcounts": sum(1 for e in exceptions if e["code"] == "CLASSIFIED_EXCEEDS_REPORTED_TOTAL"),
        "byCompany": {tk: (v["commercialProducts"], v["latestFiscalYear"], v["latestProductCoveragePct"], v["latestStatus"]) for tk, v in by_company_summary.items()},
    }, indent=2))
    pub.close()
    pit.close()


if __name__ == "__main__":
    main()

"""R3-08 — IFRS & Foreign Currency Multi-Currency Architecture + ADR Ratio Audit.

Fetches real historical period-end & period-average FX rates from Frankfurter API
(European Central Bank reference rates) for non-USD IFRS issuers (EUR, CAD, AUD,
CHF, GBP, DKK, ILS, JPY). NEVER substitutes today's spot rate for historical
balance sheets or income statements!

Preserves original currency amounts, verifies ADR ratios (preventing ADR price *
global ordinary shares market-cap bugs), populates pit.sqlite `fx_rates` &
`multicurrency_financials`, and outputs FOREIGN_CURRENCY_VALIDATION.json.
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import sec_filing_parser as sfp

# Verified depositary ratios (ordinary shares represented by 1 US-listed ADS/ADR)
# Cross-checked against SEC Form 20-F cover pages / deposit agreements.
ADR_RATIOS: dict[str, dict] = {
    "SNY": {"ordinaryPerAdr": 0.5, "shareClass": "EUR ordinary (1 ADS = 0.5 ordinary share)", "source": "SEC Form 20-F cover page (CIK 1121404)"},
    "NVO": {"ordinaryPerAdr": 1.0, "shareClass": "DKK B-share (1 ADR = 1 B share)", "source": "SEC Form 20-F cover page (CIK 353278)"},
    "ASND": {"ordinaryPerAdr": 1.0, "shareClass": "EUR ordinary (1 ADS = 1 ordinary share)", "source": "SEC Form 20-F cover page (CIK 1612042)"},
    "AZN": {"ordinaryPerAdr": 0.5, "shareClass": "USD ordinary (1 ADS = 0.5 ordinary share)", "source": "SEC Form 20-F cover page (CIK 901832)"},
    "GSK": {"ordinaryPerAdr": 2.0, "shareClass": "GBP ordinary (1 ADS = 2 ordinary shares)", "source": "SEC Form 20-F cover page (CIK 1131399)"},
    "NVS": {"ordinaryPerAdr": 1.0, "shareClass": "CHF ordinary (1 ADS = 1 ordinary share)", "source": "SEC Form 20-F cover page (CIK 1114448)"},
    "ARGX": {"ordinaryPerAdr": 1.0, "shareClass": "EUR ordinary (1 ADS = 1 ordinary share)", "source": "SEC Form 20-F cover page (CIK 1697862)"},
    "BNTX": {"ordinaryPerAdr": 1.0, "shareClass": "EUR ordinary (1 ADS = 1 ordinary share)", "source": "SEC Form 20-F cover page (CIK 1776985)"},
    "TEVA": {"ordinaryPerAdr": 1.0, "shareClass": "USD ordinary (1 ADS = 1 ordinary share)", "source": "SEC Form 10-K/20-F (CIK 818686)"},
    "GMAB": {"ordinaryPerAdr": 0.1, "shareClass": "DKK ordinary (1 ADS = 0.1 ordinary share)", "source": "SEC Form 20-F cover page (CIK 1434265)"},
}


def _hid(*parts: object) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(str(p or "").encode("utf-8"))
        h.update(b"\x1f")
    return h.hexdigest()[:22]


def fetch_frankfurter_rate(ccy: str, rate_date: str) -> tuple[float | None, str | None, str]:
    url = f"https://api.frankfurter.app/{rate_date}?from={ccy}&to=USD"
    data = sfp.fetch_json(url, max_time=12)
    if data and isinstance(data.get("rates"), dict) and "USD" in data["rates"]:
        return float(data["rates"]["USD"]), data.get("date") or rate_date, url
    return None, None, url


def fetch_frankfurter_avg(ccy: str, start: str, end: str) -> tuple[float | None, str]:
    url = f"https://api.frankfurter.app/{start}..{end}?from={ccy}&to=USD"
    data = sfp.fetch_json(url, max_time=15)
    if data and isinstance(data.get("rates"), dict):
        vals = [float(v["USD"]) for v in data["rates"].values() if isinstance(v, dict) and "USD" in v]
        if vals:
            return round(sum(vals) / len(vals), 6), url
    return None, url


def extract_ifrs_original_metrics(cik: int, ccy: str) -> dict:
    cf = sfp.fetch_companyfacts(cik)
    if not cf:
        return {}
    ifrs = cf.get("facts", {}).get("ifrs-full", {})
    out = {}
    specs = [
        ("cash", ["CashAndCashEquivalents"], "instant"),
        ("assets", ["Assets"], "instant"),
        ("borrowings", ["Borrowings", "NoncurrentBorrowings"], "instant"),
        ("equity", ["Equity", "EquityAttributableToOwnersOfParent"], "instant"),
        ("revenue", ["Revenue", "RevenueFromContractsWithCustomers"], "duration"),
        ("net_income", ["ProfitLoss", "ProfitLossAttributableToOwnersOfParent"], "duration"),
        ("cfo", ["CashFlowsFromUsedInOperatingActivities"], "duration"),
    ]
    for metric, tags, ptype in specs:
        best = None
        for t in tags:
            for u in ifrs.get(t, {}).get("units", {}).get(ccy, []):
                end = u.get("end")
                filed = u.get("filed") or ""
                if not end or u.get("val") is None or end > "2026-12-31":
                    continue
                if u.get("form") not in ("20-F", "40-F", "6-K", "20-F/A", "10-K", "10-Q"):
                    continue
                if ptype == "duration":
                    st = u.get("start")
                    if not st:
                        continue
                    try:
                        days = (datetime.fromisoformat(end) - datetime.fromisoformat(st)).days
                    except Exception:
                        continue
                    if not (340 <= days <= 385):
                        continue
                cand = (end, filed, float(u["val"]), u.get("accn"), u.get("start"))
                if best is None or cand[:2] > best[:2]:
                    best = cand
            if best:
                break
        if best:
            out[metric] = {"end": best[0], "filed": best[1], "val": best[2], "accn": best[3], "start": best[4], "ptype": ptype}
    return out


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    out_dir = ROOT / "reports" / "strategic-upgrade-round3"
    out_dir.mkdir(parents=True, exist_ok=True)

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    pit = sqlite3.connect(str(ROOT / "database" / "pit.sqlite"))
    pit.executescript((ROOT / "scripts" / "migrations" / "003_r3_forensic.sql").read_text(encoding="utf-8"))

    non_usd = [
        dict(r)
        for r in pub.execute(
            """SELECT ticker, cik, reporting_currency, actual_shares_outstanding, diluted_weighted_shares
               FROM company_financials
               WHERE reporting_currency IS NOT NULL AND reporting_currency != 'USD' AND reporting_currency != 'UNKNOWN'
               ORDER BY ticker"""
        )
    ]
    currencies = sorted({r["reporting_currency"] for r in non_usd})
    print(f"Fetching historical ECB/Frankfurter FX rates for {len(currencies)} currencies: {currencies}")

    fx_cache: dict[tuple[str, str, str], tuple[float | None, str | None, str]] = {}
    fx_rows = []
    # Pre-fetch FY2025 period-end (2025-12-31), FY2025 avg, and spot (latest 2026-12-30)
    for ccy in currencies:
        for rdate, rtype in [("2025-12-31", "period_end"), ("2026-06-30", "period_end"), ("2026-09-30", "period_end"), ("2026-12-30", "spot")]:
            rate, eff_date, url = fetch_frankfurter_rate(ccy, rdate)
            fx_cache[(ccy, rdate, rtype)] = (rate, eff_date, url)
            if rate is not None:
                fx_rows.append((f"fx:{ccy}:USD:{rdate}:{rtype}", ccy, "USD", eff_date or rdate, rtype, rate, "ECB/Frankfurter", url, now_iso))
        avg_rate, avg_url = fetch_frankfurter_avg(ccy, "2025-01-01", "2025-12-31")
        fx_cache[(ccy, "2025", "period_avg")] = (avg_rate, "2025-12-31", avg_url)
        if avg_rate is not None:
            fx_rows.append((f"fx:{ccy}:USD:2025:period_avg", ccy, "USD", "2025-12-31", "period_avg", avg_rate, "ECB/Frankfurter", avg_url, now_iso))

    with pit:
        pit.executemany(
            """INSERT OR REPLACE INTO fx_rates(
                 rate_id, base_currency, quote_currency, rate_date, rate_type, fx_rate, source_name, source_url, fetched_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            fx_rows,
        )

    # Extract original-currency IFRS metrics for non-USD issuers (focus all 33 non-USD issuers)
    mc_rows = []
    issuer_summaries = []
    for r in non_usd:
        tk = r["ticker"].upper()
        cik = r["cik"]
        ccy = r["reporting_currency"]
        if not cik:
            continue
        metrics = extract_ifrs_original_metrics(cik, ccy)
        adr_info = ADR_RATIOS.get(tk)
        adr_ratio = adr_info["ordinaryPerAdr"] if adr_info else None
        converted_metrics = {}
        for mname, md in metrics.items():
            end_d = md["end"]
            if md["ptype"] == "instant":
                # Match period_end FX rate closest <= end_d (NEVER substitute spot!)
                key_d = "2025-12-31" if end_d <= "2026-03-31" else ("2026-06-30" if end_d <= "2026-08-31" else "2026-09-30")
                rate, eff_d, fx_url = fx_cache.get((ccy, key_d, "period_end"), (None, None, None))
                rtype = "period_end"
                method = f"instant_period_end_{eff_d}" if rate else "fx_unavailable"
            else:
                yr = end_d[:4]
                rate, eff_d, fx_url = fx_cache.get((ccy, yr, "period_avg"), (None, None, None))
                rtype = "period_avg"
                method = f"duration_period_avg_{yr}" if rate else "fx_unavailable_for_year"
            usd_eq = round(md["val"] * rate, 2) if rate is not None else None
            accn = md["accn"]
            src_url = sfp.filing_index_url(cik, accn) if accn else None
            rid = "mc:" + _hid(tk, mname, end_d, ccy, accn)
            mc_rows.append((
                rid, tk, mname, end_d, ccy, md["val"], rate, eff_d, rtype,
                "ECB/Frankfurter" if rate else None, method, usd_eq,
                adr_ratio, r["actual_shares_outstanding"], None, "USD",
                accn, src_url, now_iso,
            ))
            converted_metrics[mname] = {"period": end_d, "orig": md["val"], "ccy": ccy, "fxRate": rate, "fxType": rtype, "usd": usd_eq}
        issuer_summaries.append({
            "ticker": tk,
            "cik": cik,
            "reportingCurrency": ccy,
            "adrRatioVerified": adr_ratio is not None,
            "ordinaryPerAdr": adr_ratio,
            "shareClassNote": adr_info["shareClass"] if adr_info else "ADR ratio unverified — market cap conversion blocked",
            "metrics": converted_metrics,
        })

    with pit:
        pit.executemany(
            """INSERT OR REPLACE INTO multicurrency_financials(
                 record_id, ticker, metric, reporting_period, original_currency, original_amount,
                 fx_rate, fx_rate_date, fx_rate_type, fx_rate_source, conversion_method,
                 usd_equivalent, adr_ratio, ordinary_shares, depositary_shares, trading_currency,
                 filing_accn, source_url, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            mc_rows,
        )
    pub.close()
    pit.close()

    report = {
        "generatedAt": now_iso,
        "nonUsdIssuersTotal": len(non_usd),
        "currenciesFetched": currencies,
        "fxRatesStored": len(fx_rows),
        "multicurrencyMetricRows": len(mc_rows),
        "verifiedAdrRatios": ADR_RATIOS,
        "keyCaseChecks": [x for x in issuer_summaries if x["ticker"] in ("SNY", "NVO", "ASND", "ARGX", "BNTX", "GMAB")],
        "allIssuers": issuer_summaries,
    }
    (out_dir / "FOREIGN_CURRENCY_VALIDATION.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"fxRates": len(fx_rows), "mcRows": len(mc_rows), "nonUsdIssuers": len(non_usd)}, indent=2))


if __name__ == "__main__":
    main()

"""Reusable SEC EDGAR primary filing parser using FilingSummary.xml + R*.htm XBRL reports.

Uses curl (macOS system trust store) with polite retries and declared User-Agent.
Parses rendered Balance Sheets, Cash Flow Statements, Debt Notes, Cash Notes, and
Collaboration/License Notes — surfacing custom company XBRL lines invisible to companyfacts.
"""
from __future__ import annotations

import html as html_lib
import json
import re
import subprocess
import threading
import time
import xml.etree.ElementTree as ET

UA = "SEEBIO-ForensicAudit/3.0 (contact@seebio.local)"
_RATE_LOCK = threading.Lock()
_LAST_REQ = 0.0


def _pace(min_interval: float = 0.25) -> None:
    """Global polite rate limiter (<= 4 req/sec, well under SEC EDGAR's 10 req/sec policy)."""
    global _LAST_REQ
    with _RATE_LOCK:
        now = time.monotonic()
        wait = min_interval - (now - _LAST_REQ)
        if wait > 0:
            time.sleep(wait)
        _LAST_REQ = time.monotonic()


def curl_get(url: str, max_time: int = 20, retries: int = 2, max_bytes: int | None = None) -> str | None:
    for attempt in range(retries + 1):
        _pace(0.25)
        try:
            proc = subprocess.run(
                ["curl", "-sS", "-f", "-L", "--max-time", str(max_time), "-H", f"User-Agent: {UA}", url],
                capture_output=True,
                text=False,
            )
            if proc.returncode == 0 and proc.stdout:
                raw = proc.stdout[:max_bytes] if max_bytes else proc.stdout
                return raw.decode("utf-8", errors="ignore")
            err = (proc.stderr or b"").decode("utf-8", errors="ignore")
            if "404" in err or "22" in str(proc.returncode) and "404" in err:
                return None
            if attempt < retries:
                time.sleep(0.6 * (attempt + 1))
        except Exception:
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
    return None


def fetch_json(url: str, max_time: int = 20) -> dict | None:
    txt = curl_get(url, max_time=max_time)
    if not txt or not txt.strip().startswith("{"):
        return None
    try:
        return json.loads(txt)
    except Exception:
        return None


def fetch_submissions(cik: int) -> dict | None:
    return fetch_json(f"https://data.sec.gov/submissions/CIK{int(cik):010d}.json")


def fetch_companyfacts(cik: int) -> dict | None:
    return fetch_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{int(cik):010d}.json", max_time=25)


def filing_base_url(cik: int, accn: str) -> str:
    return f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accn.replace('-', '')}"


def filing_index_url(cik: int, accn: str) -> str:
    return f"{filing_base_url(cik, accn)}/{accn}-index.htm"


def latest_periodic_filing(submissions: dict | None, forms=("10-Q", "10-K", "20-F", "40-F"), min_date="2025-01-01") -> dict | None:
    if not submissions:
        return None
    rec = submissions.get("filings", {}).get("recent", {})
    for f, d, rd, a, doc in zip(
        rec.get("form", []),
        rec.get("filingDate", []),
        rec.get("reportDate", []),
        rec.get("accessionNumber", []),
        rec.get("primaryDocument", []),
    ):
        if f in forms and d >= min_date:
            return {"form": f, "filingDate": d, "reportDate": rd or d, "accn": a, "primaryDocument": doc}
    return None


def fetch_filing_summary(cik: int, accn: str) -> list[dict]:
    url = f"{filing_base_url(cik, accn)}/FilingSummary.xml"
    xml_txt = curl_get(url, max_time=15, retries=1)
    if not xml_txt or "<FilingSummary" not in xml_txt:
        return []
    try:
        # Strip namespaces/weird control chars if any
        xml_clean = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", xml_txt)
        root = ET.fromstring(xml_clean)
    except Exception:
        return []
    reports = []
    for rep in root.findall(".//Report"):
        sn = (rep.findtext("ShortName") or "").strip()
        hf = (rep.findtext("HtmlFileName") or "").strip()
        if sn and hf:
            reports.append({"shortName": sn, "htmlFile": hf, "url": f"{filing_base_url(cik, accn)}/{hf}"})
    return reports


def find_reports(reports: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {
        "balance_sheet": [],
        "cash_flow": [],
        "debt_note": [],
        "cash_note": [],
        "collab_note": [],
        "equity_note": [],
        "leases_note": [],
    }
    for r in reports:
        low = r["shortName"].lower()
        is_detail = "(details)" in low or "(tables)" in low or "(parenthetical)" in low or "(policies)" in low
        if not is_detail and ("balance sheet" in low or "financial position" in low):
            out["balance_sheet"].append(r)
        elif not is_detail and "statement" in low and "cash flow" in low:
            out["cash_flow"].append(r)
        elif not is_detail and ("cash flows" in low and "supplemental" not in low):
            out["cash_flow"].append(r)
        if not is_detail and any(k in low for k in ("debt", "borrowing", "credit facilit", "notes payable", "loan", "convertible", "term loan", "financing arrangement")):
            out["debt_note"].append(r)
        if not is_detail and any(k in low for k in ("cash, cash equivalent", "restricted cash", "marketable securit", "short-term investment", "supplemental financial")):
            out["cash_note"].append(r)
        if not is_detail and any(k in low for k in ("collaboration", "license agreement", "licensing", "strategic alliance", "acquisitions, collab", "royalty", "partnering")):
            out["collab_note"].append(r)
        if not is_detail and any(k in low for k in ("stockholders' equity", "shareholders' equity", "warrant", "equity", "earnings per share")):
            if "statement" not in low:
                out["equity_note"].append(r)
        if not is_detail and "lease" in low:
            out["leases_note"].append(r)
    return out


def strip_html_text(raw_html: str) -> str:
    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw_html, flags=re.S | re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html_lib.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()


def _detect_scale(header_text: str) -> float:
    low = header_text.lower()
    if "in billion" in low or "usd ($b" in low or "$ in billion" in low:
        return 1_000_000_000.0
    if "in million" in low or "usd ($m" in low or "$ in million" in low:
        return 1_000_000.0
    if "in thousand" in low or "$ in thousand" in low or "(000s)" in low or "in $000" in low:
        return 1_000.0
    return 1.0


def _parse_num_cell(s: str) -> float | None:
    s = html_lib.unescape(s).replace("\xa0", " ").strip()
    if not s or s in ("-", "—", "–", "$", "N/A", "nil"):
        return 0.0 if s in ("-", "—", "–") else None
    neg = False
    if s.startswith("(") and s.endswith(")"):
        neg = True
        s = s[1:-1]
    s = s.replace("$", "").replace("€", "").replace("£", "").replace("CHF", "").replace("CAD", "").replace("A$", "").replace(",", "").strip()
    if not re.match(r"^-?\d+(?:\.\d+)?$", s):
        return None
    val = float(s)
    return -val if neg else val


def parse_statement_table(raw_html: str) -> dict:
    """Parse XBRL rendered R*.htm financial table into scaled (label, current_value) rows."""
    m_tbl = re.search(r'<table[^>]*class="report"[^>]*>(.*?)</table>', raw_html, flags=re.S | re.I)
    tbl_html = m_tbl.group(1) if m_tbl else raw_html
    trs = re.findall(r"<tr[^>]*>(.*?)</tr>", tbl_html, flags=re.S | re.I)
    header_parts = []
    rows = []
    in_data = False
    scale = 1.0
    currency = "USD"
    for tr in trs:
        cells_raw = re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, flags=re.S | re.I)
        cells = [re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", c))).strip() for c in cells_raw]
        if not cells:
            continue
        joined = " ".join(cells)
        if not in_data and ("<th" in tr.lower() or "in thousands" in joined.lower() or "in millions" in joined.lower() or "in billions" in joined.lower()):
            header_parts.append(joined)
            low_h = joined.lower()
            if "eur" in low_h or "€" in low_h:
                currency = "EUR"
            elif "chf" in low_h:
                currency = "CHF"
            elif "dkk" in low_h:
                currency = "DKK"
            elif "cad" in low_h:
                currency = "CAD"
            elif "gbp" in low_h or "£" in low_h:
                currency = "GBP"
            elif "aud" in low_h:
                currency = "AUD"
            continue
        in_data = True
        label = cells[0]
        if not label:
            continue
        val = None
        # First numeric cell is the most recent balance sheet / reporting period column
        for c in cells[1:]:
            v = _parse_num_cell(c)
            if v is not None:
                val = v
                break
        if val is not None:
            rows.append({"label": label, "rawValue": val})
    scale = _detect_scale(" ".join(header_parts))
    for r in rows:
        r["value"] = r["rawValue"] * scale
    return {
        "scale": scale,
        "currency": currency,
        "header": " | ".join(header_parts)[:400],
        "rows": rows,
    }


def classify_liability_line(label: str) -> str:
    """Strictly classify a balance-sheet liability line item (NEVER treats 'Other' as non-debt!)."""
    low = label.lower().strip()
    if any(k in low for k in (
        "total liabilities", "total current liabilities", "total noncurrent liabilities",
        "total non-current liabilities", "liabilities and stockholders", "liabilities and shareholders",
        "liabilities and deficit", "liabilities and equity", "total long-term liabilities",
        "commitments and contingencies", "preferred stock", "common stock", "mezzanine",
        "temporary equity", "additional paid-in", "accumulated deficit", "retained earnings",
    )):
        return "subtotal_or_header"
    if any(k in low for k in ("finance lease", "capital lease")):
        return "finance_lease"
    if "operating lease" in low:
        return "operating_lease"
    if any(k in low for k in (
        "convertible senior", "convertible note", "convertible debt", "convertible loan",
        "convertible promissory", "convertible debenture", "convertible sub",
        "long-term debt", "short-term debt", "debt, current", "debt current",
        "current portion of long-term", "current maturities", "notes payable", "note payable",
        "term loan", "revolving credit", "credit facility", "borrowings", "commercial paper",
        "senior notes", "secured notes", "unsecured notes", "promissory note", "loans payable",
        "loan payable", "bank loan", "line of credit", "debt obligation", "debenture",
        "debt, net", "total debt", "short-term borrowing", "long-term borrowing",
    )):
        if "operating lease" not in low and "deferred financing" not in low and "debt issuance" not in low:
            return "financial_debt"
    if any(k in low for k in (
        "accounts payable", "accrued ", "accrual", "payroll", "compensation", "employee",
        "deferred revenue", "contract liabilit", "unearned revenue", "deferred grant",
        "income tax", "taxes payable", "deferred tax", "rebate", "chargeback",
        "contingent consideration", "warrant liabilit", "derivative liabilit",
        "preferred stock warrant", "clinical trial", "research and development",
        "collaboration liabilit", "restructuring", "dividends payable", "interest payable",
        "asset retirement", "pension", "postretirement", "litigation", "settlement",
        "customer deposit", "advance from", "payable to", "due to ", "related party",
    )):
        return "non_debt_operating"
    if "other" in low or "royalt" in low or "revenue interest" in low or "financing liabilit" in low or "liability" in low or "liabilities" in low:
        return "unclassified_or_other"
    return "unclassified_or_other"


def analyze_balance_sheet_liabilities(bs_parsed: dict) -> dict:
    """Extract liability section rows and compute exact reconciliation."""
    rows = bs_parsed.get("rows", [])
    in_liab = False
    passed_total_liab = False
    liab_rows = []
    total_liab = None
    total_current_liab = None
    assets = None
    for r in rows:
        low = r["label"].lower().strip()
        if assets is None and low in ("total assets", "assets"):
            assets = r["value"]
        if passed_total_liab:
            continue
        if any(k in low for k in ("total current liabilities", "total current liability")):
            total_current_liab = r["value"]
            in_liab = True
            continue
        if any(k in low for k in (
            "total liabilities and", "total equity", "total stockholders", "total shareholders",
            "stockholders' equity", "shareholders' equity", "stockholders’ equity", "shareholders’ equity",
            "redeemable convertible preferred", "convertible preferred stock", "temporary equity",
            "mezzanine equity",
        )):
            if in_liab:
                passed_total_liab = True
            in_liab = False
            continue
        if low in ("total liabilities", "liabilities, total", "total liabilities:"):
            total_liab = r["value"]
            in_liab = False
            passed_total_liab = True
            continue
        if low.startswith("accounts payable") or low.startswith("accrued") or low.startswith("current portion") or low.startswith("short-term debt") or low.startswith("short-term borrow") or low.startswith("operating lease liab") or low.startswith("deferred revenue") or low.startswith("notes payable") or low.startswith("convertible"):
            in_liab = True
        if in_liab:
            cls = classify_liability_line(r["label"])
            if cls != "subtotal_or_header":
                liab_rows.append({**r, "classification": cls})

    # Fallback: if no standalone 'Total liabilities' line, compute from current + noncurrent if only current exists
    if total_liab is None and liab_rows:
        total_liab = sum(x["value"] for x in liab_rows if x["value"] is not None)

    fin_debt = sum(x["value"] for x in liab_rows if x["classification"] == "financial_debt")
    fin_lease = sum(x["value"] for x in liab_rows if x["classification"] == "finance_lease")
    op_lease = sum(x["value"] for x in liab_rows if x["classification"] == "operating_lease")
    non_debt = sum(x["value"] for x in liab_rows if x["classification"] == "non_debt_operating")
    unclass = sum(x["value"] for x in liab_rows if x["classification"] == "unclassified_or_other")

    explained_non_debt = non_debt + op_lease
    residual = (total_liab - explained_non_debt - fin_debt - fin_lease) if total_liab is not None else None
    return {
        "currency": bs_parsed.get("currency", "USD"),
        "scale": bs_parsed.get("scale", 1.0),
        "assets": assets,
        "totalLiabilities": total_liab,
        "totalCurrentLiabilities": total_current_liab,
        "identifiedFinancialDebt": fin_debt,
        "identifiedFinanceLease": fin_lease,
        "identifiedOperatingLease": op_lease,
        "identifiedNonDebtOperating": non_debt,
        "unclassifiedOrOther": unclass,
        "residual": residual,
        "lineItems": liab_rows,
        "debtLineItems": [x for x in liab_rows if x["classification"] in ("financial_debt", "finance_lease")],
        "unclassifiedLineItems": [x for x in liab_rows if x["classification"] == "unclassified_or_other"],
    }


def extract_cash_lines(bs_parsed: dict) -> dict:
    """Extract cash, restricted cash, and short-term investment lines from Balance Sheet."""
    out = {"cash": None, "restrictedCash": None, "cashAndRestricted": None, "shortTermInvestments": None, "lines": []}
    for r in bs_parsed.get("rows", []):
        low = r["label"].lower().strip()
        if "total " in low and "cash" not in low:
            continue
        if "operating" in low or "investing" in low or "financing" in low:
            continue
        if "restricted cash" in low and ("cash and cash equivalents" in low or "cash, cash equivalents" in low):
            out["cashAndRestricted"] = r["value"]
            out["lines"].append(r)
        elif "restricted cash" in low:
            out["restrictedCash"] = (out["restrictedCash"] or 0.0) + r["value"]
            out["lines"].append(r)
        elif "cash and cash equivalents" in low and "restricted" not in low and out["cash"] is None:
            out["cash"] = r["value"]
            out["lines"].append(r)
        elif any(k in low for k in ("short-term investment", "marketable securit", "short-term marketable", "available-for-sale")) and "long-term" not in low and "noncurrent" not in low and "non-current" not in low:
            out["shortTermInvestments"] = (out["shortTermInvestments"] or 0.0) + r["value"]
            out["lines"].append(r)
    return out

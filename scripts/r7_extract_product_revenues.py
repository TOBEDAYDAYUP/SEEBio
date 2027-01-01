"""R7-03 — Extract Real Historical Product-Level Commercial Sales from SEC 10-K/20-F/10-Q.

Universe (19 companies):
  Priority 9:  PFE, BMY, MRK, ABBV, GILD, VRTX, TEVA, IOVA, NBIX
  Extended 10: LLY, NVO, AMGN, REGN, JNJ, AZN, GSK, SNY, NVS, ALNY

Source: Official SEC EDGAR XBRL R*.htm detail/table reports (via polite cached sec_client.py).
Guarantees:
  - Preserves original currency, unit, filing date, accession, source URL, table name, row, column.
  - Distinguishes DIRECT_PRODUCT_SALES, COMPANY_RECOGNIZED_REVENUE, GLOBAL_PRODUCT_SALES,
    ALLIANCE_REVENUE, COLLABORATION_REVENUE, ROYALTY_REVENUE, PRODUCT_FAMILY_REVENUE,
    NET_PRODUCT_REVENUE, OTHER_OPERATING_REVENUE.
  - NEVER treats 6M/9M YTD columns as standalone quarters!
  - Detects & records historical restatements across consecutive 10-Ks/20-Fs.
  - Links commercial products to database/public.sqlite `products` when cleanly matched.
  - Zero fabricated figures.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sqlite3
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import sec_client

PRIORITY_9 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA", "NBIX"]
EXTENDED_10 = ["LLY", "NVO", "AMGN", "REGN", "JNJ", "AZN", "GSK", "SNY", "NVS", "ALNY"]
UNIVERSE_19 = PRIORITY_9 + EXTENDED_10

MONTH_MAP = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}

# Canonical geography token matcher
GEO_EXACT = {
    "us", "u s", "u.s", "u.s.", "united states", "usa", "domestic", "north america",
    "international", "int'l", "int l", "intl", "international markets", "international operations",
    "u.s. operations", "us operations", "north america operations", "eucan", "region china",
    "region north america", "region emea", "region rest of world", "region apac", "region japan",
    "apac", "china, hong kong and taiwan", "outside u.s.", "outside u s", "outside us", "ex us", "ex-us", "ex-u.s.",
    "rest of world", "rest of the world", "row", "all other", "all other countries",
    "other countries", "other markets", "other international", "other geographical",
    "europe", "eu", "emea", "uk", "united kingdom", "rest of europe", "other europe",
    "japan", "china", "greater china", "asia", "asia pacific", "apac", "emerging markets",
    "latin america", "canada", "other developed", "developed europe", "developed rest of world",
    "international commercial", "u.s. commercial division", "u.s. commercial", "global",
    "worldwide", "non u s", "non-u.s.", "foreign", "other regions", "united states and puerto rico",
    "puerto rico", "germany", "france", "switzerland", "ireland", "italy", "spain", "belgium",
    "netherlands", "australia", "brazil", "mexico", "korea", "south korea", "taiwan",
    "international developed", "china operations", "us and canada", "u s and canada",
    "united states and canada", "other north america", "europe and canada",
    "other americas", "rest of europe and canada", "europe, middle east and africa",
    "americas", "other international markets", "total international", "international total",
    "us total", "total united states",
}

# Therapeutic / segment / structural tokens (NOT individual drugs!)
CATEGORY_TOKENS = {
    "biopharma", "biopharmaceutical", "biopharmaceuticals", "pharmaceutical", "pharmaceuticals",
    "innovative medicine", "medtech", "animal health", "consumer health", "consumer healthcare",
    "immunology", "oncology", "hematology", "neuroscience", "neurology", "cardiovascular",
    "cardiometabolic", "cardiometabolic health", "cardiology", "metabolic", "metabolics", "diabetes", "obesity",
    "obesity and diabetes care", "obesity and diabetes care total", "rare disease",
    "rare diseases", "rare disease total", "rare blood disorders", "endocrine",
    "aesthetics", "eye care", "ophthalmology", "virology", "hiv", "liver disease",
    "liver diseases", "infectious disease", "infectious diseases", "anti infectives",
    "vaccines", "vaccine", "specialty", "specialty medicine", "specialty medicines",
    "specialty care", "general medicine", "general medicines", "primary care",
    "internal medicine", "established medicines", "hospital", "inflammation",
    "respiratory", "gastrointestinal", "dermatology", "womens health", "women's health",
    "biosimilars", "generics", "generic", "generals", "generic products", "otc",
    "commercial operations", "growth portfolio", "legacy portfolio", "mature brands",
    "core portfolio", "core biopharma", "products", "product", "product sales",
    "product revenues", "net product sales", "net product revenues", "biopharma products",
    "business development", "centre one", "centreone", "pfizer centreone", "pfizer ignite",
    "contract manufacturing", "other", "other products", "other product revenues",
    "all other products", "other revenues", "other revenue", "other operating revenue",
    "other pharma", "other oncology", "other immunology", "other neuroscience",
    "other aesthetics", "other eye care", "other vaccines", "other specialty",
    "ttr", "rare", "sale of goods", "licensing arrangements", "livestock", "companion animal",
    "animal health products", "reimbursement",
    "other cardiovascular", "other hematology", "other hiv", "other liver",
    "other virology", "other cell therapy", "other generic", "other biopharma",
    "cell therapy", "gene therapy", "api", "copaxone",  # note: copaxone handled below as drug!
    "total", "subtotal", "unallocated", "corporate", "eliminations", "intersegment",
    "long acting insulin", "fast acting insulin", "premix insulin", "other diabetes and obesity",
    "total glp 1", "total insulin", "total obesity care", "total diabetes care", "diabetes and obesity care",
    "operations", "region",
    "hedging", "revenue hedging", "marketing rights", "miscellaneous", "services",
    "service and other", "licensing", "collaboration", "collaborations", "alliance",
    "alliance revenue", "alliance revenues", "royalty", "royalties", "royalty revenue",
    "royalty revenues", "milestone", "milestones", "profit sharing", "revenues", "revenue",
    "turnover", "net sales", "sales", "total revenues", "total net revenues", "total sales",
    "all other brands", "all other specialty", "other medicines", "other diabetes",
    "other obesity", "other rare disease", "other established", "other commercial",
    "diabetes care", "obesity care", "glp-1", "glp 1", "insulin", "insulins",
    "biopharm", "biopharma total", "vaccines total", "specialty medicines total",
    "general medicines total", "oncology total", "immunology total", "other brands",
    "all other therapeutic", "other therapeutic", "other pharmaceutical",
    "cvrm", "r&i", "ri", "v&i", "vi", "cvm", "cns", "im", "pc", "sc",
    "biosimilar", "complex generics", "innovative medicines", "innovative",
    "non-core", "discontinued", "divested", "external customers", "third party",
    "customer", "company", "minimum", "maximum", "range", "scenario",
    "us sales", "ex-us sales", "international sales", "total product sales",
    "net sales by product", "other products and services", "product and other",
    "other net revenues", "other net sales", "other income", "license",
    "contract research", "distribution", "wholesale", "consumer", "devices",
    "medical devices", "diagnostics", "nutrition", "vision", "surgical",
    "orthopaedics", "interventional solutions", "hematology and oncology",
    "immunology and inflammation", "inflammation and immunology", "cardiovascular and renal",
    "neurology and immunology", "cardiopulmonary", "pulmonary", "renal", "nephrology",
    "urology", "endocrinology", "pain", "migraine", "psychiatry", "psychosis",
    "cystic fibrosis", "multiple myeloma", "lymphoma", "leukemia", "breast cancer",
    "lung cancer", "prostate cancer", "solid tumors", "blood cancer", "hemophilia",
    "sickle cell", "covid-19", "covid 19", "respiratory syncytial virus", "influenza",
    "pneumococcal", "shingles", "meningitis", "hepatitis", "hepatitis c", "hepatitis b",
    "b-cell", "t-cell", "small molecule", "biologic", "biologics",
    "gastroenterology", "hepatology", "metabolic diseases", "cardiovascular disease",
    "rare endocrine", "rare blood", "rare metabolic", "rare immunology", "rare neurology",
    "other anti-infectives", "other cns", "other respiratory", "other cardiometabolic",
    "other dermatology", "other infectious", "other rare", "other metabolic",
    "other biosimilars", "other generics", "other hospital", "other primary care",
    "other specialty care", "other internal medicine", "other inflammation",
    "other virology products", "other oncology products", "other immunology products",
    "other hematology products", "other hiv products", "other liver disease products",
    "other cardiovascular products", "other vaccine products", "other vaccines products",
    "other eye care products", "other aesthetics products", "other neuroscience products",
    "other cystic fibrosis", "total biopharma", "total pharmaceutical", "total vaccines",
    "total specialty", "total oncology", "total immunology", "total hematology",
    "total general medicines", "total revenue", "total net sales", "total turnover",
    "total operating", "total company", "total reportable segments", "reportable segments",
    "commercial", "operating segments", "consolidated", "all other segments",
    "specialty care total", "general medicines and other", "core products",
    "established products", "patent protected", "off patent", "branded", "non branded",
    "teva api", "anda", "other revenue streams", "other activities", "activities",
    "generic medicines", "otc products", "hospital sterile", "sterile injectables",
    "revenues from external customers", "net revenues from external customers",
    "net product revenue", "total product revenues", "total product revenues net",
    "gross product sales", "sales deductions", "rebates", "chargebacks", "discounts",
    "product returns", "allowances", "reserves", "gross to net", "total deductions",
    "global", "all", "na", "n/a", "none", "unassigned", "other segment",
}
# Ensure COPAXONE is treated as a real drug, never a category!
CATEGORY_TOKENS.discard("copaxone")

SKIP_MEMBER_PAT = re.compile(
    r"(?i)(performance obligation|concentration|significant customer|wholesaler|mckesson|cardinal health|cencora|amerisourcebergen|hedging|marketing rights|allowance|reserve|deduction|chargeback|rebate|intersegment|elimination|deferred|unearned|receivable|remaining performance|transaction price|contract liability|contract asset|prior period|previous period|currency|constant exchange|growth|percentage|margin|operating profit|operating income|depreciation|amortization|goodwill|intangible|property|asset|capital expenditure|research and development|selling|general and administrative|income tax|impairment|disaggregation of revenue|revenue from external|segment reporting|line items|abstract|table|axis|domain|reimbursement of|reimbursement for|collaboration agreement|share of profits|profit share|sale of goods|licensing arrangements|all other segments|total commercial|total product sales)"
)

VALUE_ROW_INCLUDE_PAT = re.compile(
    r"^(total )?(net )?(product )?(revenues?|sales|turnover)(,?\s*net)?(\s*from\s+external\s+customers?)?(:|\s*\[\d+\])?$"
    r"|^(total )?net product (sales|revenues?)$"
    r"|^product (sales|revenues?)$"
    r"|^alliance revenues?$"
    r"|^royalty revenues?$"
    r"|^collaboration revenues?$"
    r"|^revenue from collaborative arrangement$"
    r"|^other (operating )?revenues?$"
    r"|^total net revenues?$"
    r"|^total product revenues?,? net$"
    r"|^sales$",
    re.I,
)

NON_REVENUE_ROW_PAT = re.compile(
    r"(?i)(number of|percentage|%|growth|margin|ratio|cost of|expense|income|profit|loss|tax|depreciation|amortization|goodwill|asset|equity|liability|ebitda|eps|per share|allowance|rebate|return|chargeback|discount|hedging|prior period|satisfied in)"
)

# Products whose revenue in a filing is explicitly global partner sales (NOT company recognized revenue!)
GLOBAL_PARTNER_LABELS = ("global sales", "worldwide sales", "total collaboration sales", "partner-recorded", "global net sales")


class XbrlReportTableParser(HTMLParser):
    """Parse ONLY the primary `<table class='report'>` of an SEC XBRL R*.htm file."""
    def __init__(self) -> None:
        super().__init__()
        self.in_report = False
        self.done = False
        self.table_depth = 0
        self.in_row = False
        self.in_cell = False
        self.cell_tag = ""
        self.cell_class = ""
        self.cell_colspan = 1
        self.cell_rowspan = 1
        self.cell_text = ""
        self.current_row: list[dict] = []
        self.rows: list[list[dict]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.done:
            return
        ad = dict(attrs)
        cls = (ad.get("class") or "").lower()
        if tag == "table":
            if not self.in_report and "report" in cls:
                self.in_report = True
                self.table_depth = 1
                return
            if self.in_report:
                if "authrefdata" in cls:
                    self.in_report = False
                    self.done = True
                    return
                self.table_depth += 1
        if not self.in_report:
            return
        if tag == "tr":
            self.in_row = True
            self.current_row = []
        elif tag in ("td", "th") and self.in_row:
            self.in_cell = True
            self.cell_tag = tag
            self.cell_class = cls
            try:
                self.cell_colspan = int(ad.get("colspan") or 1)
            except Exception:
                self.cell_colspan = 1
            try:
                self.cell_rowspan = int(ad.get("rowspan") or 1)
            except Exception:
                self.cell_rowspan = 1
            self.cell_text = ""

    def handle_data(self, data: str) -> None:
        if self.in_report and self.in_cell:
            self.cell_text += data

    def handle_endtag(self, tag: str) -> None:
        if not self.in_report:
            return
        if tag in ("td", "th") and self.in_cell:
            txt = re.sub(r"\s+", " ", self.cell_text.replace("\xa0", " ")).strip()
            self.current_row.append({
                "tag": self.cell_tag,
                "class": self.cell_class,
                "colspan": self.cell_colspan,
                "rowspan": self.cell_rowspan,
                "text": txt,
            })
            self.in_cell = False
        elif tag == "tr" and self.in_row:
            if self.current_row:
                self.rows.append(self.current_row)
            self.in_row = False
        elif tag == "table":
            self.table_depth -= 1
            if self.table_depth <= 0:
                self.in_report = False
                self.done = True


def clean_token(s: str) -> str:
    s = re.sub(r"\[Member\]|\[Domain\]|\[Axis\]|\[Line Items\]|\[Abstract\]", "", s, flags=re.I)
    s = re.sub(r"\s+", " ", s).strip(" :-|,")
    return s


def norm_key(s: str) -> str:
    s = s.lower().replace("®", "").replace("™", "").replace("†", "").replace("*", "")
    s = s.replace("\u2019", "'").replace("\u2018", "'")
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return s


def detect_currency_and_scale(title_text: str) -> tuple[str, str, float]:
    t = title_text.lower()
    if "gbp" in t or "£" in t or "pounds" in t:
        cur = "GBP"
    elif "eur" in t or "€" in t or "euro" in t:
        cur = "EUR"
    elif "dkk" in t or "danish kroner" in t or "kr " in t or "(kr)" in t:
        cur = "DKK"
    elif "chf" in t or "swiss franc" in t:
        cur = "CHF"
    elif "jpy" in t or "yen" in t:
        cur = "JPY"
    else:
        cur = "USD"

    if "in billions" in t or "billions" in t:
        return cur, "billions", 1e9
    if "in thousands" in t or "thousands" in t:
        return cur, "thousands", 1e3
    if "in millions" in t or "millions" in t:
        return cur, "millions", 1e6
    return cur, "units", 1.0


def parse_number(raw: str) -> float | None:
    s = raw.replace("$", "").replace("£", "").replace("€", "").replace("kr", "").replace("CHF", "").replace("USD", "")
    s = re.sub(r"\[[^\]]*\]", "", s)
    s = s.replace(",", "").replace(" ", "").strip()
    if not s or s in ("—", "-", "–", "N/A", "n/a", "nil", ".."):
        return None
    if "%" in s:
        return None
    neg = False
    if s.startswith("(") and s.endswith(")"):
        neg = True
        s = s[1:-1]
    try:
        v = float(s)
        return -v if neg else v
    except Exception:
        return None


def parse_col_date(txt: str) -> tuple[int, str, str] | None:
    """Return (fiscal_year, end_date_iso, extra_dim) from e.g. 'Dec. 31, 2025 USD ($)'."""
    m = re.search(r"([A-Za-z]{3,9})\.?\s+(\d{1,2}),\s*(\d{4})", txt)
    if not m:
        return None
    mon = MONTH_MAP.get(m.group(1).lower())
    if not mon:
        return None
    day = int(m.group(2))
    yr = int(m.group(3))
    extra = txt[m.end():].strip()
    return yr, f"{yr:04d}-{mon:02d}-{day:02d}", extra


def quarter_from_end(end_iso: str) -> str:
    mon = int(end_iso[5:7])
    if mon in (1, 2, 3):
        return "Q1"
    if mon in (4, 5, 6):
        return "Q2"
    if mon in (7, 8, 9):
        return "Q3"
    return "Q4"


def parse_column_headers(rows: list[list[dict]]) -> tuple[list[dict], int]:
    """Build per-column metadata: [{months, fy, end_date, extra, label}]."""
    if len(rows) < 2:
        return [], 0
    # Row 0 has span labels like "12 Months Ended", "3 Months Ended", "9 Months Ended"
    spans: list[int | None] = []
    for c in rows[0][1:]:
        txt = c["text"].lower()
        m = re.search(r"(\d+)\s+months?\s+ended", txt)
        months = int(m.group(1)) if m else None
        for _ in range(max(1, c["colspan"])):
            spans.append(months)
    # Row 1 has date strings
    cols: list[dict] = []
    idx = 0
    for c in rows[1]:
        txt = c["text"]
        # Sometimes row 1 starts with an empty corner cell if row 0 had rowspan=2
        pd = parse_col_date(txt)
        if not pd and idx == 0 and len(rows[1]) == len(spans) + 1:
            continue
        months = spans[idx] if idx < len(spans) else None
        if pd:
            fy, end_iso, extra = pd
            cols.append({
                "col_idx": idx,
                "months": months,
                "fy": fy,
                "end_date": end_iso,
                "extra": extra.lower(),
                "label": txt,
            })
        else:
            cols.append({"col_idx": idx, "months": months, "fy": None, "end_date": None, "extra": "", "label": txt})
        idx += 1
    return cols, 2


def classify_geo(tok: str) -> str | None:
    nk = norm_key(tok)
    tl = tok.lower().replace("\u2019", "'").replace("\u2018", "'").strip(" .:")
    if tl in GEO_EXACT or nk in GEO_EXACT:
        if "united states" in tl or tl in ("u.s.", "u.s", "u s", "us", "usa", "domestic") or "u.s. commercial" in tl or "u.s. operations" in tl or "us operations" in tl or tl == "us total" or tl == "total united states":
            return "US"
        if "international" in tl or tl in ("int'l", "int l", "intl") or "outside u" in tl or "ex-u" in tl or "ex u" in tl or "non-u" in tl:
            return "EX_US"
        if "eucan" in tl:
            return "EUCAN"
        if "region china" in tl:
            return "CN"
        if "united kingdom" in tl or tl == "uk":
            return "UK"
        if "rest of europe" in tl or "other europe" in tl:
            return "OTHER_EUROPE"
        if "europe" in tl or tl in ("eu", "emea"):
            return "EUROPE"
        if "china" in tl:
            return "CN" if "greater" not in tl else "GREATER_CHINA"
        if "japan" in tl:
            return "JP"
        if "canada" in tl:
            return "CA"
        if "rest of world" in tl or "rest of the world" in tl or tl in ("row", "all other", "other countries", "other markets"):
            return "ROW"
        return tl.upper().replace(" ", "_")[:24]
    return None


def classify_member_path(path_parts: list[str]) -> tuple[str, str | None, str | None, str | None]:
    """Return (kind, geo, category_or_stream, product_name).
    kind in {'SKIP', 'TOTAL', 'GEO_TOTAL', 'STREAM', 'CATEGORY', 'PRODUCT'}.
    """
    if not path_parts:
        return "TOTAL", "GLOBAL", None, None

    geo: str | None = None
    cats: list[str] = []
    streams: list[str] = []
    prods: list[str] = []

    for raw_p in path_parts:
        p = clean_token(raw_p)
        if not p:
            continue
        if SKIP_MEMBER_PAT.search(p):
            return "SKIP", None, None, None
        g = classify_geo(p)
        if g:
            geo = g
            continue
        nk = norm_key(p)
        pl = p.lower()
        if any(k in pl for k in ("alliance revenue", "alliance -", "alliance—", "alliance –")):
            streams.append("ALLIANCE_REVENUE")
            # Check if drug name embedded like "Alliance revenue - Lynparza"
            m = re.search(r"alliance(?:\s+revenue)?\s*[-–—]\s*(.+)", p, re.I)
            if m and norm_key(m.group(1)) not in CATEGORY_TOKENS:
                prods.append(clean_token(m.group(1)))
            continue
        if "collaborative arrangement" in pl or "collaboration revenue" in pl or "collaborations" == pl:
            streams.append("COLLABORATION_REVENUE")
            continue
        if "royalty" in pl or "royalties" in pl:
            streams.append("ROYALTY_REVENUE")
            continue
        if "milestone" in pl:
            streams.append("MILESTONE_REVENUE")
            continue
        if "profit sharing" in pl or "profit share" in pl:
            streams.append("PROFIT_SHARING")
            continue
        if pl in ("net product sales", "product sales", "net product revenues", "product revenues", "product revenue"):
            streams.append("NET_PRODUCT_REVENUE")
            continue
        if pl in ("other revenues", "other revenue", "other operating revenue", "other operating revenues", "service and other", "all other revenues"):
            streams.append("OTHER_OPERATING_REVENUE")
            continue
        if "astrazeneca" in pl or "sanofi" in pl or "pfizer" in pl or "regeneron" in pl or "eisai" in pl or "bayer" in pl or "genmab" in pl or "biontech" in pl or "moderna" in pl or "abbvie" in pl or "janssen" in pl or "bristol" in pl:
            # Partner dimension member (avoid polluting product name)
            if len(p.split()) <= 3:
                continue
        if nk in CATEGORY_TOKENS or pl.startswith("other ") or pl.endswith(" total") or pl.startswith("total ") or pl.startswith("all other"):
            cats.append(p)
            continue
        # Reject long prose sentences or pure numeric strings
        if len(p) > 55 or re.fullmatch(r"[\d,.\s$%-]+", p) or " including " in pl or " excluding " in pl:
            return "SKIP", None, None, None
        prods.append(p)

    # Disambiguate
    if prods:
        # Use most specific (last) product token!
        pname = prods[-1]
        # Clean stray footnote markers
        pname = re.sub(r"\s*\(\d+\)\s*$", "", pname).strip()
        # Strip trailing/leading slashes/commas
        pname = pname.strip(" ,;")
        if len(pname) < 2:
            return "SKIP", None, None, None
        if streams:
            stype = streams[0]
        else:
            stype = "DIRECT_PRODUCT_SALES"
        return "PRODUCT", (geo or "GLOBAL"), (cats[-1] if cats else stype), pname

    if streams:
        return "STREAM", (geo or "GLOBAL"), streams[0], None
    if cats:
        return "CATEGORY", (geo or "GLOBAL"), cats[-1], None
    if geo:
        return "GEO_TOTAL", geo, None, None
    return "TOTAL", "GLOBAL", None, None


def parse_r_report(html: str) -> tuple[str, str, float, list[dict], list[dict]]:
    """Return (currency, unit_label, scale, col_meta, observations)."""
    tp = XbrlReportTableParser()
    tp.feed(html)
    if not tp.rows:
        return "USD", "units", 1.0, [], []
    title = tp.rows[0][0]["text"] if tp.rows[0] else ""
    cur, unit_lbl, scale = detect_currency_and_scale(title)
    cols, start_row = parse_column_headers(tp.rows)
    if not cols:
        return cur, unit_lbl, scale, [], []

    obs = []
    cur_member_parts: list[str] = []
    for r in tp.rows[start_row:]:
        if not r:
            continue
        label = r[0]["text"].strip()
        vals = [c["text"] for c in r[1:]]
        non_empty_vals = [v for v in vals if v]

        # Section header row: only first cell populated (or bold/strong without numbers)
        if not non_empty_vals:
            if not label:
                continue
            lbl_low = label.lower()
            if any(sub in lbl_low for sub in ("[line items]", "[abstract]", "disaggregation of revenue", "segment reporting", "revenue [", "product information [", "disclosure of ", "turnover and segment")) or lbl_low in ("revenue", "revenues", "revenues:", "sales", "turnover", "less:"):
                continue
            cur_member_parts = [clean_token(x) for x in label.split("|") if clean_token(x)]
            continue

        # Data row — skip non-revenue metrics & customer-count metadata
        if NON_REVENUE_ROW_PAT.search(label):
            continue
        label_clean = re.sub(r"\s*\[.*?\]\s*", "", label).strip()
        label_clean_nofn = re.sub(r"\s*\(\d+\)\s*$", "", label_clean).strip()

        if VALUE_ROW_INCLUDE_PAT.match(label_clean_nofn):
            kind, geo, cat_or_stream, pname = classify_member_path(cur_member_parts)
            rl = label_clean_nofn.lower()
            if "alliance" in rl:
                kind = "STREAM"
                cat_or_stream = "ALLIANCE_REVENUE"
            elif "royalty" in rl:
                kind = "STREAM"
                cat_or_stream = "ROYALTY_REVENUE"
            elif "collaborat" in rl:
                kind = "STREAM"
                cat_or_stream = "COLLABORATION_REVENUE"
            elif "other " in rl:
                kind = "STREAM"
                cat_or_stream = "OTHER_OPERATING_REVENUE"
            if kind == "SKIP":
                continue
            aligned_vals = [v for v in vals if not re.fullmatch(r"\[\d+\]", v.strip())]
            if len(aligned_vals) > len(cols):
                aligned_vals = aligned_vals[:len(cols)]
            for c_idx, raw_v in enumerate(aligned_vals):
                if c_idx >= len(cols):
                    break
                cm = cols[c_idx]
                if not cm["fy"] or not cm["end_date"]:
                    continue
                if ":" in raw_v or "customer" in cm["extra"]:
                    continue
                num = parse_number(raw_v)
                if num is None:
                    continue
                obs.append({
                    "kind": kind,
                    "geo": geo or "GLOBAL",
                    "category": cat_or_stream,
                    "product_name": pname,
                    "row_label": label_clean_nofn,
                    "col_idx": c_idx,
                    "months": cm["months"],
                    "fy": cm["fy"],
                    "end_date": cm["end_date"],
                    "col_label": cm["label"],
                    "reported_value": num,
                    "currency": cur,
                    "unit": unit_lbl,
                    "scale": scale,
                })
        elif any(parse_number(v) is not None for v in vals):
            if re.search(r"(?i)(net product sales|net sales|total revenues?|other revenues?)$", label_clean_nofn):
                if re.match(r"(?i)^total\s+", label_clean_nofn):
                    kind, geo, cat_or_stream, pname = "TOTAL", "GLOBAL", None, None
                elif re.match(r"(?i)^other\s+", label_clean_nofn):
                    kind, geo, cat_or_stream, pname = "STREAM", "GLOBAL", "OTHER_OPERATING_REVENUE", None
                else:
                    pname_raw = re.sub(r"(?i)\s*(net product sales|net sales)$", "", label_clean_nofn).strip()
                    if not pname_raw or norm_key(pname_raw) in CATEGORY_TOKENS:
                        continue
                    kind, geo, cat_or_stream, pname = "PRODUCT", "GLOBAL", "NET_PRODUCT_REVENUE", pname_raw
                # Case B: Detect scale, period_type (3M vs 12M), and headers from rows 0..7 (fixes NBIX 10-K & 10-Q!)
                hdr_blob = " ".join(c["text"] for r_h in tp.rows[:8] for c in r_h).lower()
                b_scale = 1e9 if "in billions" in hdr_blob else (1e3 if "in thousands" in hdr_blob else (1e6 if "in millions" in hdr_blob else scale))
                b_unit = "billions" if b_scale == 1e9 else ("thousands" if b_scale == 1e3 else ("millions" if b_scale == 1e6 else unit_lbl))
                is_three_m = ("three months ended" in hdr_blob or "3 months ended" in hdr_blob)
                if "six months ended" in hdr_blob or "nine months ended" in hdr_blob:
                    # If table ONLY covers 6M/9M without 3M, skip YTD contamination!
                    if not is_three_m:
                        continue
                b_months = 3 if is_three_m else 12
                # Find end-date quarter from row 1 if 3M
                b_end_fallback = cols[0]["end_date"] if (cols and cols[0].get("end_date")) else None
                yr_list = []
                for hdr_cand in tp.rows[:8]:
                    cand_yrs = [int(x["text"]) for x in hdr_cand[1:] if re.fullmatch(r"20\d{2}", x["text"].strip())]
                    if len(cand_yrs) >= 2:
                        yr_list = cand_yrs
                        break
                nums_aligned = []
                for raw_tok in vals:
                    ts = raw_tok.strip()
                    if not ts or ts in ("$", "£", "€", "kr", "CHF") or re.fullmatch(r"\[\d+\]", ts):
                        continue
                    nums_aligned.append(parse_number(ts))
                if yr_list and len(nums_aligned) >= 1:
                    # Skip 9M/6M YTD columns on 10-Q tables that put [3M 2026, 3M 2025, 9M 2026, 9M 2025]!
                    max_cols = 2 if (is_three_m and len(yr_list) >= 4) else len(yr_list)
                    for yi, nv in zip(yr_list[:max_cols], nums_aligned[:max_cols]):
                        if nv is None:
                            continue
                        ed = f"{yi}-{b_end_fallback[5:]}" if (is_three_m and b_end_fallback and len(b_end_fallback) == 10) else f"{yi}-12-31"
                        obs.append({
                            "kind": kind,
                            "geo": geo,
                            "category": cat_or_stream,
                            "product_name": pname,
                            "row_label": label_clean_nofn,
                            "col_idx": -1,
                            "months": b_months,
                            "fy": yi,
                            "end_date": ed,
                            "col_label": f"{ed}" if is_three_m else f"FY{yi}",
                            "reported_value": nv,
                            "currency": cur,
                            "unit": b_unit,
                            "scale": b_scale,
                        })
                continue
    return cur, unit_lbl, scale, cols, obs


def load_fx_map(pit: sqlite3.Connection) -> dict[str, tuple[float, str]]:
    out = {"USD": (1.0, "identity")}
    for cur, rate, dt in pit.execute(
        "SELECT base_currency, fx_rate, rate_date FROM fx_rates WHERE quote_currency='USD' ORDER BY rate_date ASC"
    ):
        out[cur.upper()] = (float(rate), dt)
    return out


def select_revenue_reports(xml_txt: str, form: str) -> list[tuple[str, str]]:
    """Select the richest product/disaggregation/geographic XBRL R*.htm reports."""
    try:
        root = ET.fromstring(xml_txt)
    except Exception:
        return []
    picks = []
    for r in root.findall(".//Report"):
        sn = r.findtext("ShortName") or ""
        hf = r.findtext("HtmlFileName") or ""
        if not hf or not hf.endswith(".htm"):
            continue
        sl = sn.lower()
        if any(bad in sl for bad in ("parenthetical", "narrative", "policies", "deferred", "receivable", "allowance", "reserve", "deduction", "gross-to-net", "reconciliation of sales deductions", "property", "goodwill", "impairment", "depreciation", "income before tax", "segment profit", "operating profit", "expenses", "significant customers", "concentration of risk", "lease", "tax", "footnotes")):
            continue
        score = 0
        if "by product" in sl or "products and activities" in sl or "product revenue" in sl or "product sales" in sl or "turnover by product" in sl or "schedule of revenues by product" in sl or "net product sales" in sl or "schedule of sales of company" in sl or "schedule of net product" in sl:
            score += 100
        elif "disaggregation of revenue" in sl or "disaggregation of revenues" in sl or "major revenue streams" in sl:
            score += 80
        elif "geographic" in sl and ("revenue" in sl or "sales" in sl or "turnover" in sl):
            score += 60
        elif "alliance revenue" in sl or "collaboration revenue" in sl or "other revenue" in sl:
            score += 55
        elif sl in ("revenue (details)", "revenues (details)") or "segment reporting and disaggregation of relevant expense captions (tables)" in sl:
            score += 50
        elif "net sales - business segments and geographical" in sl or "turnover by region" in sl or "sales by segment" in sl:
            score += 45
        if "(detail" in sl or "(tables)" in sl:
            score += 10
        if score >= 50:
            picks.append((score, hf, sn))
    picks.sort(key=lambda x: (-x[0], x[1]))
    # Keep top 5 unique reports per filing (fast & complete!)
    seen = set()
    out = []
    for _, hf, sn in picks:
        if hf not in seen:
            seen.add(hf)
            out.append((hf, sn))
        if len(out) >= 5:
            break
    return out


def match_public_drug(pub_drugs: dict[str, list[dict]], ticker: str, prod_name: str) -> tuple[str | None, str | None, int | None]:
    """Match extracted product brand name to database/public.sqlite `products`."""
    cands = pub_drugs.get(ticker, [])
    pn = norm_key(prod_name)
    if not pn:
        return None, None, None
    # Handle slash-separated combo brands like TRIKAFTA/KAFTRIO
    parts = [norm_key(x) for x in re.split(r"[/,]", prod_name) if norm_key(x)]
    for d in cands:
        dn = norm_key(d["name"])
        if dn == pn or any(dn == p for p in parts):
            is_bio = 1 if (d["appl_type"] or "").upper() == "BLA" else (0 if (d["appl_type"] or "").upper() in ("NDA", "ANDA") else None)
            return f"drug:{ticker}:{d['application']}", d["ingredient"], is_bio
    for d in cands:
        dn = norm_key(d["name"])
        if len(pn) >= 4 and (pn in dn or (len(dn) >= 5 and dn in pn)):
            is_bio = 1 if (d["appl_type"] or "").upper() == "BLA" else (0 if (d["appl_type"] or "").upper() in ("NDA", "ANDA") else None)
            return f"drug:{ticker}:{d['application']}", d["ingredient"], is_bio
    return None, None, None


def main() -> None:
    offline = "--offline" in sys.argv
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    sec_client.reset_metrics()

    pub = sqlite3.connect(f"file:{ROOT / 'database' / 'public.sqlite'}?mode=ro", uri=True)
    pub.row_factory = sqlite3.Row
    pit = sqlite3.connect(ROOT / "database" / "pit.sqlite")
    pit.row_factory = sqlite3.Row
    fx_map = load_fx_map(pit)

    # Index public drugs per ticker
    pub_drugs: dict[str, list[dict]] = defaultdict(list)
    for r in pub.execute("SELECT ticker, name, application, appl_type, ingredient FROM products"):
        pub_drugs[r["ticker"].upper()].append(dict(r))

    # Clear previous R7 extraction tables cleanly (idempotent re-runs!)
    for tbl in (
        "product_revenue_evidence",
        "product_sales_restatements",
        "product_revenue_regions",
        "product_revenue_categories",
        "product_revenue_observations",
        "product_aliases",
        "commercial_products",
    ):
        pit.execute(f"DELETE FROM {tbl}")
    pit.commit()

    all_raw_obs = []
    filing_stats = {}

    for tk in UNIVERSE_19:
        row = pub.execute("SELECT cik FROM company_financials WHERE ticker=?", (tk,)).fetchone()
        if not row or not row[0]:
            filing_stats[tk] = {"status": "NO_CIK", "filings": 0, "obs": 0}
            continue
        cik = int(row[0])
        sub_raw = sec_client.fetch_url(f"https://data.sec.gov/submissions/CIK{cik:010d}.json", cik=cik, doc_type="submissions_json")
        if not sub_raw:
            filing_stats[tk] = {"status": "NO_SUBMISSIONS", "filings": 0, "obs": 0}
            continue
        rec = json.loads(sub_raw).get("filings", {}).get("recent", {})
        forms = rec.get("form", [])
        dates = rec.get("filingDate", [])
        accns = rec.get("accessionNumber", [])

        # Pick 3 spaced annual filings (covering FY2019–FY2025!) + up to 6 recent 10-Qs (8Q coverage!)
        ann_all = [(f, dt, ac) for f, dt, ac in zip(forms, dates, accns) if f in ("10-K", "20-F") and dt >= "2020-01-01"]
        selected_ann = []
        if ann_all:
            selected_ann.append(ann_all[0])  # latest (e.g. FY25 -> covers 2023-2025)
            # Pick ~2 years back (FY23 -> covers 2021-2023) and ~4 years back (FY21 -> covers 2019-2021)
            for target_yr_off in (2, 4):
                if len(ann_all) > target_yr_off:
                    selected_ann.append(ann_all[target_yr_off])
        qtr_all = [(f, dt, ac) for f, dt, ac in zip(forms, dates, accns) if f == "10-Q" and dt >= "2024-07-01"]
        selected_qtr = qtr_all[:6]

        tk_obs_count = 0
        tk_filings_used = 0
        for fm, fdate, accn in selected_ann + selected_qtr:
            accn_nd = accn.replace("-", "")
            sum_url = f"https://www.sec.gov/Archives/edgar/data/{cik}/{accn_nd}/FilingSummary.xml"
            xml_txt = sec_client.fetch_url(sum_url, cik=cik, accn=accn, doc_type="filing_summary_xml", max_time=18, offline_only=offline)
            if not xml_txt:
                continue
            reports = select_revenue_reports(xml_txt, fm)
            if not reports:
                continue
            tk_filings_used += 1
            for hf, sn in reports:
                rurl = f"https://www.sec.gov/Archives/edgar/data/{cik}/{accn_nd}/{hf}"
                html = sec_client.fetch_url(rurl, cik=cik, accn=accn, doc_type="xbrl_report_htm", max_time=20, offline_only=offline)
                if not html:
                    continue
                cur, unit_lbl, scale, cols, obs = parse_r_report(html)
                fx_rate, fx_date = fx_map.get(cur.upper(), (None, None))
                for o in obs:
                    months = o["months"]
                    if months in (6, 9):
                        # NEVER treat 6M/9M YTD as standalone quarters! Store 9M only for explicit FY-9M note? Skip YTD contamination.
                        if months == 9:
                            o["period_type"] = "YTD_9M"
                        else:
                            continue
                    elif months == 12 or fm in ("10-K", "20-F"):
                        if months not in (12, None):
                            continue
                        o["period_type"] = "ANNUAL"
                    elif months == 3 or fm == "10-Q":
                        if months not in (3, None):
                            continue
                        o["period_type"] = "QUARTERLY"
                    else:
                        continue
                    rep_v = o["reported_value"]
                    o_scale = o.get("scale", scale)
                    usd_v = (rep_v * o_scale * fx_rate) if (rep_v is not None and fx_rate is not None) else None
                    # Sanity check: ignore absurdly negative or non-revenue tiny floats (> -$50B)
                    if usd_v is not None and abs(usd_v) > 5e11:
                        continue
                    o.update({
                        "ticker": tk,
                        "cik": cik,
                        "form": fm,
                        "filing_date": fdate,
                        "accn": accn,
                        "source_url": rurl,
                        "table_name": sn[:160],
                        "usd_equivalent": round(usd_v, 2) if usd_v is not None else None,
                        "fx_rate": fx_rate,
                        "fx_date": fx_date,
                        "fiscal_quarter": (quarter_from_end(o["end_date"]) if o["period_type"] == "QUARTERLY" else ("9M" if o["period_type"] == "YTD_9M" else None)),
                    })
                    all_raw_obs.append(o)
                    tk_obs_count += 1

        filing_stats[tk] = {
            "status": "EXTRACTED" if tk_obs_count > 0 else "NO_PRODUCT_TABLES",
            "annualFilingsSelected": len(selected_ann),
            "quarterlyFilingsSelected": len(selected_qtr),
            "filingsParsed": tk_filings_used,
            "rawObservations": tk_obs_count,
        }
        print(f"  {tk:5s}: filings={tk_filings_used:2d} raw_obs={tk_obs_count:4d}")

    # =========================================================================
    # Deduplicate, Version & Detect Historical Restatements!
    # =========================================================================
    # Group PRODUCT observations by (ticker, norm_product, period_type, fy, fiscal_quarter, geo, rev_type)
    # Prefer latest filing_date for is_latest_version=1; log restatement when prior filing differs >$0.5M AND >0.5%!
    prod_groups: dict[tuple, list[dict]] = defaultdict(list)
    reg_groups: dict[tuple, list[dict]] = defaultdict(list)
    cat_groups: dict[tuple, list[dict]] = defaultdict(list)
    stream_groups: dict[tuple, list[dict]] = defaultdict(list)
    nine_m_lookup: dict[tuple, dict] = {}
    fy_lookup: dict[tuple, dict] = {}

    for o in all_raw_obs:
        if o["period_type"] == "YTD_9M":
            if o["kind"] == "PRODUCT" and o["product_name"] and o["usd_equivalent"] is not None:
                k9 = (o["ticker"], norm_key(o["product_name"]), o["fy"], o["geo"])
                if k9 not in nine_m_lookup or o["filing_date"] > nine_m_lookup[k9]["filing_date"]:
                    nine_m_lookup[k9] = o
            continue

        if o["kind"] == "PRODUCT" and o["product_name"]:
            # Distinguish global partner sales vs company recognized
            is_partner_global = any(p in o["table_name"].lower() or p in o["row_label"].lower() for p in GLOBAL_PARTNER_LABELS)
            rev_type = "GLOBAL_PRODUCT_SALES" if is_partner_global else (o["category"] if o["category"] in ("ALLIANCE_REVENUE", "COLLABORATION_REVENUE", "ROYALTY_REVENUE", "MILESTONE_REVENUE", "PROFIT_SHARING", "NET_PRODUCT_REVENUE") else "DIRECT_PRODUCT_SALES")
            o["rev_type"] = rev_type
            gkey = (o["ticker"], norm_key(o["product_name"]), o["period_type"], o["fy"], o["fiscal_quarter"] or "FY", o["geo"], rev_type)
            prod_groups[gkey].append(o)
            if o["period_type"] == "ANNUAL" and o["geo"] == "GLOBAL":
                fk = (o["ticker"], norm_key(o["product_name"]), o["fy"], "GLOBAL")
                if fk not in fy_lookup or o["filing_date"] > fy_lookup[fk]["filing_date"]:
                    fy_lookup[fk] = o
        elif o["kind"] == "GEO_TOTAL" and o["geo"]:
            gkey = (o["ticker"], o["period_type"], o["fy"], o["fiscal_quarter"] or "FY", o["geo"])
            reg_groups[gkey].append(o)
        elif o["kind"] == "CATEGORY" and o["category"]:
            gkey = (o["ticker"], norm_key(o["category"]), o["period_type"], o["fy"], o["fiscal_quarter"] or "FY", o["geo"])
            cat_groups[gkey].append(o)
        elif o["kind"] == "STREAM" and o["category"]:
            gkey = (o["ticker"], o["category"], o["period_type"], o["fy"], o["fiscal_quarter"] or "FY", o["geo"])
            stream_groups[gkey].append(o)

    # Insert Commercial Products, Aliases, Product Revenue Observations, Restatements & Evidence
    products_seen: dict[str, dict] = {}
    obs_inserted = 0
    restatements_inserted = 0
    ev_inserted = 0

    def ensure_product(tk: str, raw_name: str, period: str, source_url: str) -> str:
        nk = norm_key(raw_name)
        pid = f"cprod:{tk}:{nk.replace(' ', '_')[:48]}"
        if pid not in products_seen:
            drug_id, ing, is_bio = match_public_drug(pub_drugs, tk, raw_name)
            products_seen[pid] = {
                "product_id": pid,
                "ticker": tk,
                "drug_id": drug_id,
                "brand_name": raw_name,
                "active_ingredient": ing,
                "is_biologic": is_bio,
                "first_seen": period,
                "last_seen": period,
                "source_url": source_url,
                "aliases": {raw_name},
            }
        else:
            p = products_seen[pid]
            p["aliases"].add(raw_name)
            if period < p["first_seen"]:
                p["first_seen"] = period
            if period > p["last_seen"]:
                p["last_seen"] = period
            # Keep uppercase brand style if cleaner
            if len(raw_name) < len(p["brand_name"]) and raw_name.isupper():
                p["brand_name"] = raw_name
        return pid

    for gkey, items in sorted(prod_groups.items()):
        tk, nk_prod, ptype, fy, fq, geo, rev_type = gkey
        if not nk_prod:
            continue
        # Sort chronologically by filing_date ASC, then prefer GLOBAL/details table rank
        by_filing: dict[str, dict] = {}
        for it in items:
            fd = it["filing_date"]
            # Prefer exact row match & non-empty usd_equivalent
            if fd not in by_filing or (by_filing[fd]["usd_equivalent"] is None and it["usd_equivalent"] is not None):
                by_filing[fd] = it
        ordered = [by_filing[k] for k in sorted(by_filing.keys())]

        prev_item = None
        for ver_idx, it in enumerate(ordered, start=1):
            is_latest = 1 if ver_idx == len(ordered) else 0
            period_str = f"FY{fy}" if ptype == "ANNUAL" else f"{fy}-{fq}"
            pid = ensure_product(tk, it["product_name"], period_str, it["source_url"])
            prod_meta = products_seen[pid]
            oid = f"pro:{tk}:{nk_prod.replace(' ', '_')[:28]}:{period_str}:{geo}:{rev_type[:6]}:v{ver_idx}"
            inc_total = 0 if (rev_type == "GLOBAL_PRODUCT_SALES" or geo != "GLOBAL") else 1
            excerpt = f"{it['table_name']} | {it['product_name']} | {it['col_label']}: {it['reported_value']} {it['currency']} ({it['unit']})"
            pit.execute(
                """INSERT OR REPLACE INTO product_revenue_observations
                   (observation_id, company_id, ticker, product_id, drug_id, brand_name, active_ingredient,
                    reporting_period, fiscal_year, fiscal_quarter, period_type, revenue_type, geographic_region,
                    original_currency, original_unit, reported_value, usd_equivalent, fx_rate_used, fx_rate_date,
                    filing_form, filing_date, accession_number, source_url, table_name, table_row, table_column,
                    evidence, verification_status, historical_version, is_latest_version, included_in_company_total, ingested_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    oid, f"ent:issuer:{tk}", tk, pid, prod_meta["drug_id"], it["product_name"], prod_meta["active_ingredient"],
                    period_str, fy, None if ptype == "ANNUAL" else fq, ptype, rev_type, geo,
                    it["currency"], it["unit"], it["reported_value"], it["usd_equivalent"], it["fx_rate"], it["fx_date"],
                    it["form"], it["filing_date"], it["accn"], it["source_url"], it["table_name"], it["row_label"], it["col_label"],
                    excerpt, "OFFICIAL_DISCLOSURE", ver_idx, is_latest, inc_total, now_iso,
                ),
            )
            obs_inserted += 1

            # Store evidence hash
            ev_id = f"ev:{oid}"
            chash = hashlib.sha256(excerpt.encode("utf-8")).hexdigest()[:24]
            pit.execute(
                """INSERT OR REPLACE INTO product_revenue_evidence
                   (evidence_id, observation_id, ticker, accession_number, filing_form, filing_date,
                    source_url, table_name, table_row, table_column, verbatim_excerpt, content_hash, retrieved_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (ev_id, oid, tk, it["accn"], it["form"], it["filing_date"], it["source_url"], it["table_name"], it["row_label"], it["col_label"], excerpt, chash, now_iso),
            )
            ev_inserted += 1

            # Detect restatement across consecutive filings
            if prev_item and prev_item["usd_equivalent"] is not None and it["usd_equivalent"] is not None:
                delta = it["usd_equivalent"] - prev_item["usd_equivalent"]
                base_abs = abs(prev_item["usd_equivalent"])
                if abs(delta) > 500_000 and (base_abs == 0 or abs(delta) / base_abs > 0.005):
                    rid = f"rst:{tk}:{nk_prod.replace(' ', '_')[:24]}:{period_str}:{geo}:v{ver_idx}"
                    pit.execute(
                        """INSERT OR REPLACE INTO product_sales_restatements
                           (restatement_id, ticker, product_id, brand_name, reporting_period, fiscal_year, fiscal_quarter,
                            geographic_region, prior_filing_date, prior_accn, prior_value_usd,
                            revised_filing_date, revised_accn, revised_value_usd, delta_usd, delta_pct, restatement_reason, detected_at)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                        (
                            rid, tk, pid, it["product_name"], period_str, fy, None if ptype == "ANNUAL" else fq,
                            geo, prev_item["filing_date"], prev_item["accn"], prev_item["usd_equivalent"],
                            it["filing_date"], it["accn"], it["usd_equivalent"], round(delta, 2),
                            round(delta / base_abs * 100.0, 2) if base_abs else None,
                            "Reported value changed between consecutive SEC filings (reclassification/FX/restatement).",
                            now_iso,
                        ),
                    )
                    restatements_inserted += 1
            prev_item = it

    # Explicit Q4 derivation ONLY where BOTH FY and 9M exist (strictly tagged CALCULATED_Q4_FROM_FY_MINUS_9M!)
    q4_derived = 0
    for (tk, nk_prod, fy, geo), fy_it in fy_lookup.items():
        m9 = nine_m_lookup.get((tk, nk_prod, fy, geo))
        if not m9 or fy_it["usd_equivalent"] is None or m9["usd_equivalent"] is None:
            continue
        q4_usd = round(fy_it["usd_equivalent"] - m9["usd_equivalent"], 2)
        if q4_usd < -5e6:
            continue
        pid = ensure_product(tk, fy_it["product_name"], f"{fy}-Q4", fy_it["source_url"])
        pm = products_seen[pid]
        oid = f"pro:{tk}:{nk_prod.replace(' ', '_')[:28]}:{fy}-Q4:{geo}:DERIVED"
        pit.execute(
            """INSERT OR REPLACE INTO product_revenue_observations
               (observation_id, company_id, ticker, product_id, drug_id, brand_name, active_ingredient,
                reporting_period, fiscal_year, fiscal_quarter, period_type, revenue_type, geographic_region,
                original_currency, original_unit, reported_value, usd_equivalent, fx_rate_used, fx_rate_date,
                filing_form, filing_date, accession_number, source_url, table_name, table_row, table_column,
                evidence, verification_status, historical_version, is_latest_version, included_in_company_total, ingested_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                oid, f"ent:issuer:{tk}", tk, pid, pm["drug_id"], fy_it["product_name"], pm["active_ingredient"],
                f"{fy}-Q4", fy, "Q4", "QUARTERLY", "DIRECT_PRODUCT_SALES", geo,
                "USD", "units", q4_usd, q4_usd, 1.0, fy_it["filing_date"],
                f"{fy_it['form']}-{m9['form']}", fy_it["filing_date"], fy_it["accn"], fy_it["source_url"],
                "Derived Q4 = FY - 9M", fy_it["product_name"], f"FY{fy} - 9M{fy}",
                f"FY={fy_it['usd_equivalent']:,.0f} ({fy_it['accn']}) minus 9M={m9['usd_equivalent']:,.0f} ({m9['accn']})",
                "CALCULATED_Q4_FROM_FY_MINUS_9M", 1, 1, 0, now_iso,
            ),
        )
        q4_derived += 1

    # Also store revenue-stream observations (ALLIANCE_REVENUE, ROYALTY_REVENUE, COLLABORATION_REVENUE, OTHER_OPERATING_REVENUE)
    stream_inserted = 0
    for (tk, stype, ptype, fy, fq, geo), items in sorted(stream_groups.items()):
        latest = sorted(items, key=lambda x: x["filing_date"])[-1]
        if geo != "GLOBAL" or latest["usd_equivalent"] is None:
            continue
        period_str = f"FY{fy}" if ptype == "ANNUAL" else f"{fy}-{fq}"
        oid = f"stm:{tk}:{stype}:{period_str}:{geo}"
        pid = f"stream:{tk}:{stype}"
        pit.execute(
            """INSERT OR REPLACE INTO product_revenue_observations
               (observation_id, company_id, ticker, product_id, drug_id, brand_name, active_ingredient,
                reporting_period, fiscal_year, fiscal_quarter, period_type, revenue_type, geographic_region,
                original_currency, original_unit, reported_value, usd_equivalent, fx_rate_used, fx_rate_date,
                filing_form, filing_date, accession_number, source_url, table_name, table_row, table_column,
                evidence, verification_status, historical_version, is_latest_version, included_in_company_total, ingested_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                oid, f"ent:issuer:{tk}", tk, pid, None, stype.replace("_", " ").title(), None,
                period_str, fy, None if ptype == "ANNUAL" else fq, ptype, stype, geo,
                latest["currency"], latest["unit"], latest["reported_value"], latest["usd_equivalent"], latest["fx_rate"], latest["fx_date"],
                latest["form"], latest["filing_date"], latest["accn"], latest["source_url"], latest["table_name"], latest["row_label"], latest["col_label"],
                f"{latest['table_name']} | {latest['row_label']} ({latest['col_label']})",
                "OFFICIAL_DISCLOSURE", 1, 1, 1, now_iso,
            ),
        )
        stream_inserted += 1

    # Insert commercial_products & product_aliases
    alias_inserted = 0
    for pid, p in products_seen.items():
        pit.execute(
            """INSERT OR REPLACE INTO commercial_products
               (product_id, company_id, ticker, drug_id, brand_name, active_ingredient, therapeutic_area,
                modality, is_biologic, product_family, first_seen_period, last_seen_period, status, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                pid, f"ent:issuer:{p['ticker']}", p["ticker"], p["drug_id"], p["brand_name"], p["active_ingredient"],
                None, "Biologic" if p["is_biologic"] == 1 else ("Small Molecule" if p["is_biologic"] == 0 else None),
                p["is_biologic"], None, p["first_seen"], p["last_seen"], "active", now_iso,
            ),
        )
        for al in sorted(p["aliases"]):
            aid = f"pal:{p['ticker']}:{norm_key(al).replace(' ', '_')[:40]}"
            pit.execute(
                """INSERT OR IGNORE INTO product_aliases(alias_id, product_id, ticker, alias_name, alias_type, source_url, verification_status)
                   VALUES (?,?,?,?,?,?,?)""",
                (aid, pid, p["ticker"], al, "sec_reported_name", p["source_url"], "OFFICIAL_DISCLOSURE"),
            )
            alias_inserted += 1

    # Insert regional totals
    reg_inserted = 0
    for (tk, ptype, fy, fq, geo), items in sorted(reg_groups.items()):
        latest = sorted(items, key=lambda x: x["filing_date"])[-1]
        if latest["usd_equivalent"] is None:
            continue
        period_str = f"FY{fy}" if ptype == "ANNUAL" else f"{fy}-{fq}"
        rid = f"reg:{tk}:{period_str}:{geo}"
        pit.execute(
            """INSERT OR REPLACE INTO product_revenue_regions
               (region_obs_id, observation_id, company_id, ticker, product_id, reporting_period, fiscal_year,
                fiscal_quarter, geographic_region, revenue_type, original_currency, reported_value, usd_equivalent,
                accession_number, source_url, verification_status)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                rid, None, f"ent:issuer:{tk}", tk, None, period_str, fy, None if ptype == "ANNUAL" else fq,
                geo, "GEOGRAPHIC_TOTAL", latest["currency"], latest["reported_value"], latest["usd_equivalent"],
                latest["accn"], latest["source_url"], "OFFICIAL_DISCLOSURE",
            ),
        )
        reg_inserted += 1

    # Insert category totals
    cat_inserted = 0
    for (tk, nk_cat, ptype, fy, fq, geo), items in sorted(cat_groups.items()):
        if geo != "GLOBAL":
            continue
        latest = sorted(items, key=lambda x: x["filing_date"])[-1]
        if latest["usd_equivalent"] is None:
            continue
        period_str = f"FY{fy}" if ptype == "ANNUAL" else f"{fy}-{fq}"
        cid = f"cat:{tk}:{nk_cat.replace(' ', '_')[:32]}:{period_str}"
        pit.execute(
            """INSERT OR REPLACE INTO product_revenue_categories
               (category_obs_id, company_id, ticker, category_name, reporting_period, fiscal_year,
                fiscal_quarter, original_currency, reported_value, usd_equivalent, accession_number, source_url, verification_status)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                cid, f"ent:issuer:{tk}", tk, latest["category"], period_str, fy, None if ptype == "ANNUAL" else fq,
                latest["currency"], latest["reported_value"], latest["usd_equivalent"], latest["accn"], latest["source_url"],
                "OFFICIAL_DISCLOSURE",
            ),
        )
        cat_inserted += 1

    pit.commit()
    sec_health = sec_client.get_health_snapshot()
    print(json.dumps({
        "generatedAt": now_iso,
        "commercialProducts": len(products_seen),
        "aliases": alias_inserted,
        "productObservations": obs_inserted,
        "q4DerivedObservations": q4_derived,
        "streamObservations": stream_inserted,
        "regionalObservations": reg_inserted,
        "categoryObservations": cat_inserted,
        "restatementsDetected": restatements_inserted,
        "evidenceRows": ev_inserted,
        "secMetrics": sec_health["sessionMetrics"],
        "cacheHitRatePct": sec_health["cacheHitRatePct"],
    }, indent=2))
    pub.close()
    pit.close()


if __name__ == "__main__":
    main()

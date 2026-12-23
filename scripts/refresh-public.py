"""Build an atomic public issuer, enriched FDA/Orange Book product, and SEC XBRL financial snapshot."""
import argparse
import csv
import datetime
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
INPUTS = {
    "nasdaq.json": "https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true&limit=25000",
    "fda.zip": "https://www.fda.gov/media/89850/download?attachment",
    "orange_book.zip": "https://www.fda.gov/media/76860/download?attachment",
    "nasdaqlisted.txt": "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt",
    "otherlisted.txt": "https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt",
    "sec_tickers.json": "https://www.sec.gov/files/company_tickers.json",
}
SEC_UA = "SEEBIO Research Workspace contact@seebio.org"
INDUSTRIES = {
    "Biotechnology: Pharmaceutical Preparations",
    "Biotechnology: Biological Products (No Diagnostic Substances)",
    "Other Pharmaceuticals",
    "Pharmaceuticals and Biotechnology",
}
ALIASES = {
    "LLY": ["LILLY", "ELI LILLY CO", "ELI LILLY AND CO"],
    "MRK": ["MERCK AND CO INC", "MERCK SHARP AND DOHME LLC", "MERCK SHARP DOHME"],
    "PFE": [
        "PFIZER",
        "PFIZER INC",
        "PFIZER LABS",
        "WYETH PHARMS",
        "WYETH PHARMS INC",
        "WYETH AYERST",
        "HOSPIRA",
        "HOSPIRA INC",
        "SEAGEN",
    ],
    "ABBV": ["ABBVIE", "ABBVIE INC"],
    "AMGN": ["AMGEN", "AMGEN INC", "HORIZON", "HORIZON THERAP US"],
    "GILD": ["GILEAD", "GILEAD SCIENCES"],
    "GSK": ["GLAXOSMITHKLINE"],
    "NVO": ["NOVO NORDISK"],
    "VRTX": ["VERTEX PHARMS"],
    "NVS": ["NOVARTIS PHARMS"],
    "REGN": ["REGENERON PHARMS"],
    "BMY": ["BRISTOL MYERS SQUIBB", "CELGENE", "CELGENE CORP"],
    "BIIB": ["BIOGEN"],
    "AZN": ["ASTRAZENECA"],
    "SNY": ["SANOFI AVENTIS US", "GENZYME", "GENZYME CORP", "GENZYME SANOFI"],
    "TAK": ["TAKEDA PHARMS USA"],
    "JNJ": [
        "JOHNSON AND JOHNSON",
        "JANSSEN PHARMS",
        "JANSSEN BIOTECH",
        "JANSSEN PRODS",
        "ORTHO MCNEIL JANSSEN",
        "JANSSEN PHARMA",
        "JANSSEN R AND D",
        "JANSSEN RES AND DEV",
        "JANSSEN LP",
        "ACTELION",
        "CENTOCOR INC",
        "CENTOCOR ORTHO BIOTECH INC",
        "ALZA",
        "SCIOS LLC",
    ],
    "ABT": ["ABBOTT", "ABBOTT LABS"],
    "TEVA": [
        "TEVA",
        "TEVA PHARMS USA",
        "TEVA PHARMS",
        "TEVA PHARMS USA INC",
        "TEVA BRANDED PHARM",
        "TEVA PARENTERAL",
        "IVAX SUB TEVA PHARMS",
        "WATSON LABS TEVA",
    ],
    "BMRN": ["BIOMARIN", "BIOMARIN PHARM"],
    "ALNY": ["ALNYLAM PHARMS INC"],
    "JAZZ": ["JAZZ", "JAZZ PHARMS", "JAZZ PHARMS INC", "JAZZ PHARMS THERAP", "JAZZ PHARMS RES"],
    "NBIX": ["NEUROCRINE"],
    "SRPT": ["SAREPTA THERAPS INC"],
    "ACAD": ["ACADIA PHARMS INC"],
    "RARE": ["ULTRAGENYX PHARM INC"],
    "IONS": ["IONIS PHARMS INC"],
    "INCY": ["INCYTE CORP"],
    "UTHR": ["UNITED THERAP"],
    "EXEL": ["EXELIXIS", "EXELIXIS INC"],
    "ARGX": ["ARGENX BV"],
    "HALO": ["HALOZYME THERAP"],
    "AXSM": ["AXSOME", "AXSOME MALTA"],
    "BCRX": ["BIOCRYST"],
}
MKT_PRIORITY = {"1": ("Rx", 4), "2": ("OTC", 3), "4": ("Tentative", 2), "3": ("Discontinued", 1)}


def norm(text: str) -> str:
    words = re.findall(r"[A-Z0-9]+", text.upper())
    while words and words[-1] in {
        "INC",
        "PLC",
        "LLC",
        "CORP",
        "LTD",
        "LIMITED",
        "CORPORATION",
        "COMPANY",
        "CO",
    }:
        words.pop()
    # Only expand complete tokens. Ambiguous normalized names are skipped below.
    forms = {"PHARMS": "PHARMACEUTICALS", "THERAPS": "THERAPEUTICS"}
    return " ".join(forms.get(w, w) for w in words)


def parse_date(raw: str | None) -> str | None:
    if not raw:
        return None
    s = raw.strip()
    if not s:
        return None
    if "prior to jan 1, 1982" in s.lower():
        return "1981-12-31"
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", s)
    if m:
        return m.group(1)
    for fmt in ("%b %d, %Y", "%B %d, %Y", "%m/%d/%Y"):
        try:
            return datetime.datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    return None


def add_years(iso_date: str, years: int) -> str | None:
    try:
        d = datetime.date.fromisoformat(iso_date)
    except ValueError:
        return None
    try:
        return d.replace(year=d.year + years).isoformat()
    except ValueError:
        return d.replace(year=d.year + years, day=28).isoformat()


def fetch_purple_book_csv(dest: Path) -> str | None:
    """Probe the latest monthly FDA Purple Book CSV download (up to 14 months back)."""
    now = datetime.date.today()
    y, m = now.year, now.month
    for _ in range(14):
        month_name = datetime.date(y, m, 1).strftime("%B")
        url = f"https://www.accessdata.fda.gov/drugsatfda_docs/PurpleBook/{y}/purplebook-search-{month_name}-data-download.csv"
        res = subprocess.run(
            ["curl", "-fsSL", "--retry", "1", "--max-time", "30", "-A", "Mozilla/5.0", url, "-o", str(dest)],
            stderr=subprocess.DEVNULL,
        )
        if res.returncode == 0 and dest.exists() and dest.stat().st_size > 10_000:
            return url
        dest.unlink(missing_ok=True)
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    return None


def parse_purple_book(pb_path: Path) -> dict[str, dict]:
    """Parse all CSV sections containing BLA Number from FDA Purple Book monthly download."""
    if not pb_path.exists():
        return {}
    lines = pb_path.read_text(encoding="utf-8", errors="replace").splitlines()
    header_indices = [i for i, ln in enumerate(lines) if "BLA Number" in ln]
    grouped: dict[str, list[dict[str, str]]] = {}
    for idx in header_indices:
        cols = next(csv.reader([lines[idx]]))
        for ln in lines[idx + 1 :]:
            if not ln.strip():
                continue
            if "BLA Number" in ln or ln.startswith("Purple Book"):
                break
            vals = next(csv.reader([ln]))
            row = {cols[i]: (vals[i].strip() if i < len(vals) else "") for i in range(len(cols))}
            bla = row.get("BLA Number", "").strip().zfill(6)
            if bla.isdigit():
                grouped.setdefault(bla, []).append(row)

    out: dict[str, dict] = {}
    for bla, rows in grouped.items():
        ltypes = {r.get("License Type", "").strip() for r in rows if r.get("License Type", "").strip()}
        if any("interchangeable" in lt.lower() for lt in ltypes):
            pathway = "BLA 351(k) Interchangeable"
        elif any("biosimilar" in lt.lower() or "351(k)" in lt.lower() for lt in ltypes):
            pathway = "BLA 351(k) Biosimilar"
        elif any("351(a)" in lt.lower() for lt in ltypes):
            pathway = "BLA 351(a)"
        else:
            pathway = "Unknown"

        def max_date(field: str) -> str | None:
            ds = [parse_date(r.get(field)) for r in rows]
            ds = [d for d in ds if d]
            return max(ds) if ds else None

        def min_date(field: str) -> str | None:
            ds = [parse_date(r.get(field)) for r in rows]
            ds = [d for d in ds if d]
            return min(ds) if ds else None

        ref_prop = next((r.get("Ref. Product Proprietary Name", "").strip() for r in rows if r.get("Ref. Product Proprietary Name", "").strip()), "")
        ref_proper = next((r.get("Ref. Product Proper Name", "").strip() for r in rows if r.get("Ref. Product Proper Name", "").strip()), "")
        out[bla] = {
            "pathway": pathway,
            "reference_product": ref_prop or ref_proper or None,
            "first_licensure": min_date("Date of First Licensure"),
            "exclusivity_expiry": max_date("Exclusivity Expiration Date"),
            "ref_exclusivity_expiry": max_date("Ref. Product Exclusivity Exp. Date"),
            "first_inter_expiry": max_date("First Interchangeable Exclusivity Exp. Date"),
            "orphan_expiry": max_date("Orphan Exclusivity Exp. Date"),
        }
    return out


def fetch_sec_frame(concept: str, unit: str, period: str, as_of: str | None = None) -> dict[int, tuple[float, str]]:
    url = f"https://data.sec.gov/api/xbrl/frames/us-gaap/{concept}/{unit}/{period}.json"
    try:
        raw = subprocess.check_output(
            ["curl", "-fsSL", "--retry", "2", "--max-time", "25", "-H", f"User-Agent: {SEC_UA}", url],
            stderr=subprocess.DEVNULL,
        )
        data = json.loads(raw)
    except (subprocess.SubprocessError, ValueError):
        return {}
    out: dict[int, tuple[float, str]] = {}
    for item in data.get("data", []):
        cik = item.get("cik")
        val = item.get("val")
        end = str(item.get("end") or "")
        # Strict point-in-time filter: reject future-dated observations beyond as_of
        if as_of and end and re.match(r"^\d{4}-\d{2}-\d{2}$", end) and end > as_of:
            continue
        if isinstance(cik, int) and isinstance(val, (int, float)):
            out[cik] = (float(val), end or period)
    return out


def candidate_instant_quarters(as_of: str, count: int = 8) -> list[str]:
    """Generate calendar instant frame keys (e.g. CY2026Q4I .. CY2025Q1I) backward from as_of."""
    d = datetime.date.fromisoformat(as_of)
    y, q = d.year, (d.month - 1) // 3 + 1
    out: list[str] = []
    for _ in range(count):
        out.append(f"CY{y}Q{q}I")
        q -= 1
        if q == 0:
            q = 4
            y -= 1
    return out


def candidate_duration_periods(as_of: str) -> tuple[list[str], list[str]]:
    """Return (annual_periods, quarter_periods) dynamically anchored to as_of."""
    y = datetime.date.fromisoformat(as_of).year
    annuals = [f"CY{y}", f"CY{y - 1}", f"CY{y - 2}"]
    q_list = [p[:-1] for p in candidate_instant_quarters(as_of, 8)]
    return annuals, q_list


def build_sec_financials(
    tickers: set[str],
    sec_tickers_path: Path,
    as_of: str | None = None,
    previous_rows: dict[str, tuple] | None = None,
) -> dict[str, dict]:
    if not sec_tickers_path.exists():
        return {}
    try:
        raw = json.loads(sec_tickers_path.read_text())
    except ValueError:
        return {}
    ticker_to_cik: dict[str, int] = {}
    for entry in raw.values():
        t = str(entry.get("ticker", "")).upper()
        cik = entry.get("cik_str")
        if t in tickers and isinstance(cik, int):
            ticker_to_cik[t] = cik
    if not ticker_to_cik:
        return {}

    ref_as_of = as_of or datetime.date.today().isoformat()
    fetched_at = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    annual_periods, q_periods = candidate_duration_periods(ref_as_of)
    cash_periods = candidate_instant_quarters(ref_as_of, 8)

    frames: dict[tuple[str, str], dict[int, tuple[float, str]]] = {}
    annual_concepts = [
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "SalesRevenueNet",
        "OperatingIncomeLoss",
        "NetIncomeLoss",
        "ResearchAndDevelopmentExpense",
    ]
    for period in annual_periods[:2]:
        for concept in annual_concepts:
            frames[(concept, period)] = fetch_sec_frame(concept, "USD", period, ref_as_of)
            time.sleep(0.11)

    # Also probe one more historical annual period for revenue/expenses fallback
    for concept in annual_concepts[:3]:
        frames[(concept, annual_periods[2])] = fetch_sec_frame(concept, "USD", annual_periods[2], ref_as_of)
        time.sleep(0.11)

    for cp in cash_periods:
        frames[("CashAndCashEquivalentsAtCarryingValue", cp)] = fetch_sec_frame(
            "CashAndCashEquivalentsAtCarryingValue", "USD", cp, ref_as_of
        )
        time.sleep(0.11)

    # Short-term investments / marketable securities (strictly separate from cash balance)
    for cp in cash_periods[:4]:
        for c_inv in ("ShortTermInvestments", "MarketableSecuritiesCurrent"):
            frames[(c_inv, cp)] = fetch_sec_frame(c_inv, "USD", cp, ref_as_of)
            time.sleep(0.11)

    # Operating cash flow & share counts (standalone quarters + annual fallback)
    for qp in q_periods[:4]:
        frames[("NetCashProvidedByUsedInOperatingActivities", qp)] = fetch_sec_frame(
            "NetCashProvidedByUsedInOperatingActivities", "USD", qp, ref_as_of
        )
        time.sleep(0.11)
    for ap in annual_periods[:2]:
        frames[("NetCashProvidedByUsedInOperatingActivities", ap)] = fetch_sec_frame(
            "NetCashProvidedByUsedInOperatingActivities", "USD", ap, ref_as_of
        )
        time.sleep(0.11)

    for cp in cash_periods[:4]:
        frames[("CommonStockSharesOutstanding", cp)] = fetch_sec_frame(
            "CommonStockSharesOutstanding", "shares", cp, ref_as_of
        )
        time.sleep(0.11)
    for qp in q_periods[:4]:
        frames[("WeightedAverageNumberOfDilutedSharesOutstanding", qp)] = fetch_sec_frame(
            "WeightedAverageNumberOfDilutedSharesOutstanding", "shares", qp, ref_as_of
        )
        time.sleep(0.11)

    def rev_for(cik: int, period: str) -> float | None:
        for c in ("RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"):
            hit = frames.get((c, period), {}).get(cik)
            if hit is not None:
                return hit[0]
        return None

    out: dict[str, dict] = {}
    for t, cik in ticker_to_cik.items():
        chosen_period = None
        for p in annual_periods:
            if (
                rev_for(cik, p) is not None
                or frames.get(("OperatingIncomeLoss", p), {}).get(cik) is not None
                or frames.get(("NetIncomeLoss", p), {}).get(cik) is not None
                or frames.get(("ResearchAndDevelopmentExpense", p), {}).get(cik) is not None
            ):
                chosen_period = p
                break
        cash_val = None
        cash_date = None
        cash_period = None
        for cp in cash_periods:
            hit = frames.get(("CashAndCashEquivalentsAtCarryingValue", cp), {}).get(cik)
            if hit is not None:
                cash_val, cash_date = hit[0], hit[1]
                cash_period = cp[:-1]
                break

        sti_val = None
        sti_date = None
        for cp in cash_periods[:4]:
            for c_inv in ("ShortTermInvestments", "MarketableSecuritiesCurrent"):
                hit = frames.get((c_inv, cp), {}).get(cik)
                if hit is not None:
                    sti_val, sti_date = hit[0], hit[1]
                    break
            if sti_val is not None:
                break

        ocf_hits: list[tuple[str, float, str]] = []
        for qp in q_periods[:4]:
            hit = frames.get(("NetCashProvidedByUsedInOperatingActivities", qp), {}).get(cik)
            if hit is not None:
                ocf_hits.append((qp, hit[0], hit[1]))
        ocf_q_usd = ocf_hits[0][1] if ocf_hits else None
        ocf_q_period = ocf_hits[0][0] if ocf_hits else None
        ocf_4q_avg = (
            sum(x[1] for x in ocf_hits[:4]) / len(ocf_hits[:4])
            if len(ocf_hits) >= 2
            else None
        )
        if ocf_q_usd is None:
            for ap in annual_periods[:2]:
                hit = frames.get(("NetCashProvidedByUsedInOperatingActivities", ap), {}).get(cik)
                if hit is not None:
                    ocf_4q_avg = hit[0] / 4.0
                    ocf_q_period = f"{ap}/4"
                    break

        shares_val = None
        shares_date = None
        shares_kind = None
        for cp in cash_periods[:4]:
            hit = frames.get(("CommonStockSharesOutstanding", cp), {}).get(cik)
            if hit is not None:
                shares_val, shares_date, shares_kind = hit[0], hit[1], "CommonOutstanding"
                break
        if shares_val is None:
            for qp in q_periods[:4]:
                hit = frames.get(("WeightedAverageNumberOfDilutedSharesOutstanding", qp), {}).get(cik)
                if hit is not None:
                    shares_val, shares_date, shares_kind = hit[0], hit[1], "DilutedWeightedAvg"
                    break

        if chosen_period or cash_val is not None:
            p = chosen_period or annual_periods[-1]
            out[t] = {
                "cik": cik,
                "period": p,
                "revenue_usd": rev_for(cik, p),
                "operating_income_usd": (frames.get(("OperatingIncomeLoss", p), {}).get(cik) or (None,))[0],
                "net_income_usd": (frames.get(("NetIncomeLoss", p), {}).get(cik) or (None,))[0],
                "rd_usd": (frames.get(("ResearchAndDevelopmentExpense", p), {}).get(cik) or (None,))[0],
                "cash_usd": cash_val,
                "cash_date": cash_date,
                "cash_period": cash_period,
                "cash_filed_date": None,
                "currency": "USD",
                "fetched_at": fetched_at,
                "short_term_inv_usd": sti_val,
                "short_term_inv_date": sti_date,
                "ocf_q_usd": ocf_q_usd,
                "ocf_q_period": ocf_q_period,
                "ocf_4q_avg_usd": ocf_4q_avg,
                "shares_outstanding": shares_val,
                "shares_date": shares_date,
                "shares_kind": shares_kind,
                "source": f"https://www.sec.gov/edgar/browse/?CIK={str(cik).zfill(10)}",
            }
        elif previous_rows and t in previous_rows:
            # Preserve prior row if upstream fetch missed (never silently drop historical observation)
            out[t] = {"_raw_tuple": previous_rows[t]}
    return out


def load(folder: Path, skip_sec: bool = False, fda_only: bool = False):
    listings: dict[str, str] = {}
    if fda_only:
        with sqlite3.connect(ROOT / "database/public.sqlite") as previous:
            universe = previous.execute("select ticker,name,exchange,source from companies").fetchall()
            financials = previous.execute("select * from company_financials").fetchall()
        listings = {t: ex for t, _, ex, _ in universe}
    else:
        for file, field in [("nasdaqlisted.txt", "Symbol"), ("otherlisted.txt", "ACT Symbol")]:
            with (folder / file).open() as f:
                for r in csv.DictReader(f, delimiter="|"):
                    if r.get("Test Issue") == "N":
                        listings[r[field]] = (
                            "NASDAQ"
                            if field == "Symbol"
                            else {
                                "N": "NYSE",
                                "A": "NYSE American",
                                "P": "NYSE Arca",
                                "Z": "Cboe",
                                "V": "IEX",
                            }.get(r["Exchange"], "Other US exchange")
                        )
    if not listings:
        raise ValueError("Invalid exchange directory")

    # Parse Orange Book (patents, exclusivities, orphan codes, fallback approval dates)
    ob_approval: dict[str, str] = {}
    ob_type: dict[str, str] = {}
    ob_patents: dict[str, str] = {}
    ob_patent_nums: dict[str, set[str]] = {}
    ob_exclusivity: dict[str, str] = {}
    ob_orphan_exclusivity: dict[str, str] = {}
    ob_path = folder / "orange_book.zip"
    if ob_path.exists():
        with zipfile.ZipFile(ob_path) as oz:
            def ob_rows(name: str):
                return csv.DictReader(
                    io.StringIO(oz.read(name).decode("cp1252", errors="replace")),
                    delimiter="~",
                )

            for r in ob_rows("products.txt"):
                app = r.get("Appl_No", "").strip().zfill(6)
                dt = parse_date(r.get("Approval_Date"))
                if dt and (app not in ob_approval or dt < ob_approval[app]):
                    ob_approval[app] = dt
                t = r.get("Appl_Type", "").strip().upper()
                if t == "N":
                    ob_type.setdefault(app, "NDA")
                elif t == "A":
                    ob_type.setdefault(app, "ANDA")
            for r in ob_rows("patent.txt"):
                if r.get("Delist_Flag", "").strip().upper() == "Y":
                    continue
                app = r.get("Appl_No", "").strip().zfill(6)
                dt = parse_date(r.get("Patent_Expire_Date_Text"))
                if dt and (app not in ob_patents or dt > ob_patents[app]):
                    ob_patents[app] = dt
                pno = r.get("Patent_No", "").strip()
                if pno:
                    ob_patent_nums.setdefault(app, set()).add(pno)
            for r in ob_rows("exclusivity.txt"):
                app = r.get("Appl_No", "").strip().zfill(6)
                dt = parse_date(r.get("Exclusivity_Date"))
                code = r.get("Exclusivity_Code", "").strip().upper()
                if dt and (app not in ob_exclusivity or dt > ob_exclusivity[app]):
                    ob_exclusivity[app] = dt
                if dt and code.startswith("ODE"):
                    if app not in ob_orphan_exclusivity or dt > ob_orphan_exclusivity[app]:
                        ob_orphan_exclusivity[app] = dt

    # Parse FDA Purple Book (351(a) reference biologics vs 351(k) biosimilars/interchangeables + orphan dates)
    purple_book = parse_purple_book(folder / "purple_book.csv")

    dbfile = ROOT / "database/public.sqlite"
    with tempfile.NamedTemporaryFile(dir=dbfile.parent, delete=False) as temp:
        tmp = Path(temp.name)
    try:
        with sqlite3.connect(tmp) as db:
            db.executescript(
                """
                CREATE TABLE companies(ticker TEXT PRIMARY KEY, name TEXT, exchange TEXT, source TEXT);
                CREATE TABLE products(
                    ticker TEXT REFERENCES companies,
                    name TEXT,
                    applicant TEXT,
                    application TEXT,
                    appl_type TEXT,
                    ingredient TEXT,
                    form TEXT,
                    marketing_status TEXT,
                    approval_date TEXT,
                    patent_expiry TEXT,
                    exclusivity_expiry TEXT,
                    protection_expiry TEXT,
                    protection_kind TEXT,
                    patent_count INTEGER,
                    regulatory_pathway TEXT,
                    orphan_exclusivity_expiry TEXT,
                    reference_product TEXT,
                    PRIMARY KEY(ticker, name, application)
                );
                CREATE TABLE company_financials(
                    ticker TEXT PRIMARY KEY REFERENCES companies,
                    cik INTEGER,
                    period TEXT,
                    revenue_usd REAL,
                    operating_income_usd REAL,
                    net_income_usd REAL,
                    rd_usd REAL,
                    cash_usd REAL,
                    cash_date TEXT,
                    source TEXT,
                    cash_period TEXT,
                    cash_filed_date TEXT,
                    currency TEXT,
                    fetched_at TEXT,
                    short_term_inv_usd REAL,
                    short_term_inv_date TEXT,
                    ocf_q_usd REAL,
                    ocf_q_period TEXT,
                    ocf_4q_avg_usd REAL,
                    shares_outstanding REAL,
                    shares_date TEXT,
                    shares_kind TEXT
                );
                CREATE TABLE metadata(as_of TEXT);
                """
            )
            db.execute("PRAGMA foreign_keys=ON")
            owners: dict[str, set[str]] = {}
            covered_tickers: set[str] = set()
            if not fda_only:
                universe = []
                for r in json.loads((folder / "nasdaq.json").read_text())["data"]["rows"]:
                    t = r["symbol"]
                    name = r["name"]
                    if (
                        r["industry"].strip() not in INDUSTRIES
                        or t not in listings
                        or re.search(r"warrants?|preferred stock|rights to|units consisting", name, re.I)
                    ):
                        continue
                    name = re.split(
                        r" (?:Common (?:Stock|Shares)|Ordinary Shares|American Depositary|ADS representing|Class [AB] Common)",
                        name,
                        flags=re.I,
                    )[0]
                    universe.append((t, name, listings[t], "https://www.nasdaq.com" + r["url"]))
            for t, name, exchange, source in universe:
                db.execute("insert into companies values(?,?,?,?)", (t, name, exchange, source))
                covered_tickers.add(t)
                for alias in [name, *ALIASES.get(t, [])]:
                    owners.setdefault(norm(alias), set()).add(t)

            with zipfile.ZipFile(folder / "fda.zip") as z:
                def fda_rows(name: str):
                    return csv.DictReader(
                        io.StringIO(z.read(name + ".txt").decode("cp1252", errors="replace")),
                        delimiter="\t",
                    )

                applications = {
                    r["ApplNo"].strip(): (r.get("SponsorName", "").strip(), r.get("ApplType", "").strip().upper())
                    for r in fda_rows("Applications")
                }
                orig_ap: dict[str, str] = {}
                any_ap: dict[str, str] = {}
                if "Submissions.txt" in z.namelist():
                    for r in fda_rows("Submissions"):
                        if r.get("SubmissionStatus", "").strip().upper() != "AP":
                            continue
                        dt = parse_date(r.get("SubmissionStatusDate"))
                        if not dt:
                            continue
                        app_norm = r["ApplNo"].strip().zfill(6)
                        if app_norm not in any_ap or dt < any_ap[app_norm]:
                            any_ap[app_norm] = dt
                        if r.get("SubmissionType", "").strip().upper() == "ORIG":
                            if app_norm not in orig_ap or dt < orig_ap[app_norm]:
                                orig_ap[app_norm] = dt

                mkt_by_prod: dict[tuple[str, str], tuple[str, int]] = {}
                if "MarketingStatus.txt" in z.namelist():
                    for r in fda_rows("MarketingStatus"):
                        app_norm = r["ApplNo"].strip().zfill(6)
                        pno = r.get("ProductNo", "").strip()
                        mid = r.get("MarketingStatusID", "").strip()
                        label, rank = MKT_PRIORITY.get(mid, ("Unknown", 0))
                        key = (app_norm, pno)
                        if key not in mkt_by_prod or rank > mkt_by_prod[key][1]:
                            mkt_by_prod[key] = (label, rank)

                agg: dict[tuple[str, str, str], dict] = {}
                for r in fda_rows("Products"):
                    app_raw = r["ApplNo"].strip()
                    drug_name = r.get("DrugName", "").strip()
                    if not drug_name:
                        continue
                    applicant, appl_type = applications.get(app_raw, ("", ""))
                    ts = owners.get(norm(applicant), set())
                    if len(ts) != 1:
                        continue
                    ticker = next(iter(ts))
                    app_norm = app_raw.zfill(6)
                    pno = r.get("ProductNo", "").strip()
                    mkt_label, mkt_rank = mkt_by_prod.get((app_norm, pno), ("Unknown", 0))
                    ing = r.get("ActiveIngredient", "").strip()
                    form = r.get("Form", "").strip()
                    key = (ticker, drug_name, app_raw)
                    cur = agg.get(key)
                    if cur is None:
                        agg[key] = {
                            "applicant": applicant,
                            "app_norm": app_norm,
                            "appl_type": appl_type or ob_type.get(app_norm, ""),
                            "ingredient": ing,
                            "form": form,
                            "mkt_label": mkt_label,
                            "mkt_rank": mkt_rank,
                        }
                    else:
                        if ing and len(ing) > len(cur["ingredient"]):
                            cur["ingredient"] = ing
                        if form and not cur["form"]:
                            cur["form"] = form
                        if mkt_rank > cur["mkt_rank"]:
                            cur["mkt_label"] = mkt_label
                            cur["mkt_rank"] = mkt_rank

                for (ticker, drug_name, app_raw), meta in agg.items():
                    app_norm = meta["app_norm"]
                    appl_type = meta["appl_type"]
                    approval_date = (
                        orig_ap.get(app_norm)
                        or any_ap.get(app_norm)
                        or ob_approval.get(app_norm)
                    )
                    pat_exp = ob_patents.get(app_norm)
                    exc_exp = ob_exclusivity.get(app_norm)
                    ob_orphan = ob_orphan_exclusivity.get(app_norm)
                    ob_max = max([d for d in (pat_exp, exc_exp, ob_orphan) if d], default=None)
                    orphan_exp = ob_orphan
                    ref_product = None

                    if appl_type == "BLA":
                        pb = purple_book.get(app_norm)
                        if pb:
                            pathway = pb["pathway"]
                            ref_product = pb["reference_product"]
                            orphan_exp = pb["orphan_expiry"] or ob_orphan
                            if pathway == "BLA 351(a)":
                                verified: list[tuple[str, str]] = []
                                if pb["ref_exclusivity_expiry"]:
                                    verified.append((pb["ref_exclusivity_expiry"], "Purple Book · Ref. Exclusivity"))
                                if pb["exclusivity_expiry"]:
                                    verified.append((pb["exclusivity_expiry"], "Purple Book · Exclusivity"))
                                if pb["first_licensure"]:
                                    d12 = add_years(pb["first_licensure"], 12)
                                    if d12:
                                        verified.append((d12, "Purple Book · 351(a) First Licensure"))
                                if orphan_exp:
                                    verified.append((orphan_exp, "Purple Book · Orphan"))
                                if verified:
                                    prot_exp, prot_kind = max(verified, key=lambda x: x[0])
                                else:
                                    prot_exp, prot_kind = None, "BLA 351(a) · Exclusivity unverified in Purple Book"
                            elif pathway in ("BLA 351(k) Biosimilar", "BLA 351(k) Interchangeable"):
                                verified = []
                                if pb["first_inter_expiry"]:
                                    verified.append((pb["first_inter_expiry"], "Purple Book · First Interchangeable"))
                                if orphan_exp:
                                    verified.append((orphan_exp, "Purple Book · Orphan"))
                                if verified:
                                    prot_exp, prot_kind = max(verified, key=lambda x: x[0])
                                else:
                                    sub = "Interchangeable" if "Interchangeable" in pathway else "Biosimilar"
                                    prot_exp = None
                                    prot_kind = f"BLA 351(k) · {sub} (No 12Y Ref. Exclusivity)"
                            else:
                                prot_exp, prot_kind = None, "Unknown · Unverified in Purple Book"
                        else:
                            pathway = "Unknown"
                            prot_exp, prot_kind = None, "Unknown · Unverified in Purple Book"
                    elif appl_type == "ANDA":
                        pathway = "ANDA"
                        if ob_max:
                            prot_exp, prot_kind = ob_max, "Orange Book · Generic"
                        else:
                            prot_exp, prot_kind = None, "ANDA · Generic"
                    elif appl_type == "NDA":
                        pathway = "NDA"
                        if ob_max:
                            if ob_orphan and ob_orphan == ob_max and not pat_exp and exc_exp == ob_orphan:
                                prot_exp, prot_kind = ob_max, "Orange Book · Orphan"
                            else:
                                prot_exp, prot_kind = ob_max, "Orange Book"
                        else:
                            prot_exp, prot_kind = None, "NDA · No Orange Book expiry listed"
                    else:
                        pathway = "Unknown"
                        if ob_max:
                            prot_exp, prot_kind = ob_max, "Orange Book"
                        else:
                            prot_exp, prot_kind = None, "Unknown"

                    db.execute(
                        "insert or ignore into products values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (
                            ticker,
                            drug_name,
                            meta["applicant"],
                            app_raw,
                            appl_type or None,
                            meta["ingredient"] or None,
                            meta["form"] or None,
                            meta["mkt_label"] if meta["mkt_label"] != "Unknown" else None,
                            approval_date,
                            pat_exp,
                            exc_exp,
                            prot_exp,
                            prot_kind,
                            len(ob_patent_nums.get(app_norm, ())),
                            pathway,
                            orphan_exp,
                            ref_product,
                        ),
                    )

            if fda_only:
                for row in financials:
                    padded = tuple(row) + (None,) * max(0, 22 - len(row))
                    db.execute("insert into company_financials values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", padded[:22])
            elif not skip_sec:
                prev_map: dict[str, tuple] = {}
                if dbfile.exists():
                    try:
                        with sqlite3.connect(dbfile) as prev_db:
                            for row in prev_db.execute("select * from company_financials").fetchall():
                                prev_map[str(row[0]).upper()] = tuple(row) + (None,) * max(0, 22 - len(row))
                    except sqlite3.Error:
                        pass
                as_of_iso = datetime.date.today().isoformat()
                sec_data = build_sec_financials(covered_tickers, folder / "sec_tickers.json", as_of_iso, prev_map)
                for ticker, fin in sec_data.items():
                    if "_raw_tuple" in fin:
                        db.execute(
                            "insert or replace into company_financials values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                            fin["_raw_tuple"][:22],
                        )
                        continue
                    db.execute(
                        "insert or replace into company_financials values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (
                            ticker,
                            fin["cik"],
                            fin["period"],
                            fin["revenue_usd"],
                            fin["operating_income_usd"],
                            fin["net_income_usd"],
                            fin["rd_usd"],
                            fin["cash_usd"],
                            fin["cash_date"],
                            fin["source"],
                            fin["cash_period"],
                            fin["cash_filed_date"],
                            fin["currency"],
                            fin["fetched_at"],
                            fin["short_term_inv_usd"],
                            fin["short_term_inv_date"],
                            fin["ocf_q_usd"],
                            fin["ocf_q_period"],
                            fin["ocf_4q_avg_usd"],
                            fin["shares_outstanding"],
                            fin["shares_date"],
                            fin["shares_kind"],
                        ),
                    )

            counts = [
                db.execute("select count(*) from " + t).fetchone()[0]
                for t in ("companies", "products", "company_financials")
            ]
            if counts[0] < 100 or counts[1] < 100:
                raise ValueError("Unexpected upstream coverage; previous database retained")
            db.execute("insert into metadata values(?)", (datetime.date.today().isoformat(),))
        os.replace(tmp, dbfile)
        print("Companies, Enriched FDA Products, SEC Financials:", *counts)
    finally:
        tmp.unlink(missing_ok=True)


def refresh_sec_only(dbfile: Path, sec_tickers_path: Path, as_of_iso: str):
    """Refresh only company_financials atomically using dynamic as-of SEC XBRL frames, retaining existing companies/products."""
    with sqlite3.connect(dbfile) as src:
        covered_tickers = {str(r[0]).upper() for r in src.execute("select ticker from companies").fetchall()}
        prev_map: dict[str, tuple] = {}
        for row in src.execute("select * from company_financials").fetchall():
            prev_map[str(row[0]).upper()] = tuple(row) + (None,) * max(0, 22 - len(row))

    sec_data = build_sec_financials(covered_tickers, sec_tickers_path, as_of_iso, prev_map)
    if len(sec_data) < 100:
        raise ValueError(f"Unexpectedly small SEC financial refresh ({len(sec_data)}); previous database retained")

    with tempfile.NamedTemporaryFile(dir=dbfile.parent, delete=False) as temp:
        tmp = Path(temp.name)
    try:
        import shutil
        shutil.copy2(dbfile, tmp)
        with sqlite3.connect(tmp) as db:
            db.execute("DROP TABLE IF EXISTS company_financials")
            db.execute(
                """
                CREATE TABLE company_financials(
                    ticker TEXT PRIMARY KEY REFERENCES companies,
                    cik INTEGER,
                    period TEXT,
                    revenue_usd REAL,
                    operating_income_usd REAL,
                    net_income_usd REAL,
                    rd_usd REAL,
                    cash_usd REAL,
                    cash_date TEXT,
                    source TEXT,
                    cash_period TEXT,
                    cash_filed_date TEXT,
                    currency TEXT,
                    fetched_at TEXT,
                    short_term_inv_usd REAL,
                    short_term_inv_date TEXT,
                    ocf_q_usd REAL,
                    ocf_q_period TEXT,
                    ocf_4q_avg_usd REAL,
                    shares_outstanding REAL,
                    shares_date TEXT,
                    shares_kind TEXT
                )
                """
            )
            for ticker, fin in sec_data.items():
                if "_raw_tuple" in fin:
                    db.execute(
                        "insert or replace into company_financials values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        fin["_raw_tuple"][:22],
                    )
                    continue
                db.execute(
                    "insert or replace into company_financials values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        ticker,
                        fin["cik"],
                        fin["period"],
                        fin["revenue_usd"],
                        fin["operating_income_usd"],
                        fin["net_income_usd"],
                        fin["rd_usd"],
                        fin["cash_usd"],
                        fin["cash_date"],
                        fin["source"],
                        fin["cash_period"],
                        fin["cash_filed_date"],
                        fin["currency"],
                        fin["fetched_at"],
                        fin["short_term_inv_usd"],
                        fin["short_term_inv_date"],
                        fin["ocf_q_usd"],
                        fin["ocf_q_period"],
                        fin["ocf_4q_avg_usd"],
                        fin["shares_outstanding"],
                        fin["shares_date"],
                        fin["shares_kind"],
                    ),
                )
            cnt = db.execute("select count(*) from company_financials").fetchone()[0]
            cash_cnt = db.execute("select count(*) from company_financials where cash_usd is not null").fetchone()[0]
            max_cd = db.execute("select max(cash_date) from company_financials").fetchone()[0]
            db.execute("delete from metadata")
            db.execute("insert into metadata values(?)", (as_of_iso,))
        os.replace(tmp, dbfile)
        print(f"SEC-only refresh complete: {cnt} financials, {cash_cnt} with cash_usd, max cash_date={max_cd}")
    finally:
        tmp.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path)
    parser.add_argument("--skip-sec", action="store_true")
    parser.add_argument("--fda-only", action="store_true")
    parser.add_argument("--sec-only", action="store_true")
    parser.add_argument("--as-of", type=str, default=None)
    args = parser.parse_args()
    as_of_iso = args.as_of or datetime.date.today().isoformat()
    with tempfile.TemporaryDirectory() as tmp:
        folder = args.inputs or Path(tmp)
        if args.sec_only:
            sec_path = folder / "sec_tickers.json"
            if not args.inputs:
                subprocess.run(
                    ["curl", "-fsSL", "--retry", "2", "--max-time", "60", "-H", f"User-Agent: {SEC_UA}", INPUTS["sec_tickers.json"], "-o", str(sec_path)],
                    check=True,
                )
            refresh_sec_only(ROOT / "database/public.sqlite", sec_path, as_of_iso)
            raise SystemExit(0)
        if not args.inputs:
            for name, url in INPUTS.items():
                if args.fda_only and not name.endswith(".zip"):
                    continue
                if args.skip_sec and name == "sec_tickers.json":
                    continue
                cmd = ["curl", "-fsSL", "--http1.1", "--retry", "2", "--max-time", "90"]
                if "sec.gov" in url:
                    cmd += ["-H", f"User-Agent: {SEC_UA}"]
                else:
                    cmd += ["-A", "Mozilla/5.0"]
                cmd += [url, "-o", str(folder / name)]
                subprocess.run(cmd, check=True)
            pb_url = fetch_purple_book_csv(folder / "purple_book.csv")
            if pb_url:
                print("Fetched FDA Purple Book:", pb_url)
            else:
                print("Warning: FDA Purple Book CSV unavailable; BLAs marked Unknown")
        load(folder, skip_sec=args.skip_sec, fda_only=args.fda_only)

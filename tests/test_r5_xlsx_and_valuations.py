"""Verify Round 5 formula-bearing OOXML (.xlsx) workbooks & 8 valuation reports."""
from __future__ import annotations

from pathlib import Path
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CASES_DIR = ROOT / "reports" / "strategic-upgrade-round5" / "VALUATION_CASES"
TICKERS_8 = ["PFE", "BMY", "MRK", "ABBV", "GILD", "VRTX", "TEVA", "IOVA"]


def test_all_8_xlsx_workbooks_exist_and_contain_live_formulas():
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    for tk in TICKERS_8:
        xp = CASES_DIR / f"{tk}_model.xlsx"
        assert xp.exists(), f"Missing {xp}"
        assert (CASES_DIR / f"{tk}.md").exists(), f"Missing {tk}.md"
        with zipfile.ZipFile(xp, "r") as zf:
            assert "xl/worksheets/sheet1.xml" in zf.namelist()
            root = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
            formulas = [f.text for f in root.findall(".//s:f", ns) if f.text]
            assert "SUM(D14:D23)" in formulas, f"{tk} missing DCF SUM formula!"
            assert "B29+B8-B9" in formulas, f"{tk} missing Equity Value bridge formula!"
            assert "B30/B12" in formulas, f"{tk} missing diluted $/sh formula!"
    # Consolidated workbook must also exist with 9 sheets
    cons = CASES_DIR / "SEEBIO_R5_8_Valuations.xlsx"
    assert cons.exists()
    with zipfile.ZipFile(cons, "r") as zf:
        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        sheets = wb.findall(".//{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheet")
        assert len(sheets) == 9, f"Expected 9 sheets in consolidated workbook, got {len(sheets)}"

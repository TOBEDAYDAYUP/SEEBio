"""Pure-Python OOXML (.xlsx) writer with real Excel formulas (<f>) and cached values (<v>).

Zero external dependencies (uses stdlib zipfile + xml.sax.saxutils).
Round 6 adds institutional financial modeling styles (blue inputs, black formulas,
green cross-sheet links, percentages, multiples, warnings), column widths, and freeze panes
while staying 100% backward-compatible with Round 5 callers.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape
import zipfile


@dataclass
class Cell:
    value: Any = None
    formula: str | None = None
    # Styles:
    # 0=default, 1=bold header, 2=currency ($#,##0), 3=percent (0.0%),
    # 4=bold total currency, 5=per-share decimal ($#,##0.00),
    # 6=blue editable input currency, 7=blue editable input percent,
    # 8=green cross-sheet link currency, 9=multiple (0.0x),
    # 10=blue editable input decimal, 11=warning/flag text, 12=section title
    style: int = 0


def _col_letter(idx_0: int) -> str:
    n = idx_0 + 1
    out = []
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out.append(chr(65 + rem))
    return "".join(reversed(out))


def _sheet_xml(
    rows: list[list[Cell | Any]],
    col_widths: list[float] | None = None,
    freeze_cell: str | None = None,
) -> str:
    lines = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    ]
    if freeze_cell:
        # e.g. "B2" freezes row 1 & col A
        col_part = "".join(ch for ch in freeze_cell if ch.isalpha())
        row_part = "".join(ch for ch in freeze_cell if ch.isdigit())
        x_split = max(0, ord(col_part[0].upper()) - ord("A")) if col_part else 0
        y_split = max(0, int(row_part) - 1) if row_part else 1
        lines.append(
            f'<sheetViews><sheetView workbookViewId="0"><pane xSplit="{x_split}" ySplit="{y_split}" '
            f'topLeftCell="{escape(freeze_cell)}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'
        )
    if col_widths:
        lines.append("<cols>")
        for i, w in enumerate(col_widths, start=1):
            lines.append(f'<col min="{i}" max="{i}" width="{w:.1f}" customWidth="1"/>')
        lines.append("</cols>")
    lines.append("<sheetData>")
    for r_idx, row in enumerate(rows, start=1):
        lines.append(f'<row r="{r_idx}">')
        for c_idx, raw in enumerate(row):
            cell = raw if isinstance(raw, Cell) else Cell(value=raw)
            ref = f"{_col_letter(c_idx)}{r_idx}"
            s_attr = f' s="{cell.style}"' if cell.style else ""
            if cell.formula is not None:
                f_xml = escape(cell.formula.lstrip("="))
                if isinstance(cell.value, bool):
                    lines.append(f'<c r="{ref}" t="b"{s_attr}><f>{f_xml}</f><v>{1 if cell.value else 0}</v></c>')
                elif isinstance(cell.value, (int, float)):
                    lines.append(f'<c r="{ref}"{s_attr}><f>{f_xml}</f><v>{cell.value}</v></c>')
                elif isinstance(cell.value, str):
                    lines.append(f'<c r="{ref}" t="str"{s_attr}><f>{f_xml}</f><v>{escape(cell.value)}</v></c>')
                else:
                    lines.append(f'<c r="{ref}"{s_attr}><f>{f_xml}</f></c>')
            elif cell.value is None:
                continue
            elif isinstance(cell.value, bool):
                lines.append(f'<c r="{ref}" t="b"{s_attr}><v>{1 if cell.value else 0}</v></c>')
            elif isinstance(cell.value, (int, float)):
                lines.append(f'<c r="{ref}"{s_attr}><v>{cell.value}</v></c>')
            else:
                lines.append(
                    f'<c r="{ref}" t="inlineStr"{s_attr}><is><t xml:space="preserve">{escape(str(cell.value))}</t></is></c>'
                )
        lines.append("</row>")
    lines.append("</sheetData></worksheet>")
    return "\n".join(lines)


STYLES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="5">
    <numFmt numFmtId="164" formatCode="$#,##0;($#,##0);&quot;-&quot;"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
    <numFmt numFmtId="166" formatCode="$#,##0.00;($#,##0.00);&quot;-&quot;"/>
    <numFmt numFmtId="167" formatCode="0.0&quot;x&quot;"/>
    <numFmt numFmtId="168" formatCode="0.00"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF20211F"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF20211F"/></font>
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF0000FF"/></font>
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF008000"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF991B1B"/></font>
    <font><b/><sz val="12"/><name val="Calibri"/><color rgb="FF245B45"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE9EFEA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBEB"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top style="thin"><color rgb="FF789C89"/></top><bottom style="double"><color rgb="FF245B45"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="13">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
    <xf numFmtId="165" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="168" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>"""


def write_xlsx(
    path: Path,
    sheets: list[tuple[str, list[list[Cell | Any]]]],
    *,
    col_widths_map: dict[str, list[float]] | None = None,
    freeze_map: dict[str, str] | None = None,
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    safe_sheets = [
        (name[:31].replace("/", "-").replace("\\", "-").replace(":", "-"), rows)
        for name, rows in sheets
    ]

    content_types = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ]
    for i in range(1, len(safe_sheets) + 1):
        content_types.append(
            f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        )
    content_types.append("</Types>")

    root_rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"""

    wb_sheets = [
        f'<sheet name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>'
        for i, (name, _) in enumerate(safe_sheets, start=1)
    ]
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets>{"".join(wb_sheets)}</sheets></workbook>'
    )

    wb_rels = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    ]
    for i in range(1, len(safe_sheets) + 1):
        wb_rels.append(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
        )
    wb_rels.append(
        f'<Relationship Id="rId{len(safe_sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    )
    wb_rels.append("</Relationships>")

    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", "\n".join(content_types))
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook)
        zf.writestr("xl/_rels/workbook.xml.rels", "\n".join(wb_rels))
        zf.writestr("xl/styles.xml", STYLES_XML)
        for i, (name, rows) in enumerate(safe_sheets, start=1):
            orig_name = sheets[i - 1][0]
            cw = (col_widths_map or {}).get(orig_name) or (col_widths_map or {}).get(name)
            fz = (freeze_map or {}).get(orig_name) or (freeze_map or {}).get(name)
            zf.writestr(f"xl/worksheets/sheet{i}.xml", _sheet_xml(rows, cw, fz))

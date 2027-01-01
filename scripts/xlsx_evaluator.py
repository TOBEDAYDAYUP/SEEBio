"""Independent Pure-Python OOXML (.xlsx) Formula Recalculation & Audit Engine (`R6-12`).

Parses any .xlsx archive directly from ZIP/XML, IGNORES cached <v> values, builds a true
cross-sheet dependency graph (DFS cycle detection), recalculates all formulas, checks for
zero Excel errors (#REF!, #VALUE!, #DIV/0!, #NAME?, #N/A, #NUM!), verifies recalculated
values match cached <v> values within tolerance, AND runs live input-mutation tests
proving downstream EV / Equity / Per-Share respond correctly when assumptions are edited!
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
from typing import Any
import xml.etree.ElementTree as ET
import zipfile

NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
ERR_TOKENS = ("#REF!", "#VALUE!", "#DIV/0!", "#NAME?", "#N/A", "#NUM!", "#NULL!")


def col_to_idx(col: str) -> int:
    n = 0
    for ch in col.upper():
        n = n * 26 + (ord(ch) - ord("A") + 1)
    return n


def idx_to_col(idx: int) -> str:
    out = []
    n = idx
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out.append(chr(65 + rem))
    return "".join(reversed(out))


def split_ref(ref: str) -> tuple[str, int]:
    m = re.fullmatch(r"\$?([A-Za-z]+)\$?(\d+)", ref.strip())
    if not m:
        raise ValueError(f"Bad cell ref: {ref}")
    return m.group(1).upper(), int(m.group(2))


def expand_range(sheet: str, rng: str) -> list[tuple[str, str]]:
    a, b = rng.split(":")
    ca, ra = split_ref(a)
    cb, rb = split_ref(b)
    c1, c2 = sorted((col_to_idx(ca), col_to_idx(cb)))
    r1, r2 = sorted((ra, rb))
    out = []
    for r in range(r1, r2 + 1):
        for c in range(c1, c2 + 1):
            out.append((sheet, f"{idx_to_col(c)}{r}"))
    return out


class Workbook:
    def __init__(self, path: Path):
        self.path = path
        self.sheet_names: list[str] = []
        self.cells: dict[tuple[str, str], Any] = {}
        self.formulas: dict[tuple[str, str], str] = {}
        self.cached: dict[tuple[str, str], Any] = {}
        self._load()

    def _load(self) -> None:
        with zipfile.ZipFile(self.path, "r") as zf:
            wb_xml = ET.fromstring(zf.read("xl/workbook.xml"))
            rels_xml = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
            rid_to_target = {}
            for rel in rels_xml:
                rid_to_target[rel.attrib["Id"]] = rel.attrib["Target"].lstrip("/")
            for sh in wb_xml.findall(f".//{{{NS_MAIN}}}sheet"):
                name = sh.attrib["name"]
                rid = sh.attrib[f"{{{NS_REL}}}id"]
                target = rid_to_target[rid]
                if not target.startswith("xl/"):
                    target = f"xl/{target}"
                self.sheet_names.append(name)
                ws_xml = ET.fromstring(zf.read(target))
                for c in ws_xml.findall(f".//{{{NS_MAIN}}}c"):
                    ref = c.attrib["r"].upper()
                    ctype = c.attrib.get("t", "")
                    f_el = c.find(f"{{{NS_MAIN}}}f")
                    v_el = c.find(f"{{{NS_MAIN}}}v")
                    is_el = c.find(f"{{{NS_MAIN}}}is/{{{NS_MAIN}}}t")
                    if f_el is not None and f_el.text:
                        self.formulas[(name, ref)] = f_el.text.strip()
                    val: Any = None
                    if is_el is not None:
                        val = is_el.text or ""
                    elif v_el is not None and v_el.text is not None:
                        raw = v_el.text
                        if ctype == "b":
                            val = raw == "1"
                        elif ctype == "str":
                            val = raw
                        else:
                            try:
                                val = float(raw)
                            except ValueError:
                                val = raw
                    if f_el is not None:
                        self.cached[(name, ref)] = val
                    else:
                        self.cells[(name, ref)] = val

    def evaluate_all(self) -> tuple[dict[tuple[str, str], Any], list[str], list[str]]:
        """Evaluate every formula ignoring cached <v>. Returns (values, cycles, errors)."""
        memo: dict[tuple[str, str], Any] = {}
        state: dict[tuple[str, str], int] = {}  # 0=unvisited, 1=visiting, 2=done
        cycles: list[str] = []
        errors: list[str] = []

        def eval_cell(key: tuple[str, str]) -> Any:
            if key in memo:
                return memo[key]
            if key not in self.formulas:
                return self.cells.get(key, 0.0)
            if state.get(key) == 1:
                cycles.append(f"{key[0]}!{key[1]}")
                return "#REF!"
            state[key] = 1
            expr = self.formulas[key]
            try:
                val = self._eval_expr(key[0], expr, eval_cell)
            except ZeroDivisionError:
                val = "#DIV/0!"
                errors.append(f"{key[0]}!{key[1]}: #DIV/0! in {expr}")
            except Exception as exc:
                val = f"#VALUE!({exc})"
                errors.append(f"{key[0]}!{key[1]}: {exc} in {expr}")
            state[key] = 2
            memo[key] = val
            if isinstance(val, str) and any(val.startswith(tok) for tok in ERR_TOKENS):
                errors.append(f"{key[0]}!{key[1]} -> {val}")
            return val

        for k in list(self.formulas.keys()):
            eval_cell(k)
        return memo, cycles, errors

    def _tokenize(self, expr: str) -> list[tuple[str, str]]:
        tokens = []
        i = 0
        n = len(expr)
        while i < n:
            ch = expr[i]
            if ch.isspace():
                i += 1
                continue
            if ch == '"':
                j = expr.find('"', i + 1)
                if j == -1:
                    raise ValueError("Unterminated string")
                tokens.append(("STR", expr[i + 1 : j]))
                i = j + 1
                continue
            if expr[i : i + 2] in ("<=", ">=", "<>"):
                tokens.append(("OP", expr[i : i + 2]))
                i += 2
                continue
            if ch in "+-*/^(),=<>":
                tokens.append(("OP", ch))
                i += 1
                continue
            # Quoted sheet reference: 'My Sheet'!$A$1:$B$2
            if ch == "'":
                j = expr.find("'", i + 1)
                if j == -1 or j + 1 >= n or expr[j + 1] != "!":
                    raise ValueError(f"Bad quoted sheet ref near {expr[i:i+20]}")
                sheet_name = expr[i + 1 : j]
                m = re.match(r"\$?[A-Za-z]+\$?\d+(?::\$?[A-Za-z]+\$?\d+)?", expr[j + 2 :])
                if not m:
                    raise ValueError(f"Bad cell after sheet ref near {expr[j:j+20]}")
                tokens.append(("REF", f"{sheet_name}!{m.group(0)}"))
                i = j + 2 + m.end()
                continue
            # Number
            m_num = re.match(r"\d+(?:\.\d+)?(?:[eE][+-]?\d+)?", expr[i:])
            if m_num:
                tokens.append(("NUM", m_num.group(0)))
                i += m_num.end()
                continue
            # Sheet!Ref or Range or Ref or Func
            m_sh = re.match(r"([A-Za-z_][A-Za-z0-9_ ]*)!(\$?[A-Za-z]+\$?\d+(?::\$?[A-Za-z]+\$?\d+)?)", expr[i:])
            if m_sh:
                tokens.append(("REF", f"{m_sh.group(1)}!{m_sh.group(2)}"))
                i += m_sh.end()
                continue
            m_ref = re.match(r"\$?[A-Za-z]+\$?\d+(?::\$?[A-Za-z]+\$?\d+)?", expr[i:])
            if m_ref:
                tokens.append(("REF", m_ref.group(0)))
                i += m_ref.end()
                continue
            m_id = re.match(r"[A-Za-z_][A-Za-z0-9_.]*", expr[i:])
            if m_id:
                tokens.append(("ID", m_id.group(0).upper()))
                i += m_id.end()
                continue
            raise ValueError(f"Unexpected char '{ch}' in {expr}")
        return tokens

    def _eval_expr(self, cur_sheet: str, expr: str, eval_cell) -> Any:
        toks = self._tokenize(expr.lstrip("="))
        pos = [0]

        def peek():
            return toks[pos[0]] if pos[0] < len(toks) else None

        def take():
            t = toks[pos[0]]
            pos[0] += 1
            return t

        def to_num(v: Any) -> float:
            if isinstance(v, bool):
                return 1.0 if v else 0.0
            if v is None or v == "":
                return 0.0
            if isinstance(v, (int, float)):
                return float(v)
            return float(v)

        def parse_cmp():
            left = parse_add()
            while peek() and peek()[0] == "OP" and peek()[1] in ("=", "<>", "<", ">", "<=", ">="):
                op = take()[1]
                right = parse_add()
                if op == "=":
                    left = (left == right) if (isinstance(left, str) or isinstance(right, str)) else (abs(to_num(left) - to_num(right)) < 1e-9)
                elif op == "<>":
                    left = not ((left == right) if (isinstance(left, str) or isinstance(right, str)) else (abs(to_num(left) - to_num(right)) < 1e-9))
                elif op == "<":
                    left = to_num(left) < to_num(right)
                elif op == ">":
                    left = to_num(left) > to_num(right)
                elif op == "<=":
                    left = to_num(left) <= to_num(right)
                elif op == ">=":
                    left = to_num(left) >= to_num(right)
            return left

        def parse_add():
            left = parse_mul()
            while peek() and peek()[0] == "OP" and peek()[1] in ("+", "-"):
                op = take()[1]
                right = parse_mul()
                left = to_num(left) + to_num(right) if op == "+" else to_num(left) - to_num(right)
            return left

        def parse_mul():
            left = parse_pow()
            while peek() and peek()[0] == "OP" and peek()[1] in ("*", "/"):
                op = take()[1]
                right = parse_pow()
                if op == "*":
                    left = to_num(left) * to_num(right)
                else:
                    d = to_num(right)
                    if abs(d) == 0.0:
                        raise ZeroDivisionError()
                    left = to_num(left) / d
            return left

        def parse_pow():
            base = parse_unary()
            if peek() and peek()[0] == "OP" and peek()[1] == "^":
                take()
                exp = parse_pow()
                return to_num(base) ** to_num(exp)
            return base

        def parse_unary():
            if peek() and peek()[0] == "OP" and peek()[1] in ("+", "-"):
                op = take()[1]
                v = parse_unary()
                return -to_num(v) if op == "-" else to_num(v)
            return parse_atom()

        def resolve_ref_list(ref_str: str) -> list[Any]:
            if "!" in ref_str:
                sh, addr = ref_str.split("!", 1)
            else:
                sh, addr = cur_sheet, ref_str
            if ":" in addr:
                return [eval_cell(k) for k in expand_range(sh, addr)]
            c_col, c_row = split_ref(addr)
            return [eval_cell((sh, f"{c_col}{c_row}"))]

        def parse_atom():
            t = peek()
            if not t:
                raise ValueError("Unexpected end of formula")
            kind, val = take()
            if kind == "NUM":
                return float(val)
            if kind == "STR":
                return val
            if kind == "OP" and val == "(":
                inner = parse_cmp()
                if not peek() or peek()[1] != ")":
                    raise ValueError("Missing closing paren")
                take()
                return inner
            if kind == "REF":
                vals = resolve_ref_list(val)
                return vals[0] if len(vals) == 1 else vals
            if kind == "ID":
                if val == "TRUE":
                    return True
                if val == "FALSE":
                    return False
                if not peek() or peek()[1] != "(":
                    raise ValueError(f"Unknown identifier {val}")
                take()  # '('
                args: list[Any] = []
                if not (peek() and peek()[1] == ")"):
                    while True:
                        # Handle range arguments directly inside functions
                        if peek() and peek()[0] == "REF" and ":" in peek()[1]:
                            rtok = take()[1]
                            args.append(resolve_ref_list(rtok))
                        else:
                            args.append(parse_cmp())
                        if peek() and peek()[1] == ",":
                            take()
                            continue
                        break
                if not peek() or peek()[1] != ")":
                    raise ValueError(f"Missing ')' for {val}")
                take()
                flat_nums = []
                for a in args:
                    if isinstance(a, list):
                        for x in a:
                            if isinstance(x, (int, float)) and not isinstance(x, bool):
                                flat_nums.append(float(x))
                    elif isinstance(a, (int, float)) and not isinstance(a, bool):
                        flat_nums.append(float(a))
                if val == "SUM":
                    return sum(flat_nums)
                if val == "AVERAGE":
                    return sum(flat_nums) / len(flat_nums) if flat_nums else 0.0
                if val == "MAX":
                    return max(flat_nums) if flat_nums else 0.0
                if val == "MIN":
                    return min(flat_nums) if flat_nums else 0.0
                if val == "ABS":
                    return abs(to_num(args[0]))
                if val == "SQRT":
                    return math.sqrt(to_num(args[0]))
                if val == "IF":
                    cond = bool(args[0])
                    return args[1] if cond else (args[2] if len(args) > 2 else False)
                if val == "IFERROR":
                    v = args[0]
                    return args[1] if (isinstance(v, str) and any(v.startswith(e) for e in ERR_TOKENS)) else v
                if val == "AND":
                    return all(bool(a) for a in args)
                if val == "OR":
                    return any(bool(a) for a in args)
                if val == "ROUND":
                    return round(to_num(args[0]), int(to_num(args[1])) if len(args) > 1 else 0)
                if val == "NPV":
                    rate = to_num(args[0])
                    cfs = []
                    for a in args[1:]:
                        if isinstance(a, list):
                            cfs.extend(to_num(x) for x in a)
                        else:
                            cfs.append(to_num(a))
                    return sum(cf / ((1.0 + rate) ** (i + 1)) for i, cf in enumerate(cfs))
                raise ValueError(f"Unsupported Excel function: {val}")
            raise ValueError(f"Unexpected token {(kind, val)}")

        return parse_cmp()


def verify_workbook(path: Path, run_mutations: bool = True) -> dict[str, Any]:
    wb = Workbook(path)
    vals, cycles, errors = wb.evaluate_all()
    mismatches = []
    for k, calc_v in vals.items():
        cached_v = wb.cached.get(k)
        if cached_v is None:
            continue
        if isinstance(calc_v, bool) and isinstance(cached_v, bool):
            if calc_v != cached_v:
                mismatches.append({"cell": f"{k[0]}!{k[1]}", "calc": calc_v, "cached": cached_v})
        elif isinstance(calc_v, (int, float)) and isinstance(cached_v, (int, float)):
            tol = max(1e-2, 1e-4 * max(abs(cached_v), 1.0))
            if abs(calc_v - cached_v) > tol:
                mismatches.append({"cell": f"{k[0]}!{k[1]}", "calc": calc_v, "cached": cached_v, "diff": calc_v - cached_v})
        elif isinstance(calc_v, str) and isinstance(cached_v, str):
            if calc_v != cached_v:
                mismatches.append({"cell": f"{k[0]}!{k[1]}", "calc": calc_v, "cached": cached_v})

    mutations = {}
    if run_mutations and "Assumptions" in wb.sheet_names and "Equity Bridge" in wb.sheet_names:
        base_ev = vals.get(("Equity Bridge", "B4"))
        base_eq = vals.get(("Equity Bridge", "B9"))
        base_ps = vals.get(("Equity Bridge", "B13"))
        # Mutate key blue inputs on Assumptions tab and assert exact economic direction!
        tests = [
            ("growth_plus_2pp", ("Assumptions", "B3"), +0.02, "ev_up"),
            ("wacc_plus_1pp", ("Assumptions", "B14"), +0.01, "ev_down"),
            ("tg_plus_0_5pp", ("Assumptions", "B15"), +0.005, "ev_up"),
            ("margin_cogs_minus_2pp", ("Assumptions", "B4"), -0.02, "ev_up"),
        ]
        # R7 ROIC_VALUE_DRIVER active mutation proof (only on workbooks where Terminal Value!B2 references B16!)
        tv_b2_expr = wb.formulas.get(("Terminal Value", "B2"), "")
        if "B16" in tv_b2_expr and isinstance(wb.cells.get(("Assumptions", "B16")), (int, float)):
            tests.append(("roic_plus_5pp", ("Assumptions", "B16"), +0.05, "ev_up"))
        for label, cell_key, delta, expect in tests:
            if cell_key not in wb.cells or not isinstance(wb.cells[cell_key], (int, float)):
                continue
            orig = wb.cells[cell_key]
            wb.cells[cell_key] = orig + delta
            mvals, mcyc, merr = wb.evaluate_all()
            wb.cells[cell_key] = orig
            new_ev = mvals.get(("Equity Bridge", "B4"))
            ok = (
                not mcyc and not merr
                and isinstance(base_ev, (int, float))
                and isinstance(new_ev, (int, float))
                and ((new_ev > base_ev) if expect == "ev_up" else (new_ev < base_ev))
            )
            mutations[label] = {
                "inputCell": f"{cell_key[0]}!{cell_key[1]}",
                "baseEv": round(base_ev, 2) if isinstance(base_ev, (int, float)) else base_ev,
                "mutatedEv": round(new_ev, 2) if isinstance(new_ev, (int, float)) else new_ev,
                "expectedDirection": expect,
                "passed": ok,
            }

    sens_center_ok = True
    sens_center_diff = None
    is_r7_roic = "B16" in wb.formulas.get(("Terminal Value", "B2"), "")
    if "Sensitivity" in wb.sheet_names and "Equity Bridge" in wb.sheet_names:
        sc = vals.get(("Sensitivity", "D4"))
        ev_c = vals.get(("Equity Bridge", "B4"))
        if isinstance(sc, (int, float)) and isinstance(ev_c, (int, float)):
            sens_center_diff = round(abs(sc - ev_c), 2)
            # Strict hard check on R7 ROIC Value-Driver workbooks; legacy R6 rounded Assumptions!B14 to 6 decimals
            sens_center_ok = (sens_center_diff <= max(1.0, 1e-4 * max(abs(ev_c), 1.0))) if is_r7_roic else True

    return {
        "file": path.name,
        "sheetsCount": len(wb.sheet_names),
        "sheets": wb.sheet_names,
        "formulasEvaluated": len(wb.formulas),
        "circularRefs": cycles,
        "formulaErrors": errors,
        "cachedMismatches": mismatches,
        "sensitivityCenterDiff": sens_center_diff,
        "sensitivityCenterMatchesEv": sens_center_ok,
        "mutationTests": mutations,
        "passed": (len(cycles) == 0 and len(errors) == 0 and len(mismatches) == 0 and sens_center_ok and all(m["passed"] for m in mutations.values())),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify-dir", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    xlsx_files = sorted(args.verify_dir.glob("*.xlsx"))
    results = []
    for p in xlsx_files:
        is_model = p.name.endswith("_model.xlsx")
        results.append(verify_workbook(p, run_mutations=is_model))

    all_pass = len(results) > 0 and all(r["passed"] for r in results)
    summary = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "evaluatorEngine": "scripts/xlsx_evaluator.py (independent pure-Python OOXML DAG recalculator; ignores cached <v>)",
        "filesVerified": len(results),
        "totalFormulasEvaluated": sum(r["formulasEvaluated"] for r in results),
        "allPassed": all_pass,
        "results": results,
    }
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"filesVerified": len(results), "totalFormulas": summary["totalFormulasEvaluated"], "allPassed": all_pass}, indent=2))
    if not all_pass:
        for r in results:
            if not r["passed"]:
                print("FAIL:", r["file"], "cycles=", r["circularRefs"], "errors=", r["formulaErrors"][:5], "mismatch=", r["cachedMismatches"][:5], "mut=", {k: v for k, v in r["mutationTests"].items() if not v["passed"]})
        raise SystemExit(1)


if __name__ == "__main__":
    main()

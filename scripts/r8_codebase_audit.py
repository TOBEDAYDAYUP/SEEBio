#!/usr/bin/env python3
"""SEE BIO Round 8 — Codebase, Duplication, Complexity, Dependency & Bundle Audit (stdlib only)."""
from __future__ import annotations

import argparse
import ast
import json
import os
import re
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "reports" / "engineering-refactor-round8"
SKIP_DIRS = {
    ".git",
    "node_modules",
    ".next",
    ".venv",
    "__pycache__",
    "cache",
    "out",
    "dist",
    "reports",
    "logs",
    "docs",
    "experiments",
}

TS_EXTS = {".ts", ".tsx", ".mts", ".cts", ".mjs", ".js"}
PY_EXTS = {".py"}
HIST_AUDIT_RE = re.compile(r"^r[2-7]_.*\.py$")
NEXT_RESERVED_EXPORTS = {
    "default",
    "GET",
    "POST",
    "PUT",
    "DELETE",
    "PATCH",
    "HEAD",
    "OPTIONS",
    "dynamic",
    "revalidate",
    "runtime",
    "metadata",
    "viewport",
    "config",
    "generateMetadata",
    "generateStaticParams",
}

BRANCH_RE = re.compile(r"\b(if|else\s+if|for|while|case|catch)\b|\?\s*[^:?]+\s*:|&&|\|\|")
TS_IMPORT_RE = re.compile(
    r"""(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)|import\(\s*['"]([^'"]+)['"]\s*\)"""
)
TS_EXPORT_RE = re.compile(
    r"""^export\s+(?:async\s+)?(?:function|const|let|class|type|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)""",
    re.MULTILINE,
)
TS_FUNC_RE = re.compile(
    r"""^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(|^(?:export\s+)?const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>""",
    re.MULTILINE,
)
DB_REF_RE = re.compile(r"""["'`](public|trials|market|evidence|mcts|pit|prices)\.sqlite["'`]""")
REPORTS_REF_RE = re.compile(r"""reports/strategic-upgrade""")


def classify_file(rel: Path) -> str | None:
    s = rel.as_posix()
    if any(part in SKIP_DIRS for part in rel.parts):
        return None
    if rel.parts[0] == "tests":
        return "test_code"
    if rel.suffix in TS_EXTS and rel.parts[0] in {"app", "components", "lib", "pages"}:
        return "production_ts_tsx"
    if rel.suffix in PY_EXTS:
        if rel.parts[0] == "scripts":
            if HIST_AUDIT_RE.match(rel.name):
                return "historical_audit_py"
            return "production_py"
        if len(rel.parts) == 1:
            return "production_py"
    if rel.parts[0] in {"config"} or (rel.parts[:2] == ("scripts", "migrations") and rel.suffix == ".sql"):
        return "config_and_migrations"
    if rel.suffix in {".css"} and rel.parts[0] == "app":
        return "production_ts_tsx"
    if len(rel.parts) == 1 and rel.name in {"next.config.mjs", "tsconfig.json", "package.json", "proxy.ts", "middleware.ts"}:
        return "config_and_migrations"
    return None


def iter_tracked_files() -> list[tuple[Path, str]]:
    out: list[tuple[Path, str]] = []
    for root, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in sorted(dirs) if d not in SKIP_DIRS]
        rp = Path(root).relative_to(ROOT)
        for fn in sorted(files):
            rel = rp / fn if str(rp) != "." else Path(fn)
            cat = classify_file(rel)
            if cat:
                out.append((rel, cat))
    return out


def count_lines(text: str, ext: str) -> dict[str, int]:
    lines = text.splitlines()
    blank = 0
    comment = 0
    code = 0
    logical = 0
    in_block = False
    for raw in lines:
        s = raw.strip()
        if not s:
            blank += 1
            continue
        if ext == ".py":
            if s.startswith("#"):
                comment += 1
            else:
                code += 1
                if not s.startswith((")", "]", "}")):
                    logical += 1
        elif ext in {".sql"}:
            if s.startswith("--"):
                comment += 1
            else:
                code += 1
                if ";" in s:
                    logical += s.count(";")
        else:
            if in_block:
                comment += 1
                if "*/" in s:
                    in_block = False
                continue
            if s.startswith("/*"):
                comment += 1
                if "*/" not in s:
                    in_block = True
                continue
            if s.startswith("//"):
                comment += 1
                continue
            code += 1
            if ext in TS_EXTS:
                logical += max(1, s.count(";")) if s.endswith(";") else (1 if not s.startswith(("}", ")", "]")) else 0)
            else:
                logical += 1
    return {"total": len(lines), "code": code, "logical": logical, "comment": comment, "blank": blank}


def python_complexity_and_funcs(rel: Path, text: str) -> tuple[int, int, list[dict[str, Any]], list[str]]:
    funcs: list[dict[str, Any]] = []
    imports: list[str] = []
    total_cc = 0
    total_cog = 0
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return 1, 0, [], []

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                imports.append(a.name)
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            imports.append("." * node.level + mod)

    def node_cc(fn: ast.AST) -> tuple[int, int]:
        cc = 1
        cog = 0

        def walk_cog(n: ast.AST, depth: int) -> None:
            nonlocal cc, cog
            inc = False
            if isinstance(n, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.IfExp)):
                cc += 1
                cog += 1 + depth
                inc = True
            elif isinstance(n, ast.BoolOp):
                cc += max(0, len(n.values) - 1)
                cog += max(0, len(n.values) - 1)
            elif isinstance(n, ast.comprehension):
                cc += 1 + len(n.ifs)
                cog += 1 + len(n.ifs)
            for child in ast.iter_child_nodes(n):
                if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    continue
                walk_cog(child, depth + (1 if inc else 0))

        walk_cog(fn, 0)
        return cc, cog

    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            end = getattr(node, "end_lineno", node.lineno) or node.lineno
            cc, cog = node_cc(node)
            total_cc += cc
            total_cog += cog
            funcs.append({
                "file": rel.as_posix(),
                "name": node.name,
                "lines": end - node.lineno + 1,
                "startLine": node.lineno,
                "cyclomatic": cc,
                "cognitive": cog,
            })
    return total_cc, total_cog, funcs, imports


def ts_complexity_and_funcs(rel: Path, text: str) -> tuple[int, int, list[dict[str, Any]], list[str]]:
    imports = []
    for m in TS_IMPORT_RE.finditer(text):
        spec = m.group(1) or m.group(2) or m.group(3)
        if spec:
            imports.append(spec)

    lines = text.splitlines()
    depth = 0
    cc = 1
    cog = 0
    for raw in lines:
        s = raw.strip()
        if s.startswith(("//", "*", "/*")):
            continue
        hits = len(BRANCH_RE.findall(s))
        if hits:
            cc += hits
            cog += hits + (depth if re.search(r"\b(if|for|while|catch)\b", s) else 0)
        depth = max(0, depth + s.count("{") - s.count("}"))

    funcs: list[dict[str, Any]] = []
    for m in TS_FUNC_RE.finditer(text):
        name = m.group(1) or m.group(2)
        start_idx = text[: m.start()].count("\n")
        brace_depth = 0
        seen_open = False
        end_idx = start_idx
        for i in range(start_idx, len(lines)):
            ln = lines[i]
            brace_depth += ln.count("{") - ln.count("}")
            if "{" in ln:
                seen_open = True
            if seen_open and brace_depth <= 0:
                end_idx = i
                break
        if seen_open:
            funcs.append({
                "file": rel.as_posix(),
                "name": name,
                "lines": end_idx - start_idx + 1,
                "startLine": start_idx + 1,
                "cyclomatic": None,
                "cognitive": None,
            })
    return cc, cog, funcs, imports


def normalize_for_dup(lines: list[str], ext: str) -> list[tuple[int, str]]:
    out: list[tuple[int, str]] = []
    for idx, raw in enumerate(lines, start=1):
        s = raw.strip()
        if not s:
            continue
        if ext == ".py" and s.startswith("#"):
            continue
        if ext != ".py" and s.startswith(("//", "*", "/*", "*/")):
            continue
        if s in {"{", "}", "};", "});", ")", "],", "]", "return;", "try {", "} finally {"}:
            continue
        if s.startswith(("import ", "from ", "export type ", "type ")):
            continue
        norm = re.sub(r"\s+", " ", s)
        if len(norm) >= 12:
            out.append((idx, norm))
    return out


def compute_duplication(files: list[tuple[Path, str, str]], window: int = 8) -> dict[str, Any]:
    buckets: dict[tuple[str, ...], list[tuple[str, int]]] = defaultdict(list)
    total_norm_lines = 0
    for rel, cat, text in files:
        if cat not in {"production_ts_tsx", "production_py", "historical_audit_py"}:
            continue
        norm = normalize_for_dup(text.splitlines(), rel.suffix)
        total_norm_lines += len(norm)
        for i in range(0, len(norm) - window + 1):
            key = tuple(line for _, line in norm[i : i + window])
            buckets[key].append((rel.as_posix(), norm[i][0]))

    dup_line_marks: dict[str, set[int]] = defaultdict(set)
    clone_pairs: dict[tuple[str, str], int] = defaultdict(int)
    sample_clones: list[dict[str, Any]] = []
    for key, occ in buckets.items():
        if len(occ) < 2:
            continue
        unique_files = sorted({f for f, _ in occ})
        # Count intra-file separated occurrences too (>window lines apart)
        if len(unique_files) == 1 and abs(occ[-1][1] - occ[0][1]) < window:
            continue
        for f, ln in occ:
            for k in range(window):
                dup_line_marks[f].add(ln + k)
        for i in range(len(occ)):
            for j in range(i + 1, min(len(occ), i + 4)):
                pair = tuple(sorted((occ[i][0], occ[j][0])))
                clone_pairs[pair] += 1
        if len(sample_clones) < 35 and len(unique_files) >= 2:
            sample_clones.append({
                "windowLines": window,
                "occurrences": [{"file": f, "line": ln} for f, ln in occ[:6]],
                "preview": key[0][:100],
            })

    dup_lines_total = sum(len(s) for s in dup_line_marks.values())
    top_pairs = [
        {"fileA": a, "fileB": b, "matchingWindows": cnt}
        for (a, b), cnt in sorted(clone_pairs.items(), key=lambda x: -x[1])[:25]
    ]
    by_cat: dict[str, dict[str, int]] = defaultdict(lambda: {"dupLines": 0, "normLines": 0})
    cat_map = {rel.as_posix(): cat for rel, cat, _ in files}
    for rel, cat, text in files:
        if cat in {"production_ts_tsx", "production_py", "historical_audit_py"}:
            by_cat[cat]["normLines"] += len(normalize_for_dup(text.splitlines(), rel.suffix))
    for f, s in dup_line_marks.items():
        by_cat[cat_map[f]]["dupLines"] += len(s)

    return {
        "windowLines": window,
        "totalComparableLines": total_norm_lines,
        "duplicateLines": dup_lines_total,
        "duplicationPct": round((dup_lines_total / max(1, total_norm_lines)) * 100, 2),
        "byCategory": {
            k: {**v, "duplicationPct": round((v["dupLines"] / max(1, v["normLines"])) * 100, 2)}
            for k, v in by_cat.items()
        },
        "topClonedPairs": top_pairs,
        "sampleCrossFileClones": sample_clones,
    }


def resolve_ts_import(src: Path, spec: str, all_ts: set[str]) -> str | None:
    if not spec.startswith("."):
        return None
    base = (ROOT / src).parent / spec
    for cand in (
        base,
        base.with_suffix(".ts"),
        base.with_suffix(".tsx"),
        base.with_suffix(".mjs"),
        base / "index.ts",
        base / "index.tsx",
    ):
        try:
            rel = cand.resolve().relative_to(ROOT.resolve()).as_posix()
            if rel in all_ts:
                return rel
        except ValueError:
            continue
    return None


def find_cycles(graph: dict[str, list[str]]) -> list[list[str]]:
    visited: set[str] = set()
    stack: set[str] = set()
    path: list[str] = []
    cycles: list[list[str]] = []

    def dfs(u: str) -> None:
        visited.add(u)
        stack.add(u)
        path.append(u)
        for v in graph.get(u, []):
            if v not in visited:
                dfs(v)
            elif v in stack:
                idx = path.index(v)
                cyc = path[idx:] + [v]
                if cyc not in cycles and len(cycles) < 25:
                    cycles.append(cyc)
        path.pop()
        stack.remove(u)

    for node in sorted(graph):
        if node not in visited:
            dfs(node)
    return cycles


def analyze_bundle() -> dict[str, Any]:
    chunks_dir = ROOT / ".next" / "static" / "chunks"
    if not chunks_dir.exists():
        return {"available": False, "note": ".next/static/chunks not found"}
    js_files = []
    css_files = []
    for p in sorted(chunks_dir.rglob("*")):
        if not p.is_file():
            continue
        sz = p.stat().st_size
        rel = p.relative_to(ROOT / ".next").as_posix()
        if p.suffix == ".js":
            js_files.append({"file": rel, "bytes": sz})
        elif p.suffix == ".css":
            css_files.append({"file": rel, "bytes": sz})
    js_files.sort(key=lambda x: -x["bytes"])
    css_files.sort(key=lambda x: -x["bytes"])
    return {
        "available": True,
        "totalJsChunks": len(js_files),
        "totalJsBytes": sum(x["bytes"] for x in js_files),
        "totalJsKb": round(sum(x["bytes"] for x in js_files) / 1024, 1),
        "totalCssChunks": len(css_files),
        "totalCssBytes": sum(x["bytes"] for x in css_files),
        "totalCssKb": round(sum(x["bytes"] for x in css_files) / 1024, 1),
        "largestJsChunks": js_files[:20],
        "largestCssChunks": css_files[:10],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--phase", choices=["before", "after"], required=True)
    ap.add_argument("--build-sec", type=float, default=None)
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    entries = iter_tracked_files()
    file_texts: list[tuple[Path, str, str]] = []
    for rel, cat in entries:
        try:
            txt = (ROOT / rel).read_text(encoding="utf-8", errors="ignore")
            file_texts.append((rel, cat, txt))
        except OSError:
            continue

    categories: dict[str, dict[str, int]] = defaultdict(lambda: {"files": 0, "totalLines": 0, "codeLines": 0, "logicalLines": 0, "commentLines": 0, "blankLines": 0})
    file_sizes: list[dict[str, Any]] = []
    all_funcs: list[dict[str, Any]] = []
    ts_graph: dict[str, list[str]] = {}
    py_graph: dict[str, list[str]] = {}
    api_db_graph: dict[str, list[str]] = {}
    reports_refs: list[dict[str, Any]] = []
    exports_map: dict[str, list[str]] = {}
    all_ts_set = {rel.as_posix() for rel, cat, _ in file_texts if rel.suffix in TS_EXTS and cat in {"production_ts_tsx", "config_and_migrations"}}
    all_py_names = {rel.stem: rel.as_posix() for rel, cat, _ in file_texts if rel.suffix == ".py" and rel.parts[0] == "scripts"}
    corpus_by_file = {rel.as_posix(): txt for rel, _, txt in file_texts}

    total_cc = 0
    total_cog = 0
    for rel, cat, txt in file_texts:
        counts = count_lines(txt, rel.suffix)
        c = categories[cat]
        c["files"] += 1
        c["totalLines"] += counts["total"]
        c["codeLines"] += counts["code"]
        c["logicalLines"] += counts["logical"]
        c["commentLines"] += counts["comment"]
        c["blankLines"] += counts["blank"]

        if cat in {"production_ts_tsx", "production_py", "historical_audit_py"}:
            if rel.suffix == ".py":
                cc, cog, fns, imps = python_complexity_and_funcs(rel, txt)
                py_deps = []
                for imp in imps:
                    mod = imp.lstrip(".").split(".")[0]
                    if mod in all_py_names and all_py_names[mod] != rel.as_posix():
                        py_deps.append(all_py_names[mod])
                py_graph[rel.as_posix()] = sorted(set(py_deps))
            elif rel.suffix in TS_EXTS:
                cc, cog, fns, imps = ts_complexity_and_funcs(rel, txt)
                ts_deps = []
                for spec in imps:
                    resolved = resolve_ts_import(rel, spec, all_ts_set)
                    if resolved:
                        ts_deps.append(resolved)
                ts_graph[rel.as_posix()] = sorted(set(ts_deps))
                if rel.parts[0] in {"lib", "components"}:
                    exports = [e for e in TS_EXPORT_RE.findall(txt) if e not in NEXT_RESERVED_EXPORTS]
                    if exports:
                        exports_map[rel.as_posix()] = exports
            else:
                cc, cog, fns = 0, 0, []
            total_cc += cc
            total_cog += cog
            all_funcs.extend(fns)
            file_sizes.append({
                "file": rel.as_posix(),
                "category": cat,
                "totalLines": counts["total"],
                "codeLines": counts["code"],
                "cyclomatic": cc,
                "cognitive": cog,
            })

            dbs = sorted(set(DB_REF_RE.findall(txt)))
            if dbs and (rel.as_posix().startswith(("pages/api/", "app/api/", "lib/"))):
                api_db_graph[rel.as_posix()] = dbs
            if rel.parts[0] in {"app", "components", "lib", "pages"}:
                for i, ln in enumerate(txt.splitlines(), start=1):
                    if REPORTS_REF_RE.search(ln):
                        reports_refs.append({"file": rel.as_posix(), "line": i, "text": ln.strip()[:140]})

    # Dead code / unused exports (CANDIDATES ONLY — never auto-deleted)
    unused_exports = []
    for fpath, exps in exports_map.items():
        for sym in exps:
            pat = re.compile(rf"\b{re.escape(sym)}\b")
            used_elsewhere = any(
                other != fpath and pat.search(content)
                for other, content in corpus_by_file.items()
            )
            if not used_elsewhere:
                unused_exports.append({"file": fpath, "export": sym, "status": "CANDIDATE_VERIFY_BEFORE_REMOVAL"})

    # Check package.json dependencies
    pkg = json.loads((ROOT / "package.json").read_text())
    deps = list((pkg.get("dependencies") or {}).keys())
    unused_deps = []
    ts_corpus = "\n".join(txt for rel, _, txt in file_texts if rel.suffix in TS_EXTS)
    for dep in deps:
        if dep not in ts_corpus:
            unused_deps.append({"dependency": dep, "status": "CANDIDATE_VERIFY_RUNTIME_OR_CONFIG_USAGE"})

    ts_cycles = find_cycles(ts_graph)
    py_cycles = find_cycles(py_graph)
    duplication = compute_duplication(file_texts)
    bundle = analyze_bundle()
    if args.build_sec is not None:
        bundle["buildSeconds"] = round(args.build_sec, 2)

    file_sizes.sort(key=lambda x: -x["totalLines"])
    all_funcs.sort(key=lambda x: -x["lines"])

    totals = {
        "files": sum(v["files"] for v in categories.values()),
        "totalLines": sum(v["totalLines"] for v in categories.values()),
        "codeLines": sum(v["codeLines"] for v in categories.values()),
        "logicalLines": sum(v["logicalLines"] for v in categories.values()),
        "commentLines": sum(v["commentLines"] for v in categories.values()),
        "blankLines": sum(v["blankLines"] for v in categories.values()),
        "productionTotalLines": categories["production_ts_tsx"]["totalLines"] + categories["production_py"]["totalLines"],
        "productionCodeLines": categories["production_ts_tsx"]["codeLines"] + categories["production_py"]["codeLines"],
        "totalCyclomaticComplexity": total_cc,
        "totalCognitiveComplexity": total_cog,
    }

    snapshot = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "phase": args.phase,
        "totals": totals,
        "byCategory": dict(categories),
        "duplicationSummary": {
            "duplicateLines": duplication["duplicateLines"],
            "duplicationPct": duplication["duplicationPct"],
            "byCategory": duplication["byCategory"],
        },
        "circularDependencyCounts": {"ts": len(ts_cycles), "py": len(py_cycles)},
        "runtimeReportsReferencesCount": len(reports_refs),
        "runtimeReportsReferences": reports_refs,
        "unusedExportCandidatesCount": len(unused_exports),
        "unusedDependencyCandidates": unused_deps,
        "largestFiles": file_sizes[:20],
        "largestFunctions": all_funcs[:20],
        "bundle": bundle,
    }

    out_name = "CODEBASE_BASELINE.json" if args.phase == "before" else "CODEBASE_AFTER.json"
    (OUT_DIR / out_name).write_text(json.dumps(snapshot, indent=2) + "\n")

    # Keep before/after inside combined audit reports
    dup_path = OUT_DIR / "DUPLICATION_REPORT.json"
    dup_doc = json.loads(dup_path.read_text()) if dup_path.exists() else {}
    dup_doc[args.phase] = duplication
    dup_path.write_text(json.dumps(dup_doc, indent=2) + "\n")

    dead_path = OUT_DIR / "DEAD_CODE_AUDIT.json"
    dead_doc = json.loads(dead_path.read_text()) if dead_path.exists() else {}
    dead_doc[args.phase] = {
        "unusedExportCandidates": unused_exports[:150],
        "unusedExportTotalCount": len(unused_exports),
        "unusedDependencyCandidates": unused_deps,
        "policy": "Static candidates only; no file or dependency auto-deleted without independent verification.",
    }
    dead_path.write_text(json.dumps(dead_doc, indent=2) + "\n")

    dep_path = OUT_DIR / "DEPENDENCY_GRAPH.json"
    dep_doc = json.loads(dep_path.read_text()) if dep_path.exists() else {}
    dep_doc[args.phase] = {
        "tsCircularDependencies": ts_cycles,
        "pyCircularDependencies": py_cycles,
        "tsNodeCount": len(ts_graph),
        "tsEdgeCount": sum(len(v) for v in ts_graph.values()),
        "pyNodeCount": len(py_graph),
        "pyEdgeCount": sum(len(v) for v in py_graph.values()),
        "apiDatabaseQueryGraph": api_db_graph,
    }
    dep_path.write_text(json.dumps(dep_doc, indent=2) + "\n")

    bun_path = OUT_DIR / "BUNDLE_ANALYSIS.json"
    bun_doc = json.loads(bun_path.read_text()) if bun_path.exists() else {}
    bun_doc[args.phase] = bundle
    bun_path.write_text(json.dumps(bun_doc, indent=2) + "\n")

    print(f"[{args.phase.upper()}] files={totals['files']} totalLines={totals['totalLines']} code={totals['codeLines']} prodCode={totals['productionCodeLines']} dup={duplication['duplicationPct']}% tsCycles={len(ts_cycles)} pyCycles={len(py_cycles)} reportsRefs={len(reports_refs)} unusedExports={len(unused_exports)} jsBundleKb={bundle.get('totalJsKb')}")


if __name__ == "__main__":
    main()

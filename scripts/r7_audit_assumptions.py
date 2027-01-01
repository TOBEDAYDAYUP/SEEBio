"""R7-01 — Independent Round 6 Code Audit & Assumption Registry.

Scans production valuation engines, model builders, APIs, and archetype tables for
hardcoded financial inputs, classifies every parameter into the 7 canonical R7
provenance categories, and flags comment/code mismatches & mislabeled constants.

Outputs:
  - reports/strategic-upgrade-round7/ASSUMPTION_REGISTRY.json
  - reports/strategic-upgrade-round7/HARDCODED_INPUT_AUDIT.json
  - reports/strategic-upgrade-round7/MODEL_INPUT_PROVENANCE.json
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "reports" / "strategic-upgrade-round7"

CANONICAL_PROVENANCE = [
    "OFFICIAL_DISCLOSURE",
    "HISTORICAL_OBSERVATION",
    "CALCULATED_ESTIMATE",
    "VERIFIED_PEER_ESTIMATE",
    "MODEL_ASSUMPTION",
    "USER_ASSUMPTION",
    "UNKNOWN",
]

SCANNED_FILES = [
    "scripts/r6_build_9_models.py",
    "scripts/r6_valuation_engine.py",
    "lib/institutional-valuation.ts",
    "lib/regional-economics.ts",
    "lib/valuation.ts",
    "scripts/precompute-mcts.py",
    "scripts/r6_audit_duplicates.py",
    "pages/api/v1/companies/[id]/valuation-model.ts",
    "pages/api/v1/companies/[id]/valuation-export.ts",
]

# Explicit structured registry of every material hardcoded input identified in R6 code audit.
HARDCODED_REGISTRY = [
    # --- Hardcoded Revenue Growth ---
    {
        "id": "ASM-REV-001", "category": "REVENUE_GROWTH", "file": "scripts/r6_build_9_models.py", "line": 189,
        "parameter": "DIVERSIFIED_LARGE_PHARMA.rev_growth_base", "value": "[0.025, 0.025, 0.025, 0.025, 0.025]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "R7-06 company-specific product/historical/guidance forecast",
        "note": "Identical 2.5%/yr applied to PFE, BMY, MRK, ABBV, GILD, VRTX regardless of LOE cliff or franchise growth.",
    },
    {
        "id": "ASM-REV-002", "category": "REVENUE_GROWTH", "file": "scripts/r6_build_9_models.py", "line": 199,
        "parameter": "SPECIALTY_GENERICS.rev_growth_base", "value": "[0.015, 0.015, 0.015, 0.015, 0.015]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "R7-06 company-specific TEVA forecast",
        "note": "Fixed 1.5%/yr across Years 1-5 ignores branded specialty growth (Austedo/Ajovy) vs generic pricing pressure.",
    },
    {
        "id": "ASM-REV-003", "category": "REVENUE_GROWTH", "file": "scripts/r6_build_9_models.py", "line": 177,
        "parameter": "IOVA.rev_growth_base", "value": "[0.35, 0.28, 0.20, 0.14, 0.08]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "R7-06 AMTAGVI/Proleukin commercial ramp + guidance",
        "note": "Company-specific launch ramp hardcoded without link to Amtagvi quarterly revenue trajectory.",
    },
    {
        "id": "ASM-REV-004", "category": "REVENUE_GROWTH", "file": "scripts/r6_build_9_models.py", "line": 209,
        "parameter": "COMMERCIAL_BIOTECH.rev_growth_base (NBIX)", "value": "[0.08, 0.07, 0.06, 0.05, 0.04]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "R7-06 Ingrezza/Crenessity product forecast",
        "note": "Hardcoded fade curve rather than actual Ingrezza/Crenessity SEC product trend.",
    },
    {
        "id": "ASM-REV-005", "category": "REVENUE_GROWTH", "file": "pages/api/v1/companies/[id]/valuation-model.ts", "line": 116,
        "parameter": "nonFlagship.revenueGrowthRates", "value": "[0.03, 0.03, 0.03, 0.03, 0.03]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "R7-06 historical trend fallback",
        "note": "Uniform 3.0% fallback for non-flagship dynamic API callers.",
    },
    # --- Hardcoded Margins ---
    {
        "id": "ASM-MRG-001", "category": "OPERATING_MARGINS", "file": "scripts/r6_build_9_models.py", "line": 146,
        "parameter": "cogs_pct/rd_pct/sga_pct fallbacks", "value": "cogs=0.22, rd=0.18, sga=0.24",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Retained only when SEC XBRL ratio missing/out-of-range",
        "note": "Fallback ratios only trigger if historical ratio is missing or outside bounds.",
    },
    {
        "id": "ASM-MRG-002", "category": "OPERATING_MARGINS", "file": "scripts/r6_build_9_models.py", "line": 179,
        "parameter": "IOVA target steady-state margins", "value": "cogs=0.28, rd=0.32, sga=0.25, other_opex=0.0",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Explicitly disclosed as MODEL_ASSUMPTION launch target",
        "note": "Overrides actual negative historical operating margin because IOVA is in early Amtagvi launch.",
    },
    {
        "id": "ASM-MRG-003", "category": "OPERATING_MARGINS", "file": "pages/api/v1/companies/[id]/valuation-model.ts", "line": 117,
        "parameter": "nonFlagship.marginFallbacks", "value": "cogs=0.25, rd=0.25 (or SEC), sga=0.25, da=0.04, capex=0.035",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Historical ratios when cached; explicit MODEL_ASSUMPTION otherwise",
        "note": "Placeholder defaults for non-flagship tickers lacking cached 5Y SEC historicals.",
    },
    # --- Hardcoded Tax Rates ---
    {
        "id": "ASM-TAX-001", "category": "TAX_RATES", "file": "scripts/r6_build_9_models.py", "line": 196,
        "parameter": "tax_rate clamps & defaults", "value": "LargePharma default=0.19 clamp=[0.15,0.25]; Generics=0.21; Biotech=0.21 clamp=[0.15,0.25]",
        "r6ProvenanceLabel": "HISTORICAL_ESTIMATE", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Split statutory/historical vs clamp assumption",
        "note": "Clamping effective tax rate into [15%, 25%] introduces modeling judgment; R6 labeled clamped result purely HISTORICAL_ESTIMATE.",
    },
    # --- Hardcoded Beta (CRITICAL MISMATCH!) ---
    {
        "id": "ASM-BETA-001", "category": "BETA", "file": "scripts/r6_build_9_models.py", "line": 106,
        "parameter": "sector_beta_peer", "value": "DIVERSIFIED_LARGE_PHARMA=0.72, SPECIALTY_GENERICS=0.90, COMMERCIAL_BIOTECH=1.05",
        "r6ProvenanceLabel": "COMPARABLE_ESTIMATE (MISLABELED!)", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "CRITICAL", "replacesInR7": "R7-07 empirical leave-one-out peer-group unlevered/relevered Beta",
        "note": "CRITICAL: Hardcoded constants were mislabeled COMPARABLE_ESTIMATE without empirical peer calculation. Fixed in R7-07.",
    },
    {
        "id": "ASM-BETA-002", "category": "BETA", "file": "scripts/r6_build_9_models.py", "line": 232,
        "parameter": "beta acceptance threshold comment vs code", "value": "comment='<0.45 or >2.0' vs code='0.50 <= raw_beta <= 1.80'",
        "r6ProvenanceLabel": "CODE_COMMENT_MISMATCH", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Unified constant BETA_MIN_VALID=0.45, BETA_MAX_VALID=2.00 (or exact match across comment+code)",
        "note": "Confirmed discrepancy between line 232 comment and line 233 runtime guard.",
    },
    {
        "id": "ASM-BETA-003", "category": "BETA", "file": "pages/api/v1/companies/[id]/valuation-model.ts", "line": 128,
        "parameter": "nonFlagship.leveredBeta", "value": "1.0",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "LOW", "replacesInR7": "Explicit MODEL_ASSUMPTION fallback",
        "note": "Unit market beta default when historical prices unavailable.",
    },
    # --- Hardcoded Cost of Debt & ERP ---
    {
        "id": "ASM-COD-001", "category": "COST_OF_DEBT", "file": "scripts/r6_build_9_models.py", "line": 242,
        "parameter": "rd_pre fallback & acceptance bounds", "value": "fallback=0.055, valid_bounds=[0.025, 0.14]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION (fallback) / HISTORICAL_ESTIMATE (ratio)", "r7Provenance": "CALCULATED_ESTIMATE",
        "severity": "MEDIUM", "replacesInR7": "R7-07 explicit debt-cost provenance separating SEC interest/debt ratio vs proxy",
        "note": "When interest/debt ratio is missing or outside [2.5%, 14%], falls back to 5.5% proxy.",
    },
    {
        "id": "ASM-ERP-001", "category": "EQUITY_RISK_PREMIUM", "file": "scripts/r6_build_9_models.py", "line": 241,
        "parameter": "erp", "value": "0.05 (5.0%)",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "LOW", "replacesInR7": "Transparent Damodaran/long-run US ERP assumption (no paid feed)",
        "note": "Widely used long-run US ERP modeling assumption; not an official disclosure.",
    },
    # --- Hardcoded Terminal Growth, ROIC, Exit Multiples ---
    {
        "id": "ASM-TV-001", "category": "TERMINAL_GROWTH", "file": "scripts/r6_build_9_models.py", "line": 191,
        "parameter": "term_g by class", "value": "LargePharma=0.020, Generics=0.015, Biotech/IOVA=0.025",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Keep transparent scenario assumption with R7-02 active ROIC reinvestment link",
        "note": "Long-run nominal GDP anchor scenarios; user-editable.",
    },
    {
        "id": "ASM-TV-002", "category": "TERMINAL_ROIC", "file": "scripts/r6_build_9_models.py", "line": 192,
        "parameter": "term_roic by class", "value": "LargePharma=0.15, Generics=0.11, IOVA=0.12, Biotech=0.16, API=0.14",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "R7-02 enforces active TV = NOPAT*(1+g)*(1-g/ROIC)/(WACC-g) math",
        "note": "In R6, term_roic was purely diagnostic (did NOT enter terminal FCFF calculation!). Fixed in R7-02.",
    },
    {
        "id": "ASM-TV-003", "category": "EXIT_MULTIPLES", "file": "scripts/r6_build_9_models.py", "line": 193,
        "parameter": "exit_mult by class", "value": "LargePharma=11.0x, Generics=9.0x, IOVA=12.0x, Biotech=13.0x, API=10.0x",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Clearly labeled MODEL_ASSUMPTION until licensed peer EV/EBITDA consensus added",
        "note": "Used as cross-check memo only (Gordon Growth / Value-Driver is primary TV mode).",
    },
    # --- Hardcoded Cash Flow Assumptions ---
    {
        "id": "ASM-CF-001", "category": "CASH_FLOW_ASSUMPTIONS", "file": "scripts/r6_build_9_models.py", "line": 172,
        "parameter": "steady-state CapEx replacement guard", "value": "capex_pct = da_pct_raw - 0.005 when da_pct_raw > capex_pct_raw + 0.015",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Retained as explicit anti-windfall assumption for acquired intangible amortization",
        "note": "Prevents perpetual cash windfall when non-cash M&A intangible amortization dwarfs maintenance CapEx.",
    },
    {
        "id": "ASM-CF-002", "category": "CASH_FLOW_ASSUMPTIONS", "file": "scripts/r6_build_9_models.py", "line": 195,
        "parameter": "nwc_pct_of_delta_rev", "value": "0.08 (0.10 for IOVA)",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "LOW", "replacesInR7": "User-editable working capital intensity assumption",
        "note": "Uniform delta-NWC assumption.",
    },
    {
        "id": "ASM-CF-003", "category": "CASH_FLOW_ASSUMPTIONS", "file": "scripts/r6_build_9_models.py", "line": 187,
        "parameter": "IOVA.initial_nol_usd", "value": "1500000000.0 ($1.5B)",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Flag as unverified proxy pending exact 10-K Income Tax footnote federal NOL carryforward",
        "note": "Approximate tax shield cap; must not be labeled OFFICIAL_DISCLOSURE.",
    },
    {
        "id": "ASM-CF-004", "category": "CASH_FLOW_ASSUMPTIONS", "file": "lib/institutional-valuation.ts", "line": 943,
        "parameter": "LOE erosion curves (biologic vs small-molecule)", "value": "Biologic=[18,22,16,12,8]%, SmallMol=[45,35,22,15,10]%",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "LOW", "replacesInR7": "Editable scenario presets for post-LOE gradual erosion",
        "note": "Avoids unrealistic $0 patent cliff drop.",
    },
    # --- Hardcoded Patient Populations & Commercial Pricing (Pipeline MCTS / Legacy Archetypes) ---
    {
        "id": "ASM-ARCH-001", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 21,
        "parameter": "ARCHETYPES.Oncology", "value": "165,000 pts, 14% share, $135,000/yr, 36% margin, PoS=[0.58,0.31,0.56,0.88]",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "CRITICAL", "replacesInR7": "R7-03 real commercial product sales replace generic table for marketed drugs; MCTS flagged REVIEW_REQUIRED",
        "note": "Direct root cause of BMY/MRK identical $944.5M pipeline MCTS (R6-03). Also mirrored in lib/valuation.ts:27.",
    },
    {
        "id": "ASM-ARCH-002", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 26,
        "parameter": "ARCHETYPES.Immunology", "value": "420,000 pts, 11% share, $58,000/yr, 38% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only; never labeled verified market sizing",
        "note": "Mirrored in lib/valuation.ts:38.",
    },
    {
        "id": "ASM-ARCH-003", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 31,
        "parameter": "ARCHETYPES.Rare_Orphan", "value": "18,000 pts, 28% share, $245,000/yr, 42% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only",
        "note": "Mirrored in lib/valuation.ts:49.",
    },
    {
        "id": "ASM-ARCH-004", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 36,
        "parameter": "ARCHETYPES.Cardiometabolic", "value": "2,400,000 pts, 7.5% share, $8,400/yr, 32% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only",
        "note": "Mirrored in lib/valuation.ts:60.",
    },
    {
        "id": "ASM-ARCH-005", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 41,
        "parameter": "ARCHETYPES.Neurology_CNS", "value": "540,000 pts, 9% share, $24,000/yr, 30% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only",
        "note": "Mirrored in lib/valuation.ts:71.",
    },
    {
        "id": "ASM-ARCH-006", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 46,
        "parameter": "ARCHETYPES.Infectious_Vaccines", "value": "3,200,000 pts, 16% share, $1,900/yr, 27% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only",
        "note": "Mirrored in lib/valuation.ts:82.",
    },
    {
        "id": "ASM-ARCH-007", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 51,
        "parameter": "ARCHETYPES.Generic_ANDA", "value": "1,400,000 pts, 20% share, $420/yr, 18% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only",
        "note": "Mirrored in lib/valuation.ts:93.",
    },
    {
        "id": "ASM-ARCH-008", "category": "PATIENT_POPULATION_AND_PRICING", "file": "scripts/precompute-mcts.py", "line": 56,
        "parameter": "ARCHETYPES.Specialty_Pharma", "value": "320,000 pts, 11% share, $16,500/yr, 29% margin",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "HIGH", "replacesInR7": "Template fallback only",
        "note": "Mirrored in lib/valuation.ts:104.",
    },
    {
        "id": "ASM-RNG-001", "category": "SIMULATION_CONTROL", "file": "scripts/precompute-mcts.py", "line": 448,
        "parameter": "random.Random(42) / mulberry32(42)", "value": "seed=42",
        "r6ProvenanceLabel": "MODEL_ASSUMPTION", "r7Provenance": "MODEL_ASSUMPTION",
        "severity": "MEDIUM", "replacesInR7": "Keep reproducible deterministic CRN seed; fix root cause via asset-specific inputs",
        "note": "Amplifies identical archetype inputs into bit-for-bit identical distributions across companies.",
    },
]

# Also programmatically scan every file for numeric literals matching suspicious assignments
NUMERIC_PAT = re.compile(
    r"(?i)\b(rev_growth|growth|margin|tax_rate|beta|erp|rd_pre|term_g|term_roic|roic|exit_mult|nwc_pct|init_nol|eligiblePatients|annualPriceUsd|treatedSharePct|stagePos|stageCostUsd|decayAfterCliff)\w*\s*[:=]\s*([^;\n]+)"
)


def main() -> None:
    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    hits_by_file: dict[str, list[dict]] = {}
    total_hits = 0
    for rel in SCANNED_FILES:
        fp = ROOT / rel
        if not fp.exists():
            continue
        lines = fp.read_text(encoding="utf-8", errors="ignore").splitlines()
        file_hits = []
        for idx, ln in enumerate(lines, start=1):
            m = NUMERIC_PAT.search(ln)
            if m and re.search(r"\d", m.group(2)):
                file_hits.append({
                    "line": idx,
                    "symbol": m.group(1),
                    "expression": ln.strip()[:180],
                })
                total_hits += 1
        hits_by_file[rel] = file_hits

    # Verify Beta comment/code mismatch live
    r6_lines = (ROOT / "scripts/r6_build_9_models.py").read_text(encoding="utf-8").splitlines()
    beta_mismatch_evidence = []
    for i, ln in enumerate(r6_lines, start=1):
        if "0.45" in ln or "0.50 <= raw_beta" in ln or "sector_beta_peer" in ln or "COMPARABLE_ESTIMATE" in ln:
            beta_mismatch_evidence.append({"line": i, "text": ln.strip()})

    by_category: dict[str, int] = {}
    by_severity: dict[str, int] = {}
    for item in HARDCODED_REGISTRY:
        by_category[item["category"]] = by_category.get(item["category"], 0) + 1
        by_severity[item["severity"]] = by_severity.get(item["severity"], 0) + 1

    registry_out = {
        "generatedAt": now_iso,
        "canonicalProvenanceEnum": CANONICAL_PROVENANCE,
        "legacyProvenanceMapping": {
            "OBSERVED_MARKET_INPUT": "HISTORICAL_OBSERVATION",
            "COMPANY_REPORTED": "OFFICIAL_DISCLOSURE",
            "HISTORICAL_ESTIMATE": "CALCULATED_ESTIMATE",
            "COMPARABLE_ESTIMATE": "MODEL_ASSUMPTION (unless backed by real peer table -> VERIFIED_PEER_ESTIMATE)",
            "MODEL_ASSUMPTION": "MODEL_ASSUMPTION",
            "USER_ASSUMPTION": "USER_ASSUMPTION",
            "UNKNOWN": "UNKNOWN",
        },
        "totalEntries": len(HARDCODED_REGISTRY),
        "countsByCategory": by_category,
        "countsBySeverity": by_severity,
        "assumptions": HARDCODED_REGISTRY,
    }

    audit_out = {
        "generatedAt": now_iso,
        "filesScanned": SCANNED_FILES,
        "totalPatternHits": total_hits,
        "criticalFindings": [
            {
                "id": "R7-AUDIT-001",
                "title": "Hardcoded sector Beta constants mislabeled as COMPARABLE_ESTIMATE",
                "file": "scripts/r6_build_9_models.py",
                "detail": "sector_beta_peer ({0.72, 0.90, 1.05}) had no empirical peer group derivation. Replaced in R7-07.",
            },
            {
                "id": "R7-AUDIT-002",
                "title": "Beta acceptance threshold comment/code mismatch",
                "file": "scripts/r6_build_9_models.py",
                "evidence": beta_mismatch_evidence,
                "detail": "Comment states '<0.45 or >2.0' while runtime guard enforces '0.50 <= raw_beta <= 1.80'.",
            },
            {
                "id": "R7-AUDIT-003",
                "title": "Sensitivity matrix omitted Path B Incremental Pipeline rNPV",
                "file": "lib/institutional-valuation.ts & scripts/r6_valuation_engine.py",
                "detail": "Main formula had explicitPv + tvD + pipeAddon while sensitivity loop had pvExp + tvD. Fixed in R7-02.",
            },
            {
                "id": "R7-AUDIT-004",
                "title": "Terminal ROIC was diagnostic-only in R6 Gordon Growth TV",
                "file": "lib/institutional-valuation.ts & scripts/r6_valuation_engine.py",
                "detail": "g/ROIC was returned as a percentage warning but did NOT enter terminal cash flow reinvestment. Fixed in R7-02 via ROIC_VALUE_DRIVER mode.",
            },
            {
                "id": "R7-AUDIT-005",
                "title": "Uniform 2.5% revenue growth applied across all 6 large pharma issuers",
                "file": "scripts/r6_build_9_models.py",
                "detail": "PFE, BMY, MRK, ABBV, GILD, VRTX all used [0.025]*5. Replaced in R7-06 & R7-08.",
            },
        ],
        "patternHitsByFile": hits_by_file,
    }

    # Model input provenance snapshot mapping all 9 flagship companies' R6 inputs to strict R7 tags
    r6_models = json.loads((ROOT / "data" / "r6_9_company_models.json").read_text())["models"]
    prov_companies = {}
    for tk, m in r6_models.items():
        d = m["defaults"]
        prov_companies[tk] = {
            "baseRevenueUsd": {"value": d["baseRevenueUsd"], "r7Provenance": "OFFICIAL_DISCLOSURE", "source": f"SEC companyfacts CIK {m['cik']}"},
            "revenueGrowthRates": {"value": d["revenueGrowthRates"], "r7Provenance": "MODEL_ASSUMPTION", "source": "R6 class template — superseded in R7-06/R7-08"},
            "cogsPctOfRev": {"value": d["cogsPctOfRev"], "r7Provenance": "MODEL_ASSUMPTION" if tk == "IOVA" else "CALCULATED_ESTIMATE", "source": "SEC FY ratio" if tk != "IOVA" else "IOVA launch target"},
            "rdPctOfRev": {"value": d["rdPctOfRev"], "r7Provenance": "MODEL_ASSUMPTION" if tk == "IOVA" else "CALCULATED_ESTIMATE", "source": "SEC FY ratio" if tk != "IOVA" else "IOVA launch target"},
            "sgaPctOfRev": {"value": d["sgaPctOfRev"], "r7Provenance": "MODEL_ASSUMPTION" if tk == "IOVA" else "CALCULATED_ESTIMATE", "source": "SEC FY ratio" if tk != "IOVA" else "IOVA launch target"},
            "riskFreeRate": {"value": d["riskFreeRate"], "r7Provenance": "HISTORICAL_OBSERVATION", "source": f"^TNX 10Y UST ({d['riskFreeDate']})"},
            "equityRiskPremium": {"value": d["equityRiskPremium"], "r7Provenance": "MODEL_ASSUMPTION", "source": "Long-run US ERP scenario"},
            "leveredBeta": {
                "value": d["leveredBeta"],
                "rawOlsBeta": d["rawOlsBeta"],
                "r6Label": d["betaProvenance"],
                "r7Provenance": "CALCULATED_ESTIMATE" if d["betaProvenance"] == "HISTORICAL_ESTIMATE" else "MODEL_ASSUMPTION",
                "note": "Mislabeled COMPARABLE_ESTIMATE in R6 when fallback triggered; replaced by real peers in R7-07.",
            },
            "costOfDebtPreTax": {"value": d["costOfDebtPreTax"], "r7Provenance": "MODEL_ASSUMPTION" if d["costOfDebtPreTax"] == 0.055 else "CALCULATED_ESTIMATE"},
            "terminalGrowthRate": {"value": d["terminalGrowthRate"], "r7Provenance": "MODEL_ASSUMPTION"},
            "terminalRoic": {"value": d["terminalRoic"], "r7Provenance": "MODEL_ASSUMPTION"},
            "exitMultiple": {"value": d["exitMultiple"], "r7Provenance": "MODEL_ASSUMPTION"},
            "eligibleCashUsd": {"value": d["eligibleCashUsd"], "r7Provenance": "OFFICIAL_DISCLOSURE"},
            "financialDebtUsd": {"value": d["financialDebtUsd"], "r7Provenance": "OFFICIAL_DISCLOSURE" if d["financialDebtUsd"] is not None else "UNKNOWN"},
            "basicShares": {"value": d["basicShares"], "r7Provenance": "OFFICIAL_DISCLOSURE"},
            "dilutedShares": {"value": d["dilutedShares"], "r7Provenance": "OFFICIAL_DISCLOSURE"},
            "marketCloseRefUsd": {"value": d["marketCloseRefUsd"], "r7Provenance": "HISTORICAL_OBSERVATION", "asOf": d["marketCloseDate"]},
        }

    prov_out = {
        "generatedAt": now_iso,
        "auditBaseline": "data/r6_9_company_models.json (pre-R7 recalculation)",
        "canonicalProvenanceEnum": CANONICAL_PROVENANCE,
        "companies": prov_companies,
    }

    (OUT_DIR / "ASSUMPTION_REGISTRY.json").write_text(json.dumps(registry_out, indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "HARDCODED_INPUT_AUDIT.json").write_text(json.dumps(audit_out, indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "MODEL_INPUT_PROVENANCE.json").write_text(json.dumps(prov_out, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "registryEntries": len(HARDCODED_REGISTRY),
        "totalPatternHits": total_hits,
        "countsBySeverity": by_severity,
        "betaMismatchLines": len(beta_mismatch_evidence),
    }, indent=2))


if __name__ == "__main__":
    main()

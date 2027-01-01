# BMY vs MRK Identical `$944.5M` Pipeline MCTS Forensic Audit (`R6-03`)

- **Audited**: 2027-01-01T20:38:46+00:00
- **Verdict**: **`REVIEW_REQUIRED`** (Real Archetype Parameter Degeneracy + Shared Seed `42` — **NOT** a cache bug, **NOT** a shared asset, **NOT** a hardcoded placeholder, **NOT** rounding coincidence!)

---

## 1. Raw Unrounded Bit-for-Bit Comparison (`baseline` scenario)

| Layer / Field | `BMY` (Bristol-Myers Squibb) | `MRK` (Merck & Co.) | Identical? |
| :--- | :---: | :---: | :---: |
| Company ID / CIK | `BMY` / `14272` | `MRK` / `310158` | No |
| Clinical Trial ID | **`NCT07361510`** | **`NCT06623422`** | No (Distinct!) |
| Canonical Asset | **`pumitamig`** (BioNTech 50/50) | **`intismeran`** (Moderna 50/50) | No (Distinct!) |
| Ownership Status | `co_developed_verified` | `co_developed_verified` | Same tier |
| Commercial DCF (10Y) | `$43,323,658,880.88` | `$83,747,677,056.27` | No |
| Cash Budget (45% of Cash) | `$4,308,300,000.00` | `$4,297,500,000.00` | No |
| Stage | `2` (Phase 3) | `2` (Phase 3) | **Yes** |
| Economic Share / Cost Share | `0.50` / `0.50` | `0.50` / `0.50` | **Yes** |
| Archetype Template | `Oncology` (`165k pts × 14% × $135k × 0.50`) | `Oncology` (`165k pts × 14% × $135k × 0.50`) | **Yes** |
| Peak Sales (Holder Share) | `1559250000.0000002` | `1559250000.0000002` | **True** |
| Cumulative PoS (%) | `49.28000000000001` | `49.28000000000001` | **Yes** |
| Ruin Probability | `0.0%` (unconstrained cash) | `0.0%` (unconstrained cash) | **Yes** |
| RNG Seed | `random.Random(42)` | `random.Random(42)` | **Yes** |
| **Raw `mcts_mean_usd`** | **`944515041.9919401`** | **`944515041.9919401`** | **`True`** |
| Raw `mcts_se_usd` | `38741950.66117937` | `38741950.66117937` | `True` |
| Raw `mcts_p10_usd` | `-195630196.4895401` | `-195630196.4895401` | `True` |
| Raw `mcts_p90_usd` | `2257965423.565387` | `2257965423.565387` | `True` |
| Raw `static_rnpv_usd` | `1103454052.608252` | `1103454052.608252` | `True` |

## 2. All 9 Hypotheses Tested
1. **Shared real asset?** **NO** — `pumitamig` (PD-L1×VEGF-A bispecific w/ BioNTech) and `intismeran` (mRNA-4157/V940 neoantigen therapy w/ Moderna) are completely different drugs and trials.
2. **Same default model parameters?** **YES (Primary Cause)** — Both map to the single generic `Oncology` archetype template (`165,000` patients, `14%` share, `$135,000/yr`, `36%` margin, `stagePos=[0.58,0.31,0.56,0.88]`).
3. **Same cache reference?** **NO** — Separate SQLite rows (`ticker='bmy'` vs `'mrk'`), distinct `commercial_dcf_usd` (`$43.32B` vs `$83.75B`) and `cash_budget_usd` (`$4.31B` vs `$4.30B`).
4. **Company mapping error?** **NO** — Verified directly against `pit.sqlite` `entity_relationships` (SEC 10-Q accession numbers distinct).
5. **MCTS engine bug?** **Partially a modeling granularity flaw** — Every completed single-program call resets `rng = random.Random(42)` (`scripts/precompute-mcts.py:448`), amplifying identical inputs into bit-for-bit identical 1,000-path distributions (`SE=$38.74M`, `P10=-$195.63M`, `P90=$2.26B`).
6. **Hardcoded placeholder?** **NO** — Recomputed dynamically across all 4 scenarios (`baseline`, `cost_up`, `delayed`, `tight_cash`) and all 4 match bit-for-bit because cash exceeds `2×` program cost even in `tight_cash` (`$2.15B` budget vs `$117.5M` Phase 3+NDA total cost).
7. **Duplicate 100% economic ownership?** **NO** — Verified `share_sum_violations = 0` across all shared assets in `pit.sqlite` (`<= 100%` everywhere).
8. **Excel / API export duplication bug?** **NO** — R5 `summary.json`, API `/api/mcts/[symbol]`, and `.xlsx` all faithfully copy SQLite values (`BMY` vs `MRK` commercial DCF differ properly).
9. **Display rounding coincidence?** **NO** — Unrounded IEEE-754 floats are bit-for-bit equal (`repr` match).

## 3. Full-DB Duplicate Scan Summary (`2688` rows)
- Completed baseline tickers: **`['BMY', 'JNJ', 'MRK', 'MRNA']`** (`4/672`).
- Duplicate `mcts_mean_usd` clusters across scenarios: **`4`** (ALL 4 scenarios are exclusively `BMY` vs `MRK`!).
- Duplicate `commercial_dcf_usd` (>0) clusters: **`0`**.
- Economic ownership sum > 100% violations: **`0`**.

## 4. Remediation in Round 6
- **NO fake noise / NO per-ticker random seed hacking.**
- Both `BMY` and `MRK` pipeline MCTS values are flagged **`REVIEW_REQUIRED`** (`archetypeDegeneracyWarning`) in Round 6 deliverables, and in **Path A Integrated Corporate DCF** (`R6-09`/`R6-11`), ongoing R&D reinvestment already funds pipeline replacement — eliminating the degenerate `$944.5M` scalar add-on from core corporate valuation!

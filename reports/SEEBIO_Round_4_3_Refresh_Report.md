# SEEBIO Round 4.3 — Refresh Reliability & Model Diagnostic Report

- **Branch**: `fix/second-review-r01-r12` (PR #1 — **HOLD / DO NOT MERGE** pending user approval)
- **Model Version**: `p0-v4` (unchanged from Round 4.2)
- **Scope**: R4.3-01 (Schema Compatibility), R4.3-02 (Atomic Refresh & Version Sync), R4.3-03 (13 Regression Tests + Live Isolated Verification), R4.3-04 (BMY/MRK Diagnostic Only)
- **Closure Policy**: Final iteration of Round 4 (no Round 4.4 / 4.5).

---

## 1. R4.3-01 — Clinical Database Schema Compatibility (`scripts/refresh-trials.py`)

- Replaced both positional 11-value `INSERT OR REPLACE INTO trials VALUES(...)` paths with explicit 17-column `INSERT INTO trials (...) VALUES (..., NULL×6) ON CONFLICT(nct) DO UPDATE SET ...`.
- `ensure_trials_schema()` creates the 17-column schema for new databases and cleanly migrates legacy 11-column databases via `ALTER TABLE`.
- Change detection uses SQLite NULL-safe `IS` across all 10 non-PK core columns:
  - **Unchanged rows**: all 6 ownership columns (`lead_sponsor_class`, `collaborators_json`, `org_study_id`, `arms_json`, `interventions_detail_json`, `ownership_audit_json`) are preserved verbatim.
  - **Changed rows**: any core-column delta resets all 6 ownership columns to `NULL`, forcing mandatory re-enrichment before publish.
  - **New rows**: inserted with `NULL` ownership columns and enriched in staging.
  - **Duplicate incoming NCTs**: deterministically deduplicated by `(phase_priority, updated, nct)` prior to UPSERT.
  - **Deletions / pruning**: executed strictly after UPSERT so unchanged rows keep their ownership columns.

## 2. R4.3-02 — Atomic Refresh, Validation & Synchronized Rollback

- Staging copy (`trials` + `mcts`) created in temp files before any live DB replacement.
- Ownership enrichment executes strictly **on the staging DB before `os.replace`** with `subprocess.run(..., check=True)` using `sys.executable`:
  1. `scripts/enrich-trials-ownership.py --db <staging> --pub-db <pub> --only-missing --strict` (aborts with exit `2` without committing if any live CT.gov v2 fetch misses occur).
  2. `scripts/enrich-trials-ownership.py --db <staging> --pub-db <pub> --audit-only` (applies current `verified_asset_rights.json` v2.0 across all rows; skips `UPDATE` writes when serialized values are unchanged).
- Pre-publish validation enforces: `PRAGMA quick_check == ok`, exact 17 columns, non-shrink guard, zero missing/corrupt `ownership_audit_json`, valid `trialRightsTier`, zero generic `sec.gov/edgar/browse/?CIK=` links, and every eligible row passes `evaluate_trial_ownership_eligibility`.
- `precompute-mcts.py` now accepts `--tri-db`, `--pub-db`, `--out-db`, and `--strict-version`, refusing mixed-version partial updates; `refresh-trials.py` validates `mcts.sqlite` invariants (`DISTINCT model_version == {"p0-v4"}`, budget ≤ cash, non-completed `ruin_pct IS NULL`, `asset_sale_pct == 0`, verified rights only).
- Recoverable backup snapshots written to `database/.backups/` (gitignored); mid-publish `mcts.sqlite` failure triggers atomic rollback of `trials.sqlite`; structured JSON success/failure manifests written to `database/.refresh-logs/` (gitignored).
- `.github/workflows/refresh.yml` updated to copy and stage `database/mcts.sqlite` alongside `trials.sqlite` so scheduled CI refreshes never skew database versions.

## 3. R4.3-03 — 13 Regression Tests + Live Isolated `TEVA` Refresh Verification

All 13 required scenarios implemented in `tests/test_r43_refresh_reliability.py` and **PASSED (13/13)**:
1. Legacy 11-column database migration & refresh
2. Current 17-column database preserves unchanged ownership columns
3. Successful full refresh with `mcts.sqlite` `p0-v4` version sync
4. Successful incremental refresh isolates other tickers
5. Existing record update invalidates stale audit & re-verifies
6. New trial insertion & deleted trial pruning
7. Duplicate trial in upstream payload deduplicated
8. Upstream timeout aborts & preserves live DB
9. Empty upstream response aborts & preserves live DB
10. Ownership enrichment failure aborts before publish
11. Interrupted refresh (`KeyboardInterrupt`) & mid-publish `mcts` failure rollback
12. Failed validation rollback (corrupt JSON & mismatched `model_version`)
13. Repeated refresh idempotency (0 diff, 0 enrichment refetch)

### Real Live Isolated `TEVA` Refresh Evidence
Executed against live ClinicalTrials.gov v2 API on isolated copies (committed worktree DB SHA256 hashes verified unchanged: `trials.sqlite=cfee150f0f3e699a…`, `mcts.sqlite=d633a879761c58ce…`):

> **Real-World Bug Caught & Fixed During Live Test:**
> Live isolated refresh initially wiped `TEVA`'s 9 active trials because Teva's active CT.gov sponsor name changed from `Teva Branded Pharmaceutical Products R&D, Inc.` to **`Teva Branded Pharmaceutical Products R&D LLC`** and `fetch_sponsor()` sorted only by `LastUpdatePostDate:desc` without prioritizing `ACTIVE_STATUSES`. Fixed `SPONSORS["teva"]`, `EXTRA_ALIASES["teva"]`, and updated `fetch_sponsor()` to fetch active studies first across sponsor aliases before filling with recent studies.

- **Pre-refresh `TEVA` statuses**: `{'ACTIVE_NOT_RECRUITING': 4, 'COMPLETED': 14, 'NOT_YET_RECRUITING': 1, 'RECRUITING': 4, 'TERMINATED': 7}` (9 active)
- **Post-refresh `TEVA` statuses (Run 1)**: `{'ACTIVE_NOT_RECRUITING': 4, 'COMPLETED': 15, 'NOT_YET_RECRUITING': 2, 'RECRUITING': 4, 'TERMINATED': 5}` (10 active — picked up 1 new live `NOT_YET_RECRUITING` study)
- **Run 1 diff**: `{'added': 6, 'updated': 2, 'unchanged': 22, 'deleted': 6, 'duplicatesDropped': 0}` | `trialsValidation`: `{'totalTrials': 2112, 'columns': 17, 'eligibleTrials': 22, 'missingAudit': 0, 'quickCheck': 'ok'}` | `mctsValidation`: `{'totalRows': 2688, 'modelVersion': 'p0-v4', 'quickCheck': 'ok'}` | `backupsExist`: `True`
- **`TEVA` baseline MCTS after Run 1**: `modelVersion="p0-v4"`, `modelStatus="unverified_pipeline_rights"`, `mctsMeanUsd=null`, `rightsCoverage=0/9 (0.0%)`
- **Run 2 idempotency**: `diff={'added': 0, 'updated': 0, 'unchanged': 30, 'deleted': 0, 'duplicatesDropped': 0}`, `logicalRowHashUnchanged=True` (`binaryShaUnchanged=false` solely due to SQLite `old.backup()` file header/page layout rewrite; logical rows are identical).
- **Failure recovery test**: injected `CalledProcessError(2)` at `enrich_ownership_missing` → `trialsShaUnchanged=true`, `mctsShaUnchanged=true`, failure JSON manifest written cleanly.

## 4. R4.3-04 — `BMY` / `MRK` Exact Equality Model Diagnostic (No Changes Made)

Both `BMY` and `MRK` output **`$944,515,041.99`** (`944515041.9919401`) on `baseline` because their modeled single-program problem instances are **mathematically identical**:

| Parameter | `BMY` | `MRK` |
|-----------|-------|-------|
| Verified unique programs | **1** (`NCT07361510`, `Pumitamig`, NSCLC) | **1** (`NCT06623422`, `Intismeran autogene`, NSCLC) |
| Archetype & stage | `Oncology`, Phase 3 (`stage=2`) | `Oncology`, Phase 3 (`stage=2`) |
| Cumulative PoS | `49.28%` (`0.56 × 0.88`) | `49.28%` (`0.56 × 0.88`) |
| Economic / Cost Share | `0.5 / 0.5` (BioNTech 50/50) | `0.5 / 0.5` (Moderna 50/50) |
| Peak Sales (post-share) | `` `$1,559.25M` `` | `` `$1,559.25M` `` |
| Stage Costs (post-share) | `[14M, 37.5M, 105M, 12.5M]` | `[14M, 37.5M, 105M, 12.5M]` |
| Launch PV / Analytic rNPV | `` `$3,358.23M` / `$1,103.45M` `` | `` `$3,358.23M` / `$1,103.45M` `` |
| Baseline R&D Budget | `` `$4,308.3M` `` | `` `$4,297.5M` `` |
| Tight R&D Budget (`-50%`) | `` `$2,154.2M` `` | `` `$2,148.8M` `` |
| Max possible spend (Ph3+Reg+32Q overhead) | `` `$245.5M` `` (**non-binding**) | `` `$245.5M` `` (**non-binding**) |
| Cash depletion rate | `0.0%` | `0.0%` |
| Deterministic RNG seed | `42` | `42` |

- **Verdict**: Exact equality is **expected and honest** given identical Oncology archetype assumptions, identical Phase 3 stage, identical 50/50 economics, non-binding cash budgets, and shared deterministic seed `42`. No seeds, noise, or parameters were altered.
- **Additional diagnostic observation (logged as Future Improvement)**: For `BMY`/`MRK`, `cost` (`` `$1,013.97M ± $76.00M` ``) and `delay` (`` `$1,015.68M ± $72.52M` ``) sample means sit slightly above `baseline` (`` `$944.52M ± $75.93M` ``) strictly from Monte Carlo variance — all three 95% CIs overlap the theoretical static-minus-overhead values (`` `$1,012.82M` `` baseline, `` `$974.10M` `` cost, `` `$956.59M` `` delay) because MCTS tree expansion consumes a variable draw count from the shared `rng` instance before evaluation paths execute.

## 5. Full Automated Regression Suite

| Check | Result |
|-------|--------|
| `npx next typegen && npm run check` | **0 errors** |
| `node --experimental-strip-types --test tests/*.test.ts` | **89 / 89 PASS** |
| `.venv/bin/python -m pytest -q tests/` | **59 / 59 PASS** (1 Starlette deprecation warning) |
| `python3 scripts/verify_ledger_parity.py` | **5 / 5 PASS** |
| `python3 scripts/verify_ownership_parity.py` | **2,149 / 2,149 PASS (`0` discrepancies)** |
| `npm run build` | **PASS** (`next build --webpack`) |
| `git diff --check` | **PASS** |

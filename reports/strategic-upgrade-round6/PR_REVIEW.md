# Round 6 Independent PR #8 & PR #9 Audit (`R6-01`)

- **Audited**: 2027-01-01
- **Repository**: `TOBEDAYDAYUP/SEEBio`
- **Base Branch**: `main` (untouched; **NO merge executed**)
- **Round 6 Branch**: `feat/strategic-upgrade-round6` (branched from `feat/strategic-upgrade-round5` @ `2d7a120aa353da8d85de58b4d643a0e5001bdf10`)

---

## 1. PR #8 Audit — `fix/research-refresh-reliability`

| Field | Verified Value |
| :--- | :--- |
| URL | https://github.com/TOBEDAYDAYUP/SEEBio/pull/8 |
| Current HEAD | `d4ee226fe9b6c66f8dee99ac2a723e434eb062a0` |
| Base Branch | `main` (`MERGEABLE` / `CLEAN`) |
| Changed Files (5) | `.github/workflows/ci-verify.yml` (+80), `.github/workflows/refresh.yml` (+15/-6), `scripts/quality.py` (+67/-30), `scripts/refresh_health.py` (+89), `tests/test_quality_r5_hotfix.py` (+82) |
| GitHub Actions | `Branch CI Verify (Read-Only)` run `53053199802` (`SUCCESS`, 9/9 steps) |
| Required Checks / Reviews | `0` human/bot reviews; Vercel Preview `Ready` (https://seebio-git-fix-research-refresh-reliability-sptl.vercel.app) |
| Skipped Tests | Does **not** run `tests/test_quality.py`, `tests/test_r43_refresh_reliability.py`, `tests/test_sec_ocf.py`, `tests/test_handoff.py`, or any `tests/*.test.ts` — only `tests/test_quality_r5_hotfix.py` (5 tests) |
| Database Changes | None (zero `.sqlite` files modified in PR #8) |
| Deployment Side Effects | Read-only PR CI; merging to `main` re-enables scheduled `Research data` cron commits (`contents: write`) |

### Critical Question: Does PR #8 Contain the SEC Financial Period Selector Fix?
**NO.** `scripts/sec_concept_registry.py` (where `_pick_duration_fy` and `_pick_latest_ytd` had the early-`break` bug affecting 114 companies) **does not exist on `origin/main`** — it was introduced in Round 2.
- On `origin/main`, `.github/workflows/refresh.yml`'s `fda` job runs `scripts/refresh-public.py --fda-only`, which **preserves existing `company_financials`** verbatim rather than calling `sec_concept_registry.py`.
- `origin/main:scripts/refresh-public.py` (`--sec-only` / full mode) uses period-first SEC `frames` selection (`candidate_duration_periods` / `candidate_instant_quarters`) rather than `companyfacts` tag iteration, so it does **not** have the exact early-`break` bug from `sec_concept_registry.py`; **however**, it lacks IFRS/multi-tag support, lacks restricted-cash/debt completeness gates, and still retains an `annual/4` OCF fallback (`ocf_4q_avg = hit[0] / 4.0`).
- **Minimal Standalone Recommendation (if `main` ever executes `refresh-public.py --sec-only`)**: keep PR #8 focused strictly on refresh/quality reliability, and open a tiny standalone patch on `main` to remove/flag the `annual/4` OCF proxy rather than dragging Rounds 1–5 (`364` files) into PR #8.

### Verification Tier Separation (PR #8)
| Verification Tier | Executed in PR #8 CI? | Evidence / Note |
| :--- | :---: | :--- |
| **1. Read-only Verification** | **YES** | `PRAGMA quick_check` on `database/*.sqlite`, `npm run check`, `npm run build` |
| **2. Isolated Refresh Simulation** | **PARTIAL** | Runs `quality.py --job audit` twice + simulated `trials` drop rollback SHA check; does **not** test cold-start schema init or execute `refresh-trials.py` / `build_pit_snapshot.py` against mock/isolated DBs |
| **3. Real External Refresh** | **NO** | No live SEC EDGAR / CT.gov / Yahoo Finance fetch in PR CI |
| **4. Production Refresh** | **NO** | `MAIN_CI_VERIFIED = false`, `PRODUCTION_PERSISTENCE_VERIFIED = false` until merged & scheduled run succeeds on `main` |

### **PR #8 Merge Recommendation: `REQUIRES_CHANGES`**
Before merging PR #8 into `main`, expand its `ci-verify.yml` beyond the 5-test hotfix subset to run the existing `tests/test_quality.py` + `tests/*.test.ts` (and verify cold-start DB schema init), clearly labeling `Read-only` vs `Isolated Simulation` vs `Production Refresh`. Do **not** merge `main` until reviewed and approved.

---

## 2. PR #9 Audit — `feat/strategic-upgrade-round5`

| Field | Verified Value |
| :--- | :--- |
| URL | https://github.com/TOBEDAYDAYUP/SEEBio/pull/9 |
| Current HEAD | `2d7a120aa353da8d85de58b4d643a0e5001bdf10` |
| Base Branch | `main` (`MERGEABLE` / `CLEAN`) |
| Changed Files | **364** files (Rounds 1–5 cumulative strategic upgrade) |
| GitHub Actions | `53054993400` (`ada6256`) & `53111409385` (`2d7a120`) — `SUCCESS` (9/9 steps) |
| Vercel Preview | https://seebio-git-feat-strategic-upgrade-round5-sptl.vercel.app (`Ready`) |
| Existing Reviews | `0` |
| Database Changes | `public.sqlite`, `market.sqlite`, `trials.sqlite`, `mcts.sqlite`, `pit.sqlite` updated in-branch |
| Skipped / Ignored Tests | **YES (opaque flag)**: `--ignore=tests/test_archive.py --ignore=tests/test_lab.py` in `ci-verify.yml` due to missing `torch`/`numpy` on Ubuntu runner |

### Major Engineering Risks Identified in PR #9
1. **Critical Data Mismatch (`R5-OPEN-009`)**: `RegionalEconomicsPanel.tsx` falls back to `loaded[0].drugId` when `drugFilter` does not match — displaying `cilta-cel` economics inside `JNJ` `ICOTYDE` `ProductModal`! (**Fixed in Round 6 `R6-02`.**)
2. **Misleading Disclosure Provenance (`R5-OPEN-010`)**: Row badge replaced `CONTRACT_DISCLOSED` / `ESTIMATED_RANGE` with `USER_ASSUMPTION` when sales inputs were user-supplied. (**Fixed in Round 6 `R6-02`.**)
3. **BMY/MRK Archetype Degeneracy (`$944.5M`)**: Both companies have distinct assets (`pumitamig` vs `intismeran`) but identical generic `Oncology` archetype assumptions + seed `42` producing bit-for-bit identical MCTS outputs. (**Audited & flagged in Round 6 `R6-03`.**)
4. **Partial 10Y-Only Valuation Architecture**: All 8 R5 valuations omitted terminal value, WACC build-up, working capital, D&A, CapEx, and Corporate DCF vs SOTP overlap checks (`8/8 PARTIAL_SCENARIO`). (**Replaced in Round 6 `R6-04`–`R6-12`.**)
5. **Opaque CI Test Ignoring**: `tests/test_archive.py` and `tests/test_lab.py` were ignored inline inside `core-verify` rather than isolated in a visible dedicated job. (**Fixed in Round 6 `R6-01` via split `core-verify` + `optional-lab-tests` jobs in `.github/workflows/ci-verify.yml`.**)
6. **Large Review Surface**: 364 changed files across 5 cumulative rounds + 17 unresolved `UNCERTAIN_CASH_BASIS` P0 issuers.

---

## 3. Round 6 CI Upgrade (`.github/workflows/ci-verify.yml`)
- **`core-verify` job**:
  - `PRAGMA quick_check` across all 7 DBs
  - Cold-start empty SQLite migration round-trip (`004` up → down → up)
  - Isolated refresh simulation: `quality.py --job audit` ×2 idempotency + catastrophic drop rollback SHA verification + isolated `build_pit_snapshot.py` dry-run idempotency
  - Explicit listing of all 14 core pure-stdlib Python test files (NO silent glob `--ignore`)
  - Downstream parity checks: `verify_ledger_parity.py`, `verify_ownership_parity.py`, `xlsx_evaluator.py`
  - Node checks: `npm ci`, `next typegen`, `npm run check`, `node --experimental-strip-types --test tests/*.test.ts`, `npm run build`
  - Artifact upload of verification JSONs
- **`optional-lab-tests` job** (dedicated, transparent):
  - Installs `pytest numpy pydantic` + CPU-only PyTorch (`--index-url https://download.pytorch.org/whl/cpu`)
  - Runs `python -m pytest -q tests/test_lab.py tests/test_archive.py`

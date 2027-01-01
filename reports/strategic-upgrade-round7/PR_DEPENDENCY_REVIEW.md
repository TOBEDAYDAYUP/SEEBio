# PR #8, #9, #10 & Round 7 Dependency Review (`R7-14`)

- **Repository**: `TOBEDAYDAYUP/SEEBio`
- **Base Branch**: `main` (**NEVER merged without explicit human review & approval**)
- **Active Round 7 Branch**: `feat/strategic-upgrade-round7` (branched cleanly from `feat/strategic-upgrade-round6` @ `5a7c03d`)

---

## 1. Status & Recommendation Across Open Draft PRs

| PR | Branch | HEAD | Scope | Status / Verdict | Handling Decision |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **#8** | `fix/research-refresh-reliability` | `d4ee226` | 5 files: CI verify, `refresh.yml`, `quality.py`, `refresh_health.py`, 5 hotfix tests | `REQUIRES_CHANGES` | **Keep isolated**; expand `ci-verify.yml` to run `test_quality.py`, TS tests, and cold-start DB check before merging into `main` as the **first standalone PR**. |
| **#9** | `feat/strategic-upgrade-round5` | `2d7a120` | 364 files (Rounds 1–5 cumulative) | **SUPERSEDED by #10 and R7** | **Close as superseded** once #10 / Round 7 are reviewed (contains `R5-OPEN-009` `ProductModal` leak, `R5-OPEN-010`, `BMY/MRK` `$944.5M` degeneracy, partial 10Y valuation, opaque test `--ignore`). |
| **#10** | `feat/strategic-upgrade-round6` | `5a7c03d` | Rounds 1–6 cumulative (+65 R6 files, split CI green) | **SUPERSEDED in valuation/data layers by R7** | **Keep as reference or supersede with R7**; fixes R5-OPEN-009/010, adds split CI, 9×16-tab Excel models. R7 fixes sensitivity matrix Path B bug, active `g/ROIC` reinvestment, peer-group WACC, and adds real product revenue intelligence. |
| **R7** | `feat/strategic-upgrade-round7` | *(new Draft PR)* | Round 7 layered on R6 (`R7-01`–`R7-14`) | Draft PR — Ready for Review | Review & split into minimal mergeable PRs below before merging to `main`. |

---

## 2. File Overlap & Duplicate Implementation Matrix
- **Superseded scripts** (keep for immutable historical report reproducibility, mark deprecated in docs — do NOT delete):
  - `scripts/r5_build_8_valuations.py` → superseded by `scripts/r6_build_9_models.py` → superseded by `scripts/r7_build_9_models.py`.
  - `scripts/r5_golden_dataset.py` → wrapped read-only by `scripts/r7_golden_dataset.py` (R5 JSON untouched).
  - `data/r6_9_company_models.json` → superseded at API runtime by `data/r7_9_company_models.json` (fallback preserved).
- **Generated report policy (keep source repo lean long-term)**:
  - Keep structured **JSON/CSV validation summaries** (`<= 2 MB`) in `reports/` only for audit traceability across rounds.
  - Move heavy generated **binary `.xlsx` workbooks** and raw HTML caches (`cache/`) out of long-term git history: `cache/sec_docs/`, `cache/market_benchmarks/`, and `cache/fda/` are gitignored; consider publishing future `.xlsx` builds as GitHub Actions Artifacts / Releases instead of committing binaries on every round.
- **Database migrations required before merging to `main`**:
  - `001_pit_foundation.sql` → `002_r2_expansion.sql` → `003_r3_forensic.sql` → `004_r5_regional_economics.sql` → **`005_r7_product_revenue_intelligence.sql`** (all include matching `_down.sql` rollbacks verified on isolated copies).

---

## 3. Recommended Minimal 4-PR Merge Split Plan (Zero Monolith Merge!)
1. **PR-A — Urgent Refresh Reliability & `main` CI (`fix/research-refresh-reliability`)**: Updated PR #8 with `test_quality.py`, TS tests, cold-start DB check, and a tiny standalone removal/flagging of `annual/4` OCF fallback in `main:scripts/refresh-public.py`. Merge first to turn `MAIN_CI_VERIFIED = true`.
2. **PR-B — Data Layer & Migrations `001`–`005` (`pit.sqlite` + `public.sqlite` FDA CBER/Subsidiaries)**: Schema migrations, `sec_client.py`, `r7_extract_product_revenues.py`, `r7_reconcile_product_revenues.py`, `r7_expand_fda_mapping.py`, `r7_build_lifecycle_and_cliff.py`, plus `lib/pit-db.ts` & `lib/regional-economics.ts` (`R5-OPEN-009/010` fixes).
3. **PR-C — Valuation Engine & Peer WACC (`R7-01`, `R7-02`, `R7-06`–`R7-08`)**: `lib/institutional-valuation.ts`, `scripts/r6_valuation_engine.py`, `lib/revenue-forecast.ts`, `scripts/r7_recalculate_wacc.py`, `scripts/r7_revenue_forecast.py`, `scripts/r7_build_9_models.py`, `data/r7_9_company_models.json`, APIs & parity tests.
4. **PR-D — Alpha UI & Entitlements (`R7-11`–`R7-12`)**: `components/ProductRevenuePanel.tsx`, `components/InstitutionalValuationWorkbench.tsx`, `config/alpha-plans.json`, `lib/entitlements.ts`, `/api/v1/entitlements.ts`, `/api/v1/companies/[id]/product-revenues.ts` (`billingEnabled: false`).

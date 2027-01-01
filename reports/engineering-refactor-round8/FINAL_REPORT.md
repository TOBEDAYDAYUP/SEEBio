# SEE BIO — Round 8 Engineering Refactoring, Correctness & Performance Report

- **Branch**: `refactor/engineering-round8` (branched from `feat/strategic-upgrade-round7` @ `42c8759dfd7376fb32e6ce869c293323b2d82d9d`)
- **Governance**: `main` untouched, NO production deployment, NO billing enabled (`billingEnabled: false`), `allowNonCommercialQuotesDuringTesting: true` preserved, historical `reports/strategic-upgrade-round*` untouched, Codex's 7 uncommitted files in main repo untouched.

## Summary of Achievements (`R8-01`–`R8-12`)

1. **P0 Correctness — Frontend Growth Rate Flattening (`R8-02`)**: Fixed `InstitutionalValuationWorkbench.tsx` averaging per-year growth rates via `Array(5).fill(growthPct/100)`. Introduced `lib/workbench-growth.ts` preserving exact `ORIGINAL_FORECAST` arrays by default, plus `PARALLEL_ADJUSTMENT`, `INDIVIDUAL_YEAR`, `UNIFORM_OVERRIDE`, exact `d.wacc`, explicit `reinvestmentMode`, and `Reset`. Live browser confirmed `BMY`: Original `$49.63` vs Parallel `+2pp` `$55.84` vs Uniform `2.5%` `$79.64` vs Reset `$49.63`. All **9/9** flagship issuers match exactly across Frontend, API, Python, and 16-tab Excel (`PFE $14.05`, `BMY $49.63`, `MRK $90.30`, `ABBV $97.00`, `GILD $114.16`, `VRTX $260.75`, `TEVA $14.71`, `IOVA $2.56`, `NBIX SUPPRESSED`).
2. **P0 Correctness — Dynamic Excel Unknown Debt / Shares (`R8-03`)**: Created `lib/financial-status.ts` and refactored `valuation-export.ts` (`buildSafeDynamicXlsx`) so Unknown, Stale, Partial, Conflicted, and Missing debt/cash/shares NEVER coerce to `0`. Actual Common Shares (`B7`) and Diluted Weighted-Avg EPS Shares (`B8`) are strictly separated. Live verified on `HCM` (`B3=STALE, B5=STALE, B6=SUPPRESSED, B9=SUPPRESSED`) and `COCP` (`B3=UNKNOWN, B5=0, B6=SUPPRESSED, B9=SUPPRESSED`).
3. **Production Decoupling (`R8-06`) & Python Shared Library (`R8-10`)**: Created `scripts/seebio_lib/`, `scripts/build_production_artifacts.py`, and `lib/production-artifacts.ts`. Published **14 SHA-256-verified production artifacts** (5 snapshots + 9×16-tab Excel models, `1,395` formulas verified `allPassed: true`) under `data/production/`. Eliminated **100%** of runtime references to `reports/` across `lib/`, `pages/`, `app/`, `components/` (`0` references remaining).
4. **Database & API Performance (`R8-05` / `R8-09` / `R8-11`)**:
   - Applied Migration `006` (`pit.sqlite`: `idx_pit_effective`, `idx_prod_rev_obs_drug`, `+2.26%`), `market.sqlite` `idx_filings_ticker_date` (`+0.26%`), `evidence.sqlite` `idx_disclosures_ticker_date` (`+2.94%`). All 4 `EXPLAIN QUERY PLAN` targets switched from `SCAN`/temp B-tree to `INDEX SEARCH`.
   - Built `lib/company-repository.ts`, `lib/cache.ts` (`BoundedVersionedCache`), and connection pooling in `lib/sqlite.ts`. Refactored all 10 API routes off `readCoverage()`.
   - Single-company DB workload dropped from **`2,687 queries / 21,259 rows`** to **`5 queries / 6 rows` (`-99.8%` queries, `-99.97%` rows)**.
   - Single-company API P50 latency dropped from **`84–95ms`** to **`0.86–7.75ms`** (**`12x–99x` faster**; P95 **`1.08–8.28ms`**, far below `<200ms` target).
   - Fixed `pages/api/v1/entitlements.ts` `Cache-Control` from `public, max-age=60` to **`private, no-store`**.
5. **UI Modularization, Circular Dep Fix & Error Handling (`R8-07` / `R8-08`)**:
   - Eliminated infinite Loading in `InstitutionalValuationWorkbench` & `ProductRevenuePanel` via `lib/api-fetch.ts`, `components/useApiResource.ts`, and `components/DataStateBanner.tsx`.
   - Extracted `lib/chart-indicators.ts` from `PriceChart.tsx`, `lib/formatters.ts`, `lib/financial-domain.ts`, and `components/valuation/*`.
   - Broke the sole TS circular dependency (`StockDesk.tsx` ↔ `PublicRecords.tsx` → `0` TS cycles, `0` Py cycles) via `lib/company-links.ts`.
   - Dynamic-imported 6 heavy panels, shrinking initial `/workspace` JS chunk from **`536.5 KB` → `446.1 KB` (`-90.4 KB`, `-16.8%`)**.

## Full Regression Results (`R8-12`)
- `7/7` DB `PRAGMA quick_check = ok`
- `npx tsc --noEmit`: 0 errors
- `node --test tests/*.test.ts`: **`168/168` PASS**
- `.venv/bin/python -m pytest -q tests/`: **`97/97` PASS**
- `verify_ledger_parity.py`: **`5/5` PASS**
- `verify_ownership_parity.py`: **`2,184/2,184` (`0` discrepancies)**
- `r7_golden_dataset.py`: **`219 PASS / 0 FAIL / 81 INSUFFICIENT_EVIDENCE`** (`73.0%` coverage, `100.0%` verified accuracy)
- `xlsx_evaluator.py`: `data/production/models` (`9/9`, `1,395` formulas), R6 (`10/10`, `1,377` formulas), R7 (`10/10`, `1,395` formulas) — ALL `allPassed: true`
- Browser QA (`127.0.0.1:3108`, `1440×900`): `11/11` interactive checks PASS, `0` console errors, `0` horizontal overflow
- `git diff --check`: `0` errors · Runtime `reports/` references: `0`

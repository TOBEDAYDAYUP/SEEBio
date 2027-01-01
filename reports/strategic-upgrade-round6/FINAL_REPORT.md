# SEE BIO — Strategic Upgrade Round 6 Final Report

**Branch:** `feat/strategic-upgrade-round6` (from `feat/strategic-upgrade-round5` @ `2d7a120aa353da8d85de58b4d643a0e5001bdf10`)
**Draft PR #10:** https://github.com/TOBEDAYDAYUP/SEEBio/pull/10 (`9f04ef40415c1850891effa75e88941a7bc8029f`) — Split CI https://github.com/TOBEDAYDAYUP/SEEBio/actions/runs/53198134698 (`Core Verify` `SUCCESS` + `Optional Lab Tests` `SUCCESS` + Vercel `SUCCESS`)
**Verification Flags:** `LOCAL_REFRESH_VERIFIED=true` · **`BRANCH_CI_VERIFIED=true`** · **`MAIN_CI_VERIFIED=false`** · **`PRODUCTION_PERSISTENCE_VERIFIED=false`**

---

## Executive Highlights
1. **PR #8 / PR #9 Independent Audit & Split CI (`R6-01`):** PR #8 rated **`REQUIRES_CHANGES`** (does not contain `sec_concept_registry.py` period fix — that module doesn't exist on `origin/main`; only ran 5 hotfix tests). Upgraded `.github/workflows/ci-verify.yml` to two transparent jobs: **`core-verify`** + **`optional-lab-tests`** (CPU-only PyTorch). See [`PR_REVIEW.md`](PR_REVIEW.md).
2. **`ProductModal` Data Mismatch Fixed (`R6-02`):** Eliminated cross-drug fallback (`R5-OPEN-009`) and separated `contractDisclosureStatus` vs `salesInputStatus` (`R5-OPEN-010`). Verified `17/17` TS tests + live browser (`JNJ ICOTYDE` = `No Match` / no `cilta-cel`; `AMGN EVENITY` = `Verified Rights` + side-by-side `Contract Disclosed` & `User Assumption`).
3. **BMY/MRK `$944.5M` Root Cause Proven (`R6-03`):** Distinct real assets (`NCT07361510`/`pumitamig` vs `NCT06623422`/`intismeran`) mapping to identical generic `Oncology` archetype + seed `42`. `0` ownership >100% violations. Flagged **`REVIEW_REQUIRED`** and excluded (`$0`) from Path A Corporate EV. See [`BMY_MRK_COMPARISON.md`](BMY_MRK_COMPARISON.md).
4. **Institutional Valuation Architecture & 9 × 16-Tab Excel Models (`R6-04`–`R6-12`):** Twin TS (`lib/institutional-valuation.ts`) + Python (`scripts/r6_valuation_engine.py`) engines verified to `< 1e-6` cross-language parity, SEC `OperatingIncomeLoss` / `PreTax+Interest` Other OpEx reconciliation, `NBIX` `1.82%` COGS bug caught & fixed by `xlsx_evaluator.py`, **`10/10` workbooks / `1,377` live formulas / `36/36` mutation tests PASSED**.
5. **SEC Data Coverage Push (`R6-13`, 0 HTTP 429s):** **`33/38` non-USD issuers** extracted & FX-converted into `pit.sqlite`; **`RMTX` 1-for-6 reverse stock split confirmed** (`8-K 0001193125-26-482130`, Nov 24, 2026); **`NBIX` `R11.htm` zero-borrowings phrase & `R48.htm` `$266.6M` taxes payable confirmed** (`$61.2M` current other pending → debt kept `UNKNOWN`); `18` `Superseded` rows clarified as `convertible_debt`.
6. **Production Workbench UI (`R6-14`):** 10-tab `InstitutionalValuationWorkbench` + `/api/v1/companies/[id]/valuation-model` + `/api/v1/companies/[id]/valuation-export` (`.xlsx` download for all tickers). Live browser verified across `PFE, BMY, MRK, TEVA, IOVA, NBIX, ALNY, JNJ, AMGN` (`0` console errors, `0` page overflow).

---

## 9-Company Valuation Comparison (Path A Integrated Corporate FCFF DCF, NOT Target Prices)

| Ticker | Model Class | Status | WACC | Term g | Explicit 5Y PV | Terminal PV (TV/EV) | Operating EV | Net Debt | Raw Equity | R5 \$/sh | R6 Bear/Base/Bull \$/sh | Mkt Ref \$/sh |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `PFE` | Diversified Pharma | `COMPLETE_SCENARIO` | 7.23% | 2.0% | \$36.97B | \$131.38B (78.0%) | \$168.35B | \$51.73B | \$116.62B | -\$0.51 | \$6.35 / **\$20.32** / \$43.74 | \$26.55 |
| `BMY` | Diversified Pharma | `COMPLETE_SCENARIO` | 6.96% | 2.0% | \$35.63B | \$134.22B (79.0%) | \$169.85B | \$30.30B | \$139.56B | \$7.29 | \$30.02 / **\$68.11** / \$132.18 | \$56.04 |
| `MRK` | Diversified Pharma | `COMPLETE_SCENARIO` | 8.23% | 2.0% | \$74.91B | \$219.21B (74.5%) | \$294.12B | \$44.13B | \$250.00B | \$28.91 | \$54.17 / **\$101.17** / \$169.33 | \$137.20 |
| `ABBV` | Diversified Pharma | `COMPLETE_SCENARIO` | 8.00% | 2.0% | \$49.91B | \$152.43B (75.3%) | \$202.34B | \$70.13B | \$132.21B | \$2.62 | \$26.48 / **\$74.61** / \$147.40 | \$291.99 |
| `GILD` | Diversified Pharma | `COMPLETE_SCENARIO` | 8.15% | 2.0% | \$35.31B | \$104.97B (74.8%) | \$140.27B | \$19.79B | \$120.48B | \$24.09 | \$52.36 / **\$97.01** / \$161.98 | \$164.59 |
| `VRTX` | Diversified Pharma | `COMPLETE_SCENARIO` | 8.66% | 2.0% | \$13.88B | \$37.68B (73.1%) | \$51.56B | -\$1.81B | \$53.36B | \$88.09 | \$131.71 / **\$208.86** / \$317.50 | \$513.85 |
| `TEVA` | Specialty/Generics | `COMPLETE_SCENARIO` | 8.27% | 1.5% | \$7.32B | \$19.22B (72.4%) | \$26.55B | \$12.63B | \$13.91B | -\$1.64 | \$1.33 / **\$11.79** / \$27.76 | \$39.41 |
| `IOVA` | Commercial Biotech | `PARTIAL_VALUATION` | 12.42% | 2.5% | \$87.6M | \$208.5M (70.4%) | \$296.1M | -\$375.3M | \$671.4M | \$1.00 | \$1.08 / **\$1.52** / \$2.17 | \$6.07 |
| `NBIX` | Commercial Biotech | `INSUFFICIENT_EVIDENCE` | 9.07% | 2.5% | \$2.15B | \$6.34B (74.7%) | \$8.49B | `UNKNOWN` | `Suppressed` | N/A | `Suppressed` | \$160.48 |

*(Path A excludes standalone pipeline MCTS to prevent double counting with ongoing R&D + Terminal Value. Excel workbooks under `COMPANY_MODELS/`.)*

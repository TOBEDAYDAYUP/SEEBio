# SEE BIO — Strategic Upgrade Round 5 Final Report

**Branch:** `feat/strategic-upgrade-round5` (from `feat/strategic-upgrade-round4` @ `12dcb5f89206bb3c02ce9c673c6725d6b06f2297`)
**Urgent Hotfix Draft PR A:** [`#8`](https://github.com/TOBEDAYDAYUP/SEEBio/pull/8) (`fix/research-refresh-reliability` @ `d4ee226`) — Live Branch CI [`53053199802`](https://github.com/TOBEDAYDAYUP/SEEBio/actions/runs/53053199802) **`SUCCESS` (`9/9` steps)**
**Strategic Upgrade Draft PR B:** [`#9`](https://github.com/TOBEDAYDAYUP/SEEBio/pull/9) (`feat/strategic-upgrade-round5` @ `ada6256`) — Live Branch CI [`53054993400`](https://github.com/TOBEDAYDAYUP/SEEBio/actions/runs/53054993400) **`SUCCESS` (`9/9` steps, `76` CI pytest + `133/133` TS + `next build`, Vercel Preview Ready)**
**Verification Flags:** `LOCAL_REFRESH_VERIFIED=true` · **`BRANCH_CI_VERIFIED=true`** · `MAIN_CI_VERIFIED=false` · `PRODUCTION_PERSISTENCE_VERIFIED=false`

---

## Executive Highlights

1. **Real GitHub Actions CI Restored (`R5-01`):** Opened self-contained Draft PR #8 resolving all 3 root causes of `main`'s 8 consecutive `Research data` failures; live read-only CI run `53053199802` passed all 9 steps (including DB `quick_check`, rollback SHA check, idempotency, pytest 5/5, `npm ci && next build`, and artifact upload).
2. **670-Company Financial Period Regression Audit (`R5-02`):** Discovered and fixed the **same early-`break` bug** in `sec_concept_registry._pick_latest_ytd` (alongside `_pick_duration_fy`). Scanned **`670/670`** companies via cached `sec_client.py` (**`0` HTTP 429s**): **`114` companies affected**, **`230` corrections** (`226` DB updates; `222` superseded facts retained with `valid_to`, `128` `r5_02%` facts appended).
3. **34-Company Pipeline Mapping Executed (`R5-03`):** Repaired **`10/34`** issuers (`+35` verified interventional trials, `371 → 381` sponsors, `65` rejected academic/observational/duplicate candidates, `0` unverified economic rights granted; `2,184/2,184` ownership parity). Honesty check: `strict_equity_bridge` rightly moved **`91 → 85` (`-6`)** because 6 newly mapped companies left `no_active_programs` and entered `unverified_pipeline_rights`.
4. **Regional Economic Rights Architecture & Engine (`R5-04`/`05`/`06`/`07`):** Deployed Migration `004` (`12` normalized tables, `29→17→29` round-trip), `lib/regional-economics.ts` (`6/6` TS tests), `/api/v1/companies/[id]/regional-economics`, and `RegionalEconomicsPanel.tsx` integrated into both `RightsAndCapitalPanel` and `ProductModal`. Re-verified **`ALNY/zilebesiran`** (`0001193125-23-194715` + 2026 10-Q `COLLABORATIONS`) and **`CGEM/CLN-081`** (`0001193125-22-182838` + 2026 10-Q `License and Collaboration Agreements`).
5. **8 Reconstructed Valuations + Formula XLSX (`R5-08`) & `NBIX` Flagship (`R5-09`):** All 8 cases exported to `.md` + live-formula `.xlsx` + consolidated 9-sheet `.xlsx` (all honestly **`PARTIAL_SCENARIO`**). `NBIX` populated `rd_usd=$1.0157B`, checked `14` Q3 2026 notes (`$328M` other liabilities kept conservatively `UNKNOWN`), and explicitly displays **`Self-funded (Runway N/A)`**.
6. **Full 21-Company Interactive Browser Audit (`R5-10`):** **`21/21` PASS** across 3 batches (`0` console errors, `0` horizontal overflow @ `1440×900`, host-verified `http://localhost:3105`).
7. **Golden Dataset (`R5-11`):** **`220 PASS / 0 FAIL / 80 INSUFFICIENT_EVIDENCE`** (`73.33%` coverage, `94.0%` cited, **`100.0%` accuracy**; `240/300` target honestly unreached). `RMTX` legacy share count is **`15.89×`** periodic 10-Q (`51.13M` vs `3.22M`), pointing to a reverse stock split.

---

## Key 8-Company Valuation Table (Explicit 10Y Horizon, All `PARTIAL_SCENARIO`, NOT Target Prices)

| Ticker | Revenue | Comm 10Y Base PV | Pipeline MCTS | Cash+STI | Debt | Equity Base | Bear $/sh | Base $/sh | Bull $/sh | Mkt Ref $/sh |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `PFE` | \$62.58B | \$48.79B | Excluded | \$10.94B | \$62.67B | -\$2.94B | -\$3.14 | -\$0.51 | \$2.47 | \$26.55 |
| `BMY` | \$48.19B | \$44.29B | \$944.5M | \$12.58B | \$42.88B | \$14.94B | \$0.48 | \$7.29 | \$15.01 | \$56.04 |
| `MRK` | \$65.01B | \$114.61B | \$944.5M | \$9.65B | \$53.78B | \$71.43B | \$14.47 | \$28.91 | \$45.29 | \$137.20 |
| `ABBV` | \$61.16B | \$74.78B | Excluded | \$10.77B | \$80.90B | \$4.65B | -\$10.41 | \$2.62 | \$17.42 | \$291.99 |
| `GILD` | \$29.44B | \$49.71B | Excluded | \$6.44B | \$26.23B | \$29.92B | \$11.73 | \$24.09 | \$38.13 | \$164.59 |
| `VRTX` | \$12.00B | \$20.70B | Excluded | \$6.30B | \$4.50B | \$22.51B | \$63.07 | \$88.09 | \$116.51 | \$513.85 |
| `TEVA` | \$17.26B | \$10.70B | Excluded | \$4.09B | \$16.72B | -\$1.93B | -\$4.44 | -\$1.64 | \$1.54 | \$39.41 |
| `IOVA` | \$263.5M | \$65.4M | Excluded | \$376.3M | \$1.0M | \$440.7M | \$0.95 | \$1.00 | \$1.05 | \$6.07 |

*(Why below market price? Conservative explicit 10Y horizon with terminal value omitted, unverified pipeline excluded rather than valued at zero, and no circular market-cap anchoring — see individual `.md` and `.xlsx` workbooks under `VALUATION_CASES/`.)*

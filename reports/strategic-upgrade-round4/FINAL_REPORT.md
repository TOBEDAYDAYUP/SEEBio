# SEE BIO — Strategic Upgrade Round 4 Final Report

**Branch:** `feat/strategic-upgrade-round4` (from `feat/strategic-upgrade-round3` @ `7c74c50097627c8cf0af1d536bc34ab0f5deb553`)
**Date:** 2026-12-31
**Production `main`:** Untouched (PR not merged; `MAIN_CI_VERIFIED=false`, `PRODUCTION_PERSISTENCE_VERIFIED=false`)
**DQ Score (Unchanged Weights):** **`61.95 → 62.89 / 100` (`+0.94`)** under strictly enforced gates.

---

## Executive Summary & Core Highlights

Round 4 resolved the root causes of all 8 consecutive `main` CI failures locally, deployed a shared cached SEC Fair Access client (`594` docs / `104.62 MB`, **`0` HTTP 429s**, **`100%` replay hit rate**), deep-audited all `82` remaining drug agreements plus `20`-pilot footnotes, revalidated `127` zero-debt issuers with Market-Cap materiality (`4` revoked), revoked all `19` shortcut `Redeemed` convertible debts, audited all `89` `no_active_programs` issuers against live ClinicalTrials.gov v2 (`34/89` had missed active studies; `0` confirmed empty), built **`8` auditable `INTEGRATED_SCENARIO_AVAILABLE` valuations**, and caught & fixed a genuine **`-$11.665B` Pfizer (`PFE`) FY2023-vs-FY2025 revenue bug** via the independent Golden Dataset (`219 PASS / 0 FAIL / 81 INSUFFICIENT_EVIDENCE`, **`100.0%` verified accuracy**).

---

## Before / After Key Metrics (`670` Companies)

| Metric | Round 3 Baseline | Round 4 After | Delta |
| :--- | :---: | :---: | :---: |
| Data Quality Score | `61.95` | **`62.89`** | `+0.94` |
| Fresh Unrestricted Cash | `548` (`81.79%`) | **`560` (`83.58%`)** | `+12` |
| Uncertain Cash Basis (P0) | `29` | **`17`** | `-12` |
| Complete Fresh Debt (incl. verified $0) | `195` (`29.10%`) | **`221` (`32.99%`)** | `+26` net (`+30` rec., `-4` revoked) |
| Reliable Cash Runway | `532` (`79.40%`) | **`542` (`80.90%`)** | `+10` |
| Strict Equity Bridge | `79` (`11.79%`) | **`91` (`13.58%`)** | `+12` |
| `pit_facts` Append-Only | `19,716` | **`19,761`** | `+45` |
| Open Quarantine (`P0 / P1 / P2`) | `324` (`29 / 153 / 142`) | **`308` (`17 / 153 / 138`)** | `-16` |
| Tier A Global MCTS Economic Rights | `11` (`22/1,921` trials) | **`11` (`22/1,921` trials)** | `0` (strictly no relaxation) |
| Golden Dataset (`300` Cells) | `184 PASS / 116 gaps` | **`219 PASS / 0 FAIL / 81 gaps`** | `+35 PASS` (`100.0%` acc) |

---

## Direct Answers to All 18 Round 4 Audit Questions

1. **Why did `main`'s recent `Research data` GitHub Actions fail?**
   3 distinct `scripts/quality.py` root causes across 8 consecutive failures (last success `#51779935820`, `2026-12-25T11:45:25Z`): (a) `prices` `52890708499` hit `current 669 -> 666` (pre-PR #6); (b) `filings` `52927322400` aborted on stale `market.sqlite` bars blocking unrelated jobs; (c) `trials` `52966312408` hit strict monotonic `sponsors 369 -> 368`. Fixed via `--job` scoping, 98% turnover floor when `registry` advances, and DB rollback-on-failure in `.github/workflows/refresh.yml`. (`CI_FAILURE_ROOT_CAUSE.md`)
2. **Is live CI / production persistence verified now?**
   **No.** `LOCAL_REFRESH_VERIFIED=true`, `BRANCH_CI_VERIFIED=false`, `MAIN_CI_VERIFIED=false`, `PRODUCTION_PERSISTENCE_VERIFIED=false` until PR merge and live GitHub Actions execution.
3. **Did the shared SEC ingestion layer eliminate HTTP 429 burst failures?**
   **Yes.** `scripts/sec_client.py` enforces Fair Access UA, global `<=3.3 req/s` pacing with jitter, `Retry-After`, circuit breaker, and disk caching (`cache/sec_docs/` + `manifest.sqlite`): `594` documents (`104.62 MB`), **`0` HTTP 429s**, **`0` retries in backlog**, and **`100.0%` cache hit rate (`48/48`, `0` HTTP requests)** on second `R4-09` replay.
4. **How were the 82 `REQUIRES_REVIEW` drug agreements resolved?**
   All `82/82` were deep-audited with 23-field dossiers under `CONTRACT_DOSSIERS/`: `16` `RIGHTS_VERIFIED`, `35` `ECONOMIC_TERMS_VERIFIED`, `0` overlap with existing 11 Tier A entries; failure reasons: `Entity Mapping Failure: 29`, `Drug Alias Unresolved: 19`, `Redacted Agreement: 12`, `Contract Amendment: 6`. Plus `29` footnote rows (`14` rights, `5` econ) scanned across the 20 pilot issuers.
5. **Were any new entries promoted into `data/verified_asset_rights.json`?**
   **No (`0` promoted; stays strictly at `11`).** Both `round4ValuationEligibleCandidates` were caught and held out by manual forensic review: `ALNY/zilebesiran` (`0001193125-23-194715`, where boilerplate commercial drugs `ONPATTRO/GIVLAARI/OXLUMO/AMVUTTRA` were rejected and corrected in `pit.sqlite`) is **US-only 50/50 P&L** with ex-US low double-digit royalties; `CGEM/CLN-081` (`0001193125-22-182838`) is **US-only 50/50 profit share** with missing verbatim `costShare` and unchecked post-2022 amendments.
6. **What changed in zero-debt classification under Market-Cap materiality?**
   `127` zero-debt records audited (`0` duplicates, `5/5` R3 false positives `ADPT, CDT, IOVA, AKTX, SKYE` confirmed propagated as positive debt): `111 RECONCILED_ZERO_DEBT`, `1 EXPLICIT_ZERO_DEBT`, `11 NO_MATERIAL_DEBT_IDENTIFIED`, and **`4 DEBT_UPPER_BOUND_ONLY` revoked to `unavailable` / `NULL`** (`ACTU`, `ATYR`, `ERNA`, `SNGX` — residuals `>2%` of Market Cap).
7. **How much financial backlog was recovered?**
   `12/29` `UNCERTAIN_CASH_BASIS` P0 issuers resolved atomically (`17` remain for cash-flow footnote review); `30` fresh US-GAAP debt rows recovered (net `+26` after 4 revocations: `195 → 221`); `cash_fresh_unrestricted` `548 → 560`; `reliableRunway` `532 → 542`.
8. **Are the `89` `no_active_programs` issuers genuinely empty pipelines?**
   **No (`0` confirmed empty).** Live ClinicalTrials.gov v2 audit found **`34/89` (`38.2%`) have missed active trials** (`25 KNOWN_PROGRAMS_NOT_MAPPED`, `9 TRIAL_MAPPING_INCOMPLETE`), plus `48 MISSING_PIPELINE_DATA` (`>$1M` R&D spend), `5 UNKNOWN`, `2 COMMERCIAL_ONLY`. UI now renders an explicit amber **`Missing Pipeline Mapping`** warning (verified on `AARD`).
9. **Were the `19` Round 3 `Redeemed` convertible debts genuinely redeemed?**
   **No.** All `19/19` relied on the `$0` balance-sheet debt shortcut without primary redemption/conversion evidence and were **revoked to `Unknown Status`** (`265 → 284`, `Redeemed: 0`).
10. **How are dilution buckets separated now?**
    `Confirmed: 1,751,614,203` | `Contingent: 4,058,846,345.2` | `Max Contractual: 5,810,460,548.2` | `Unverified Exposure: 284 instruments (8,689,646,394 raw units)` (`18` reverse-split warnings excluded from confirmed dilution).
11. **How many pilot dossiers and integrated scenario valuations exist?**
    All `20` stratified dossiers updated under `dossiers/`; **`8` full auditable `INTEGRATED_SCENARIO_AVAILABLE` valuations** (`PFE, BMY, MRK, ABBV, GILD, VRTX, TEVA, IOVA`). Strictly **`0` labeled `VERIFIED` stock value**; strict `capitalStructureVerified` kept at `10/20` (separating `basicAndDilutedTagsPresent: 20/20`).
12. **What critical real-world bugs did the independent Golden Dataset catch?**
    **`PFE` FY2023-vs-FY2025 Revenue bug (`-$11.665B` / `-18.6%`)**: `sec_concept_registry._pick_duration_fy` broke early on `tag[0]` (`RevenueFromContractWithCustomerExcludingAssessedTax`, FY2023 `$50.914B`) instead of preferring latest FY `end` (`Revenues`, FY2025 `$62.579B`, 10-K filed `2026-02-26`). Fixed root cause, patched `PFE`, and added regression test. Also logged **`RMTX` post-10-Q Form `S-1` share discrepancy** (`2026-12-18` `S-1`: `5,201,899` vs `2026-11-10` `10-Q`: `3,217,810`, legacy `51,127,610`).
13. **What are the Golden Dataset separated coverage & accuracy figures?**
    Out of `300` cells: **`219 PASS / 0 FAIL / 81 INSUFFICIENT_EVIDENCE`** — `verificationCoveragePct: 73.0%`, `evidenceCoveragePct: 95.67%`, **`verifiedAccuracyPct: 100.0%`**. Remaining gaps: `Ownership: 15, Debt: 13, EV: 13, Equity Bridge: 13, Instruments: 10, Funding Gap: 6, STI: 4, OCF: 2, Catalyst: 2, Runway: 2, Revenue: 1 (NSRX)`.
14. **Did cross-cycle & cross-workspace PIT persistence pass?**
    **Yes (`12/12` scenarios PASS)** including 3× idempotency, outage fallback, backup/restore SHA match, cold process reopen, cross-workspace copy fidelity, Migration `001` rollback/rebuild, and dual-clock separation @ `2022-12-31` (`PUBLIC_INFORMATION_AS_OF: 3,341` facts vs `SYSTEM_KNOWLEDGE_AS_OF: 0` facts).
15. **Did UI changes pass interactive browser & DB consistency verification?**
    **Yes (`8/8` representative tickers PASS, `0` console errors, `0` horizontal overflow @ `1440×900`, `13/13` API `200`)** — confirmed `BMY` (`$6.819 → $7.017 → $6.819` + dual-clock `12` vs `0`), `PFE` (`$62.58B` rev + Verified Positive Debt), `TEVA` (`$7.23B` DCF / `-$16.72B` debt), `JNJ` (3 Tier A rows), `AARD` (amber `Missing Pipeline Mapping`), `IOVA` (`-$1M` debt), `SNY` (`EUR` IFRS warning), `NSRX` (graceful suppression).
16. **Are all existing tests, parity checks, migrations, and build green?**
    **Yes:** `next typegen`, `tsc --noEmit`, `127/127` TS tests, `85/85` pytest, `5/5` ledger parity, `2,149/2,149` ownership parity (`0` discrepancies), Migration `003` round-trip (`17→12→17`), `npm run build`, and `git diff --check`.
17. **What are the top remaining risks before commercial launch?**
    Unmerged `main` CI (`R4-OPEN-001`), `17` cash-basis P0s (`R4-OPEN-002`), territory-split MCTS modeling (`R4-OPEN-003`), `34/89` unmapped active CT.gov sponsors (`R4-OPEN-004`), `RMTX` S-1 shares (`R4-OPEN-005`), Yahoo Finance vendor replacement / `market.sqlite` offload (`R4-OPEN-010`), and PoS efficacy labeling (`R4-OPEN-011`).
18. **Were all safety & collaboration rules honored?**
    **Yes:** `main` untouched, zero production deploys, zero billing/paid services, Codex's 7 uncommitted files in `/Users/tommy123/Documents/ChatGPT/SEEBio` protected, zero threshold relaxation, write lock cleanly released.

---

## Key File Links
- [TASKS.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/TASKS.json) · [OPEN_ISSUES.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/OPEN_ISSUES.json) · [TEST_RESULTS.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/TEST_RESULTS.json) · [BEFORE_AFTER.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/BEFORE_AFTER.json)
- [CI_FAILURE_ROOT_CAUSE.md](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/CI_FAILURE_ROOT_CAUSE.md) · [SEC_INGESTION_HEALTH.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/SEC_INGESTION_HEALTH.json) · [ZERO_DEBT_REVALIDATION.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/ZERO_DEBT_REVALIDATION.json) · [INSTRUMENT_REVALIDATION.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/INSTRUMENT_REVALIDATION.json)
- [NO_ACTIVE_PROGRAMS_89_AUDIT.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/NO_ACTIVE_PROGRAMS_89_AUDIT.json) · [COMPANY_PILOT_20.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/COMPANY_PILOT_20.json) · [GOLDEN_DATASET_COMPLETION.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/GOLDEN_DATASET_COMPLETION.json) · [PIT_PERSISTENCE_VALIDATION.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/PIT_PERSISTENCE_VALIDATION.json) · [FRONTEND_INTERACTION_VALIDATION.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade-round4/FRONTEND_INTERACTION_VALIDATION.json)

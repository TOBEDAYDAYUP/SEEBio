# SEE BIO Validation Report (Real Database Audit)

**Snapshot `as_of`:** `2026-12-22` (market bars through `2026-12-30`)
**Machine-Readable Source:** [FINANCIAL_VALIDATION.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade/FINANCIAL_VALIDATION.json)

## 1. Named 11-Ticker Audit

| Ticker | Company | Cash (Date) | Q OCF (`method`) | Debt (`completeness`) | Shares (`kind`) | FDA / Trials / Eligible | MCTS Baseline | Audit Flags |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TEVA** | Teva Pharmaceutical | `$4.085B` (`2026-09-30`) | `+$241M` (`standalone_3m`) | `$16.718B` (`complete`) | `1.183B` (`DilutedWeightedAvg`) | `1000 / 30 / 0` | `unverified_pipeline_rights` | `PIPELINE_RIGHTS_UNVERIFIED` |
| **NSRX** | Nasus Pharma Ltd. | `$1.237M` (`2025-12-31`) | `NULL` (`annual_div4_proxy`) | `NULL` (`unavailable`, stale) | `NULL` | `0 / 3 / 0` | `stale_cash` | **`REVENUE_CASH_SCALE_OUTLIER` (P0)** (`$1.235B` rev vs `$1.237M` cash), `OCF_ANNUAL_PROXY_ONLY`, `DEBT_STALE` |
| **BMY** | Bristol-Myers Squibb | `$9.574B` (`2026-09-30`) | `+$4.181B` (`ytd_diff_9m_6m`) | `$42.877B` (`complete`) | `2.053B` (`DilutedWeightedAvg`) | `86 / 30 / 4` | `completed` | Clean verified pipeline |
| **NBIX** | Neurocrine Biosciences | `$641.5M` (`2026-09-30`) | `+$395.2M` (`ytd_diff_9m_6m`) | `NULL` (`unavailable`) | `101.3M` (`CommonOutstanding`) | `4 / 30 / 0` | `unverified_pipeline_rights` | `DEBT_UNAVAILABLE`, `BASIC_SHARES_ONLY` |
| **PFE** | Pfizer Inc. | `$1.824B` (`2026-09-27`) | `+$5.375B` (`ytd_diff_9m_6m`) | `$62.671B` (`complete`) | `5.751B` (`DilutedWeightedAvg`) | `928 / 30 / 0` | `unverified_pipeline_rights` | `PIPELINE_RIGHTS_UNVERIFIED` |
| **MRNA** | Moderna Inc. | `$1.195B` (`2026-09-30`) | `−$1.559B` (`ytd_diff_9m_6m`) | `NULL` (`partial_lt_only`) | `404M` (`CommonOutstanding`) | `0 / 30 / 2` | `completed` | `DEBT_PARTIAL_LT_ONLY`, `BASIC_SHARES_ONLY` |
| **VRTX** | Vertex Pharma | `$4.979B` (`2026-09-30`) | `+$643.1M` (`ytd_diff_9m_6m`) | `$4.497B` (`complete`) | `253.5M` (`CommonOutstanding`) | `10 / 29 / 0` | `unverified_pipeline_rights` | `BASIC_SHARES_ONLY` |
| **REGN** | Regeneron Pharma | `$3.659B` (`2026-09-30`) | `+$1.783B` (`ytd_diff_9m_6m`) | `NULL` (`partial_lt_only`) | `105.6M` (`DilutedWeightedAvg`) | `9 / 30 / 0` | `unverified_pipeline_rights` | `DEBT_PARTIAL_LT_ONLY` |
| **GILD** | Gilead Sciences | **`NULL`** | `+$5.035B` (`ytd_diff_9m_6m`) | `$26.231B` (`complete`) | `1.241B` (`CommonOutstanding`) | `37 / 30 / 0` | `unavailable_cash` | **`MISSING_CASH_MAJOR_FILER` (P1)** |
| **BIIB** | Biogen Inc. | **`NULL`** | `+$640.8M` (`ytd_diff_9m_6m`) | `NULL` (`partial_lt_only`) | `147.8M` (`DilutedWeightedAvg`) | `7 / 30 / 0` | `unavailable_cash` | **`MISSING_CASH_MAJOR_FILER` (P1)**, `DEBT_PARTIAL_LT_ONLY` |
| **AMGN** | Amgen Inc. | `$13.190B` (`2026-09-30`) | `+$4.241B` (`ytd_diff_9m_6m`) | `$54.007B` (`complete`) | `540.9M` (`CommonOutstanding`) | `38 / 30 / 0` | `unverified_pipeline_rights` | `BASIC_SHARES_ONLY` |

## 2. Stratified Cohorts
Generated deterministically in `FINANCIAL_VALIDATION.json`:
- `preRevenueBiotech`: 10 issuers
- `clinicalStageBiotech`: 10 issuers
- `commercialStageBiotech`: 5 issuers
- `complexOrPartialDebt`: 5 issuers
- `partneredVerifiedRights`: 5 issuers (`BNTX`, `BMY`, `JNJ`, `MRK`, `MRNA`)
- `laggingOrHaltedSecurities`: 4 issuers (`AYTU`, `BOLD`, `HOWL`, `PULM`)

## 3. Quarantine Summary (`database/pit.sqlite`)
- **Total open flags:** `233` (`P0: 3`, `P1: 69`, `P2: 161`)
  - `REVENUE_CASH_SCALE_OUTLIER`: `1` (`NSRX`)
  - `UNCERTAIN_CASH_BASIS`: `2`
  - `MISSING_CASH_MAJOR_FILER`: `4` (incl. `GILD`, `BIIB`)
  - `STALE_CASH_GT_180D`: `31`
  - `STALE_DEBT_GT_180D`: `34`
  - `PARTIAL_DEBT_INCOMPLETE`: `157`
  - `MARKET_BAR_LAGGING`: `4` (`AYTU`, `BOLD`, `HOWL`, `PULM`)

## 4. Independent Review Note
Independent automated cross-checks (`verify_ledger_parity.py`, `verify_ownership_parity.py`, algebraic hand-checks in unit tests) executed successfully. No separate external human/model financial audit was executed in this run; P0/P1 findings (`NSRX`, `GILD`, `BIIB`) remain explicitly quarantined for direct SEC filing review.

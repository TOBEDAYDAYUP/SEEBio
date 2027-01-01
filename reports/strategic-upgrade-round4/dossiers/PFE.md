# PFE — Pfizer Inc. (Large-cap Pharma) [Round 4 Dossier]

- **Generated**: 2026-12-31T16:50:54+00:00 | **CIK**: `78003` | **Standard/Currency**: `us-gaap` / `USD`
- **Latest Market Close**: `26.549999237060547 USD` on `2026-12-30`
- **Scenario Status**: **`INTEGRATED_SCENARIO_AVAILABLE`** *(never labeled VERIFIED stock value)*

## 1. Financial Snapshot & Debt Verification Tier
- **Cash & Equivalents**: $1.82B (`2026-09-27`, basis=`unrestricted_reported`, uncertain=`0`, accn=`0000078003-26-000127`)
- **Short-Term Investments**: $9.12B (`None`)
- **Total Financial Debt**: $62.67B | completeness=`complete` | stale=`0` | R4 tier=`VERIFIED_POSITIVE_DEBT`
- **Standalone Q OCF**: $5.38B (`2026-09-27`, method=`ytd_diff_9m_6m`, stale=`0`)
- **Annual Revenue / R&D**: $62.58B / UNAVAILABLE (scale_anomaly=`0`)
- **Cash Runway**: Self-funded (standalone Q OCF +$5.38B/Q)

## 2. Capital Structure & R4-07 Dilution Buckets
- **Shares**: Actual `5699853733.0` | GAAP Diluted EPS `5739000000.0`
- **Dilution Buckets**: Confirmed `0` | Contingent `7,815,000` | Max Contractual `7,815,000` | Unverified Exposure `0` instruments

## 3. Pipeline, Regulatory Products & Economic Rights
- **FDA Approved Products (top 10)**: POTASSIUM PHOSPHATES (ANDA, excl=N/A); HYMPAVZI (BLA 351(a), excl=2031-10-11); TALZENNA (NDA, excl=2032-10-16); VELSIPITY (NDA, excl=2036-06-21); ELREXFIO (BLA 351(a), excl=2030-08-14)
- **Indexed Clinical Trials (top 12)**: NCT06866405 [PHASE3/RECRUITING] comp=2028-02-24; NCT07013474 [PHASE3/ACTIVE_NOT_RECRUITING] comp=2027-09-28; NCT06679140 [PHASE3/ACTIVE_NOT_RECRUITING] comp=2026-12-14; NCT07144280 [PHASE3/RECRUITING] comp=2028-03-10; NCT07989124 [PHASE3/NOT_YET_RECRUITING] comp=2029-06-22
- **Round 4 Forensic Fix**: `revenue_usd` corrected from stale FY2023 `$50.91B` (`RevenueFromContractWithCustomerExcludingAssessedTax`) to FY2025 `$62.58B` (`Revenues`, 10-K filed `2026-02-26`) after fixing `_pick_duration_fy` early-break bug.
- **Tier A Verified Rights**: `0` records (UNVERIFIED — excluded from default valuation)
- **SEC Material Agreements (`verified_agreements`)**: `2` indexed (0 `ECONOMIC_TERMS_VERIFIED`, 1 `RIGHTS_VERIFIED`)
- **R4-03 Deep-Audited Agreements**: `1`

## 4. Integrated Scenario Valuation & Catalyst
- **Next Registry Completion**: `NCT06866405 (2028-02-24)` *(primary completion ≠ topline readout)*
- **MCTS Baseline Status**: `unverified_pipeline_rights` | Pipeline Mean: UNAVAILABLE | Commercial 10Y Est. PV: $49.55B
- **Auditable Scenario Bridge (`INTEGRATED_SCENARIO_AVAILABLE`)**:
  - Commercial 10Y Est. PV: $49.55B
  - Verified Pipeline MCTS Mean: EXCLUDED (unverified rights, NOT $0)
  - + Cash & STI: $10.94B
  - − Total Financial Debt: $62.67B (`VERIFIED_POSITIVE_DEBT`)
  - = **Implied Scenario Equity Value**: $-2.18B
  - ÷ Actual Shares (5,699,853,733) = **$-0.38/sh** vs Market **$26.55** (-101.4%)
  - *Caveat*: Scenario estimate only — NOT a VERIFIED stock valuation or price target. Unverified pipeline assets are excluded (NOT assumed worthless).

## 5. Before/After Readiness vs Round 3
- Financials Reconciled: R3 `True` → R4 `True`
- Capital Structure Verified: R3 `True` → R4 `True`
- Cash Coverage Verified: R3 `True` → R4 `True`
- Integrated Scenario Available: R3 `False` → R4 `True` *(Integrated Valuation Verified remains `False`)*

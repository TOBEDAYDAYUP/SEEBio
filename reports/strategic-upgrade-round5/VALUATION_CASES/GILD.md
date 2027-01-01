# GILD — Gilead Sciences Inc. Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `882095` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0000882095-26-000039`) | **Market Reference Date**: `2026-12-30` (`$164.59` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`GILD_model.xlsx`](GILD_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $6.44B | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $0 | USD | `public.sqlite` (`2026-09-30`) |
| Total Financial Debt | $26.23B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `1,240,338,614` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `1,242,000,000` | Shares | `2026-09-30` |
| Annual Revenue | $29.44B | USD | `CY2025` |
| Operating Income | $10.02B | USD | `CY2025` |
| Net Income | $8.51B | USD | `CY2025` |
| R&D / SG&A | $5.80B / $5.77B | USD | `CY2025` |
| Standalone Q OCF | $5.04B | USD/Q | `2026-09-30` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $51.57B across `37` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $0
- **Total 10Y Commercial Asset PV (Base)**: **$49.71B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: EXCLUDED (`unverified_pipeline_rights`, NOT assumed $0!) (`0` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($204.15B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `34.0%` (SEC reported Operating Income / Revenue (34.0%) — `COMPANY_REPORTED`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $34.36B | **$49.71B** | $67.15B |
| Verified Pipeline MCTS | Excluded | Excluded | Excluded |
| Enterprise Value (Scenario) | $34.36B | **$49.71B** | $67.15B |
| + Cash & STI − Debt | $-19.79B | $-19.79B | $-19.79B |
| Equity Value (Scenario) | $14.57B | **$29.92B** | $47.35B |
| **Diluted Value / Share** | **$11.73** | **$24.09** | **$38.13** |
| *Market Close (Ref Only)* | *$164.59* | *$164.59* | *$164.59* |

# TEVA — Teva Pharmaceutical Industries Limited Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `818686` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0000818686-26-000006`) | **Market Reference Date**: `2026-12-30` (`$39.41` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`TEVA_model.xlsx`](TEVA_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $4.08B | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $0 | USD | `public.sqlite` (`None`) |
| Total Financial Debt | $16.72B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `1,166,826,784` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `1,180,000,000` | Shares | `2026-09-30` |
| Annual Revenue | $17.26B | USD | `CY2025` |
| Operating Income | $2.16B | USD | `CY2025` |
| Net Income | $1.41B | USD | `CY2025` |
| R&D / SG&A | $1.01B / $1.29B | USD | `CY2025` |
| Standalone Q OCF | $241.00M | USD/Q | `2026-09-30` (`standalone_3m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $7.23B across `1000` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $3.47B
- **Total 10Y Commercial Asset PV (Base)**: **$10.70B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: EXCLUDED (`unverified_pipeline_rights`, NOT assumed $0!) (`0` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($45.98B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `12.5%` (SEC reported Operating Income / Revenue (12.5%) — `COMPANY_REPORTED`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $7.40B | **$10.70B** | $14.45B |
| Verified Pipeline MCTS | Excluded | Excluded | Excluded |
| Enterprise Value (Scenario) | $7.40B | **$10.70B** | $14.45B |
| + Cash & STI − Debt | $-12.63B | $-12.63B | $-12.63B |
| Equity Value (Scenario) | $-5.24B | **$-1.93B** | $1.82B |
| **Diluted Value / Share** | **$-4.44** | **$-1.64** | **$1.54** |
| *Market Close (Ref Only)* | *$39.41* | *$39.41* | *$39.41* |

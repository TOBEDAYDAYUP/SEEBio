# ABBV — AbbVie Inc. Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `1551152` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0001551152-26-000037`) | **Market Reference Date**: `2026-12-30` (`$291.99` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`ABBV_model.xlsx`](ABBV_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $10.77B | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $0 | USD | `public.sqlite` (`None`) |
| Total Financial Debt | $80.90B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `1,767,616,306` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `1,772,000,000` | Shares | `2026-09-30` |
| Annual Revenue | $61.16B | USD | `CY2025` |
| Operating Income | $15.07B | USD | `CY2025` |
| Net Income | $4.23B | USD | `CY2025` |
| R&D / SG&A | $9.10B / $14.01B | USD | `CY2025` |
| Standalone Q OCF | $7.61B | USD/Q | `2026-09-30` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $58.88B across `162` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $15.90B
- **Total 10Y Commercial Asset PV (Base)**: **$74.78B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: EXCLUDED (`unverified_pipeline_rights`, NOT assumed $0!) (`1` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($516.13B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `24.6%` (SEC reported Operating Income / Revenue (24.6%) — `COMPANY_REPORTED`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $51.68B | **$74.78B** | $101.00B |
| Verified Pipeline MCTS | Excluded | Excluded | Excluded |
| Enterprise Value (Scenario) | $51.68B | **$74.78B** | $101.00B |
| + Cash & STI − Debt | $-70.13B | $-70.13B | $-70.13B |
| Equity Value (Scenario) | $-18.44B | **$4.65B** | $30.87B |
| **Diluted Value / Share** | **$-10.41** | **$2.62** | **$17.42** |
| *Market Close (Ref Only)* | *$291.99* | *$291.99* | *$291.99* |

# VRTX — Vertex Pharmaceuticals Incorporated Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `875320` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0000875320-26-000291`) | **Market Reference Date**: `2026-12-30` (`$513.85` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`VRTX_model.xlsx`](VRTX_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $4.98B | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $1.32B | USD | `public.sqlite` (`2026-09-30`) |
| Total Financial Debt | $4.50B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `253,537,674` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `255,500,000` | Shares | `2026-09-30` |
| Annual Revenue | $12.00B | USD | `CY2025` |
| Operating Income | $4.17B | USD | `CY2025` |
| Net Income | $3.95B | USD | `CY2025` |
| R&D / SG&A | $3.91B / $1.75B | USD | `CY2025` |
| Standalone Q OCF | $643.10M | USD/Q | `2026-09-30` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $21.60B across `10` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $0
- **Total 10Y Commercial Asset PV (Base)**: **$20.70B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: EXCLUDED (`unverified_pipeline_rights`, NOT assumed $0!) (`0` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($130.28B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `34.8%` (SEC reported Operating Income / Revenue (34.8%) — `COMPANY_REPORTED`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $14.31B | **$20.70B** | $27.96B |
| Verified Pipeline MCTS | Excluded | Excluded | Excluded |
| Enterprise Value (Scenario) | $14.31B | **$20.70B** | $27.96B |
| + Cash & STI − Debt | $1.81B | $1.81B | $1.81B |
| Equity Value (Scenario) | $16.11B | **$22.51B** | $29.77B |
| **Diluted Value / Share** | **$63.07** | **$88.09** | **$116.51** |
| *Market Close (Ref Only)* | *$513.85* | *$513.85* | *$513.85* |

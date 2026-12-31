# BMY — Bristol-Myers Squibb Company Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `14272` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0000014272-26-000024`) | **Market Reference Date**: `2026-12-30` (`$56.04` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`BMY_model.xlsx`](BMY_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $9.57B | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $3.01B | USD | `public.sqlite` (`None`) |
| Total Financial Debt | $42.88B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `2,044,085,831` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `2,049,000,000` | Shares | `2026-09-30` |
| Annual Revenue | $48.19B | USD | `CY2025` |
| Operating Income | UNAVAILABLE | USD | `CY2025` |
| Net Income | $7.05B | USD | `CY2025` |
| R&D / SG&A | $9.95B / $7.27B | USD | `CY2025` |
| Standalone Q OCF | $4.18B | USD/Q | `2026-09-30` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $43.32B across `86` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $966.98M
- **Total 10Y Commercial Asset PV (Base)**: **$44.29B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: $944.52M (`2` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($114.55B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `18.5%` (Implied pre-tax margin from SEC Net Income / (1-21%) / Revenue (18.5%) — `USER_ASSUMPTION`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $30.61B | **$44.29B** | $59.82B |
| Verified Pipeline MCTS | $661.16M | $944.52M | $1.23B |
| Enterprise Value (Scenario) | $31.27B | **$45.24B** | $61.05B |
| + Cash & STI − Debt | $-30.30B | $-30.30B | $-30.30B |
| Equity Value (Scenario) | $978.48M | **$14.94B** | $30.76B |
| **Diluted Value / Share** | **$0.48** | **$7.29** | **$15.01** |
| *Market Close (Ref Only)* | *$56.04* | *$56.04* | *$56.04* |

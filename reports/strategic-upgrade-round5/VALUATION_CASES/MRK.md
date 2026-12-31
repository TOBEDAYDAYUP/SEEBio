# MRK — Merck & Company Inc. Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `310158` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0000310158-26-000248`) | **Market Reference Date**: `2026-12-30` (`$137.20` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`MRK_model.xlsx`](MRK_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $9.55B | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $100.00M | USD | `public.sqlite` (`2026-09-30`) |
| Total Financial Debt | $53.78B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `2,465,245,688` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `2,471,000,000` | Shares | `2026-09-30` |
| Annual Revenue | $65.01B | USD | `CY2025` |
| Operating Income | UNAVAILABLE | USD | `CY2025` |
| Net Income | $18.25B | USD | `CY2025` |
| R&D / SG&A | $15.79B / $10.73B | USD | `CY2025` |
| Standalone Q OCF | $6.56B | USD/Q | `2026-09-30` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $83.75B across `102` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $30.87B
- **Total 10Y Commercial Asset PV (Base)**: **$114.61B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: $944.52M (`1` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($338.23B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `35.5%` (Implied pre-tax margin from SEC Net Income / (1-21%) / Revenue (35.5%) — `USER_ASSUMPTION`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $79.22B | **$114.61B** | $154.81B |
| Verified Pipeline MCTS | $661.16M | $944.52M | $1.23B |
| Enterprise Value (Scenario) | $79.88B | **$115.56B** | $156.04B |
| + Cash & STI − Debt | $-44.13B | $-44.13B | $-44.13B |
| Equity Value (Scenario) | $35.75B | **$71.43B** | $111.91B |
| **Diluted Value / Share** | **$14.47** | **$28.91** | **$45.29** |
| *Market Close (Ref Only)* | *$137.20* | *$137.20* | *$137.20* |

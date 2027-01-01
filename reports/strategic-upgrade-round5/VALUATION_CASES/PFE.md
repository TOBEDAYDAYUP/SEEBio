# PFE — Pfizer Inc. Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `78003` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-27` (`0000078003-26-000127`) | **Market Reference Date**: `2026-12-30` (`$26.55` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`PFE_model.xlsx`](PFE_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $1.82B | USD | `public.sqlite` (`2026-09-27`, unrestricted) |
| Short-Term Investments | $9.12B | USD | `public.sqlite` (`None`) |
| Total Financial Debt | $62.67B | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-27`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `5,699,853,733` | Shares | `2026-09-27` |
| Diluted Weighted Avg Shares | `5,739,000,000` | Shares | `2026-09-27` |
| Annual Revenue | $62.58B | USD | `CY2025` |
| Operating Income | UNAVAILABLE | USD | `CY2025` |
| Net Income | $7.77B | USD | `CY2025` |
| R&D / SG&A | $10.44B / $13.79B | USD | `CY2025` |
| Standalone Q OCF | $5.38B | USD/Q | `2026-09-27` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $49.55B across `928` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $0
- **Total 10Y Commercial Asset PV (Base)**: **$48.79B** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: EXCLUDED (`unverified_pipeline_rights`, NOT assumed $0!) (`0` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($151.33B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `15.7%` (Implied pre-tax margin from SEC Net Income / (1-21%) / Revenue (15.7%) — `USER_ASSUMPTION`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $33.72B | **$48.79B** | $65.90B |
| Verified Pipeline MCTS | Excluded | Excluded | Excluded |
| Enterprise Value (Scenario) | $33.72B | **$48.79B** | $65.90B |
| + Cash & STI − Debt | $-51.73B | $-51.73B | $-51.73B |
| Equity Value (Scenario) | $-18.00B | **$-2.94B** | $14.18B |
| **Diluted Value / Share** | **$-3.14** | **$-0.51** | **$2.47** |
| *Market Close (Ref Only)* | *$26.55* | *$26.55* | *$26.55* |

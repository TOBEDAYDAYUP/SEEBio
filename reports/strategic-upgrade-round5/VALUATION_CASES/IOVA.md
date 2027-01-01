# IOVA — Iovance Biotherapeutics Inc. Valuation Case (`PARTIAL_SCENARIO`)

- **Generated**: 2026-12-31T23:15:18+00:00 | **CIK**: `1425205` | **Valuation Date**: `2026-12-31`
- **Financial Reporting Date**: `2026-09-30` (`0001193125-26-448809`) | **Market Reference Date**: `2026-12-30` (`$6.07` — reference only, NOT an input!)
- **Classification**: **`PARTIAL_SCENARIO`** *(explicit 10Y scenario — NOT a target price and NOT a complete intrinsic value!)*
- **Formula Workbook**: [`IOVA_model.xlsx`](IOVA_model.xlsx)

## Financial Inputs
| Input | Value | Unit | Source / Verification |
| :--- | :---: | :---: | :--- |
| Cash & Equivalents | $57.93M | USD | `public.sqlite` (`2026-09-30`, unrestricted) |
| Short-Term Investments | $318.39M | USD | `public.sqlite` (`2026-09-30`) |
| Total Financial Debt | $1.00M | USD | `VERIFIED_POSITIVE_DEBT` (`2026-09-30`) |
| Preferred Claims / Minority Interest | `UNAVAILABLE` | USD | Not itemized in current XBRL feed |
| Actual Common Shares | `462,655,151` | Shares | `2026-09-30` |
| Diluted Weighted Avg Shares | `442,683,000` | Shares | `2026-09-30` |
| Annual Revenue | $263.50M | USD | `CY2025` |
| Operating Income | $-403.36M | USD | `CY2025` |
| Net Income | $-391.00M | USD | `CY2025` |
| R&D / SG&A | $300.27M / $152.32M | USD | `CY2025` |
| Standalone Q OCF | $-4.47M | USD/Q | `2026-09-30` (`ytd_diff_9m_6m`) |

## Operating Asset Valuation & Big-Pharma Omission Check
- **Drug-Level Engine 10Y PV** (`mcts.sqlite commercial_dcf_usd`): $0 across `0` FDA records
- **Unmapped Commercial Business Residual** (avoids omitting existing Big Pharma sales!): $65.35M
- **Total 10Y Commercial Asset PV (Base)**: **$65.35M** (explicit sum of Years 1–10 in Excel `SUM(D14:D23)`)
- **Pipeline rNPV (MCTS)**: EXCLUDED (`unverified_pipeline_rights`, NOT assumed $0!) (`0` Tier A verified rights edges)
- **No Circularity Check**: Market Cap ($2.81B) is **NEVER** fed into revenue, margin, discount rate, or EV calculations.

## Valuation Assumptions
- **Operating Margin**: `5.0%` (SEC reported Operating Income / Revenue (-153.1%) — `COMPANY_REPORTED`)
- **Tax Rate**: `21.0%` (`USER_ASSUMPTION`)
- **Discount Rate (Bear / Base / Bull)**: `11.0% / 9.5% / 8.5%` (`USER_ASSUMPTION`)
- **10Y Revenue Growth (Bear / Base / Bull)**: `-4.0% / 0.0% / +3.0%` (`USER_ASSUMPTION`)
- **Terminal Value**: `Omitted` (conservative 10Y explicit horizon — key reason classified `PARTIAL_SCENARIO`)

## Scenario Outputs (Independent of Market Price)
| Metric | Bear Case | Base Case | Bull Case |
| :--- | :---: | :---: | :---: |
| Commercial 10Y Asset PV | $45.17M | **$65.35M** | $88.27M |
| Verified Pipeline MCTS | Excluded | Excluded | Excluded |
| Enterprise Value (Scenario) | $45.17M | **$65.35M** | $88.27M |
| + Cash & STI − Debt | $375.32M | $375.32M | $375.32M |
| Equity Value (Scenario) | $420.49M | **$440.67M** | $463.59M |
| **Diluted Value / Share** | **$0.95** | **$1.00** | **$1.05** |
| *Market Close (Ref Only)* | *$6.07* | *$6.07* | *$6.07* |

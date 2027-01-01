# PFE — Pfizer Inc. Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `78003` | **Model Class**: `DIVERSIFIED_LARGE_PHARMA` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`PFE_model.xlsx`](PFE_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $62.58B, COGS $16.07B, R&D $10.44B, SG&A $13.79B, SEC OpInc UNKNOWN.
2. **Historical Cash Flow**: CFO $11.70B, CapEx $2.63B, D&A $6.59B, SBC memo $799.00M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `19.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `2.5%`, COGS `25.7%`, R&D `16.7%`, SG&A `22.0%`, D&A `10.5%`, CapEx `10.0%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $64.14B → Year 5 $70.80B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `16.3%`.
7. **R&D Forecast**: Maintained at `16.7%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `10.0%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $8.66B → Year 5 $9.56B.
11. **Cost of Capital (WACC)**: **`7.23%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.72` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`0.3497`], `Rd=4.26%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$36.97B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$186.29B`, **Discounted `$131.38B`** (`g=2.00%`, `ROIC=15.0%`, reinvestment `13.3%`, TV/EV `78.0%`). Cross-check: Exit Multiple PV `$147.32B`, Run-Off PV `$17.78B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`928` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$168.35B`**.
17. **Net Debt**: Cash+STI `$10.94B` − Debt `$62.67B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$116.62B`** | Limited-Liability Floor `$116.62B`.
19. **Basic Shares**: `5,699,853,733`.
20. **Fully Diluted Shares**: `5,739,000,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$6.35` | **Base `$20.32`** | Bull `$43.74` *(Ref Market Close: `$26.55` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `PFE_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$-0.51` → R6 Base `$20.32`. Main driver: adding ROIC-consistent Gordon Growth TV (`$131.38B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

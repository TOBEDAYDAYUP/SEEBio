# GILD — Gilead Sciences Inc. Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `882095` | **Model Class**: `DIVERSIFIED_LARGE_PHARMA` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`GILD_model.xlsx`](GILD_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $29.44B, COGS $6.23B, R&D $5.80B, SG&A $5.77B, SEC OpInc $10.02B.
2. **Historical Cash Flow**: CFO $10.02B, CapEx $563.00M, D&A $370.00M, SBC memo $894.00M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `15.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `2.5%`, COGS `21.2%`, R&D `19.7%`, SG&A `19.6%`, D&A `1.3%`, CapEx `1.9%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $30.18B → Year 5 $33.31B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `34.0%`.
7. **R&D Forecast**: Maintained at `19.7%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `1.9%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $8.48B → Year 5 $9.36B.
11. **Cost of Capital (WACC)**: **`8.15%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.72` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`0.3536`], `Rd=3.60%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$35.31B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$155.28B`, **Discounted `$104.97B`** (`g=2.00%`, `ROIC=15.0%`, reinvestment `13.3%`, TV/EV `74.8%`). Cross-check: Exit Multiple PV `$87.44B`, Run-Off PV `$16.20B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`37` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$140.27B`**.
17. **Net Debt**: Cash+STI `$6.44B` − Debt `$26.23B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$120.48B`** | Limited-Liability Floor `$120.48B`.
19. **Basic Shares**: `1,240,338,614`.
20. **Fully Diluted Shares**: `1,242,000,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$52.36` | **Base `$97.01`** | Bull `$161.98` *(Ref Market Close: `$164.59` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `GILD_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$24.09` → R6 Base `$97.01`. Main driver: adding ROIC-consistent Gordon Growth TV (`$104.97B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

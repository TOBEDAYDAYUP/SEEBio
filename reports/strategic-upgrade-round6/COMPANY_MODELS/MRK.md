# MRK — Merck & Company Inc. Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `310158` | **Model Class**: `DIVERSIFIED_LARGE_PHARMA` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`MRK_model.xlsx`](MRK_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $65.01B, COGS $16.38B, R&D $15.79B, SG&A $10.73B, SEC OpInc UNKNOWN.
2. **Historical Cash Flow**: CFO $16.47B, CapEx $4.11B, D&A $3.04B, SBC memo $820.00M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `15.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `2.5%`, COGS `25.2%`, R&D `24.3%`, SG&A `16.5%`, D&A `4.7%`, CapEx `6.3%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $66.64B → Year 5 $73.55B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `34.0%`.
7. **R&D Forecast**: Maintained at `24.3%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `6.3%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $18.03B → Year 5 $19.90B.
11. **Cost of Capital (WACC)**: **`8.23%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.72` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`0.3196`], `Rd=5.50%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$74.91B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$325.59B`, **Discounted `$219.21B`** (`g=2.00%`, `ROIC=15.0%`, reinvestment `13.3%`, TV/EV `74.5%`). Cross-check: Exit Multiple PV `$210.70B`, Run-Off PV `$34.21B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`102` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `$944.52M` — **REVIEW_REQUIRED**).
16. **Enterprise Value**: **`$294.12B`**.
17. **Net Debt**: Cash+STI `$9.65B` − Debt `$53.78B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$250.00B`** | Limited-Liability Floor `$250.00B`.
19. **Basic Shares**: `2,465,245,688`.
20. **Fully Diluted Shares**: `2,471,000,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$54.17` | **Base `$101.17`** | Bull `$169.33` *(Ref Market Close: `$137.20` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `MRK_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$28.91` → R6 Base `$101.17`. Main driver: adding ROIC-consistent Gordon Growth TV (`$219.21B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

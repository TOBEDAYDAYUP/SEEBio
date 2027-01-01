# BMY — Bristol-Myers Squibb Company Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `14272` | **Model Class**: `DIVERSIFIED_LARGE_PHARMA` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`BMY_model.xlsx`](BMY_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $48.19B, COGS $13.94B, R&D $9.95B, SG&A $7.27B, SEC OpInc UNKNOWN.
2. **Historical Cash Flow**: CFO $14.16B, CapEx $1.31B, D&A $4.01B, SBC memo $553.00M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `24.4%`.
4. **Forecast Assumptions**: 5Y annual rev growth `2.5%`, COGS `28.9%`, R&D `20.6%`, SG&A `15.1%`, D&A `8.3%`, CapEx `7.8%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $49.40B → Year 5 $54.53B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `21.8%`.
7. **R&D Forecast**: Maintained at `20.6%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `7.8%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $8.29B → Year 5 $9.15B.
11. **Cost of Capital (WACC)**: **`6.96%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.72` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`0.2972`], `Rd=2.72%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$35.63B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$187.94B`, **Discounted `$134.22B`** (`g=2.00%`, `ROIC=15.0%`, reinvestment `13.3%`, TV/EV `79.0%`). Cross-check: Exit Multiple PV `$128.90B`, Run-Off PV `$17.38B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`86` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `$944.52M` — **REVIEW_REQUIRED**).
16. **Enterprise Value**: **`$169.85B`**.
17. **Net Debt**: Cash+STI `$12.58B` − Debt `$42.88B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$139.56B`** | Limited-Liability Floor `$139.56B`.
19. **Basic Shares**: `2,044,085,831`.
20. **Fully Diluted Shares**: `2,049,000,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$30.02` | **Base `$68.11`** | Bull `$132.18` *(Ref Market Close: `$56.04` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `BMY_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$7.29` → R6 Base `$68.11`. Main driver: adding ROIC-consistent Gordon Growth TV (`$134.22B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

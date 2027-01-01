# VRTX — Vertex Pharmaceuticals Incorporated Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `875320` | **Model Class**: `DIVERSIFIED_LARGE_PHARMA` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`VRTX_model.xlsx`](VRTX_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $12.00B, COGS $1.65B, R&D $3.91B, SG&A $1.75B, SEC OpInc $4.17B.
2. **Historical Cash Flow**: CFO $3.63B, CapEx $437.60M, D&A $209.80M, SBC memo $685.90M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `15.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `2.5%`, COGS `13.8%`, R&D `32.6%`, SG&A `14.6%`, D&A `1.8%`, CapEx `3.6%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $12.30B → Year 5 $13.58B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `34.8%`.
7. **R&D Forecast**: Maintained at `32.6%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `3.6%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $3.38B → Year 5 $3.73B.
11. **Cost of Capital (WACC)**: **`8.66%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.72` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`0.4458`], `Rd=5.50%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$13.88B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$57.08B`, **Discounted `$37.68B`** (`g=2.00%`, `ROIC=15.0%`, reinvestment `13.3%`, TV/EV `73.1%`). Cross-check: Exit Multiple PV `$36.01B`, Run-Off PV `$6.20B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`10` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$51.56B`**.
17. **Net Debt**: Cash+STI `$6.30B` − Debt `$4.50B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$53.36B`** | Limited-Liability Floor `$53.36B`.
19. **Basic Shares**: `253,537,674`.
20. **Fully Diluted Shares**: `255,500,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$131.71` | **Base `$208.86`** | Bull `$317.50` *(Ref Market Close: `$513.85` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `VRTX_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$88.09` → R6 Base `$208.86`. Main driver: adding ROIC-consistent Gordon Growth TV (`$37.68B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

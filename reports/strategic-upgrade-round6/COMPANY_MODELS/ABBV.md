# ABBV — AbbVie Inc. Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `1551152` | **Model Class**: `DIVERSIFIED_LARGE_PHARMA` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`ABBV_model.xlsx`](ABBV_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $61.16B, COGS $18.20B, R&D $9.10B, SG&A $14.01B, SEC OpInc $15.07B.
2. **Historical Cash Flow**: CFO $19.03B, CapEx $1.21B, D&A $762.00M, SBC memo $955.00M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `19.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `2.5%`, COGS `29.8%`, R&D `14.9%`, SG&A `22.9%`, D&A `1.2%`, CapEx `2.0%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $62.69B → Year 5 $69.20B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `24.7%`.
7. **R&D Forecast**: Maintained at `14.9%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `2.0%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $11.94B → Year 5 $13.18B.
11. **Cost of Capital (WACC)**: **`8.00%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.72` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`0.2385`], `Rd=3.58%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$49.91B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$223.98B`, **Discounted `$152.43B`** (`g=2.00%`, `ROIC=15.0%`, reinvestment `13.3%`, TV/EV `75.3%`). Cross-check: Exit Multiple PV `$134.17B`, Run-Off PV `$23.07B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`162` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$202.34B`**.
17. **Net Debt**: Cash+STI `$10.77B` − Debt `$80.90B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$132.21B`** | Limited-Liability Floor `$132.21B`.
19. **Basic Shares**: `1,767,616,306`.
20. **Fully Diluted Shares**: `1,772,000,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$26.48` | **Base `$74.61`** | Bull `$147.40` *(Ref Market Close: `$291.99` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `ABBV_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$2.62` → R6 Base `$74.61`. Main driver: adding ROIC-consistent Gordon Growth TV (`$152.43B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

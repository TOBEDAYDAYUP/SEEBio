# IOVA — Iovance Biotherapeutics Inc. Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `1425205` | **Model Class**: `COMMERCIAL_BIOTECH` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`PARTIAL_VALUATION`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`IOVA_model.xlsx`](IOVA_model.xlsx)

1. **Historical Financial Statements**: FY2023–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $263.50M, COGS $173.18M, R&D $300.27M, SG&A $152.32M, SEC OpInc $-403.36M.
2. **Historical Cash Flow**: CFO $-302.41M, CapEx $33.84M, D&A $12.86M, SBC memo $61.58M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `21.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `21.0%`, COGS `28.0%`, R&D `32.0%`, SG&A `25.0%`, D&A `4.9%`, CapEx `12.8%`, ΔNWC `10.0%`.
5. **Revenue Forecast**: Year 1 $318.84M → Year 5 $683.46M.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `15.0%`.
7. **R&D Forecast**: Maintained at `32.0%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `10.0% × ΔRevenue`.
9. **CapEx**: `12.8%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $16.91M → Year 5 $36.25M.
11. **Cost of Capital (WACC)**: **`12.42%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`1.4454` [HISTORICAL_ESTIMATE, raw 2Y OLS β=`1.4454`], `Rd=5.50%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$87.60M`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$374.44M`, **Discounted `$208.49M`** (`g=2.50%`, `ROIC=12.0%`, reinvestment `20.8%`, TV/EV `70.4%`). Cross-check: Exit Multiple PV `$907.84M`, Run-Off PV `$45.34M`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`0` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$296.09M`**.
17. **Net Debt**: Cash+STI `$376.32M` − Debt `$1.00M` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$671.41M`** | Limited-Liability Floor `$671.41M`.
19. **Basic Shares**: `462,655,151`.
20. **Fully Diluted Shares**: `442,683,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$1.08` | **Base `$1.52`** | Bull `$2.17` *(Ref Market Close: `$6.07` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `IOVA_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$1.00` → R6 Base `$1.52`. Main driver: adding ROIC-consistent Gordon Growth TV (`$208.49M`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

# TEVA — Teva Pharmaceutical Industries Limited Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `818686` | **Model Class**: `SPECIALTY_GENERICS` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`COMPLETE_SCENARIO`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`TEVA_model.xlsx`](TEVA_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $17.26B, COGS $8.32B, R&D $1.01B, SG&A $1.29B, SEC OpInc $2.16B.
2. **Historical Cash Flow**: CFO $1.65B, CapEx $548.00M, D&A $1.00B, SBC memo $157.00M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `21.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `1.5%`, COGS `48.2%`, R&D `5.9%`, SG&A `7.5%`, D&A `5.8%`, CapEx `5.3%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $17.52B → Year 5 $18.59B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `12.5%`.
7. **R&D Forecast**: Maintained at `5.9%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `5.3%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $1.80B → Year 5 $1.91B.
11. **Cost of Capital (WACC)**: **`8.27%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.9` [COMPARABLE_ESTIMATE, raw 2Y OLS β=`-0.1422`], `Rd=5.48%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$7.32B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$28.60B`, **Discounted `$19.22B`** (`g=1.50%`, `ROIC=11.0%`, reinvestment `13.6%`, TV/EV `72.4%`). Cross-check: Exit Multiple PV `$20.59B`, Run-Off PV `$3.27B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`1000` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$26.55B`**.
17. **Net Debt**: Cash+STI `$4.08B` − Debt `$16.72B` (`VERIFIED_POSITIVE`).
18. **Equity Value**: Raw Residual **`$13.91B`** | Limited-Liability Floor `$13.91B`.
19. **Basic Shares**: `1,166,826,784`.
20. **Fully Diluted Shares**: `1,180,000,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `$1.33` | **Base `$11.79`** | Bull `$27.76` *(Ref Market Close: `$39.41` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `TEVA_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `$-1.64` → R6 Base `$11.79`. Main driver: adding ROIC-consistent Gordon Growth TV (`$19.22B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

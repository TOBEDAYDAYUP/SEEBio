# NBIX — Neurocrine Biosciences Inc. Institutional Valuation Report (Round 6)

- **Generated**: 2027-01-01T20:43:57+00:00 | **CIK**: `914475` | **Model Class**: `COMMERCIAL_BIOTECH` | **Path**: `PATH_A_INTEGRATED_CORPORATE_DCF`
- **Outcome Status**: **`INSUFFICIENT_EVIDENCE`** *(NOT a target stock price!)*
- **16-Tab Formula Workbook**: [`NBIX_model.xlsx`](NBIX_model.xlsx)

1. **Historical Financial Statements**: FY2021–FY2025 SEC `companyfacts` (`data/r6_9_company_historicals.json`) — FY2025 Revenue $2.86B, COGS $52.10M, R&D $1.02B, SG&A $1.16B, SEC OpInc $619.10M.
2. **Historical Cash Flow**: CFO $782.70M, CapEx $34.00M, D&A $26.00M, SBC memo $217.90M.
3. **Financial Normalization**: `EBIT = Rev - COGS - R&D - SG&A` computed cleanly (avoids missing `OperatingIncomeLoss` tags on Big Pharma); tax rate `21.0%`.
4. **Forecast Assumptions**: 5Y annual rev growth `6.0%`, COGS `1.8%`, R&D `35.5%`, SG&A `40.4%`, D&A `0.9%`, CapEx `1.2%`, ΔNWC `8.0%`.
5. **Revenue Forecast**: Year 1 $3.03B → Year 5 $3.83B.
6. **Operating Margin Forecast**: Year 5 EBIT Margin `21.6%`.
7. **R&D Forecast**: Maintained at `35.5%` of revenue (funds pipeline replacement inside Path A).
8. **Working Capital**: ΔNWC = `8.0% × ΔRevenue`.
9. **CapEx**: `1.2%` of revenue.
10. **Free Cash Flow (FCFF)**: Year 1 $496.14M → Year 5 $626.37M.
11. **Cost of Capital (WACC)**: **`9.07%`** (`Rf=5.20%` observed `2026-12-31`, `ERP=5.0%`, applied β=`0.7733` [HISTORICAL_ESTIMATE, raw 2Y OLS β=`0.7733`], `Rd=5.50%`).
12. **Explicit Cash Flow PV (Yrs 1–5)**: **`$2.15B`**.
13. **Terminal Value (Gordon Growth)**: Undiscounted `$9.78B`, **Discounted `$6.34B`** (`g=2.50%`, `ROIC=16.0%`, reinvestment `15.6%`, TV/EV `74.7%`). Cross-check: Exit Multiple PV `$7.27B`, Run-Off PV `$1.01B`, No TV `$0`.
14. **Commercial Asset Value**: Integrated inside Path A Corporate DCF (`4` FDA records indexed; product-level sales undisaggregated where `UNKNOWN`).
15. **Pipeline Value**: Strictly `$0` added in Path A (prevents double counting with ongoing R&D + TV; `mcts.sqlite` ref `UNKNOWN`).
16. **Enterprise Value**: **`$8.49B`**.
17. **Net Debt**: Cash+STI `$737.90M` − Debt `UNKNOWN` (`UNKNOWN`).
18. **Equity Value**: Raw Residual **`UNKNOWN`** | Limited-Liability Floor `UNKNOWN`.
19. **Basic Shares**: `101,218,643`.
20. **Fully Diluted Shares**: `104,300,000`.
21. **Bear / Base / Bull Scenarios (Raw Diluted $/sh)**: Bear `SUPPRESSED` | **Base `SUPPRESSED`** | Bull `SUPPRESSED` *(Ref Market Close: `$160.48` — NOT an input!)*.
22. **Sensitivity Analysis**: Live 5×5 `WACC × Terminal g` formula matrix inside `Sensitivity` tab of `NBIX_model.xlsx`.
23. **Valuation Limitations & R5→R6 Bridge**: R5 Base `N/A` → R6 Base `SUPPRESSED`. Main driver: adding ROIC-consistent Gordon Growth TV (`$6.34B`), explicit COGS/R&D/SG&A/D&A/CapEx/ΔNWC FCFF structure, and removing degenerate standalone pipeline add-on.

# SEE BIO Institutional Valuation Methodology (`R6-05`–`R6-08`)

## 1. Corporate DCF (`R6-05`)
- **FCFF** (discounted strictly at **WACC**):
  - `EBIT = Revenue - COGS - R&D - SG&A - Other OpEx`
  - `NOPAT = EBIT - Operating Taxes` (with IRS Sec. 172 80%-capped NOL carryforward pool)
  - `FCFF = NOPAT + D&A - CapEx - ΔNWC + Other Valid OCF Adjustments`
- **FCFE** (discounted strictly at **Cost of Equity** $R_e$):
  - `FCFE = FCFF - Interest × (1 - T) + Net Borrowing`
- Runtime guard throws `DISCOUNT_BASIS_MISMATCH` if FCFF uses $R_e$ or FCFE uses WACC.
- Includes explicit **OCF → FCFF Reconciliation**; SBC is tracked as memo dilution, never treated as free cash.

## 2. Terminal Value (`R6-06`)
- Modes: `NO_TERMINAL_VALUE`, `GORDON_GROWTH` ($TV_n = FCFF_{n+1}/(WACC-g)$, hard guard `WACC > g`, reinvestment consistency `g / ROIC`), `EXIT_MULTIPLE` (sourced EV/EBITDA or EV/EBIT + implied-$g$ check), `EXPLICIT_PRODUCT_RUNOFF` (annual decline until annual PV < 0.5% cumulative PV).
- Outputs 5×5 `WACC × g` sensitivity matrix, TV/EV %, and dominance warning when TV/EV > 80%.

## 3. WACC & Cost of Capital (`R6-07`)
- $R_e = R_f + \beta_L \times ERP + \text{Explicit Adj}$; Hamada $\beta_U = \beta_L / (1 + (1-T)(D/E))$.
- $WACC = \frac{E}{D+E} R_e + \frac{D}{D+E} R_d (1-T)$.
- Every input carries provenance: `OBSERVED_MARKET_INPUT`, `HISTORICAL_ESTIMATE`, `COMPARABLE_ESTIMATE`, `MODEL_ASSUMPTION`, `USER_ASSUMPTION`, or `UNKNOWN`.
- Flags `DOUBLE_RISK_PENALTY_WARNING` if clinical execution risk premium is added on top of PoS-adjusted pipeline cash flows.

## 4. Product & Patent-Adjusted DCF (`R6-08`)
- Separates `patentExpiry`, `regulatoryExclusivity`, `expectedCompetitiveEntry`, and `actualCommercialErosion`.
- Small-molecule generic erosion defaults steeper (`45%/35%/22%/15%/10%`) than biosimilar erosion (`18%/22%/16%/12%/8%`); never drops revenue to `$0` on a single patent date.

# SEE BIO Model Methodology & Boundaries

## 1. Cash Runway & 12-Quarter Forward Cash Budget (`lib/biotech-finance.ts`, `lib/cash-budget.ts`)
- **Available Liquidity:** `Unrestricted Cash + Eligible STI` (excluding restricted cash when basis is `includes_restricted`, never double-deducting when `unrestricted_reported`, and **never** including unused ATM/shelf capacity or unconfirmed milestones).
- **Burn Modes:** `latest_quarter`, `trailing_4q_avg`, `conservative_max_burn`, `user_defined`. Rejects `annual_div4_proxy` and stale OCF (`>180d`) from verified burn.
- **Scenarios:** `base` (`1.0×`), `bear` (`1.2×` negative burn, `+6mo` catalyst delay), `bull` (`0.9×` negative burn).
- **Verdicts:** `Funded Through Next Catalyst` · `Limited Cash Buffer` (`<6mo` buffer) · `Financing Likely Required` · `Insufficient Disclosed Data` · `Positive Operating Cash Flow`.

## 2. Equity Value Bridge & Financing Dilution (`lib/biotech-finance.ts`)
- **Identity:** `Equity Value = Marketed Asset PV + Risk-Adjusted Pipeline (MCTS) + Unrestricted Cash − Verified Fresh Complete Debt − Unallocated HQ`.
- **Anti-Coercion Guardrails:** Missing/stale/partial debt never defaults to `$0`; basic `CommonOutstanding` shares require explicit opt-in proxy; convertible notes emit mutually exclusive **Unconverted (Debt)** and **If-Converted (Shares)** columns.

## 3. Pipeline MCTS & Static rNPV (`lib/valuation.ts`, `scripts/precompute-mcts.py`, `p0-v4`)
- Dual-ledger separation: spendable R&D cash ledger vs 10Y DCF valuation reward ledger (verified `5/5` parity).
- Delay stress applied **once per program on its current active stage**.
- Strict Round 4.2 ownership gate: only `verified_economic_rights` entries with exact SEC filing URL, accession number, date, and section enter default valuation (`22/1,921` active trials across `5` issuers, `4` completing baseline MCTS).

## 4. Market-Implied Probability of Success (`lib/implied-probability.ts`)
- **Binary Algebra:** `raw_p = (MarketCap − OtherNAV − FailureValue) / (SuccessValue − FailureValue)`.
- **No Silent Clamping:** `raw_p < 0` or `raw_p > 1` yields `impliedPos = null` with explicit inconsistency diagnostics.
- **Identifiability:** Multi-asset issuers (`activeClinicalProgramCount > 1`) are explicitly labeled `conditional_single_asset_holding_others_constant`.

## 5. Economic Rights Waterfall (`lib/economic-waterfall.ts`)
- Distinguishes `sole_owner`, `co_commercialized_profit_split`, `out_licensed_royalty`, `in_licensed_royalty`.
- Undisclosed royalties remain `UNKNOWN` (`null` net benefit) — never point-guessed. Tiered royalties output `[low, high]` bounds.

## 6. Clinical Trial Diff (`lib/trial-diff.ts`, `scripts/build_pit_snapshot.py`)
- Classifies changes into `Critical` (`SUSPENDED`/`TERMINATED`/`WITHDRAWN`), `Material` (`≥180d` date shift, `COMPLETED`, phase/sponsor change), `Moderate` (`60–179d`, `≥25%` enrollment shift, collaborators), `Minor`.
- Mandatory non-causal uncertainty disclosure: delays or enrollment changes do not establish efficacy failure.

## 7. Event Study & PoS Calibration (`lib/event-study.ts`, `lib/calibration.ts`)
- Fixed expected-trading-calendar endpoints (no bar index compression); missing endpoints return `null`.
- PoS calibration currently reports **`INSUFFICIENT_EVIDENCE`** pending a real historical readout outcome dataset; Brier/ECE/walk-forward evaluators are ready.

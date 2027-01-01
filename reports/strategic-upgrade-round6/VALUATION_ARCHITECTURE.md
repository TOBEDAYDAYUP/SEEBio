# SEE BIO Institutional Valuation Architecture (`R6-04`–`R6-10`)

- **Version**: Round 6.0 (2027-01-01)
- **Twin Engines**: `lib/institutional-valuation.ts` (Next.js API + UI) ↔ `scripts/r6_valuation_engine.py` (9-company models + Excel + reference tests)

## 1. Six Company Valuation Archetypes (`R6-04`)
| Archetype | Default Path | Terminal Mode | Example Issuers |
| :--- | :---: | :---: | :--- |
| `DIVERSIFIED_LARGE_PHARMA` | Path A: Integrated Corporate FCFF DCF | Gordon Growth (ROIC-checked) | `PFE, BMY, MRK, ABBV, GILD` |
| `SPECIALTY_GENERICS` | Path A: Integrated Corporate FCFF DCF | Gordon Growth + Leverage/Distress | `TEVA` |
| `COMMERCIAL_BIOTECH` | Path A: Integrated Corporate FCFF DCF (+ SOTP cross-check) | Gordon Growth / Fade | `VRTX, NBIX, IOVA` |
| `ROYALTY_LICENSING` | Path B: SOTP Regional Waterfall | No Terminal Value | Royalty/contract trusts |
| `MULTI_ASSET_CLINICAL` | Path B: SOTP Asset rNPV | No Terminal Value | Clinical-stage portfolios |
| `PRE_REVENUE_SINGLE_ASSET` | Path B: Binary rNPV + Runway/Dilution | No Terminal Value | Single-asset clinical |

Manual user switching is supported across all 6 archetypes.

## 2. Two Mutually Exclusive Valuation Paths (`R6-09`)
- **Path A — Integrated Corporate DCF**: ongoing R&D reinvestment funds pipeline replacement → **standalone pipeline rNPV strictly excluded (`$0` added)** to eliminate double counting.
- **Path B — Sum-of-the-Parts (SOTP)**: LOE-adjusted Commercial Portfolio + Verified Incremental Pipeline rNPV + Regional Licensing Streams − Unallocated Corporate Costs → **no perpetual pipeline TV**.

## 3. Capital Structure, Negative Equity & Distress (`R6-10`)
- Always retains untruncated **`rawResidualEquityUsd`** AND reports limited-liability **`limitedLiabilityEquityFloorUsd = max(0, raw)`** separately.
- Explicit statuses: `COMPLETE_SCENARIO`, `PARTIAL_VALUATION`, `MISSING_OPERATING_ASSETS`, `FINANCING_DEFICIT`, `INSUFFICIENT_EVIDENCE`, `DISTRESS_SCENARIO`.
- Incomplete negative residuals are never presented as negative target stock prices.

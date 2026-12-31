# SEE BIO Commercial Readiness Assessment

**Current Verdict:** **INTERNAL / FREE BETA ONLY — NOT READY FOR PAID PRO / ANALYST / API REDISTRIBUTION**
**Billing Status:** Disabled (no user charges, no live subscription changes made).

## Ready for Free / Research Evaluation Today
- Public SEC-anchored company research (`670` companies), FDA products (`3,933` rows / `2,432` distinct names), ClinicalTrials.gov v2 registry (`2,112` trials).
- Verified cash runway & standalone quarterly OCF (`526` computable companies) with strict stale-cash, stale-debt, and partial-debt guards.
- Editorial workspace UX (`Home`, `Companies`, `Drugs`, `Diseases`, `Catalysts`, `Valuation & Forecast`) verified across desktop & mobile.
- Reversible PIT foundation (`database/pit.sqlite`) and 6 new API v1 read-only / scenario endpoints.

## Blockers That MUST Close Before Selling Paid Subscriptions
1. **Market Data Commercial License (`P1`)**: Historical daily bars in `database/market.sqlite` come from Yahoo Finance (non-commercial, redistribution prohibited). Must procure licensed EOD/intraday equity market data before charging users for data or API access.
2. **Economic Rights Coverage (`P0`)**: Only `22/1,921` active trials (`1.15%`) have verified SEC economic-rights terms. Paid users must not expect broad automated pipeline valuation coverage yet.
3. **Major Filer Financial Gaps (`P0`/`P1`)**: `NSRX` scale outlier (`P0`), `GILD`/`BIIB` missing cash (`P1`), complete fresh debt (`72/670`), and diluted shares (`62/670`).
4. **PoS Predictive Validation (`P2`)**: Historical readout outcome dataset not yet collected (`INSUFFICIENT_EVIDENCE`). Do NOT market predictive AI clinical success probabilities until calibrated out-of-sample.
5. **API Enforcement & MCP (`P2`)**: Rate limits are currently advisory headers only. Implement server-side KV rate limiting, API-key authentication, usage metering, and audit logging before selling `Professional API`.
6. **Infra Scale (`P1`)**: `database/market.sqlite` (`54.92 MB`) exceeds GitHub's 50 MB warning; migrate market history to Postgres/object storage or Git LFS.

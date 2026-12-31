# Next Session Handoff — Round 4 Entry Point

- **Current Branch**: `feat/strategic-upgrade-round3` (worktree: `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`)
- **Production Baseline**: `main` @ `9c9ab497bd6b152bb13b0019a3c7143472eb0eb8` (untouched; note latest 3 `Research data` runs on `main` returned `failure`!)
- **Key Deliverables**: 24+ forensic audit files + 20 source-linked dossiers in `reports/strategic-upgrade-round3/`.

## Immediate Round 4 Priorities
1. **Retry `www.sec.gov` Cooldown Queue (`workers=2`, `_pace(0.35)`)**:
   - Re-run the `15` `R3-01` fetch-miss tickers, remaining `132` `Missing Standard Tag` `R3-02` candidates, `29` `R3-07` cash-basis P0 issuers (`12/29` already confirmed solvable on Pass 1!), and the `20`-issuer Collaboration Footnote scan (`scan_collab_footnote`).
2. **Investigate & Fix `main` CI `Research data` Failures**:
   - Inspect why the last 3 `refresh.yml` runs on `main` failed (`gh run view <id> --log-failed`), and plan clean PR review to merge PIT persistence once approved.
3. **Human/LLM Verbatim Promotion of `8` + `82` Drug Agreements**:
   - Promote any newly verbatim-verified economic/cost splits from `pit.sqlite` `verified_agreements` into `data/verified_asset_rights.json` and re-run `enrich-trials-ownership.py --audit-only` + `verify_ownership_parity.py`.
4. **Integrate Multi-Currency FX & ADR Ratios into Valuation UI**:
   - Wire `pit.sqlite` `fx_rates` / `multicurrency_financials` and `lib/fx.ts` (`computeAdrSafeMarketCap`) into `SNY / NVO / ASND / GMAB` research pages.
5. **Commercial Bar Vendor & Clinical Readout Outcome Labeling** (`MASSIVE`/`Intrinio`/`Tiingo` + `8-K EX-99.1` topline positive/negative/CRL labeling).

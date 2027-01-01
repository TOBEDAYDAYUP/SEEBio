# Next Session Handoff — Strategic Upgrade Round 3 Entry Point

- **Current Branch**: `feat/strategic-upgrade-round2` (worktree: `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`)
- **Production Baseline**: `main` @ `9c9ab497bd6b152bb13b0019a3c7143472eb0eb8` (untouched; PR not yet opened)
- **Round 2 Status**: **COMPLETE & VERIFIED** (`DQ 50.48 → 62.83 / 100`, `125/125` TS, `74/74` pytest, `5/5` ledger, `2,149/2,149` ownership, `8/8` API smoke, `24/24` multi-res browser checks).

## Highest-Leverage Round 3 Entry Points

1. **Verbatim Contract Extraction on Queued Tier B/C Leads (`R3-01`)**: Build an LLM-assisted verbatim-quote extractor + review workflow consuming the **`221` real SEC EX-10 / 8-K Item 1.01 leads** already queued in `pit.sqlite` `economic_rights_evidence` (require exact quote, accession, territory, economicShare, costShare before appending to `data/verified_asset_rights.json`).
2. **Resolve 29 `UNCERTAIN_CASH_BASIS` & Add Audited FX Table (`R3-02`)**: Inspect footnote restricted-cash disclosures for the 29 newly flagged filers and add an audited FX rate table for `EUR/CHF/DKK/CAD/AUD` IFRS filers (`SNY`, `NVO`, `ASND`).
3. **Timestamped Clinical Readout Outcome Labeling (`R3-03`)**: Pair SEC `8-K` / press-release topline announcements (`positive / negative / mixed / CRL`) with pre-event `PUBLIC_INFORMATION_AS_OF` PIT snapshots to unlock true `lib/calibration.ts` Brier/ECE evaluation.
4. **`market.sqlite` Index & Commercial Bar Adapter (`R3-04`)**: Add `idx_daily_ticker_date` (cutting `29 ms → <1 ms`) and implement a swappable licensed vendor adapter (`Massive` / `Intrinio` / `Tiingo`) behind `scripts/daily.py`.
5. **Open PR Review**: When approved by user, push `feat/strategic-upgrade-round2` and open a draft PR (do NOT auto-merge `main` without explicit approval and external review).

## Key Report Entry Points
- `reports/strategic-upgrade-round2/FINAL_REPORT.md`
- `reports/strategic-upgrade-round2/BEFORE_AFTER.json`
- `reports/strategic-upgrade-round2/OPEN_ISSUES.json`
- `reports/strategic-upgrade-round2/OWNERSHIP_COVERAGE.json`
- `reports/strategic-upgrade-round2/FINANCIAL_RECONCILIATION.json`
- `reports/strategic-upgrade-round2/COMMERCIAL_DATA_PROVIDERS.md`
- `reports/strategic-upgrade-round2/DATABASE_STORAGE_STRATEGY.md`
- `reports/strategic-upgrade-round2/FRONTEND_VALIDATION.md`

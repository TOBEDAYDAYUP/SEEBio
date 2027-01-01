# Round 7 → Next Session Handoff

- **Branch**: `feat/strategic-upgrade-round7` (worktree `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`)
- **Main Repo Protected**: `/Users/tommy123/Documents/ChatGPT/SEEBio` (Codex's 7 uncommitted files untouched)
- **Write Lock**: Released (`free`) at end of Round 7 session
- **Do NOT**: merge `main`, enable billing, or use Yahoo Finance / free Alpaca IEX in paid tiers before acquiring licensed commercial market data.

## Immediate Next Priorities (Round 8 / Alpha Launch Prep)
1. Merge minimal PR-A (`fix/research-refresh-reliability`, expanded CI + `annual/4` OCF cleanup) to flip `MAIN_CI_VERIFIED = true`.
2. Acquire licensed commercial market-data vendor to replace Yahoo Finance & free Alpaca IEX flags in `config/alpha-plans.json`.
3. Clean up the 3 minor R7 UI/data items found during Alpha workflow testing:
   - Filter out aggregate portfolio rows (`In-line products...`) from `BMY`'s `lifecycleRecords` table and prior-year geo labels (`In U.S.`/`Outside of U.S.`) from `IOVA`'s table.
   - Pass exact 5-element `[g1..g5]` growth array into `InstitutionalValuationWorkbench` (removes tiny ~$0.08–$0.20 avg-vs-array diff vs Python/Excel).
   - Expand product-level SEC MD&A parsers for `PFE` (disjoint US/Intl tables), `TEVA` (`R113` categories/regions), `JNJ`, `GSK`, `SNY`, and `NVS`.
4. Run real external Alpha user interviews (Tasks A–F) — currently `conducted: 0`.
5. Resolve remaining `5` `UNCERTAIN_CASH_BASIS` P0 issuers and `NBIX` `$61.2M` current other liabilities via PDF footnote review.

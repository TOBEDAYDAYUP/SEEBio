# Next Session Handoff Guide

## Exact Workspace & Branch
- **Worktree (all edits & tests):** `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`
- **Branch:** `feat/strategic-upgrade-foundation` (branched off `main` @ `9c9ab497bd6b152bb13b0019a3c7143472eb0eb8`; **NOT merged to `main`, NOT deployed to production**)
- **Main Repo (protect Codex's 7 uncommitted files!):** `/Users/tommy123/Documents/ChatGPT/SEEBio` (run ONLY `python3 handoff.py review/start/finish` here)

## Read First When Resuming
1. [PROGRESS.md](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/docs/strategic-upgrade/PROGRESS.md)
2. [REMAINING_TASKS.md](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/docs/strategic-upgrade/REMAINING_TASKS.md)
3. [tasks.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade/tasks.json)
4. [DATA_COVERAGE.json](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/reports/strategic-upgrade/DATA_COVERAGE.json)

## Top 5 Immediate Next Actions
1. Audit `NSRX` (CIK `0002029039`) SEC filings and recover alternate XBRL cash tags for `GILD` and `BIIB` in `scripts/enrich-sec-companyfacts.py`.
2. Wire `python3 scripts/build_pit_snapshot.py` into `.github/workflows/refresh.yml` after `refresh-trials.py` so real multi-day `trial_diffs` accumulate automatically.
3. Expand `data/verified_asset_rights.json` for top-10 covered biopharma companies from primary 10-K/20-F Note disclosures.
4. Build Wealthsimple × Linear editorial UI panels inside `/workspace` for: 12Q Cash vs Catalyst Timeline, Economic Rights Graph, Market-Implied PoS solver, and Trial Diff history.
5. Procure commercial EOD market data license and migrate `database/market.sqlite` (`54.92 MB`) off git blob storage.

## Quick Verification Command
```bash
cd /Users/tommy123/Documents/ChatGPT/SEEBio-r5-1 && npx next typegen && npm run check && node --experimental-strip-types --test tests/*.test.ts && .venv/bin/python -m pytest -q tests/ && .venv/bin/python scripts/verify_ledger_parity.py && .venv/bin/python scripts/verify_ownership_parity.py
```

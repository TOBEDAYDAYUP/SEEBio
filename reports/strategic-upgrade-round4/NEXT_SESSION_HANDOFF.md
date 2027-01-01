# Round 4 → Round 5 Next Session Handoff

- **Completed Branch**: `feat/strategic-upgrade-round4` (worktree `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`)
- **Production `main`**: Untouched (`https://seebio.vercel.app`). **Do NOT merge without explicit user approval.**
- **Main Repo Protected**: `/Users/tommy123/Documents/ChatGPT/SEEBio` (7 Codex uncommitted files untouched).
- **Primary Entry Points for Next Round**:
  1. **Approve PR / Merge `refresh.yml` + `quality.py` fixes** to resolve the 8 consecutive `main` CI failures and flip `MAIN_CI_VERIFIED` / `PRODUCTION_PERSISTENCE_VERIFIED` via live run.
  2. **Territory-Split Collaboration Modeling in MCTS**: Upgrade scalar `economicShare` to `(us_share, ex_us_share_or_royalty, dev_cost_share)` so verified agreements like `ALNY/zilebesiran` (`0001193125-23-194715`) and `CGEM/CLN-081` (`0001193125-22-182838`, once cost share & amendments are checked) can enter valuations accurately.
  3. **Apply `PIPELINE_MAPPING_CORRECTIONS.json`** inside an isolated `refresh-trials.py` run to close the `34/89` unmapped active CT.gov v2 sponsors.
  4. **Resolve `R4-OPEN-002` (17 cash-basis notes), `R4-OPEN-005` (RMTX 2026-12-18 S-1 share discrepancy), and `R4-OPEN-006/007` (remaining 449 debt + 284 unknown instruments + 18 reverse-split warnings).**
  5. **Keep SEC downloads centralized through `scripts/sec_client.py`** (`cache/sec_docs/` already holds 594 documents / 104.62 MB; always pass `offline_only=True` during parser reruns).

# SEE BIO Strategic Upgrade — Remaining Prioritized Tasks (Post-Round 4)

## P0 (Immediate Next Entry Points)
1. **Merge & Verify Live `main` CI (`R4-OPEN-001`)**: Review and merge `scripts/quality.py` + `.github/workflows/refresh.yml` fixes on `feat/strategic-upgrade-round4` so `Research data` recovers from 8 consecutive failures and `MAIN_CI_VERIFIED` / `PRODUCTION_PERSISTENCE_VERIFIED` can be verified live.
2. **Remaining `17` `UNCERTAIN_CASH_BASIS` P0 Issuers (`R4-OPEN-002`)**: Inspect cash-flow statement notes (not separated on face of balance sheet) to resolve the remaining 17 issuers.

## P1 (Financial, Rights & Pipeline Coverage)
3. **Territory-Split Collaboration Modeling (`R4-OPEN-003`)**: Extend MCTS ownership schema beyond scalar global `economicShare` to support US vs ex-US profit/royalty splits (`ALNY/zilebesiran`, `CGEM/CLN-081`).
4. **Apply Normalized CT.gov Sponsor Aliases (`R4-OPEN-004`)**: Ingest `PIPELINE_MAPPING_CORRECTIONS.json` via `refresh-trials.py` to map the `34/89` issuers whose live active studies are currently missing in `trials.sqlite`, plus check `48` `MISSING_PIPELINE_DATA` issuers with `>$1M` R&D.
5. **`RMTX` Post-10-Q Form S-1 Share Count Review (`R4-OPEN-005`)**: Reconcile `2026-12-18` Form S-1 `5,201,899` shares vs `2026-11-10` 10-Q `3,217,810` shares and legacy `51,127,610`.
6. **Debt & Instrument Backlog (`R4-OPEN-006`, `R4-OPEN-007`, `R4-OPEN-008`)**: Resolve remaining `449` debt gaps, `284` `Unknown Status` instruments, `18` reverse-split warnings, and `66` contract failure flags.

## P2 (Quality & Commercial Readiness)
7. **Golden Dataset `81` Gaps (`R4-OPEN-009`)**, **Yahoo Finance vendor replacement & `market.sqlite` offload (`R4-OPEN-010`)**, and **PoS efficacy readout labeling (`R4-OPEN-011`)**.

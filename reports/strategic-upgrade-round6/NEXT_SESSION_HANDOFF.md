# Round 6 → Round 7 Next Session Handoff

- **PR #8 (`fix/research-refresh-reliability`)**: `REQUIRES_CHANGES` before merging `main` (see `PR_REVIEW.md`).
- **PR #9 (`feat/strategic-upgrade-round5`)**: Superseded by Round 6 branch `feat/strategic-upgrade-round6` (fixes `R5-OPEN-009`/`R5-OPEN-010`, audits BMY/MRK, adds 16-tab DCF/WACC/TV/Overlap models & split CI).
- **Next Priorities**:
  1. Review & approve merge strategy for `main` CI restoration (`MAIN_CI_VERIFIED` currently `false`).
  2. Manually reconcile the remaining `17` `UNCERTAIN_CASH_BASIS` P0 issuers and `NBIX` `$61.2M` other current liabilities.
  3. Replace generic `Oncology` archetype template inputs with drug-specific disclosed/consensus peak sales & indications (`BMY/MRK` `REVIEW_REQUIRED`).
  4. Ingest CBER BLA products (e.g., `CARVYKTI`) & Pharmacyclics applicant alias mapping (`IMBRUVICA`), plus disaggregated SEC product-level revenue tables.
  5. Acquire licensed commercial market data before paid public launch.

# SEE BIO Strategic Upgrade — Decision Log

1. **DEC-001 — Additive `database/pit.sqlite` Instead of Mutating Legacy Databases**
   - *Rationale:* Preserves 100% backward compatibility and zero regression risk for production `public.sqlite`, `market.sqlite`, `trials.sqlite`, and `mcts.sqlite` while delivering full bitemporal PIT, canonical entities, trial diffs, quarantine, and source licensing tables (`9.86 MB`).
   - *Reversibility:* Supported via `scripts/migrations/001_pit_foundation_down.sql` and `build_pit_snapshot.py --rollback`.

2. **DEC-002 — Quarantine Rather Than Coerce `NSRX`, `GILD`, and `BIIB` Outliers**
   - *Rationale:* Never fabricate cash balances or alter SEC filings silently. Flagged in `data_quality_quarantine` so analysts and downstream pipelines explicitly see the gap.

3. **DEC-003 — Strict Bitemporal `snapshotCaptureGap` Disclosure**
   - *Rationale:* Initial `pit_facts` capture occurred `2026-12-29` while SEC period ends go back to `2025-03-31`. Returning both `historicalCoverageGap` and `snapshotCaptureGap` prevents look-ahead leakage during backtests.

4. **DEC-004 — Non-Clamped Multi-Asset Market-Implied PoS**
   - *Rationale:* Raw solutions `<0%` or `>100%` signal inconsistent assumptions or missing asset value. Clamping to `[0, 1]` would hide real mis-specification. Multi-asset issuers always carry `conditional_single_asset_holding_others_constant`.

5. **DEC-005 — Preserve Strict Round 4.2 Ownership Thresholds**
   - *Rationale:* Even though verified economic-rights coverage is only `22/1,921` active trials (`1.15%`), relaxing evidence requirements would re-introduce false precision. All `fda_applicant` and `trial_sponsor` links in `pit.sqlite` store `economic_share = NULL`.

6. **DEC-006 — Node `node:sqlite` + Ambient `types/node-sqlite.d.ts` Fix**
   - *Rationale:* Reuses the repo's existing zero-dependency `DatabaseSync` pattern and avoids native C++ addon bundling issues on Next.js / Vercel.

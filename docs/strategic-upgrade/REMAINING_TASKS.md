# SEE BIO Strategic Upgrade — Remaining Prioritized Tasks

## P0 (Next Session Immediate Entry Points)
1. **`ISS-P0-NSRX-SCALE`**: Manually inspect `NSRX` (CIK `0002029039`) SEC 10-K/20-F/6-K filings to diagnose the `$1.235B` revenue vs `$1.237M` cash anomaly (likely unit or XBRL concept mismatch) and fix `scripts/enrich-sec-companyfacts.py`.
2. **`ISS-P0-OWNERSHIP-COVERAGE`**: Expand `data/verified_asset_rights.json` systematically using primary SEC 10-K/20-F Note disclosures (starting with high-interest issuers: `TEVA`, `NBIX`, `PFE`, `VRTX`, `REGN`, `AMGN`, `GILD`, `BIIB`, `LLY`, `ABBV`).

## P1 (Data & Product High Value)
3. **`ISS-P1-MAJOR-CASH-MISSING`**: Add alternate XBRL cash/marketable-securities tags in `scripts/enrich-sec-companyfacts.py` to recover `GILD`, `BIIB`, and the other 2 major filers flagged in `MISSING_CASH_MAJOR_FILER`.
4. **`ISS-P1-DEBT-COMPLETENESS`**: Recover complete SEC debt totals (incl. convertible notes & current maturities) beyond the current `72/670` complete+fresh issuers, and extract GAAP diluted share counts beyond `62/670`.
5. **Frontend Integration Panels**: Build Wealthsimple × Linear editorial UI panels inside `/workspace` consuming the 6 new API v1 endpoints:
   - 12-Quarter Cash Budget & Catalyst Funding Coverage chart (`Cash vs Catalyst Timeline`)
   - Drug Economic Rights Graph & Waterfall simulator
   - Interactive Market-Implied PoS solver inside `Valuation & Forecast`
   - Trial Diff version history viewer inside `Pipeline` tab
   - Data Quality & Source Licensing status view
6. **`ISS-P1-YAHOO-LICENSE` & `ISS-P1-MARKET-SQLITE-SIZE`**: Migrate historical daily bars off Yahoo Finance to a licensed commercial vendor and move `market.sqlite` (`54.9 MB`) to external Postgres / object storage or Git LFS.

## P2 (Proprietary Research Moat & Commercial Hardening)
7. **Live CT.gov v2 Incremental Diff Accumulation**: Run `scripts/build_pit_snapshot.py` automatically after each `refresh-trials.py` run so real multi-day `trial_diffs` accumulate continuously.
8. **Historical Clinical Readout Outcome Dataset**: Collect real timestamped positive/negative/mixed/CRL labels strictly linked to pre-event PIT snapshots to enable true `lib/calibration.ts` Brier/ECE validation.
9. **Management Guidance Tracker & Competitor Exposure Graph** (Parts 12 & 13).
10. **Server-Side Rate Limiting, API Keys & Live MCP Server** (Parts 17 & 18) before enabling paid tiers.

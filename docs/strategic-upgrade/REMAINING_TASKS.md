# SEE BIO Strategic Upgrade — Remaining Prioritized Tasks (Post-Round 2)

## Resolved in Round 2
- `ISS-P0-NSRX-SCALE` — **RESOLVED** (`scale_anomaly_flag=1`, `revenue_usd=NULL`, `verified_zero` debt).
- `ISS-P1-MAJOR-CASH-MISSING` — **RESOLVED** (`GILD $6.437B`, `BIIB $1.304B`, `ARWR $62.735M`, `EPRX $80.563M`, `RMTX $29.264M`).
- `ISS-P1-DEBT-COMPLETENESS` (partial) — **IMPROVED `3.25×`** (`72 → 234` complete fresh, `162` accounting-verified zero).
- `ISS-P1-DILUTED-SHARES` — **IMPROVED `10.3×`** (`62 → 636` `diluted_weighted_shares`, `651` `actual_shares_outstanding`).
- **Frontend Integration Panels** — **DELIVERED & VERIFIED** (`CashBudgetPanel`, `ImpliedPosPanel`, `RightsAndCapitalPanel`, `TrialHistoryPanel`).
- **Historical SEC Backfill & Outcomes Baseline** — **DELIVERED** (`19,510` `pit_facts`, `936` `capital_structure_instruments`, `1,174` official FDA/CT.gov outcomes).

## P0 (Round 3 Immediate Entry Points)
1. **`ISS-SYS-RIGHTS-VERBATIM`**: Perform verbatim contract extraction on the **`221` real SEC EX-10 / 8-K Item 1.01 leads** already queued in `pit.sqlite` `economic_rights_evidence` to lift verified economic rights beyond `11` verified registry entries (`22/1,921` active trials; `311` companies paused in MCTS).
2. **`ISS-P0-UNCERTAIN-CASH-29`**: Resolve the `29` newly ingested filers flagged `UNCERTAIN_CASH_BASIS` via footnote restricted-cash verification.

## P1 (Data & Platform Hardening)
3. **`ISS-SYS-NONUSD-FX`**: Add an audited historical FX rate table so non-USD IFRS filers (`SNY`, `NVO`, `ASND`, etc.) can report verified USD equivalents without mixing currencies.
4. **`ISS-SYS-YAHOO-LICENSE` & `ISS-SYS-MKT-SIZE`**: Add `(ticker, date)` index on `market.sqlite` (`52.38 MiB`, `29.3 ms` → `<1 ms`); replace Yahoo Finance bars with a licensed commercial vendor (`Massive`, `Intrinio`, or `Tiingo`) prior to paid launch.
5. **Remaining Partial/Stale Debt (`156` partial, `96` stale)**: Expand footnote extraction for FY2025 `20-F`/`10-K` and `partial_lt_only`/`partial_st_only` filers.

## P2 (Predictive Moat & SaaS Infrastructure)
6. **`ISS-SYS-POS-EVIDENCE`**: Collect timestamped clinical efficacy readout outcomes (`positive/negative/mixed/CRL`) linked to pre-event `PUBLIC_INFORMATION_AS_OF` PIT snapshots for Brier/ECE calibration.
7. **`ISS-SYS-5-IPO-NOFACTS`**: Retry recent filers (`AGMB, OPTH, VCRE, VRXA, WWB`) once SEC publishes `companyfacts/*.json`.
8. **Server-Side Rate Limiting, API Keys, Live MCP Server & Neon Postgres Migration** (triggered per `DATABASE_STORAGE_STRATEGY.md`).

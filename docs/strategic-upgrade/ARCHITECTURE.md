# SEE BIO System Architecture

## Layer Overview
1. **Frontend (Next.js 16.4.6 App Router + CSS Design System):**
   - Public marketing landing (`app/page.tsx`) + authenticated/guest research workspace (`app/workspace/page.tsx`).
   - Design system: 90% Wealthsimple × 10% Linear × 2% pharma accents (`Newsreader` editorial headings, tabular numerals, sage/forest tokens, dark graphite mode).
   - Primary workspace nav: `Home`, `Companies` (includes Screener), `Drugs`, `Diseases`, `Catalysts`.
2. **Backend APIs (Pages Router `/pages/api/` & App Router `/app/api/`):**
   - Legacy & real-time endpoints: `/api/coverage`, `/api/history/[symbol]`, `/api/filings/[symbol]`, `/api/iex` (Alpaca IEX v2 batched snapshots), `/api/mcts/[symbol]` (`p0-v4`), `/api/trial/[nct]`, `/api/user/state`.
   - Versioned read-only & scenario API v1: `/api/v1/companies`, `/api/v1/catalysts`, `/api/v1/companies/[id]/cash-runway`, `/api/v1/companies/[id]/ownership`, `/api/v1/companies/[id]/history`, `/api/v1/trials/[id]/changes`, `/api/v1/sources`, `POST /api/v1/scenarios/implied-probability`.
3. **5-Database Read-Only Runtime Storage (`node:sqlite` `DatabaseSync`):**
   - `database/public.sqlite` (`1.20 MB`) — companies (`670`), FDA products (`3,933`), SEC financials (`594`).
   - `database/market.sqlite` (`54.92 MB`) — historical daily OHLCV bars (`332,614`, `2024-12-03` → `2026-12-30`), SEC filings index (`6,036`).
   - `database/trials.sqlite` (`9.33 MB`) — ClinicalTrials.gov v2 registry (`2,112` studies) + Round 4.2 ownership audits.
   - `database/mcts.sqlite` (`8.40 MB`) — precomputed `p0-v4` MCTS & Static rNPV scenarios (`2,688` rows).
   - `database/pit.sqlite` (`9.86 MB`, **new additive store**) — canonical entities, aliases, relationships, bitemporal facts, trial version history & diffs, data-quality quarantine, source licensing registry.
4. **Quantitative & Governance Engines (`lib/`):**
   - Financial & valuation core (untouched): `lib/biotech-finance.ts`, `lib/valuation.ts`, `lib/event-study.ts`, `lib/calibration.ts`, `lib/catalysts.ts`.
   - Strategic upgrade modules (new): `lib/pit-db.ts`, `lib/cash-budget.ts`, `lib/implied-probability.ts`, `lib/economic-waterfall.ts`, `lib/trial-diff.ts`, `lib/entitlements.ts`.
5. **Ingestion, Migrations & Parity Scripts (`scripts/`):**
   - Daily bars (`scripts/daily.py`), quality gate (`scripts/quality.py`), filings (`scripts/filings.py`), trials atomic refresh (`scripts/refresh-trials.py`), ownership enrichment (`scripts/enrich-trials-ownership.py`), SEC facts (`scripts/enrich-sec-companyfacts.py`), MCTS precompute (`scripts/precompute-mcts.py`).
   - New additive PIT pipeline: `scripts/migrations/001_pit_foundation.sql`, `scripts/migrations/001_pit_foundation_down.sql`, `scripts/build_pit_snapshot.py`, `scripts/audit_data_quality.py`.
   - Cross-language integrity verifiers: `scripts/verify_ledger_parity.py`, `scripts/verify_ownership_parity.py`.

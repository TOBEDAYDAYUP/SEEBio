# SEE BIO Strategic Master Plan — From Clinical Trials to Shareholder Value

**Branch:** `feat/strategic-upgrade-foundation`
**Baseline `main`:** `9c9ab497bd6b152bb13b0019a3c7143472eb0eb8`
**Last Updated:** 2026-12-31

## 1. Strategic Positioning
- **Long-Term Identity:** *A Clinical and Financial Intelligence Platform for Biotech Investing.*
- **Core Chain:** `Clinical Event → Commercial Impact → Financial Impact → Enterprise Value → Equity Value → Fully Diluted Per-Share Value`.
- **Immediate Focus:** U.S.-listed small/mid-cap clinical-stage, pre-revenue, commercial-stage, and specialty pharma issuers (`670` companies currently indexed).

## 2. Phase Roadmap (Aligned to Existing SEE BIO Architecture)
- **Phase 0 — Audit & Protection (`VERIFIED`):** Repository, SQLite schemas, Round 4.1–5.2 baselines, lock protocol, backup, and branch isolation.
- **Phase 1 — P0 Data Foundation (`VERIFIED`):** Additive `database/pit.sqlite` with reversible migrations (`001_pit_foundation.sql` / `_down.sql`), canonical entities (`5,219`), aliases (`3,158`), verified vs non-verified relationships (`5,996` / `11` verified economic rights), bitemporal `pit_facts` (`4,752`), `trial_versions` (`2,112`), `trial_diffs` engine, `source_registry` (`9` sources), and `data_quality_quarantine` (`233` real open flags).
- **Phase 2 — P1 Core Financial Intelligence (`PARTIALLY_AVAILABLE`):** Existing `lib/biotech-finance.ts` (runway, dilution, convertible dual-leg bridge, stale-debt guard) extended with `lib/cash-budget.ts` (12Q forward cash budget + catalyst coverage + sensitivity matrix). Recovery of missing XBRL cash tags (`GILD`, `BIIB`) and complete debt (`72/670`) remains open.
- **Phase 3 — P1 Core Product Differentiation (`IMPLEMENTED` / `TESTING`):** `lib/trial-diff.ts`, `lib/economic-waterfall.ts`, `lib/implied-probability.ts`, plus `Valuation & Forecast` editorial UX live on `main` (`PR #7`). Frontend panels for 12Q budget, rights graph, and implied PoS remain queued.
- **Phase 4 — P2 Proprietary Research Assets (`PARTIALLY_AVAILABLE`):** `lib/event-study.ts` and `lib/calibration.ts` exist and pass unit tests. Large-scale historical clinical readout outcome labels, management guidance history, and live CT.gov diff series remain uncollected (`INSUFFICIENT_EVIDENCE` for predictive PoS claims).
- **Phase 5 — API v1, Entitlements & Integration (`IMPLEMENTED` / `VERIFIED` for read-only core):** 6 new versioned API v1 routes (`cash-runway`, `ownership`, `history`, `trial changes`, `sources`, `scenarios/implied-probability`), `lib/entitlements.ts` 6-tier server-side matrix, and updated `docs/API_V1_AND_MCP_SPEC.md`. Live MCP server and server-side API rate limiting remain queued.
- **Phase 6 — Validation & Release Readiness (`IN_PROGRESS`):** `119/119` TS tests, `69/69` pytest, `5/5` ledger parity, `2,149/2,149` ownership parity, `next build` pass, and live HTTP smoke checks pass on all 6 new endpoints. Commercial launch gates are documented in `reports/strategic-upgrade/COMMERCIAL_READINESS.md`.

## 3. Competitive Feature Matrix (Publicly Disclosed Capabilities Only)

> *Note: Paid features of external platforms that could not be directly accessed are compared strictly on publicly disclosed positioning — never claimed as directly verified inside paywalls.*

| Capability | SEE BIO (Current) | BioPharmCatalyst | Evaluate / Citeline / Cortellis | Bloomberg / Capital IQ / Koyfin | AlphaSense |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Public SEC cash/runway + Catalyst link | Verified (`526` cos; 12Q budget API) | Catalyst focus; lighter modeling | Commercial/pipeline focus | Broad financials; generic biotech | Document search |
| Strict non-defaulted drug economic rights | Verified rules (`1.15%` active trials covered) | Limited | Paid analyst-curated rights | Partial filing text | Filing search |
| Reversible PIT bitemporal foundation | Implemented (`database/pit.sqlite`) | Not public | Paid archives | Terminal archives | Transcript archive |
| Non-clamped Market-Implied PoS API | Implemented & tested | N/A | Custom models | Custom Excel | N/A |
| ClinicalTrials.gov v2 diff engine | Engine built (`0` multi-day diffs yet) | Catalyst alerts | Paid alerts | Limited | News alerts |
| Commercial consensus / options IV | **Disabled (license required)** | N/A | Paid estimates | Included (paid) | Broker research (paid) |
| Pricing accessibility | Free local/eval (draft tiers `$0–$499+`) | Low/Mid SaaS | High enterprise | High enterprise | High enterprise |

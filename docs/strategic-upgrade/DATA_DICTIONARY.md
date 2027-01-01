# SEE BIO Data Dictionary (5 SQLite Databases)

## 1. `database/pit.sqlite` (Additive PIT Foundation — Migration `001_pit_foundation`)
- **`schema_migrations`**: `(version, applied_at)`.
- **`canonical_entities`**: `(entity_id, entity_type ['issuer'|'drug'|'trial'], canonical_name, ticker, cik, exchange, status, created_at, updated_at)`. IDs: `ent:issuer:<TICKER>`, `ent:drug:<SLUG>`, `ent:trial:<NCT>`.
- **`entity_aliases`**: `(alias_id, entity_id, alias_type, alias_value, effective_from, effective_to, source_url, confidence, verification_status)`.
- **`entity_relationships`**: `(rel_id, source_entity_id, target_entity_id, relationship_type ['fda_applicant'|'trial_sponsor'|'verified_economic_rights'], economic_share, cost_share, territory, evidence_text, source_url, accession_number, effective_date, confidence, review_status, last_verified_at)`. **Rule:** `fda_applicant` and `trial_sponsor` NEVER set `economic_share`.
- **`pit_facts`**: Bitemporal append-only store distinguishing `effective_at` (event/period end), `source_published_at` (public filing date), `discovered_at` (SEE BIO extraction time), and `ingested_at` (DB write time), with `valid_from`, `valid_to`, `superseded_at`, `extraction_method`, `parser_version`, `verification_status`, and unique `content_hash`.
- **`trial_versions`**: Immutable snapshots `(nct_id, version_hash)` capturing status, phase, enrollment, primary completion date, certainty, sponsor, collaborators, conditions, interventions.
- **`trial_diffs`**: Field-level diffs `(from_version_hash -> to_version_hash)` with `date_shift_days`, `severity`, `observed_fact`, `financial_relevance`, and mandatory non-causal `uncertainty_note`.
- **`data_quality_quarantine`**: Open/resolved anomaly flags (`REVENUE_CASH_SCALE_OUTLIER`, `MISSING_CASH_MAJOR_FILER`, `STALE_CASH_GT_180D`, `STALE_DEBT_GT_180D`, `PARTIAL_DEBT_INCOMPLETE`, `UNCERTAIN_CASH_BASIS`, `MARKET_BAR_LAGGING`).
- **`source_registry`**: Verified licensing matrix covering `free_access`, `commercial_use_allowed`, `redistribution_rights`, `attribution_required`, `rate_limit_note`, `latency_note`, `adapter_status`.

## 2. Legacy Read-Only Runtime Stores (Preserved Byte-Identical)
- **`public.sqlite`**: `companies` (670 rows), `company_financials` (594 rows, 53 columns incl. cash basis, restricted cash, standalone OCF, debt completeness/freshness, shares kind), `products` (3,933 rows, FDA pathway & exclusivity), `metadata` (`as_of = 2026-12-22`).
- **`market.sqlite`**: `daily` (332,614 OHLCV bars, `2024-12-03` → `2026-12-30`), `filings` (6,036 SEC filings, `2025-03-21` → `2026-12-23`).
- **`trials.sqlite`**: `trials` (2,112 rows, 17 columns incl. `ownership_audit_json`).
- **`mcts.sqlite`**: `company_mcts` (2,688 rows = 672 × 4 scenarios, `p0-v4`).

## 3. Provenance / Verification Enums
`VERIFIED` · `REPORTED` · `DERIVED` · `ESTIMATED` · `MODEL_PREDICTED` · `USER_ASSUMPTION` · `CONFLICTED` · `UNKNOWN` · `STALE`

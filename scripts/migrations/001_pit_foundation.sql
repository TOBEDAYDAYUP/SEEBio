-- Migration 001: Additive Point-in-Time (PIT), Canonical Entity, Trial Diff & Data Quality Foundation
-- Target database: database/pit.sqlite (isolated from legacy public/market/trials/mcts SQLite stores)

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS canonical_entities (
  entity_id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  canonical_name TEXT NOT NULL,
  ticker TEXT,
  cik INTEGER,
  exchange TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_aliases (
  alias_id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL REFERENCES canonical_entities(entity_id),
  alias_type TEXT NOT NULL,
  alias_value TEXT NOT NULL,
  effective_from TEXT,
  effective_to TEXT,
  source_url TEXT,
  confidence REAL,
  verification_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_relationships (
  rel_id TEXT PRIMARY KEY,
  source_entity_id TEXT NOT NULL,
  target_entity_id TEXT NOT NULL,
  relationship_type TEXT NOT NULL,
  economic_share REAL,
  cost_share REAL,
  territory TEXT,
  evidence_text TEXT,
  source_url TEXT,
  accession_number TEXT,
  effective_date TEXT,
  confidence REAL,
  review_status TEXT NOT NULL,
  last_verified_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pit_facts (
  fact_id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  original_value TEXT,
  normalized_value TEXT,
  previous_value TEXT,
  unit TEXT,
  currency TEXT,
  source_id TEXT NOT NULL,
  source_url TEXT,
  source_document_id TEXT,
  source_published_at TEXT,
  effective_at TEXT NOT NULL,
  discovered_at TEXT NOT NULL,
  ingested_at TEXT NOT NULL,
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  superseded_at TEXT,
  confidence REAL,
  extraction_method TEXT NOT NULL,
  parser_version TEXT NOT NULL,
  model_version TEXT,
  verification_status TEXT NOT NULL,
  content_hash TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS trial_versions (
  version_id TEXT PRIMARY KEY,
  nct_id TEXT NOT NULL,
  ticker TEXT,
  version_hash TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  source_updated_at TEXT,
  status TEXT,
  phase TEXT,
  enrollment INTEGER,
  primary_completion_date TEXT,
  completion_certainty TEXT,
  sponsor TEXT,
  collaborators_json TEXT,
  conditions_json TEXT,
  interventions_json TEXT,
  raw_json TEXT NOT NULL,
  UNIQUE(nct_id, version_hash)
);

CREATE TABLE IF NOT EXISTS trial_diffs (
  diff_id TEXT PRIMARY KEY,
  nct_id TEXT NOT NULL,
  ticker TEXT,
  from_version_hash TEXT NOT NULL,
  to_version_hash TEXT NOT NULL,
  field_name TEXT NOT NULL,
  previous_value TEXT,
  current_value TEXT,
  date_shift_days INTEGER,
  severity TEXT NOT NULL,
  observed_fact TEXT NOT NULL,
  financial_relevance TEXT NOT NULL,
  uncertainty_note TEXT NOT NULL,
  detected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS data_quality_quarantine (
  quarantine_id TEXT PRIMARY KEY,
  entity_id TEXT,
  ticker TEXT,
  rule_code TEXT NOT NULL,
  severity TEXT NOT NULL,
  field_name TEXT NOT NULL,
  observed_value TEXT,
  explanation TEXT NOT NULL,
  detected_at TEXT NOT NULL,
  resolved_at TEXT,
  status TEXT NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS source_registry (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  base_url TEXT NOT NULL,
  refresh_cadence TEXT NOT NULL,
  free_access INTEGER NOT NULL,
  commercial_use_allowed TEXT NOT NULL,
  redistribution_rights TEXT NOT NULL,
  attribution_required INTEGER NOT NULL,
  rate_limit_note TEXT,
  latency_note TEXT,
  adapter_status TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_entities_ticker ON canonical_entities(ticker);
CREATE INDEX IF NOT EXISTS idx_entities_type ON canonical_entities(entity_type);
CREATE INDEX IF NOT EXISTS idx_aliases_value ON entity_aliases(alias_value);
CREATE INDEX IF NOT EXISTS idx_aliases_entity ON entity_aliases(entity_id);
CREATE INDEX IF NOT EXISTS idx_rel_source ON entity_relationships(source_entity_id);
CREATE INDEX IF NOT EXISTS idx_rel_target ON entity_relationships(target_entity_id);
CREATE INDEX IF NOT EXISTS idx_rel_type ON entity_relationships(relationship_type);
CREATE INDEX IF NOT EXISTS idx_pit_lookup ON pit_facts(entity_id, field_name, valid_from, valid_to);
CREATE INDEX IF NOT EXISTS idx_pit_discovered ON pit_facts(entity_id, discovered_at);
CREATE INDEX IF NOT EXISTS idx_pit_published ON pit_facts(source_published_at);
CREATE INDEX IF NOT EXISTS idx_trial_versions_nct ON trial_versions(nct_id, captured_at);
CREATE INDEX IF NOT EXISTS idx_trial_diffs_nct ON trial_diffs(nct_id, detected_at);
CREATE INDEX IF NOT EXISTS idx_quarantine_status ON data_quality_quarantine(status, severity);
CREATE INDEX IF NOT EXISTS idx_quarantine_ticker ON data_quality_quarantine(ticker);

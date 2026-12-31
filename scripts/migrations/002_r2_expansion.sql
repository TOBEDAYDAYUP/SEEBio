-- Migration 002: Round 2 PIT Expansion (Historical Backfill, Capital Structure Instruments, Economic Rights Evidence, Historical Outcomes)

CREATE TABLE IF NOT EXISTS capital_structure_instruments (
  security_id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  instrument_type TEXT NOT NULL,
  units REAL,
  exercise_price REAL,
  conversion_price REAL,
  conversion_ratio REAL,
  principal_usd REAL,
  expiration_date TEXT,
  settlement_method TEXT,
  proceeds_usd REAL,
  source_filing_accn TEXT,
  source_url TEXT,
  effective_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  evidence_note TEXT,
  ingested_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS economic_rights_evidence (
  evidence_id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  drug_name TEXT,
  canonical_asset TEXT,
  partner TEXT,
  agreement_type TEXT,
  territory TEXT,
  indication TEXT,
  royalty_disclosure TEXT,
  economic_share REAL,
  cost_share REAL,
  verification_tier TEXT NOT NULL,
  review_status TEXT NOT NULL,
  source_url TEXT,
  accession_number TEXT,
  filing_date TEXT,
  form TEXT,
  excerpt TEXT,
  extracted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS historical_clinical_outcomes (
  outcome_id TEXT PRIMARY KEY,
  ticker TEXT,
  entity_id TEXT,
  drug_name TEXT,
  indication TEXT,
  nct_id TEXT,
  outcome_type TEXT NOT NULL,
  announcement_date TEXT,
  source_type TEXT NOT NULL,
  source_url TEXT,
  evidence_text TEXT,
  confidence REAL,
  label_definition TEXT NOT NULL,
  captured_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cap_inst_ticker ON capital_structure_instruments(ticker);
CREATE INDEX IF NOT EXISTS idx_cap_inst_type ON capital_structure_instruments(instrument_type);
CREATE INDEX IF NOT EXISTS idx_rights_ev_ticker ON economic_rights_evidence(ticker);
CREATE INDEX IF NOT EXISTS idx_rights_ev_tier ON economic_rights_evidence(verification_tier);
CREATE INDEX IF NOT EXISTS idx_outcomes_ticker ON historical_clinical_outcomes(ticker);
CREATE INDEX IF NOT EXISTS idx_outcomes_type ON historical_clinical_outcomes(outcome_type);
CREATE INDEX IF NOT EXISTS idx_outcomes_date ON historical_clinical_outcomes(announcement_date);

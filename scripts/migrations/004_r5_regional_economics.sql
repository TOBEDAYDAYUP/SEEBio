-- Migration 004: Round 5 Regional Economic Rights & Territory Architecture
-- Supports Drug x Indication x Territory x Agreement x Time without overwriting legacy tables.

CREATE TABLE IF NOT EXISTS economic_agreements (
  agreement_id TEXT PRIMARY KEY,
  title TEXT,
  agreement_type TEXT NOT NULL,
  ticker TEXT NOT NULL,
  counterparty_name TEXT,
  filing_accn TEXT,
  source_url TEXT,
  source_section TEXT,
  document_date TEXT,
  effective_date TEXT,
  termination_date TEXT,
  exclusivity TEXT,
  agreement_status TEXT NOT NULL,
  reporting_currency TEXT DEFAULT 'USD',
  verification_status TEXT NOT NULL,
  confidence REAL,
  last_verified_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS economic_parties (
  party_id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL,
  party_name TEXT NOT NULL,
  ticker TEXT,
  role TEXT NOT NULL,
  rights_holder_flag INTEGER NOT NULL DEFAULT 0,
  source_url TEXT
);

CREATE TABLE IF NOT EXISTS economic_territories (
  territory_id TEXT PRIMARY KEY,
  territory_code TEXT NOT NULL,
  display_name TEXT NOT NULL,
  territory_kind TEXT NOT NULL,
  canonical_regions_json TEXT NOT NULL,
  excluded_regions_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS economic_rights (
  right_id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL,
  drug_id TEXT NOT NULL,
  indication_id TEXT NOT NULL DEFAULT 'ALL',
  territory_id TEXT NOT NULL,
  rights_holder_id TEXT NOT NULL,
  counterparty_id TEXT,
  economic_interest_type TEXT NOT NULL,
  revenue_basis TEXT,
  cost_basis TEXT,
  exclusivity TEXT,
  effective_date TEXT,
  termination_date TEXT,
  precedence_rank INTEGER NOT NULL DEFAULT 10,
  reporting_currency TEXT DEFAULT 'USD',
  source_document TEXT,
  source_section TEXT,
  evidence TEXT,
  verification_status TEXT NOT NULL,
  confidence REAL,
  last_verified_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS economic_terms (
  term_id TEXT PRIMARY KEY,
  right_id TEXT NOT NULL,
  term_category TEXT NOT NULL,
  basis_definition TEXT,
  value_numeric REAL,
  value_low REAL,
  value_high REAL,
  value_text TEXT,
  unit TEXT,
  currency TEXT,
  disclosure_status TEXT NOT NULL,
  source_url TEXT,
  source_section TEXT
);

CREATE TABLE IF NOT EXISTS economic_royalty_tiers (
  tier_id TEXT PRIMARY KEY,
  right_id TEXT NOT NULL,
  tier_order INTEGER NOT NULL,
  sales_floor_usd REAL NOT NULL,
  sales_ceiling_usd REAL,
  rate_low_pct REAL,
  rate_high_pct REAL,
  rate_label TEXT,
  disclosure_status TEXT NOT NULL,
  source_section TEXT
);

CREATE TABLE IF NOT EXISTS economic_milestones (
  milestone_id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL,
  right_id TEXT,
  milestone_type TEXT NOT NULL,
  direction TEXT NOT NULL,
  milestone_amount_usd REAL,
  description TEXT,
  currency TEXT DEFAULT 'USD',
  disclosure_status TEXT NOT NULL,
  source_section TEXT
);

CREATE TABLE IF NOT EXISTS economic_cost_sharing (
  cost_share_id TEXT PRIMARY KEY,
  right_id TEXT NOT NULL,
  cost_category TEXT NOT NULL,
  territory_scope TEXT NOT NULL,
  holder_share_pct REAL,
  counterparty_share_pct REAL,
  cap_usd REAL,
  disclosure_status TEXT NOT NULL,
  evidence_text TEXT,
  source_section TEXT
);

CREATE TABLE IF NOT EXISTS economic_profit_sharing (
  profit_share_id TEXT PRIMARY KEY,
  right_id TEXT NOT NULL,
  territory_scope TEXT NOT NULL,
  profit_definition TEXT NOT NULL,
  holder_share_pct REAL,
  counterparty_share_pct REAL,
  disclosure_status TEXT NOT NULL,
  evidence_text TEXT,
  source_section TEXT
);

CREATE TABLE IF NOT EXISTS economic_amendments (
  amendment_id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL,
  amendment_date TEXT,
  effective_date TEXT,
  summary TEXT NOT NULL,
  impact_on_rights TEXT,
  filing_accn TEXT,
  source_url TEXT,
  verification_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS economic_evidence (
  evidence_id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL,
  right_id TEXT,
  source_url TEXT,
  accession_number TEXT,
  document_date TEXT,
  source_section TEXT,
  verbatim_excerpt TEXT NOT NULL,
  content_hash TEXT,
  verification_status TEXT NOT NULL,
  retrieved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS economic_assumptions (
  assumption_id TEXT PRIMARY KEY,
  right_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  assumed_value TEXT NOT NULL,
  rationale TEXT,
  assumption_status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_econ_agr_ticker ON economic_agreements(ticker);
CREATE INDEX IF NOT EXISTS idx_econ_rights_agr ON economic_rights(agreement_id);
CREATE INDEX IF NOT EXISTS idx_econ_rights_drug ON economic_rights(drug_id);
CREATE INDEX IF NOT EXISTS idx_econ_rights_terr ON economic_rights(territory_id);
CREATE INDEX IF NOT EXISTS idx_econ_tiers_right ON economic_royalty_tiers(right_id);
CREATE INDEX IF NOT EXISTS idx_econ_ms_agr ON economic_milestones(agreement_id);
CREATE INDEX IF NOT EXISTS idx_econ_cs_right ON economic_cost_sharing(right_id);
CREATE INDEX IF NOT EXISTS idx_econ_ps_right ON economic_profit_sharing(right_id);
CREATE INDEX IF NOT EXISTS idx_econ_ev_agr ON economic_evidence(agreement_id);

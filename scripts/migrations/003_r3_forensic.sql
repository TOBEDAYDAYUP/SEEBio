-- Migration 003: Round 3 Forensic Audit Tables (FX, Multi-Currency, Instrument Lifecycle, Verified Agreements, Verification Matrix)

CREATE TABLE IF NOT EXISTS fx_rates (
  rate_id TEXT PRIMARY KEY,
  base_currency TEXT NOT NULL,
  quote_currency TEXT NOT NULL,
  rate_date TEXT NOT NULL,
  rate_type TEXT NOT NULL,
  fx_rate REAL NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS multicurrency_financials (
  record_id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  metric TEXT NOT NULL,
  reporting_period TEXT NOT NULL,
  original_currency TEXT NOT NULL,
  original_amount REAL,
  fx_rate REAL,
  fx_rate_date TEXT,
  fx_rate_type TEXT,
  fx_rate_source TEXT,
  conversion_method TEXT,
  usd_equivalent REAL,
  adr_ratio REAL,
  ordinary_shares REAL,
  depositary_shares REAL,
  trading_currency TEXT,
  filing_accn TEXT,
  source_url TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS instrument_lifecycle (
  lifecycle_id TEXT PRIMARY KEY,
  security_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  instrument_type TEXT NOT NULL,
  original_issue_date TEXT,
  original_quantity REAL,
  outstanding_quantity REAL,
  exercise_price REAL,
  conversion_price REAL,
  expiration_date TEXT,
  last_confirmed_date TEXT,
  last_filing_evidence TEXT,
  subsequent_exercise TEXT,
  subsequent_cancellation TEXT,
  amendment_history TEXT,
  split_adjustment TEXT,
  settlement_type TEXT,
  current_status TEXT NOT NULL,
  duplicate_group_id TEXT,
  overstatement_shares REAL,
  confidence TEXT NOT NULL,
  audited_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS verified_agreements (
  agreement_id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  original_filing TEXT,
  exhibit TEXT,
  source_url TEXT,
  accession_number TEXT,
  document_date TEXT,
  effective_date TEXT,
  licensor TEXT,
  licensee TEXT,
  drug TEXT,
  indication TEXT,
  territory TEXT,
  exclusivity TEXT,
  development_rights TEXT,
  commercial_rights TEXT,
  manufacturing_rights TEXT,
  upfront_payment TEXT,
  development_milestones TEXT,
  regulatory_milestones TEXT,
  commercial_milestones TEXT,
  royalty_structure TEXT,
  cost_sharing TEXT,
  profit_sharing TEXT,
  agreement_status TEXT NOT NULL,
  agreement_category TEXT NOT NULL,
  funnel_stage TEXT NOT NULL,
  relevant_section TEXT,
  evidence_excerpt TEXT,
  confidence TEXT NOT NULL,
  review_status TEXT NOT NULL,
  audited_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS company_verification_matrix (
  ticker TEXT PRIMARY KEY,
  accounting_verified INTEGER NOT NULL DEFAULT 0,
  liquidity_verified INTEGER NOT NULL DEFAULT 0,
  debt_verified INTEGER NOT NULL DEFAULT 0,
  capital_structure_verified INTEGER NOT NULL DEFAULT 0,
  financial_bridge_verified INTEGER NOT NULL DEFAULT 0,
  economic_rights_verified INTEGER NOT NULL DEFAULT 0,
  drug_valuation_inputs_verified INTEGER NOT NULL DEFAULT 0,
  model_calculation_verified INTEGER NOT NULL DEFAULT 0,
  integrated_valuation_verified INTEGER NOT NULL DEFAULT 0,
  debt_classification TEXT,
  failure_reasons_json TEXT,
  audited_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fx_pair_date ON fx_rates(base_currency, quote_currency, rate_date, rate_type);
CREATE INDEX IF NOT EXISTS idx_mc_fin_ticker ON multicurrency_financials(ticker);
CREATE INDEX IF NOT EXISTS idx_inst_lc_ticker ON instrument_lifecycle(ticker);
CREATE INDEX IF NOT EXISTS idx_inst_lc_status ON instrument_lifecycle(current_status);
CREATE INDEX IF NOT EXISTS idx_ver_agr_ticker ON verified_agreements(ticker);
CREATE INDEX IF NOT EXISTS idx_ver_agr_cat ON verified_agreements(agreement_category);
CREATE INDEX IF NOT EXISTS idx_ver_agr_stage ON verified_agreements(funnel_stage);

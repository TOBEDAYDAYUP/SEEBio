-- Migration 005: Round 7 Product-Level Revenue Intelligence, Lifecycle & Regulatory Mapping
-- Adds commercial_products, product_aliases, product_revenue_observations,
-- product_revenue_regions, product_revenue_categories, product_sales_restatements,
-- product_revenue_evidence, product_revenue_reconciliation, product_lifecycle_records,
-- and regulatory_entity_mappings without modifying any legacy tables.

CREATE TABLE IF NOT EXISTS commercial_products (
  product_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  drug_id TEXT,
  brand_name TEXT NOT NULL,
  active_ingredient TEXT,
  therapeutic_area TEXT,
  modality TEXT,
  is_biologic INTEGER,
  product_family TEXT,
  first_seen_period TEXT,
  last_seen_period TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_aliases (
  alias_id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  alias_name TEXT NOT NULL,
  alias_type TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED',
  UNIQUE(ticker, alias_name)
);

CREATE TABLE IF NOT EXISTS product_revenue_observations (
  observation_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  product_id TEXT NOT NULL,
  drug_id TEXT,
  brand_name TEXT NOT NULL,
  active_ingredient TEXT,
  reporting_period TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  fiscal_quarter TEXT,
  period_type TEXT NOT NULL,
  revenue_type TEXT NOT NULL,
  geographic_region TEXT NOT NULL DEFAULT 'GLOBAL',
  original_currency TEXT NOT NULL DEFAULT 'USD',
  original_unit TEXT NOT NULL DEFAULT 'millions',
  reported_value REAL,
  usd_equivalent REAL,
  fx_rate_used REAL,
  fx_rate_date TEXT,
  filing_form TEXT,
  filing_date TEXT,
  accession_number TEXT,
  source_url TEXT,
  table_name TEXT,
  table_row TEXT,
  table_column TEXT,
  evidence TEXT,
  verification_status TEXT NOT NULL,
  historical_version INTEGER NOT NULL DEFAULT 1,
  is_latest_version INTEGER NOT NULL DEFAULT 1,
  included_in_company_total INTEGER NOT NULL DEFAULT 1,
  ingested_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_revenue_regions (
  region_obs_id TEXT PRIMARY KEY,
  observation_id TEXT,
  company_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  product_id TEXT,
  reporting_period TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  fiscal_quarter TEXT,
  geographic_region TEXT NOT NULL,
  revenue_type TEXT NOT NULL,
  original_currency TEXT NOT NULL DEFAULT 'USD',
  reported_value REAL,
  usd_equivalent REAL,
  accession_number TEXT,
  source_url TEXT,
  verification_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_revenue_categories (
  category_obs_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  category_name TEXT NOT NULL,
  reporting_period TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  fiscal_quarter TEXT,
  original_currency TEXT NOT NULL DEFAULT 'USD',
  reported_value REAL,
  usd_equivalent REAL,
  accession_number TEXT,
  source_url TEXT,
  verification_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_sales_restatements (
  restatement_id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  product_id TEXT NOT NULL,
  brand_name TEXT NOT NULL,
  reporting_period TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  fiscal_quarter TEXT,
  geographic_region TEXT NOT NULL DEFAULT 'GLOBAL',
  prior_filing_date TEXT,
  prior_accn TEXT,
  prior_value_usd REAL,
  revised_filing_date TEXT,
  revised_accn TEXT,
  revised_value_usd REAL,
  delta_usd REAL,
  delta_pct REAL,
  restatement_reason TEXT,
  detected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_revenue_evidence (
  evidence_id TEXT PRIMARY KEY,
  observation_id TEXT,
  ticker TEXT NOT NULL,
  accession_number TEXT,
  filing_form TEXT,
  filing_date TEXT,
  source_url TEXT,
  table_name TEXT,
  table_row TEXT,
  table_column TEXT,
  verbatim_excerpt TEXT NOT NULL,
  content_hash TEXT,
  retrieved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_revenue_reconciliation (
  recon_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  reporting_period TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  fiscal_quarter TEXT,
  total_reported_revenue_usd REAL,
  recognized_product_revenue_usd REAL,
  alliance_revenue_usd REAL,
  royalty_revenue_usd REAL,
  collaboration_revenue_usd REAL,
  other_operating_revenue_usd REAL,
  unallocated_revenue_usd REAL,
  global_partner_sales_memo_usd REAL,
  reconciliation_diff_usd REAL,
  product_revenue_coverage_pct REAL,
  classified_revenue_coverage_pct REAL,
  product_count INTEGER,
  reconciliation_status TEXT NOT NULL,
  exception_notes TEXT,
  source_accn TEXT,
  reconciled_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_lifecycle_records (
  lifecycle_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  product_id TEXT,
  brand_name TEXT NOT NULL,
  active_ingredient TEXT,
  application_number TEXT,
  appl_type TEXT,
  regulatory_pathway TEXT,
  is_biologic INTEGER,
  initial_approval_date TEXT,
  commercial_launch_date TEXT,
  latest_annual_sales_usd REAL,
  latest_sales_year INTEGER,
  historical_yoy_growth_pct REAL,
  revenue_share_pct REAL,
  patent_expiry TEXT,
  regulatory_exclusivity_expiry TEXT,
  orphan_exclusivity_expiry TEXT,
  legal_settlement_date TEXT,
  expected_competitive_entry TEXT,
  actual_competitive_entry TEXT,
  commercial_erosion_status TEXT NOT NULL,
  known_competition TEXT,
  commercial_partnership TEXT,
  geographic_rights_summary TEXT,
  royalty_obligations_summary TEXT,
  evidence_sources_json TEXT,
  evidence_confidence TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS regulatory_entity_mappings (
  mapping_id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  application_number TEXT NOT NULL,
  appl_type TEXT,
  regulatory_pathway TEXT,
  product_name TEXT NOT NULL,
  active_ingredient TEXT,
  source_catalog TEXT NOT NULL,
  fda_applicant TEXT,
  marketing_authorization_holder TEXT,
  drug_developer TEXT,
  commercial_partner TEXT,
  economic_beneficiary TEXT,
  parent_company TEXT,
  subsidiary_relationship TEXT,
  acquisition_note TEXT,
  mapping_status TEXT NOT NULL,
  economic_rights_status TEXT NOT NULL,
  source_url TEXT,
  verified_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comm_prod_ticker ON commercial_products(ticker);
CREATE INDEX IF NOT EXISTS idx_prod_alias_ticker ON product_aliases(ticker);
CREATE INDEX IF NOT EXISTS idx_prod_rev_obs_ticker_fy ON product_revenue_observations(ticker, fiscal_year);
CREATE INDEX IF NOT EXISTS idx_prod_rev_obs_prod ON product_revenue_observations(product_id);
CREATE INDEX IF NOT EXISTS idx_prod_rev_reg_ticker ON product_revenue_regions(ticker, fiscal_year);
CREATE INDEX IF NOT EXISTS idx_prod_rev_cat_ticker ON product_revenue_categories(ticker, fiscal_year);
CREATE INDEX IF NOT EXISTS idx_prod_rest_ticker ON product_sales_restatements(ticker);
CREATE INDEX IF NOT EXISTS idx_prod_recon_ticker ON product_revenue_reconciliation(ticker, fiscal_year);
CREATE INDEX IF NOT EXISTS idx_prod_life_ticker ON product_lifecycle_records(ticker);
CREATE INDEX IF NOT EXISTS idx_reg_map_ticker ON regulatory_entity_mappings(ticker);

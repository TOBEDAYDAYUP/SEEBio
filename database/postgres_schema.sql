-- Supabase / PostgreSQL mirror schema for SEEBIO public & clinical SQLite databases.
-- Designed for Supabase Free Plan (500 MB database limit; full SEEBIO dataset is ~56 MB).

CREATE TABLE IF NOT EXISTS companies (
  ticker TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  exchange TEXT NOT NULL,
  source TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  ticker TEXT NOT NULL REFERENCES companies(ticker) ON DELETE CASCADE,
  name TEXT NOT NULL,
  applicant TEXT NOT NULL,
  application TEXT NOT NULL,
  appl_type TEXT,
  ingredient TEXT,
  form TEXT,
  marketing_status TEXT,
  approval_date TEXT,
  patent_expiry TEXT,
  exclusivity_expiry TEXT,
  protection_expiry TEXT,
  protection_kind TEXT,
  patent_count INTEGER DEFAULT 0,
  PRIMARY KEY (ticker, name, application)
);

CREATE TABLE IF NOT EXISTS company_financials (
  ticker TEXT PRIMARY KEY REFERENCES companies(ticker) ON DELETE CASCADE,
  cik INTEGER,
  period TEXT,
  revenue_usd DOUBLE PRECISION,
  operating_income_usd DOUBLE PRECISION,
  net_income_usd DOUBLE PRECISION,
  rd_usd DOUBLE PRECISION,
  cash_usd DOUBLE PRECISION,
  cash_date TEXT,
  source TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trials (
  nct TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  sponsor TEXT NOT NULL,
  title TEXT NOT NULL,
  updated TEXT NOT NULL,
  status TEXT NOT NULL,
  phase TEXT NOT NULL,
  conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  interventions JSONB NOT NULL DEFAULT '[]'::jsonb,
  completion TEXT,
  certainty TEXT
);

CREATE TABLE IF NOT EXISTS company_mcts (
  ticker TEXT NOT NULL,
  scenario TEXT NOT NULL,
  as_of TEXT NOT NULL,
  rollouts INTEGER NOT NULL,
  paths INTEGER NOT NULL,
  commercial_dcf_usd DOUBLE PRECISION NOT NULL,
  cliff_5y_sales_usd DOUBLE PRECISION NOT NULL,
  cash_budget_usd DOUBLE PRECISION NOT NULL,
  mcts_mean_usd DOUBLE PRECISION NOT NULL,
  mcts_se_usd DOUBLE PRECISION NOT NULL,
  mcts_p10_usd DOUBLE PRECISION NOT NULL,
  mcts_p50_usd DOUBLE PRECISION NOT NULL,
  mcts_p90_usd DOUBLE PRECISION NOT NULL,
  rnpv_mean_usd DOUBLE PRECISION NOT NULL,
  static_rnpv_usd DOUBLE PRECISION NOT NULL,
  ruin_pct DOUBLE PRECISION NOT NULL,
  optimal_action TEXT NOT NULL,
  programs_json JSONB NOT NULL,
  PRIMARY KEY (ticker, scenario)
);

CREATE TABLE IF NOT EXISTS sync_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_ticker ON products(ticker);
CREATE INDEX IF NOT EXISTS idx_products_protection_expiry ON products(protection_expiry);
CREATE INDEX IF NOT EXISTS idx_trials_ticker ON trials(ticker, updated DESC);

-- Rollback for Migration 003: Drops Round 3 forensic tables cleanly.
DROP INDEX IF EXISTS idx_ver_agr_stage;
DROP INDEX IF EXISTS idx_ver_agr_cat;
DROP INDEX IF EXISTS idx_ver_agr_ticker;
DROP INDEX IF EXISTS idx_inst_lc_status;
DROP INDEX IF EXISTS idx_inst_lc_ticker;
DROP INDEX IF EXISTS idx_mc_fin_ticker;
DROP INDEX IF EXISTS idx_fx_pair_date;

DROP TABLE IF EXISTS company_verification_matrix;
DROP TABLE IF EXISTS verified_agreements;
DROP TABLE IF EXISTS instrument_lifecycle;
DROP TABLE IF EXISTS multicurrency_financials;
DROP TABLE IF EXISTS fx_rates;
DELETE FROM schema_migrations WHERE version = '003_r3_forensic';

-- Rollback Migration 002
DROP INDEX IF EXISTS idx_outcomes_date;
DROP INDEX IF EXISTS idx_outcomes_type;
DROP INDEX IF EXISTS idx_outcomes_ticker;
DROP INDEX IF EXISTS idx_rights_ev_tier;
DROP INDEX IF EXISTS idx_rights_ev_ticker;
DROP INDEX IF EXISTS idx_cap_inst_type;
DROP INDEX IF EXISTS idx_cap_inst_ticker;

DROP TABLE IF EXISTS historical_clinical_outcomes;
DROP TABLE IF EXISTS economic_rights_evidence;
DROP TABLE IF EXISTS capital_structure_instruments;
DELETE FROM schema_migrations WHERE version = '002_r2_expansion';

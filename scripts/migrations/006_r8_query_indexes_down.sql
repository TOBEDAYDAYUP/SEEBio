-- Rollback Migration 006: drop R8 query optimization indexes
DROP INDEX IF EXISTS idx_pit_effective;
DROP INDEX IF EXISTS idx_prod_rev_obs_drug;
DELETE FROM schema_migrations WHERE version = '006';

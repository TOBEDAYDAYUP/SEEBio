-- Migration 006: Evidence-driven query optimization indexes (R8-05)
-- Verified via EXPLAIN QUERY PLAN before adding:
--   pit_facts WHERE entity_id=? AND effective_at<=? -> was scanning idx_pit_lookup prefix only
--   product_revenue_observations WHERE drug_id=? -> was full TABLE SCAN (7,735 rows)

CREATE INDEX IF NOT EXISTS idx_pit_effective ON pit_facts(entity_id, effective_at);
CREATE INDEX IF NOT EXISTS idx_prod_rev_obs_drug ON product_revenue_observations(drug_id);
INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES ('006', datetime('now'));

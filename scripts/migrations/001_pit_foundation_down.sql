-- Rollback for Migration 001: Drops additive PIT foundation tables cleanly.
DROP INDEX IF EXISTS idx_quarantine_ticker;
DROP INDEX IF EXISTS idx_quarantine_status;
DROP INDEX IF EXISTS idx_trial_diffs_nct;
DROP INDEX IF EXISTS idx_trial_versions_nct;
DROP INDEX IF EXISTS idx_pit_published;
DROP INDEX IF EXISTS idx_pit_discovered;
DROP INDEX IF EXISTS idx_pit_lookup;
DROP INDEX IF EXISTS idx_rel_type;
DROP INDEX IF EXISTS idx_rel_target;
DROP INDEX IF EXISTS idx_rel_source;
DROP INDEX IF EXISTS idx_aliases_entity;
DROP INDEX IF EXISTS idx_aliases_value;
DROP INDEX IF EXISTS idx_entities_type;
DROP INDEX IF EXISTS idx_entities_ticker;

DROP TABLE IF EXISTS source_registry;
DROP TABLE IF EXISTS data_quality_quarantine;
DROP TABLE IF EXISTS trial_diffs;
DROP TABLE IF EXISTS trial_versions;
DROP TABLE IF EXISTS pit_facts;
DROP TABLE IF EXISTS entity_relationships;
DROP TABLE IF EXISTS entity_aliases;
DROP TABLE IF EXISTS canonical_entities;
DELETE FROM schema_migrations WHERE version = '001_pit_foundation';

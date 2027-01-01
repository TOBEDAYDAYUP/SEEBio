-- Down Migration 005: Drop Round 7 Product-Level Revenue Intelligence tables cleanly.
DROP TABLE IF EXISTS regulatory_entity_mappings;
DROP TABLE IF EXISTS product_lifecycle_records;
DROP TABLE IF EXISTS product_revenue_reconciliation;
DROP TABLE IF EXISTS product_revenue_evidence;
DROP TABLE IF EXISTS product_sales_restatements;
DROP TABLE IF EXISTS product_revenue_categories;
DROP TABLE IF EXISTS product_revenue_regions;
DROP TABLE IF EXISTS product_revenue_observations;
DROP TABLE IF EXISTS product_aliases;
DROP TABLE IF EXISTS commercial_products;

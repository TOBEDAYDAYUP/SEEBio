# Database Storage Strategy & Real Latency Benchmarks (R2-12)

> Measured directly on `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/database/` on **2026-12-31**.

## 1. Current On-Disk Footprint

| Database File | Size (Bytes) | Size (MiB) | Primary Role | Platform Risk |
|---|---:|---:|---|---|
| `market.sqlite` | 54,919,168 | **52.38 MiB** | Daily OHLCV bars (`332,614` bars) + filings | **Exceeds GitHub 50 MiB warning threshold** (100 MiB hard limit) |
| `pit.sqlite` | 21,512,192 | **20.52 MiB** | Bitemporal facts (`17,757+`), rights evidence (`324`), instruments (`936`), outcomes (`1,174`), trial diffs, quarantine | Healthy (<35 MiB target) |
| `trials.sqlite` | 9,330,688 | **8.90 MiB** | ClinicalTrials.gov v2 registry (`2,112` trials) + Round 4.2 ownership audits | Healthy |
| `mcts.sqlite` | 8,634,368 | **8.23 MiB** | Precomputed MCTS p0-v4 (`2,688` company-scenarios) | Healthy |
| `evidence.sqlite` | 3,067,904 | **2.93 MiB** | Company profiles & disclosures | Healthy |
| `public.sqlite` | 1,495,040 | **1.43 MiB** | 670 companies, FDA products, Round 2 SEC financials (`71` columns) | Healthy |
| `prices.sqlite` | 180,224 | **0.17 MiB** | Legacy compact prices snapshot | Healthy |
| **Total** | — | **94.56 MiB** | Full self-contained SQLite bundle | Near Vercel serverless output trace ceiling (~250 MB unzipped) if duplicated across lambdas |

## 2. Measured Query Latency Benchmarks (`node:sqlite` / Python `sqlite3` Read-Only)

| Query | Rows Returned | Cold Open (ms) | Warm Median (ms) | Assessment |
|---|---:|---:|---:|---|
| `pit_facts` as-of `GILD` (`2022-06-01`) | 22 | **0.88 ms** | **0.03 ms** | Sub-millisecond; index-backed |
| `economic_rights_evidence` (`JNJ`) | 17 | **0.45 ms** | **0.06 ms** | Sub-millisecond |
| `company_financials` full 670-row scan | 670 | **0.73 ms** | **0.32 ms** | Sub-millisecond |
| `mcts.sqlite` baseline scan (672 rows) | 672 | **1.70 ms** | **1.31 ms** | Fast |
| `trials.sqlite` active trials scan | 1,738 | **2.64 ms** | **1.90 ms** | Fast |
| `market.sqlite` `JNJ` full OHLCV history | 520 | **29.12 ms** | **29.32 ms** | **Slowest** — missing composite index `(ticker, date)` or large table scan |

## 3. Verified Backup & Restore Integrity Test

Executed live via SQLite Online Backup API (`sc.backup(dc)`) into an isolated temp directory and checked with `PRAGMA integrity_check`:

| DB | Source Bytes | Backup Bytes | `PRAGMA integrity_check` | Note |
|---|---:|---:|---|---|
| `public.sqlite` | 1,495,040 | 1,495,040 | **`ok`** | Byte-size exact; header hash differs due to SQLite backup page-change counter |
| `pit.sqlite` | 21,512,192 | 21,512,192 | **`ok`** | Byte-size exact; WAL checkpoint clean |
| `mcts.sqlite` | 8,634,368 | 8,634,368 | **`ok`** | Byte-size exact |

## 4. Storage Architecture & Migration Triggers

1. **Keep SQLite (Zero Extra Cost) Through Private Beta**:
   - Sub-millisecond read latency for all fundamental, PIT, rights, and trial queries.
   - Zero concurrent write contention in production (GitHub Actions stages & atomically commits snapshots; Vercel serves read-only).
   - **Immediate free win**: verify/add `CREATE INDEX IF NOT EXISTS idx_daily_ticker_date ON daily(ticker, date)` on `market.sqlite` in a future maintenance pass to cut `market.sqlite` query latency from `~29 ms` to `< 1 ms`.
2. **Trigger 1 — `market.sqlite` > 75 MiB OR GitHub Push Warning Pain**:
   - Move historical OHLCV bars to **Cloudflare R2 / S3 Parquet** (or **Turso / Neon Postgres**) while keeping metadata SQLite files (`public`, `trials`, `mcts`, `pit`) tiny.
3. **Trigger 2 — `pit.sqlite` > 60 MiB (Full 670-issuer 10Y Quarterly Backfill + Daily Trial Diffs)**:
   - Migrate `pit_facts`, `trial_versions`, and `economic_rights_evidence` to **Neon Postgres** (native Vercel Marketplace integration) with bitemporal GiST/composite indexes (`entity_id, field_name, source_published_at`).
4. **Trigger 3 — Concurrent User Writes / API Keys / Paid Entitlements / Watchlists > 1,000 MAU**:
   - Store mutable SaaS state (API keys, subscriptions, saved valuations, audit queues) in Postgres; keep research snapshots immutable & versioned.

## 5. Rollback & Sidecar Hygiene

- Always run `PRAGMA wal_checkpoint(TRUNCATE);` before staging any `.sqlite` file in Git so `-wal` and `-shm` sidecars are never committed.
- `scripts/migrations/001_pit_foundation_down.sql` and `002_r2_expansion_down.sql` provide verified reversible schema rollbacks.
- `scripts/refresh-trials.py` preserves atomic dual-DB (`trials.sqlite` + `mcts.sqlite`) rollback on post-swap failures (Round 4.3 Hotfix).

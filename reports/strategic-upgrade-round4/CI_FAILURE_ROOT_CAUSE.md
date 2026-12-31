# R4-01 — GitHub Actions (`refresh.yml`) Failure Root Cause Analysis

- **Last Successful Run on `main`**: `51779935820` (`2026-12-25T11:45:25Z`, `schedule`)
- **Consecutive Failures**: **8** (`2026-12-29` through `2026-12-31`)

## Exact Root Causes of the Latest 3 Failed Runs (Direct `gh run view --log-failed` Evidence)

| Run ID | Timestamp (UTC) | Scheduled Job | Exit Code | Exact Error Message | Root Cause |
|---:|---|---|---:|---|---|
| `52890708499` | `2026-12-31T03:01:52Z` | `prices` | `1` | `ValueError: Coverage regression: current 669 -> 666` | Pre-PR #6 `scripts/quality.py` required `current` to stay monotonic even when advancing from `2026-12-21` → `2026-12-30` (`99.40%` coverage). |
| `52927322400` | `2026-12-31T07:57:21Z` | `filings` | `1` | `ValueError: Stale or future daily bars` | Unrelated `filings` job aborted solely because `market.sqlite` was still stuck on `2026-12-21` (>4 days old). |
| `52966312408` | `2026-12-31T12:40:11Z` | `trials` | `1` | `ValueError: Coverage regression: sponsors 369 -> 368` | Strict monotonic check `after["sponsors"] < before["sponsors"]` broke permanently when 1 biotech naturally completed its sole active trial (`369 → 368`). |

## What Was *Not* the Cause
- NOT Python/Node dependency breakage
- NOT GitHub token permissions or git push conflicts
- NOT SQLite corruption or WAL lock issues
- NOT missing secrets

## Fixes Applied on `feat/strategic-upgrade-round4`
1. **`scripts/quality.py`**:
   - Allow natural clinical trial turnover floor (`>= 98%` of prior `sponsors` & `trials` when `registry >= before["registry"]`; still blocks mass upstream loss!).
   - Extend daily-bar freshness window `4 → 5` calendar days (handles 3-day holiday weekends).
   - Add optional `--job <prices|filings|trials|fda|audit>` so non-`prices` jobs emit a warning instead of aborting on stale `market.sqlite` bars (while still aborting on corrupt DB or future dates!).
   - Add `PRAGMA quick_check` on `pit.sqlite` when present.
2. **`.github/workflows/refresh.yml`**:
   - Pass `--job` to `scripts/quality.py`, preserve last known-good DB snapshot on failure (never overwrite valid DBs), and emit `scripts/refresh_health.py` JSON telemetry.
3. **Verification Status (Honest Separation)**:
   - `LOCAL_REFRESH_VERIFIED`: **`true`** (tested on isolated temp DB copies including natural 1-sponsor turnover & rollback-on-failure).
   - `BRANCH_CI_VERIFIED`: **`false`** (not pushed/triggered yet — branch stays local until approved).
   - `MAIN_CI_VERIFIED`: **`false`** (`main` untouched per hard constraint).
   - `PRODUCTION_PERSISTENCE_VERIFIED`: **`false`**.

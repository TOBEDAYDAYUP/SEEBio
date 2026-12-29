# SEEBIO Round 4.1 — Final Data Integrity Gate Report

- **Branch**: `fix/second-review-r01-r12` (PR #1, **DO NOT MERGE / DO NOT DEPLOY TO PRODUCTION**)
- **Snapshot Date (`as_of`)**: `2026-12-22`
- **Model Version**: `p0-v3` (recomputed across all `672` issuers × `4` scenarios = `2,688` rows in `database/mcts.sqlite`)
- **SEC Enrichment Coverage**: `594 / 594` issuers (`fetch_failed = 0`)
- **CT.gov v2 Ownership Coverage**: `2,112 / 2,112` studies (`fetch_miss = 0`)
- **Companion Data Files**:
  - `reports/round_4_1_summary.json`
  - `reports/financial_corrections.csv` (`503` rows)
  - `reports/pipeline_ownership_audit.csv` (`2,112` rows)

---

## 1. Executive Summary of Full-Universe Impact

| Metric | Value |
| --- | ---: |
| SEC `company_financials` issuers | `594` |
| Issuers with any financial/cash/debt/MCTS change | `526` |
| Rows in `financial_corrections.csv` | `503` |
| Debt `complete` issuers (before → after) | `97` → **`79`** (`18` demoted to partial/unverifiable) |
| Debt `complete → complete` delta (`OPK`, `NUVB`, `MCK`) | **`+$746,102,000`** (`3` issuers) |
| Debt `partial_lt_only` / `partial_st_only` / `partial_component_only` / `unavailable` | `104` / `34` / `19` / `358` (`515` unverifiable) |
| Cash basis: `unrestricted_reported` / `unavailable` / `unknown` | `569` / `23` / `2` (`EPRX`, `RMTX` paused) |
| Issuers with restricted/available cash correction | `476` |
| Available cash aggregate delta (removing naive/cross-period RC deductions) | **`+$19,918,400,786`** (driven primarily by `JNJ +$16.91B`) |
| Issuers with runway impact | `196` |
| Issuers with baseline MCTS value or status change | `281` |
| Clinical trials audited (CT.gov v2 structural arms + ownership) | `2,112` |
| Trials excluded from default proprietary pipeline valuation | **`1,206`** |
| Baseline MCTS active programs (before → after) | `982` → **`264`** (`750` prior program entries removed) |
| MCTS baseline statuses (`completed` / `no_active_programs` / `unavailable_cash` / `stale_cash` / `uncertain_cash_basis` / `not_covered`) | `77` / `462` / `99` / `30` / `2` / `2` |

---

## 2. P0 — Debt Completeness (Codex Finding #5081315355)

### Changes Implemented
- Refactored `extract_debt_same_period()` in `scripts/enrich-sec-companyfacts.py`:
  1. **Comprehensive aggregate first**: `DebtAndCapitalLeaseObligations` takes precedence over component sums (verified by Codex's exact repro: `$500M` aggregate + `$100M` convertible + `$50M` current → `$500M`, `complete`).
  2. **Broad vs narrow tag separation**: Added `ConvertibleDebtNoncurrent`; demoted `LongTermNotesPayable` and `LongTermLoansPayable` from broad aggregates to narrow components.
  3. **No premature `break`**: Collects all same-period non-overlapping components and deduplicates exact aliases (`ConvertibleDebtNoncurrent == ConvertibleLongTermNotesPayable`, `ShortTermBorrowings == LongTermDebtCurrent`, `LoansPayableToBankCurrent == curr_mat + LinesOfCreditCurrent`).
  4. **Sibling-component contradiction guard (`OPK`)**: When `LongTermDebtNoncurrent` equals `OtherLongTermDebtNoncurrent` or is contradicted by larger sibling components (`SeniorLongTermNotes`, `ConvertibleLongTermNotesPayable`), checks if combined `LongTermDebt` reconciles the full component sum (`OPK`: `$370.225M + $92.458M + $13.149M + $1.563M = $477.395M`), otherwise demotes to `partial_component_only` (`total_debt_usd = NULL`).
  5. **Narrow components never marked `complete`**: Emits `debt_completeness = "partial_component_only"`, `total_debt_usd = NULL`, preserving `debt_lt_usd` and `debt_st_usd`. Wired across `lib/biotech-finance.ts`, `components/ValuationBrief.tsx`, and `pages/api/v1/companies.ts`.
  6. **Carrying value preserved on `SPRB` & `AQST`**: Verified directly on official SEC EDGAR `R2.htm` balance sheets (`SPRB` `$7.822M` carrying vs `$19.475M` undiscounted maturity footnote; `AQST` `$50.790M` carrying vs `$55.0M` principal).
  7. **Freshness & completeness remain strictly independent** (`HCM` remains `complete` + `debt_is_stale = 1`).

### Key Verified Debt Corrections

| Ticker | Period | Before | After | Method / SEC Verification |
| --- | --- | --- | --- | --- |
| `OPK` | `2026-09-30` | `$2.752M` (`complete`) | **`$477.395M`** (`complete`) | `LongTermDebt(reconciled_components)` (`0001193125-26-447364` R2.htm) |
| `NUVB` | `2026-09-30` | `$5.966M` (`complete`) | **`$285.425M`** (`complete`) | `LongTermDebt+ShortTermBorrowings` (`0001193125-26-447238` R2.htm) |
| `MCK` | `2026-09-30` | `$9.208B` (`complete`) | **`$9.200B`** (`complete`) | Comprehensive aggregate over component sum |
| `CYRX` | `2026-09-30` | `$1.106M` (`complete`) | **`NULL`** (`partial_component_only`) | Preserves LT `$947K` / ST `$186.145M` (`ConvertibleDebtCurrent + NotesPayableCurrent`) |
| `ARWR` | `2026-09-30` | `$195.400M` (`complete`) | **`NULL`** (`partial_component_only`) | Preserves LT `$838.884M` (`ConvertibleDebtNoncurrent + LongTermLineOfCredit`) / ST `$40.0M` |
| `JNJ` | `2026-09-27` | `$44.651B` (`complete`) | **`NULL`** (`partial_component_only`) | Preserves LT `$35.799B` / ST `$8.852B` (`ShortTermBorrowings` lacks broad `DebtCurrent`/`LongTermDebtCurrent` tag; excluded from default valuation until confirmed/overridden) |
| `SRPT` | `2026-09-30` | `$857.364M` (`complete`) | **`NULL`** (`partial_lt_only`) | `LongTermLoansPayable` demoted to narrow component; `LongTermDebt` `$857.364M` preserved as LT reference |
| `SPRB` | `2026-09-30` | `$7.822M` (`complete`) | **`$7.822M`** (`complete`) | Verified carrying value on `R2.htm` (`$3.822M + $4.000M`); `$19.475M` footnote includes interest/discount |
| `AQST` | `2026-09-30` | `$50.790M` (`complete`) | **`$50.790M`** (`complete`) | Verified carrying value on `R2.htm` (`$50.757M + $33K`) |
| `TEVA` | `2026-09-30` | `$16.718B` (`complete`) | **`$16.718B`** (`complete`) | `LongTermNotesAndLoans+DebtCurrent` (unchanged) |
| `HCM` | `2025-12-31` | `$93.160M` (`complete`, stale) | **`$93.160M`** (`complete`, stale) | Freshness independent (`debt_is_stale = 1`, excluded by default) |

---

## 3. P0 — Restricted Cash Integrity

### Changes Implemented
- Removed the cross-period `latest_instant` restricted cash fallback in `scripts/enrich-sec-companyfacts.py`.
- Added `extract_cash_and_restricted_same_period()` resolving `cash_basis` (`unrestricted_reported` / `includes_restricted` / `unknown` / `unavailable`), `cash_available_usd`, `restricted_cash_date`, `restricted_cash_deducted`, and `cash_basis_uncertain` strictly at exact `cash_date`.
- Added guard ignoring `RestrictedCashAndCashEquivalentsAtCarryingValue` when mistagged equal to combined `CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents` (fixes `SRZN`).
- Wired `resolveAvailableCashForValuation()`, `uncertain_cash_basis` status, and bridge suppression across `lib/biotech-finance.ts`, `components/ValuationBrief.tsx`, `components/PublicRecords.tsx`, `pages/api/v1/companies.ts`, `scripts/precompute-mcts.py`, and `lib/valuation.ts`.

### Key Restricted Cash Cases (All 9 Previously Flagged Anomalies)

| Ticker | Cash Date | Reported Cash | Basis | Old RC (cross-period / mistagged) | Corrected RC (same-period) | Available Cash | Deducted? |
| --- | --- | ---: | --- | ---: | ---: | ---: | --- |
| `JNJ` | `2026-09-27` | `$16.910B` | `unrestricted_reported` | `$26.865B` (`2023-04-02`!) | `$0` (`2026-09-27`) | **`$16.910B`** | No (`0`) |
| `SRZN` | `2026-09-30` | `$100.353M` | `unrestricted_reported` | `$100.988M` (mistagged total!) | `$635K` (`2026-09-30`) | **`$100.353M`** | No (`0`) |
| `TXMD` | `2025-03-31` | `$5.745M` | `unrestricted_reported` | `$11.250M` (`2022-12-31`!) | `$0` (`2025-03-31`) | **`$5.745M`** | No (`0`) |
| `MTRI` | `2026-03-31` | `$5.159M` | `unrestricted_reported` | `$9.535M` (`2023-12-31`!) | `$0` (`2026-03-31`) | **`$5.159M`** | No (`0`) |
| `APUS` | `2026-09-30` | `$17,912` | `unrestricted_reported` | `$8.000M` (double-deducted) | `$8.000M` (info only) | **`$17,912`** | No (`0`) |
| `IMNN` | `2026-09-30` | `$4.039M` | `unrestricted_reported` | `$5.039M` (double-deducted) | `$5.039M` (info only) | **`$4.039M`** | No (`0`) |
| `CAPS` | `2026-09-30` | `$574,000` | `unrestricted_reported` | `$2.500M` (`2013-09-30`!) | `NULL` | **`$574,000`** | No (`0`) |
| `ABVC` | `2026-09-30` | `$11,294` | `unrestricted_reported` | `$645,505` (`2025-12-31`!) | `$0` (`2026-09-30`) | **`$11,294`** | No (`0`) |
| `KALA` | `2026-09-30` | `$14,000` | `unrestricted_reported` | `$450,000` (`2022-06-30`!) | `NULL` | **`$14,000`** | No (`0`) |

Two issuers with unverifiable cash basis (`EPRX`, `RMTX`) are explicitly marked `cash_basis = "unknown"`, `cash_basis_uncertain = 1`, `cash_available_usd = NULL`, and paused with `model_status = "uncertain_cash_basis"`.

---

## 4. P0 — Pipeline Ownership Integrity

### Changes Implemented
- Created `data/verified_asset_rights.json` (SEC-verified economic & cost splits for major partnered, licensed, and wholly-owned assets across `JNJ`, `TEVA`, `PFE`, `REGN`, `BMY`, `BNTX`, `SRPT`, `LLY`, `MRK`, `MRNA`, `AZN`, `AMGN`, `SNY`, `RVMD`, `NVS`, `TAK`).
- Created `scripts/enrich-trials-ownership.py` and batch-enriched all **`2,112`** trials in `database/trials.sqlite` (`0` fetch misses) with CT.gov v2 structural `armGroups`, `interventions` (`otherNames` + `armGroupLabels`), `collaborators`, `orgStudyId`, and persisted `ownership_audit_json`.
- Structural arm classifier distinguishes `experimental`, `active_comparator`, `placebo_comparator`, and `background_therapy` (including mislabeled SoC arms in multi-arm trials and crossover placebo arms), never relying solely on keywords.
- Assets without verifiable ownership (verified rights registry, sponsor FDA innovator NDA/BLA, or unambiguous sponsor compound code prefix with no external industry collaborators) are **excluded from default proprietary pipeline valuation** (never defaulted to `100%`).
- Canonical asset identity graph merges aliases across trials (e.g., `RMC-6236` == `daraxonrasib`, `RMC-9805` == `zoldonrasib`, `JNJ-79635322` == `Ramantamig`, `TEV-48574` == `duvakitug`).
- Exclusion breakdown (`1,206` excluded of `2,112` trials):
  - `unverified_ownership`: `819`
  - `third_party_owned`: `136`
  - `partnered_unverified_split`: `133`
  - `comparator_or_background_only`: `84`
  - `no_drug_biological_interventions`: `34`

### Representative Pipeline MCTS Deltas (`p0-v2` → `p0-v3`, Baseline Scenario)

| Ticker | Programs Before → After | Baseline MCTS Mean Before → After | Primary Root Cause |
| --- | --- | --- | --- |
| `JNJ` | `16` → **`13`** | `$24.716B` → **`$19.114B`** | Removed `Etanercept`, `Active reference comparator`, `SSRI/SNRI`, `5-Flurouracil`, `Chlorambucil`, `Bortezomib`, `ADT`; applied `Cilta-cel` `50%`, `Ibrutinib` `50%`, `Icotrokinra` `85%`, `Seltorexant` `88%` |
| `TEVA` | `5` → **`5`** | `$3.601B` → **`$3.211B`** | Applied verified `50/50` Sanofi co-development split on `TEV-48574` (`duvakitug`) |
| `RVMD` | `8` → **`3`** | `-$250.53M` → **`-$165.63M`** | Removed `Irinotecan`/`cetuximab` and collapsed aliases (`RMC-6236`/`daraxonrasib`, `RMC-9805`/`zoldonrasib`, `RMC-6291`/`elironrasib`) to 3 canonical wholly-owned programs |
| `BMY` | `16` → **`8`** | `$23.257B` → **`$12.661B`** | Removed comparators/third-party/unverified assets; applied `50%` BioNTech split on `pumitamig` |
| `LLY` | `15` → **`10`** | `$12.646B` → **`$7.610B`** | Removed third-party/partnered unverified combos; applied `75%` `lebrikizumab` share |
| `PFE` | `16` → **`8`** | `$3.200B` → **`-$740.83M`** | Removed third-party/partnered unverified combos; applied `50%` Astellas split on `enfortumab vedotin` |
| `SRPT` | `9` → **`6`** | `$2.379B` → **`$1.783B`** | Removed `Antibiotics`, `Standard of Care`, non-drug study; applied `75%` economic / `50%` cost split on `delandistrogene moxeparvovec` |
| `ABBV` | `16` → **`10`** | `$18.044B` → **`$17.374B`** | Removed `Tdap Vaccine`, `Osimertinib`, `Pomalidomide`, and unverified external collaborations |
| `REGN` | `16` → **`8`** | `$11.390B` → **`$11.190B`** | Removed `Apixaban`, `Daratumumab`, `Bortezomib`, `Bendamustine` |
| `AMGN` | `16` → **`12`** | `$22.098B` → **`$19.987B`** | Removed unverified/partnered comparator studies; applied `50%` AstraZeneca split on `tezepelumab` |
| `SPRB` | `1` → **`0`** (`no_active_programs`) | `-$35.58M` → **`N/A`** | Remaining trial failed strict ownership verification |

---

## 5. P1 — Event Calendar Boundary (Codex Finding #5081315362)

- Refactored overlap evaluation in `lib/event-study.ts` to extend the overlap calendar across `[t0 - 20, t0 + 20]` using US weekday + market-holiday rules without clipping out-of-calendar events to index `0` or dropping post-calendar events inside 20 trading days.
- Verified exact Codex reproduction (`2026-12-07..2026-12-18`, focal `2026-12-09`):
  - `2020-01-02` → **excluded** (`before_window`, never clipped to index `0`)
  - `2026-12-21` → **counted** (`overlappingEventIds: ["just_after"]`, `overlappingEvents: 1`)
  - `2027-06-01` → **excluded** (`after_window`)
  - `overlapCalendarCoverage: "extended_unverified_boundary"` with explicit `overlapUncertainty` disclosure.
- Full `±20` verified calendars report `overlapCalendarCoverage: "full_verified"` and `overlapUncertainty: null`.
- All Round 4 R4-02 missing-bar validity rules remain intact.

---

## 6. Verification & SQLite Redlines

- `npx next typegen && npm run check` (`tsc --noEmit`): **`0` errors**
- `node --test --experimental-strip-types tests/*.test.ts`: **`85 passed / 0 failed / 0 skipped`** (`+9` new Round 4.1 tests)
- `.venv/bin/python -m pytest -q`: **`41 passed / 0 failed`** (`+17` new Round 4.1 tests; 1 pre-existing Starlette/httpx deprecation warning)
- `.venv/bin/python scripts/verify_ledger_parity.py`: **`5 / 5 passed`**
- `npm run build` (Next.js 16.4.6 webpack): **`PASS` (`1.7s`)**
- `git diff --check`: **`PASS`**
- SQLite P0 invariants:
  - `mcts.sqlite` versions: `{"p0-v3"}` (`2,688` rows)
  - `budget > cash_available = 0`, `non-completed non-null ruin = 0`, `asset_sale_pct != 0 = 0`
  - `partial_component_only` with non-null `total_debt_usd = 0`
  - `restricted_cash_deducted = 1` on `unrestricted_reported = 0`
  - Cross-period `restricted_cash_date != cash_date = 0`
- **Known Limitations / Honest Disclosures**:
  - `JNJ` (`$35.799B` LT + `$8.852B` ST), `ARWR`, `CYRX`, `SRPT`, and `15` other issuers are conservatively classified as `partial_component_only` or `partial_lt_only` pending manual confirmation or broader XBRL aggregate tags.
  - Economic/cost splits in `data/verified_asset_rights.json` cover major flagship partnered/licensed programs; the `819` unverified and `133` partnered-unverified-split trials remain excluded until SEC filings confirm ownership and profit splits.
  - Round 5 UI redesign remains frozen and unstarted pending independent review of Round 4.1.

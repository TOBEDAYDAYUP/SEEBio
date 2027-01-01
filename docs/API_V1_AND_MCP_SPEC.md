# SEEBIO Read-Only API v1 & MCP Tool Specification

**Schema Version:** `1.0`  
**Status:** Read-Only Public Research Endpoints  
**Last Updated:** 2026-12-22

---

## 1. Governance, Rate Limits & Licensing Boundaries

- **Authentication:** Current v1 endpoints are read-only public research snapshots derived from SEC EDGAR, FDA Drugs@FDA / Purple Book / Orange Book, and ClinicalTrials.gov. API-key metering is recommended before high-volume commercial access.
- **Rate Limits:** Advisory header only (NOT enforced server-side): `X-RateLimit-Policy: advisory only (not enforced server-side); 60 req/min recommended per IP`. Responses are cached (`Cache-Control: public, max-age=300`).
- **MCP Status:** Draft JSON schemas only — no live MCP server endpoint is deployed yet.
- **Event Study Windows:** Complete 6 raw-return windows (`pre1d`, `pre5d`, `pre20d`, `post1d`, `post5d`, `post20d`) indexed strictly on the expected trading calendar (never compressing indices across missing trading bars; after-hours shifts `t0 + 1` on the expected calendar). Missing/halted endpoint windows return `null` with per-window `windowValidity` status/reasons and are excluded from distribution statistics (never `0`). Raw returns are never labeled excess returns unless a benchmark series is supplied.
- **Redistribution:** Derived summaries reference public U.S. government filings only. Market data quotes (`IEX`) and third-party commercial feeds (e.g., licensed options implied volatility, proprietary PDUFA calendars) are **NOT** redistributed.
- **Unavailable Paid Datasets:** Implied volatility (IV), real-time SIP order books, and licensed consensus analyst estimates are intentionally returned as `unavailable` rather than synthesized.

---

## 2. REST Endpoints

### `GET /api/v1/companies`
Returns SEC-anchored biopharma company metadata, cash filing dates, standalone quarterly operating cash flow with independent freshness fields (`ocfMethod`, `ocfIsStale`, `ocfAgeDays`, `ocfStaleQUsd`, `ocfStaleQPeriod`), single-period balance-sheet debt fields (`totalDebtUsd`, `debtDate`, `debtLtUsd`, `debtStUsd`, `debtCompleteness`, `debtMethod`, `debtIsStale`), explicit debt valuation-applicability fields (`debtFreshness`, `debtValuationEligible`, `debtValuationStatus`, `valuationDebtUsd`), and shares outstanding. Raw historical debt values are preserved for auditability, while only `complete` + `fresh` debt produces a non-null `valuationDebtUsd` (missing/stale/partial/unknown-freshness debt never defaults to `0`).

| Query Param | Type | Default | Description |
| --- | --- | --- | --- |
| `ticker` | string | `""` | Filter to exact ticker (case-insensitive, e.g., `TEVA`) |
| `format` | `"json"` \| `"csv"` | `"json"` | Output format (CSV matches JSON row count identically) |
| `limit` | integer (1–1000) | `100` | Maximum rows returned |

### `GET /api/v1/catalysts`
Returns strictly separated clinical & regulatory milestones (excluding `TERMINATED` and `WITHDRAWN` trials; isolating `SUSPENDED`).

| Query Param | Type | Default | Description |
| --- | --- | --- | --- |
| `ticker` | string | `""` | Exact ticker filter |
| `kind` | string | `""` | One of `primary_completion`, `expected_readout`, `company_guided`, `regulatory_decision`, `actual_results`, `suspended` |
| `hideInferred` | `"0"` \| `"1"` | `"0"` | Exclude model-inferred readout windows |
| `format` | `"json"` \| `"csv"` | `"json"` | Output format |
| `limit` | integer (1–2000) | `200` | Maximum rows returned |

### `GET /api/mcts/[symbol]`
Returns precomputed `p0-v4` simulation scenarios (`baseline`, `cost`, `delay`, `tight`) including `modelStatus`, `budgetBreakdown`, `excludedPrograms`, `rightsCoverage`, Wilson 95% confidence bounds, and null metrics for non-completed statuses.

### `GET /api/v1/companies/[id]/cash-runway`
Computes a 12-quarter forward cash budget (`base`, `bear` +20% burn / +6mo delay, `bull` -10% burn) and catalyst funding coverage matrix (`burnMode`, `minCashFloorM`). Excludes unused ATM/shelf capacity, stale OCF, and `annual_div4_proxy` from verified burn.

### `GET /api/v1/companies/[id]/ownership`
Returns the issuer's verified SEC economic-rights graph (`data/verified_asset_rights.json`), trial rights tier summary, and non-zero-value exclusion disclosure.

### `GET /api/v1/companies/[id]/history?as_of=YYYY-MM-DD`
Queries bitemporal Point-in-Time facts from additive `database/pit.sqlite` enforcing `effective_at`, `source_published_at`, and `valid_from`/`valid_to` boundaries with explicit `historicalCoverageGap` and `snapshotCaptureGap` disclosures.

### `GET /api/v1/trials/[id]/changes`
Returns `trial_versions` snapshots and structured non-causal `trial_diffs` records for an `NCT########` identifier from `database/pit.sqlite`.

### `GET /api/v1/sources`
Returns the live `source_registry` (commercial licensing matrix), PIT table counts, and open `data_quality_quarantine` summary.

### `POST /api/v1/scenarios/implied-probability`
Accepts `{ marketCapUsd, otherNetAssetValueUsd, targetSuccessValueUsd, targetFailureValueUsd, activeClinicalProgramCount?, historicalBaseRate? }` and returns deterministic market-implied PoS without silent clamping (`<0%` / `>100%` return `null` + diagnostics), multi-asset identifiability notice, and a 2D sensitivity surface.

---

## 3. MCP Tool JSON Schemas (Draft v1.0)

```json
{
  "tools": [
    {
      "name": "seebio_get_company_financials",
      "description": "Retrieve SEC-sourced cash, filing date, standalone quarterly OCF burn, debt, and share count for a covered biopharma ticker.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": { "type": "string", "description": "US stock ticker, e.g. SRPT or TEVA" }
        },
        "required": ["ticker"]
      }
    },
    {
      "name": "seebio_list_catalysts",
      "description": "List verified future clinical and regulatory milestones with provenance labels. Excludes terminated and withdrawn trials.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": { "type": "string" },
          "kind": {
            "type": "string",
            "enum": [
              "primary_completion",
              "expected_readout",
              "company_guided",
              "regulatory_decision",
              "actual_results",
              "suspended"
            ]
          },
          "hideInferred": { "type": "boolean", "default": false },
          "limit": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
        }
      }
    },
    {
      "name": "seebio_get_mcts_valuation",
      "description": "Retrieve p0-v2 stress-test scenarios separating spendable R&D cash from 10Y DCF valuation reward.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": { "type": "string" }
        },
        "required": ["ticker"]
      }
    }
  ]
}
```

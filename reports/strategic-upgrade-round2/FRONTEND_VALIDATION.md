# Round 2 Frontend Integration & Multi-Resolution Validation (R2-10)

> Verified live on **2026-12-31** against rebuilt local production server `http://localhost:3102` (origin confirmed by host browser log: `http://localhost:3102`, blocked origins: none).

## 1. Integrated Components (Wealthsimple × Linear Editorial Style)

1. **`components/CashBudgetPanel.tsx`** → `/api/v1/companies/[id]/cash-runway`
2. **`components/ImpliedPosPanel.tsx`** → `POST /api/v1/scenarios/implied-probability`
3. **`components/RightsAndCapitalPanel.tsx`** → `/api/v1/companies/[id]/ownership`, `/api/v1/companies/[id]/capital-structure`, `/api/v1/companies/[id]/history`
4. **`components/TrialHistoryPanel.tsx`** → `/api/v1/trials/[id]/changes` (embedded inside `components/Issuer.tsx` `Pipeline` tab)

All 3 Valuation & Forecast panels are placed inside calm collapsible `<details>` disclosures below the primary Valuation Brief so above-the-fold clarity stays preserved.

## 2. Live API Smoke Verification (`8 / 8` HTTP `200 OK`)

| Method | Endpoint | Result |
|---|---|---|
| `GET` | `/api/v1/companies/GILD/cash-runway` | `200`, `baseStatus=ok`, `schedLen=12` |
| `GET` | `/api/v1/companies/TEVA/capital-structure` | `200`, `active=1`, `hist=0`, `basic=1166826784`, `dil=1180000000` |
| `GET` | `/api/v1/companies/JNJ/ownership` | `200`, `verified=14`, `pitEv=17` |
| `GET` | `/api/v1/companies/GILD/history?as_of=2022-06-01&mode=PUBLIC_INFORMATION_AS_OF` | `200`, `rows=22`, `gap=False` |
| `GET` | `/api/v1/companies/GILD/history?as_of=2022-06-01&mode=SYSTEM_KNOWLEDGE_AS_OF` | `200`, `rows=0`, `gap=True` |
| `GET` | `/api/v1/trials/NCT06307652/changes` | `200`, `diffs=0`, `versions=1` |
| `POST` | `/api/v1/scenarios/implied-probability` | `200`, `impliedPos=0.421053`, `status=feasible` |
| `GET` | `/api/v1/sources` | `200`, `sources=9` |

## 3. Multi-Resolution Overflow Matrix (Subagent Browser Checks)

> Tested across `BMY`, `TEVA`, `MRNA`, `GILD` (expanded), `IONS`, `NSRX` on `http://localhost:3102`. All 24 viewport × ticker checks passed with `scrollWidth <= innerWidth` and `articleRight <= innerWidth`.

| Ticker | 1440×900 | 1920×1080 | 2560×1440 | 3840×2160 |
|---|---|---|---|---|
| **BMY** | PASS (`1440/1440`) | PASS (`1920/1920`) | PASS (`2560/2560`) | PASS (`3840/3840`) |
| **TEVA** | PASS (`1440/1440`) | PASS (`1920/1920`) | PASS (`2560/2560`) | PASS (`3840/3840`) |
| **MRNA** | PASS (`1440/1440`) | PASS (`1920/1920`) | PASS (`2560/2560`) | PASS (`3840/3840`) |
| **GILD** (expanded) | PASS (`1440/1440`) | PASS (`1920/1920`) | PASS (`2560/2560`) | PASS (`3840/3840`) |
| **IONS** | PASS (`1440/1440`) | PASS (`1920/1920`) | PASS (`2560/2560`) | PASS (`3840/3840`) |
| **NSRX** | PASS (`1440/1440`) | PASS (`1920/1920`) | PASS (`2560/2560`) | PASS (`3840/3840`) |

## 4. Interactive Verification (`GILD` + `NSRX`)

- **Forward Cash Budget (`GILD`)**: Starting Liquidity `$6.4B`, Quarterly Operating CF `$5B`, `Self-funded`, `2026-09-30 ytd_diff_9m_6m`, SVG curve + 6 milestone rows rendered.
- **Implied Clinical Success Probability (`GILD`)**: Clicked `Calculate implied probability` → rendered `78.4% implied`, `feasible`, `Upside: $61.87B`, `Downside: -$223.94B`, progress bar, `USER_ASSUMPTION`.
- **Economic Rights & Capital Structure (`GILD`)**: Tier B (`10-Q/EX-10.20`) & Tier C (`8-K`) rows rendered; Capital Structure showed `Basic shares: 1.24B`, `GAAP Diluted EPS shares: 1.24B`, `Econ. fully diluted: 1.24B`, `Post-fin. cash: $6.44B`, `Post-fin. debt: $26.23B`, `2 older historical XBRL instrument tags (< 2024-06-30) excluded`; switching PIT mode to `SYSTEM_KNOWLEDGE_AS_OF` at `2022-06-01` returned `"No facts visible on or before 2022-06-01 under SYSTEM_KNOWLEDGE_AS_OF."`
- **TrialHistoryPanel (`GILD` Pipeline)**: `NCT06630286` expanded cleanly showing `"1 snapshot captured since PIT tracking began (2026-12-18). No field changes recorded between snapshots yet."`
- **NSRX Typo Verification**: Bogus `$1.235B` revenue NOT displayed (`Pre-revenue or unreported`, cash `$1.24M` stale >180d paused).
- **Console / Hydration Errors**: `0`. (Expected `net::ERR_ABORTED` on canceled `/api/iex` fetches during navigation.)
- **Host-verified latest screenshot**: `/Users/tommy123/.gemini/antigravity/brain/b49703d3-efd8-4385-bd2d-926fd81dcd15/browser_evidence/fee1a5dd-eae2-4eaa-8d40-171b70fa98a0/final_step_45.png`.

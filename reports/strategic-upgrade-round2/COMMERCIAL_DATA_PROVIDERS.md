# Commercial Market Data Providers & Licensing Evaluation (R2-11)

> Verification date: **2026-12-31**. Every published figure below reflects publicly disclosed vendor pricing/licensing pages retrieved via web search during Round 2. Undisclosed commercial redistribution quotes are explicitly marked **`CONTACT SALES`**. No paid subscriptions or commercial redistribution contracts have been purchased.

## 1. Current Prototype Data Sources (Licensing Audit)

| Source | Current Role | Commercial Redistribution Status | Action Before Monetizing |
|---|---|---|---|
| **SEC EDGAR** | Financials, filings, EX-10 contracts | Allowed (U.S. public domain, declared User-Agent) | Keep as primary core |
| **ClinicalTrials.gov v2** | Clinical registry & status diffs | Allowed (U.S. public domain, attribution) | Keep as primary core |
| **FDA Drugs@FDA / Orange / Purple Book** | Approvals, pathways, exclusivity | Allowed (U.S. public domain, attribution) | Keep as primary core |
| **Yahoo Finance (unofficial)** | Daily EOD historical bars (`market.sqlite`) | **PROHIBITED** for commercial redistribution | **Replace before paid launch** |
| **Alpaca Market Data v2 (IEX)** | Live IEX quotes on production Vercel | **Requires commercial redistribution agreement review** | Confirm written vendor redistribution terms or swap |

## 2. Commercial Candidate Evaluation

| Vendor | Publicly Published Tier / Starting Commercial Cost | Historical EOD & Corporate Actions | Real-Time Feed / Display | Redistribution Terms | Undisclosed Quote |
|---|---|---|---|---|---|
| **Massive (formerly Polygon.io)** | Individual plans (up to ~$199/mo) prohibit redistribution. Business base tier requires sales quote; exchange add-ons published: **IEX ~$499/mo**, **Full Market Delayed ~$499/mo**, **Full Market RT ~$1,999/mo**, **Nasdaq Basic ~$1,999/mo**, **Cboe EDGX ~$1,999/mo**, **NYSE Imbalances ~$399/mo**. Qualifying startups may receive 25%+ first-year discount. | 20+ yrs EOD, minute aggs, splits/dividends, flat files | FMV / IEX / Delayed / SIP RT via add-ons | Requires Business/Enterprise agreement | Base Business & SIP Enterprise: **`CONTACT SALES`** (`sales@massive.com`) |
| **Tiingo** | Personal Starter $0, Power $30/mo ($300/yr). **Internal Commercial: $50/mo (~$499/yr)**. | Clean split/adj EOD + fundamentals add-ons | IEX / 24x5 consolidated feed | $50/mo covers internal team use **only**; public user display requires custom quote | External redistribution: **`CONTACT SALES`** |
| **Financial Modeling Prep (FMP)** | Personal Starter ~$19–$29/mo, Premium ~$49–$69/mo, Ultimate ~$99–$139/mo (non-commercial only). | Deep fundamentals, SEC statements, transcripts, EOD | Quotes / intraday on higher plans | Commercial/external display requires Enterprise contract | Commercial / redistribution: **`CONTACT SALES`** |
| **EODHD** | Personal ~$19.99–$99.99/mo (strictly non-commercial). | Broad global/US EOD + fundamentals | Delayed / limited RT | Exchange-reported B2B/startup plans mandatory for commercial display | Commercial / redistribution: **`CONTACT SALES`** |
| **Twelve Data** | Individual Basic–Grow (non-commercial). Business tiers (Venture / Enterprise) scaled by API credit budget. | Multi-asset EOD + intraday | REST / WebSocket RT | Business tier required for customer-facing display | External redistribution: **`CONTACT SALES`** |
| **Intrinio** | Personal ~$150/mo (non-commercial). **Startup ~$999/quarter** (phased); **Business ~$1,099/month** (billed quarterly, 4,000 req/min, 50+ yr EOD). | 50+ yr EOD + standardized fundamentals | EquitiesEdge / OptionsEdge | Display licenses & compliance bundled in commercial plans | Enterprise / custom ticks: **`CONTACT SALES`** |
| **Databento** | Usage-based historical (**US Equities from ~$0.40/GB**); live subscriptions + transparent exchange pass-through fees. | Institutional L1/L2/L3 tick & bars | Direct venue live streams | Vendor of Record automates exchange reporting (internal vs external fees) | External display fee schedule: **`CONTACT SALES`** |
| **Nasdaq Data Link** | Dataset-by-dataset licensing (e.g., Sharadar Core US EOD & fundamentals). | Institutional-grade point-in-time Sharadar EOD/fundamentals | Separate exchange streaming agreements | Custom enterprise agreement required for redistribution | Commercial redistribution: **`CONTACT SALES`** |

## 3. Illustrative Vendor Cost Scenarios (Pre-Negotiation Planning Budget)

> Planning table separates **published reference add-on/flat rates** from **`CONTACT SALES`** items — never treats personal plans as legally reusable for paying customers.

| Active Paying Users | Recommended Minimum Stack | Fixed Reference Vendor Cost (Published Only) | Variable / Exchange Fees | Total Monthly Est. |
|---:|---|---:|---|---|
| **100** | Tiingo Internal ($50/mo for research only) **or** Intrinio Startup (~$333/mo) / Massive Business + Delayed ($499/mo + base quote) | **$333–$499/mo** (excl. base quote) | **`CONTACT SALES`** for redistribution addendum | **`CONTACT SALES`** |
| **500** | Intrinio Business (~$1,099/mo) **or** Massive Business + IEX ($499/mo + base quote) | **$499–$1,099/mo** (excl. base quote) | Exchange non-pro/pro subscriber reporting | **`CONTACT SALES`** |
| **1,000** | Massive Business + Full Market Delayed ($499/mo) or RT ($1,999/mo) + SEC EDGAR own pipeline | **$499–$1,999/mo** (excl. base quote) | Display fees per exchange agreement | **`CONTACT SALES`** |
| **5,000** | Enterprise contract (Massive SIP / Intrinio Enterprise / Nasdaq Data Link Sharadar PIT) | **`CONTACT SALES`** | Per-user exchange fees / SLA | **`CONTACT SALES`** |

## 4. Recommended Migration Path

1. **Keep SEC EDGAR + ClinicalTrials.gov + FDA free public pipelines** as SEE BIO's differentiated moat (no licensing burden for core clinical-financial intelligence).
2. **Pre-revenue / Private Beta**: Keep Yahoo Finance strictly flagged `ACTIVE_INTERNAL_ONLY` in `pit.sqlite` `source_registry`; request written startup quotes from **Massive (`sales@massive.com`)**, **Intrinio**, and **Tiingo** in parallel.
3. **Paid Launch Gate**: Replace Yahoo Finance daily bar ingestion (`scripts/daily.py`) with a **licensed redistribution vendor** (e.g., Massive Delayed/IEX or Intrinio Startup) and drop in a single adapter preserving `market.sqlite` `(ticker, date, open, high, low, close, volume)`.

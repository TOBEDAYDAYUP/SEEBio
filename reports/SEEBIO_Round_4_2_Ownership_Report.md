# SEEBIO Round 4.2 — Targeted Ownership Integrity Fix Report

- **Branch**: `fix/second-review-r01-r12` (PR #1 — `HOLD / DO NOT MERGE`)
- **Model Version**: `p0-v3` → **`p0-v4`**
- **Registry Version**: `data/verified_asset_rights.json` `v1.0` → **`v2.0`**
- **Scope**: R4.2-01 (Python/TS Ownership Parity), R4.2-02 (Economic Rights Evidence Tiers), R4.2-03 (Primary Source Traceability)
- **Out of Scope / Unchanged**: Debt completeness, restricted cash integrity, event study calendar boundary, Round 5 UI redesign (frozen), `main` branch, production deployment.

---

## 1. Seven Required Round 4.2 Statistics

| # | Metric | Value | Notes |
|---|--------|-------|-------|
| 1 | **Verified Economic Rights** | **22 trials** (6 unique ticker-assets; 22 active non-PK) | Only tier eligible for default valuation; 100% backed by primary SEC 10-K/10-Q/20-F archive URL + accession + section |
| 2 | **Verified Asset Association Only** | **801 trials** (424 unique ticker-assets; 681 active non-PK) | Clinical info retained; excluded from default verified valuation (`economicShare = null`, `costShare = null`) |
| 2b | **Inferred Sponsor Association Only (`orgStudyId`)** | **83 trials** (110 unique ticker-assets; 62 active non-PK) | e.g., Novo Nordisk `NN*` orgStudyId-only matches; excluded from default valuation |
| 3 | **Unknown Economic Rights** | **1068 trials** (1102 unique ticker-assets; 1002 active non-PK) | Includes unverified external industry collaborations (`partnered_unverified_split`) |
| 4 | **Default Valuation Excluded** | **2090 / 2112 trials** | Includes 138 comparator/background/third-party/no-drug trials + all unverified tiers. **Exclusion does NOT imply zero asset value.** |
| 5 | **Active Non-PK Valuation Coverage Rate** | **1.17%** (22 / 1886 active non-PK trials) | Per-company coverage exposed in `rightsCoverage` (SQLite, API, UI) |
| 6 | **Companies Affected (`p0-v3` → `p0-v4`)** | **309 tickers** | Full baseline status transitions: `completed` 77 → 4; `unverified_pipeline_rights` 0 → 305 |
| 7 | **Python / TypeScript Parity Discrepancies** | **0** (of **2,149** cases: 37 adversarial synthetic + 2,112 real trials) | Enforced by `scripts/verify_ownership_parity.py` & `tests/test_r42_ownership_parity.py` |

> **Important Note on Additional Bug Caught During Audit (`MRNA`):**
> `strip_dose_and_route()` in `scripts/enrich-trials-ownership.py` previously stripped trailing digits from any string containing `[a-z]{4,}`, turning 4-letter codes like `mRNA-4157` into bare `mrna` and causing **25 unrelated Moderna vaccine trials** (`mRNA-1273`, `mRNA-1010`, `mRNA-3927`, etc.) to falsely match `intismeran`. Fixed to preserve digits in hyphenated and short-prefix codes (`(?<![a-z0-9-])\d+` with `[a-z]{6,}` guard). `MRNA` now matches strictly the **2** verified `mRNA-4157` trials (`NCT03313778`, `NCT03897881`).

---

## 2. Five ChatGPT-Flagged Cases — Before vs. After

| Ticker | Asset | NCT | Phase | Before (`p0-v3`) | After (`p0-v4`) | Filing Evidence |
|--------|-------|-----|-------|------------------|-----------------|-----------------|
| JNJ | `jnj-79635322` | `NCT07258511` | PHASE3 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `asset_association_sponsor_code` econ=`None` | Sponsor code only (no filing economic split) |
| JNJ | `jnj-79635322` | `NCT07518186` | PHASE3 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `asset_association_sponsor_code` econ=`None` | Sponsor code only (no filing economic split) |
| JNJ | `jnj-79635322` | `NCT07903272` | PHASE3 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `asset_association_sponsor_code` econ=`None` | Sponsor code only (no filing economic split) |
| JNJ | `jnj-81201887` | `NCT06635148` | PHASE2, PHASE3 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `asset_association_sponsor_code` econ=`None` | Sponsor code only (no filing economic split) |
| TEVA | `tev-56248` | `NCT06052267` | PHASE3 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `asset_association_sponsor_code` econ=`None` | Sponsor code only (no filing economic split) |
| TEVA | `tev-53408` | `NCT06625177` | PHASE1 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `unverified_encumbered_rights` econ=`None` | ACC `0000818686-26-000006` |
| TEVA | `tev-53408` | `NCT06807463` | PHASE2 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `unverified_encumbered_rights` econ=`None` | ACC `0000818686-26-000006` |
| TEVA | `tev-53408` | `NCT07920211` | PHASE2, PHASE3 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `unverified_encumbered_rights` econ=`None` | ACC `0000818686-26-000006` |
| TEVA | `emrusolmin` | `NCT06568237` | PHASE2 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `unverified_encumbered_rights` econ=`None` | ACC `0000818686-26-000006` |
| TEVA | `emrusolmin` | `NCT07197866` | PHASE2 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `unverified_encumbered_rights` econ=`None` | ACC `0000818686-26-000006` |
| TEVA | `emrusolmin` | `NCT07674940` | PHASE1 | elig=True `verified_sponsor_code` econ=1.0 src=`None` | elig=False `verified_asset_association` / `unverified_encumbered_rights` econ=`None` | ACC `0000818686-26-000006` |

---

## 3. Verified Economic Rights Registry (`v2.0` — 11 Entries, Zero Generic CIK Links)

| Ticker | Asset | Status | Econ Share | Cost Share | Territory | Filing Date | Accession | Section |
|--------|-------|--------|------------|------------|-----------|-------------|-----------|---------|
| `JNJ` | `ibrutinib` | `co_commercialized_verified` | 0.5 | 0.6 | Worldwide (oncology and non-I&I/non-psychiatric indications) | 2026-02-20 | `0001551152-26-000008` | ABBV FY2025 Form 10-K, Part II Item 8, Note 6 (Collaborations — Collaboration with Janssen Biotech, Inc.); cross-confirmed in JNJ FY2025 Form 10-K (0000200406-26-000016, Note 1) |
| `ABBV` | `ibrutinib` | `co_commercialized_verified` | 0.5 | 0.4 | Worldwide (oncology and non-I&I/non-psychiatric indications) | 2026-02-20 | `0001551152-26-000008` | ABBV FY2025 Form 10-K, Part II Item 8, Note 6 (Collaborations — Collaboration with Janssen Biotech, Inc.); cross-confirmed in JNJ FY2025 Form 10-K (0000200406-26-000016, Note 1) |
| `JNJ` | `cilta-cel` | `co_developed_verified` | 0.5 | 0.5 | Worldwide ex-Greater China (50% JNJ / 50% LEGN; Greater China is 30% JNJ / 70% LEGN) | 2026-03-10 | `0001801198-26-000008` | LEGN FY2025 Form 20-F, Item 4.B Business Overview (Collaboration and License Agreement with Janssen Biotech, Inc.); cross-confirmed in JNJ FY2025 Form 10-K (0000200406-26-000016, Note 1) |
| `LEGN` | `cilta-cel` | `co_developed_verified` | 0.5 | 0.5 | Worldwide ex-Greater China (50% LEGN / 50% JNJ; Greater China is 70% LEGN / 30% JNJ) | 2026-03-10 | `0001801198-26-000008` | LEGN FY2025 Form 20-F, Item 4.B Business Overview (Collaboration and License Agreement with Janssen Biotech, Inc.); cross-confirmed in JNJ FY2025 Form 10-K (0000200406-26-000016, Note 1) |
| `MRK` | `intismeran` | `co_developed_verified` | 0.5 | 0.5 | Worldwide | 2026-11-04 | `0000310158-26-000248` | MRK Q3 2026 Form 10-Q, Part I Item 1, Note 3 (Collaborative Arrangements — Moderna, Inc.) |
| `MRNA` | `intismeran` | `co_developed_verified` | 0.5 | 0.5 | Worldwide | 2026-11-06 | `0001682852-26-000197` | MRNA Q3 2026 Form 10-Q, Part I Item 1, Note 5 (Collaboration Agreements — Merck Individualized Neoantigen Therapy) |
| `BMY` | `pumitamig` | `co_developed_verified` | 0.5 | 0.5 | Worldwide | 2026-10-29 | `0000014272-26-000024` | BMY Q3 2026 Form 10-Q, Part I Item 1, Note 3 (Alliances — BioNTech); 50:50 development & manufacturing cost split cross-confirmed in BNTX FY2025 Form 20-F (0001776985-26-000017, Item 5) |
| `BNTX` | `pumitamig` | `co_developed_verified` | 0.5 | 0.5 | Worldwide | 2026-03-10 | `0001776985-26-000017` | BNTX FY2025 Form 20-F, Item 5 Operating and Financial Review and Prospects (Revenues from Out-Licensing — BMS Collaboration) |
| `AMGN` | `romosozumab` | `co_commercialized_verified` | 0.5 | 0.5 | Worldwide (UCB leads most of Europe; Amgen leads US and rest of world) | 2026-02-13 | `0000318154-26-000010` | AMGN FY2025 Form 10-K, Part I Item 1 Business (Collaborations — UCB) |
| `BMY` | `milvexian` | `co_developed_verified` | 0.5 | 0.5 | Worldwide | 2026-02-11 | `0000014272-26-000004` | BMY FY2025 Form 10-K, Part II Item 8, Note 3 (Alliances — Janssen) |
| `JNJ` | `milvexian` | `co_developed_verified` | 0.5 | 0.5 | Worldwide | 2026-02-11 | `0000014272-26-000004` | BMY FY2025 Form 10-K, Part II Item 8, Note 3 (Alliances — Janssen) |

### Downgraded / Newly Documented Unverified Entries (45 entries — all `economicShare = null`, `costShare = null`)

All legacy `verified_wholly_owned` assumptions without explicit unencumbered rights disclosures, approximated royalty proxies (`0.85`/`0.88`/`0.75`), asymmetric/sliding-scale collaborations, and newly discovered TEVA encumbered assets (`tev-53408` Royalty Pharma `$500M` funding + royalty; `emrusolmin`/`tev-56286` MODAG license + royalty; `duvakitug` Blackstone `$400M` funding + royalty) were downgraded to `evidenceStatus = "unverified"`, `rightsEvidenceTier = "verified_asset_association"`.

| Ticker | Asset | Ownership Status | Partner | Filing / Rationale |
|--------|-------|------------------|---------|--------------------|
| `TEVA` | `tev-53408` | `unverified_encumbered_rights` | Royalty Pharma | `0000818686-26-000006` — Downgraded to unverified: Royalty Pharma provides up to $500M R&D funding ($75M initial + $425M option) in exchange for 100%-130% approval milestone plus undisclosed commercial royalties; net economic/cost shares cannot be verified as 100%. |
| `TEVA` | `emrusolmin` | `unverified_encumbered_rights` | MODAG GmbH | `0000818686-26-000006` — Downgraded to unverified: exclusive global license from MODAG GmbH carries undisclosed commercial milestones and royalties (note: MSA Phase 2 discontinued Nov 2, 2026). |
| `TEVA` | `duvakitug` | `unverified_encumbered_rights` | Sanofi (SNY) / Blackstone Life Sciences | `0000818686-26-000006` — Downgraded from prior 0.5/0.5 claim: Sanofi split is 50/50 only in major markets (other markets royalty-bearing) AND March 3, 2026 Blackstone Life Sciences $400M R&D funding agreement adds undisclosed commercial royalties and approval milestone on Teva's share. |
| `SNY` | `duvakitug` | `unverified_economic_split` | Teva Pharmaceutical (TEVA) | `0001628280-26-008403` — Downgraded to unverified: non-major markets are subject to an undisclosed royalty arrangement rather than a flat global 50/50 split. |
| `JNJ` | `daratumumab` | `unverified_royalty_burden` | Genmab (GMAB) | `0000200406-26-000016` — Downgraded from prior 0.85 proxy: royalty rate to Genmab is tiered from 12% to 20% of total net sales; 0.85 was an unverified fixed approximation. |
| `JNJ` | `amivantamab` | `unverified_royalty_burden` | Genmab (GMAB) (DuoBody platform royalty) | `0001434265-26-000014` — Downgraded from prior 1.0 wholly-owned claim: Genmab FY2025 Form 20-F confirms RYBREVANT/amivantamab is a Genmab-partnered/royalty-bearing product without an exact JNJ unencumbered economic share disclosed in JNJ 10-K. |
| `JNJ` | `teclistamab` | `unverified_royalty_burden` | Genmab (GMAB) (DuoBody platform royalty) | `0001434265-26-000014` — Downgraded from prior 1.0 wholly-owned claim: Genmab FY2025 Form 20-F confirms TECVAYLI/teclistamab is a Genmab-partnered/royalty-bearing product without an exact JNJ unencumbered economic share disclosed in JNJ 10-K. |
| `JNJ` | `lazertinib` | `unverified_royalty_burden` | Yuhan Corporation | `0000200406-26-000016` — Downgraded from prior 0.85 proxy: exact Yuhan royalty percentage and territory split terms are not disclosed in JNJ FY2025 Form 10-K. |
| `JNJ` | `icotrokinra` | `unverified_royalty_burden` | Protagonist Therapeutics (PTGX) | `0000200406-26-000016` — Downgraded from prior 0.85 proxy: JNJ FY2025 Form 10-K does not disclose exact Protagonist royalty/milestone terms. |
| `JNJ` | `seltorexant` | `unverified_economic_rights` | Minerva Neurosciences (royalty interest) | none — Downgraded from prior 0.88 proxy: seltorexant is absent from JNJ FY2025 Form 10-K and Q3 2026 Form 10-Q; 0.88 was an unverified royalty proxy. |
| `JNJ` | `nipocalimab` | `unverified_economic_rights` | — | `0000200406-26-000016` — Downgraded from prior 1.0 wholly-owned claim: filing mentions product/Momenta acquisition history without disclosing unencumbered 100% net economic/royalty-free rights terms. |
| `JNJ` | `guselkumab` | `unverified_economic_rights` | — | `0000200406-26-000016` — Downgraded from prior 1.0 wholly-owned claim: filing does not verify absence of third-party royalties or encumbrances (e.g., legacy antibody platform obligations). |
| `JNJ` | `apalutamide` | `unverified_economic_rights` | — | `0000200406-26-000016` — Downgraded from prior 1.0 wholly-owned claim: commercial product mention and Aragon subsidiary reference do not explicitly verify absence of residual royalties or third-party economic claims. |
| `JNJ` | `esketamine` | `unverified_economic_rights` | — | `0000200406-26-000016` — Downgraded from prior 1.0 wholly-owned claim: product mention alone does not disclose unencumbered 100% net economic rights. |
| `JNJ` | `tar-210` | `unverified_economic_rights` | — | none — Downgraded from prior 1.0 wholly-owned claim: TAR-210 and TARIS Biomedical are absent from JNJ FY2025 Form 10-K and Q3 2026 Form 10-Q. |
| `PFE` | `enfortumab vedotin` | `unverified_economic_split` | Astellas Pharma | `0000078003-26-000026` — Downgraded from prior 0.5/0.5 claim: US parties bear their own sales-organization costs separately and ex-US uses mixed cost/profit-share and royalty approximation; exact global R&D costShare % is not stated. |
| `PFE` | `rimegepant` | `unverified_economic_rights` | — | `0000078003-26-000026` — Downgraded from prior 1.0 wholly-owned claim: filing does not verify absence of legacy Biohaven/BMS royalty obligations. |
| `REGN` | `dupilumab` | `unverified_economic_split` | Sanofi (SNY) | `0000872589-26-000034` — Downgraded from prior flat 0.5/0.5 claim: US profits are 50/50 but ex-US uses a 65/35 to 55/45 sliding scale, and FY2025 10-K discloses Sanofi funds 80%-100% upfront development costs with a 20% profit-share clawback balance. |
| `SNY` | `dupilumab` | `unverified_economic_split` | Regeneron (REGN) | `0001628280-26-008403` — Downgraded from prior flat 0.5/0.5 claim: ex-US profit share slides 65/35 to 55/45 with additional development-balance profit-share recoupment (capped at 20% of REGN share). |
| `REGN` | `itepekimab` | `unverified_economic_split` | Sanofi (SNY) | `0000872589-26-000034` — Downgraded from prior flat 0.5/0.5 claim: subject to Sanofi collaboration sliding-scale profit split and development-balance recoupment; multiple indications discontinued in 2026. |
| `SNY` | `itepekimab` | `unverified_economic_split` | Regeneron (REGN) | `0001628280-26-008403` — Downgraded from prior flat 0.5/0.5 claim: subject to Sanofi/Regeneron development-balance recoupment and non-flat commercial terms. |
| `REGN` | `cemiplimab` | `unverified_royalty_burden` | Sanofi (SNY) / BMS / Ono | `0000872589-26-000034` — Downgraded from prior 1.0 wholly-owned claim: Regeneron pays royalties on global net sales to Sanofi (exact rate undisclosed in Q3 2026 10-Q snippet) plus 2.5% BMS/Ono patent royalties through 2026. |
| `BMY` | `xanomeline-trospium` | `unverified_economic_rights` | Zai Lab | `0000014272-26-000004` — Downgraded from prior 1.0 wholly-owned claim: COBENFY has a Zai Lab Greater China partnership and filing does not state exact unencumbered worldwide economic rights percentage. |
| `BMY` | `nivolumab` | `unverified_royalty_burden` | Ono Pharmaceutical | `0000014272-26-000004` — Downgraded from prior 1.0 wholly-owned claim: Ono retains Japan/South Korea/Taiwan rights plus 4% North America and 15% ROW royalties (and 50/50 combination / 80/20 mono splits in Ono territory). |
| `BMY` | `ipilimumab` | `unverified_economic_split` | Ono Pharmaceutical | `0000014272-26-000004` — Downgraded from prior 1.0 wholly-owned claim: BMS and Ono jointly develop and commercialize Yervoy in Japan, South Korea, and Taiwan (50/50 combos, 80/20 mono). |
| `SRPT` | `delandistrogene moxeparvovec` | `unverified_economic_split` | Roche | `0001193125-26-084144` — Downgraded from prior 0.75/0.5 proxy: 0.75 was a blended approximation; Roche ex-US royalty tiers are based on average manufacturing cost and undisclosed as a fixed percentage. |
| `LLY` | `lebrikizumab` | `unverified_royalty_burden` | Almirall / Roche | `0000059478-26-000108` — Downgraded from prior 0.75/0.75 proxy: Roche receives high-single-digit to high-teens worldwide royalties plus up to $900M milestones, and Almirall holds European dermatology rights (low-double-digit to low-twenties royalties to Lilly). |
| `LLY` | `orforglipron` | `unverified_royalty_burden` | Chugai Pharmaceutical | `0000059478-26-000108` — Downgraded from prior 1.0 wholly-owned claim: Chugai receives tiered worldwide royalties from mid-single digits to low teens on net sales. |
| `LLY` | `retatrutide` | `unverified_economic_rights` | — | `0000059478-26-000013` — Downgraded from prior 1.0 wholly-owned claim: pipeline table listing does not explicitly disclose unencumbered 100% economic/royalty-free rights. |
| `LLY` | `eloralintide` | `unverified_economic_rights` | — | `0000059478-26-000013` — Downgraded from prior 1.0 wholly-owned claim: pipeline table listing does not explicitly disclose unencumbered 100% economic/royalty-free rights. |
| `LLY` | `donanemab` | `unverified_economic_rights` | — | `0000059478-26-000013` — Downgraded from prior 1.0 wholly-owned claim: pipeline listing does not explicitly verify unencumbered 100% economic rights. |
| `LLY` | `mirikizumab` | `unverified_economic_rights` | — | `0000059478-26-000013` — Downgraded from prior 1.0 wholly-owned claim: pipeline listing does not explicitly verify unencumbered 100% economic rights. |
| `LLY` | `lepodisiran` | `unverified_economic_rights` | — | `0000059478-26-000013` — Downgraded from prior 1.0 wholly-owned claim: pipeline listing does not explicitly verify absence of third-party license/royalty obligations. |
| `AMGN` | `tezepelumab` | `unverified_economic_split` | AstraZeneca (AZN) | `0000318154-26-000010` — Downgraded from prior flat 0.5/0.5 claim: global costs/profits/losses are shared equally ONLY after payment by AstraZeneca of a mid-single-digit royalty to Amgen; exact net effective share is not fixed at 0.50. |
| `AZN` | `tezepelumab` | `unverified_economic_split` | Amgen (AMGN) | `0000318154-26-000010` — Downgraded from prior flat 0.5/0.5 claim: global profits are split 50/50 only after AstraZeneca pays a mid-single-digit royalty to Amgen. |
| `AMGN` | `maridebart cafraglutide` | `unverified_economic_rights` | — | `0000318154-26-000010` — Downgraded from prior 1.0 wholly-owned claim: pipeline mention does not verify unencumbered 100% economic rights. |
| `AMGN` | `olpasiran` | `unverified_royalty_burden` | Arrowhead Pharmaceuticals | `0000318154-26-000010` — Downgraded from prior 1.0 wholly-owned claim: in-licensed from Arrowhead with undisclosed milestone/royalty terms. |
| `RVMD` | `daraxonrasib` | `unverified_encumbered_rights` | Royalty Pharma / BeOne Medicines | `0001193125-26-447253` — Downgraded from prior 1.0 wholly-owned claim: Royalty Pharma purchased tiered royalty rights on worldwide RMC-6236 net sales ($500M+ funded) AND August 2026 BeOne Medicines agreement grants exclusive rights in select Asian markets. |
| `RVMD` | `zoldonrasib` | `unverified_encumbered_rights` | Royalty Pharma / BeOne Medicines | `0001193125-26-447253` — Downgraded from prior 1.0 wholly-owned claim: subject to conditional Royalty Pharma tiered worldwide royalty AND August 2026 BeOne Medicines regional rights in select Asian markets. |
| `RVMD` | `elironrasib` | `unverified_encumbered_rights` | BeOne Medicines | `0001193125-26-447253` — Downgraded from prior 1.0 wholly-owned claim: August 2026 BeOne Medicines agreement grants exclusive development and commercialization rights to elironrasib in select Asian markets. |
| `AZN` | `durvalumab` | `unverified_economic_rights` | — | `0001104659-26-019130` — Downgraded from prior 1.0 wholly-owned claim: filing does not explicitly verify unencumbered 100% economic/royalty-free rights. |
| `AZN` | `osimertinib` | `unverified_economic_rights` | — | `0001104659-26-019130` — Downgraded from prior 1.0 wholly-owned claim: filing does not explicitly verify unencumbered 100% economic/royalty-free rights. |
| `MRK` | `pembrolizumab` | `unverified_royalty_burden` | Alteogen Inc. (SC formulation) | `0000310158-26-000063` — Downgraded from prior 1.0 wholly-owned claim: no explicit filing affirmation of unencumbered 100% economic rights; SC pembrolizumab carries Alteogen milestone/royalty obligations. |
| `NVS` | `fingolimod` | `unverified_economic_rights` | — | none — Downgraded from prior 1.0 wholly-owned claim: legacy generic CIK browse link replaced; exact unencumbered economic rights citation not verified in current filing review. |
| `TAK` | `bortezomib` | `unverified_economic_rights` | — | none — Downgraded from prior 1.0 wholly-owned claim: legacy generic CIK browse link replaced; exact unencumbered economic rights citation not verified in current filing review. |

---

## 4. Per-Company Valuation Impact (`p0-v3` → `p0-v4`, Baseline Scenario)

Total companies with status, program-count, or MCTS valuation change: **309**. Key issuers shown below (complete machine-readable list in `reports/round_4_2_summary.json`):

| Ticker | Status Before | Status After | Programs | MCTS Before | MCTS After | Verified/Active Non-PK |
|--------|---------------|--------------|----------|-------------|------------|------------------------|
| **ABBV** | `completed` | `unverified_pipeline_rights` | 10 → 0 | $17,373.9M | N/A (excluded) | 0/30 (0.0%) |
| **AMGN** | `completed` | `unverified_pipeline_rights` | 12 → 0 | $19,987.2M | N/A (excluded) | 0/30 (0.0%) |
| **BMY** | `completed` | `completed` | 8 → 1 | $12,661.3M | $944.5M | 4/30 (13.3%) |
| **JNJ** | `completed` | `completed` | 13 → 2 | $19,113.7M | $2,111.2M | 2/30 (6.7%) |
| **LLY** | `completed` | `unverified_pipeline_rights` | 10 → 0 | $7,609.6M | N/A (excluded) | 0/30 (0.0%) |
| **MRK** | `completed` | `completed` | 15 → 1 | $20,211.3M | $944.5M | 2/30 (6.7%) |
| **MRNA** | `completed` | `completed` | 4 → 1 | $7,952.0M | $204.2M | 2/29 (6.9%) |
| **PFE** | `completed` | `unverified_pipeline_rights` | 8 → 0 | $-740.8M | N/A (excluded) | 0/30 (0.0%) |
| **REGN** | `completed` | `unverified_pipeline_rights` | 8 → 0 | $11,190.1M | N/A (excluded) | 0/30 (0.0%) |
| **RVMD** | `completed` | `unverified_pipeline_rights` | 3 → 0 | $-165.6M | N/A (excluded) | 0/15 (0.0%) |
| **SRPT** | `completed` | `unverified_pipeline_rights` | 6 → 0 | $1,783.1M | N/A (excluded) | 0/12 (0.0%) |
| **TEVA** | `completed` | `unverified_pipeline_rights` | 5 → 0 | $3,211.0M | N/A (excluded) | 0/8 (0.0%) |

*Plus **297** additional tickers transitioning from `completed` (under old sponsor-code/FDA-applicant defaults) to `unverified_pipeline_rights` (see `reports/round_4_2_summary.json`).*

---

## 5. Automated Verification Summary

| Check | Result |
|-------|--------|
| `npx next typegen && npm run check` | **0 TypeScript errors** |
| `node --experimental-strip-types --test tests/*.test.ts` | **89 / 89 PASS** |
| `.venv/bin/python -m pytest -q tests/` | **46 / 46 PASS** |
| `python3 scripts/verify_ledger_parity.py` | **5 / 5 PASS** |
| `python3 scripts/verify_ownership_parity.py` | **0 discrepancies / 2,149 cases** (37 synthetic + 2,112 real trials); ChatGPT `TEV-53408` repro fixed (`unverified_pipeline_rights`, `programs=0`, `pipelineMctsMeanUsd=null`) |
| `npm run build` | **PASS** (`next build --webpack`) |
| `git diff --check` | **PASS** |

---

## 6. Deliverables & Preview Status

- `data/verified_asset_rights.json` (`v2.0`)
- `database/trials.sqlite` (re-audited with v2.0 registry + code-strip bug fix)
- `database/mcts.sqlite` (`p0-v4`, 2,688 records, `rights_coverage_json` column added)
- `reports/pipeline_ownership_audit.csv` (2,112 rows with full tier/provenance columns)
- `reports/round_4_2_summary.json`
- `scripts/verify_ownership_parity.py`
- `tests/r42-ownership-parity.test.ts`, `tests/test_r42_ownership_parity.py`
- **Preview Deployment**: Pending commit & push (updated in PR #1 comment once READY).

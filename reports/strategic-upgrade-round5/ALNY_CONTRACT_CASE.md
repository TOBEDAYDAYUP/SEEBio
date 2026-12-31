# ALNY — Zilebesiran (AGT01-RVR) Real Contract Case Study

- **Generated**: 2026-12-31T23:14:56+00:00
- **Counterparty**: F. Hoffmann-La Roche Ltd.
- **Primary Filing**: [Form 8-K (2023-07-26)](https://www.sec.gov/Archives/edgar/data/1178670/000119312523194715/d448801d8k.htm) (`0001193125-23-194715`)
- **Latest Periodic Cross-Check**: `0001178670-26-000076` (2026-09-30) — Note: `COLLABORATIONS` (https://www.sec.gov/Archives/edgar/data/1178670/000117867026000076/R12.htm)

## 1. Original Agreement Summary
Joint global development and commercialization collaboration for **zilebesiran** (`ALN-AGT01 RVR`), Alnylam's investigational siRNA therapeutic targeting liver-expressed angiotensinogen for **hypertension**. Round 4 boilerplate drug matches (`ONPATTRO, GIVLAARI, OXLUMO, AMVUTTRA`) are confirmed excluded.

## 2. Evidence Index
- `ev:ALNY:zilebesiran:8k` — Form 8-K Item 1.01 (`0001193125-23-194715`, SHA `d3de620abcd2b306`)
- `ev:ALNY:zilebesiran:latest_q` — Latest 10-Q Collaboration footnote excerpt: _ a Collaboration and License Agreement, or the Roche Agreement, with F. Hoffmann-La Roche Ltd. and Genentech, Inc., or, collectively, Roche, pursuant to which we and Roche established a worldwide, strategic collaboration for the joint development of zilebesiran. Zilebesiran is our investigational small interfering RNA, or siRNA, therapeutic targeting liver-expressed angiotensinogen, which is currently in Phase 3 clinical development for the treatment of hypertension. Under the Roche Agreement, w_

## 3. Territory Map
| Canonical Region(s) | Contractual Territory | Rights Holder | Interest Type |
| :--- | :--- | :--- | :--- |
| `US` | Shared Territory | ALNY / Roche | **50/50 Profit & Loss Sharing** |
| `CA, EU, UK, OTHER_EUROPE, CN, HK_MO_TW, JP, ROW` | Roche Territory (`WORLDWIDE_EX_US`) | Roche (ex-US exclusive) | **Low double-digit royalties to ALNY** |

## 4. Commercial Rights Graph
`ALNY` ↔ `zilebesiran` ↔ `Roche`:
- **U.S.**: Co-commercialization / **50% profit share / 50% loss share** (NOT 50% of Net Sales!)
- **Ex-U.S.**: Roche exclusive commercialization; ALNY receives tiered royalties ("low double-digit").
- **Global Approval Dev Costs**: **40% ALNY / 60% Roche** (explicitly distinct from 50/50 US P&L!).

## 5. Economic Waterfall (Illustrative $1B US Gross / $500M ex-US Net)
- **US**: Gross `$1,000M` → 20% GTN → Net `$800M` − COGS `$80M` − Comm `$220M` = Eligible Profit `$500M` × **50%** = `$250M` ALNY share − 40% × `$100M` shared dev (`$40M`) = **`$210M` pre-tax**.
- **Ex-US**: Net `$500M` × `[10%, 14%]` indicative range = **`$50M–$70M` royalty** (exact % undisclosed).

## 6. Unknown Terms
- Exact numeric ex-U.S. royalty tier percentages and sales thresholds (`"low double-digit"` only).
- Potential sales/regulatory milestone schedule breakdown beyond upfront `$310M`.

## 7. Scenario Assumptions
- Illustrative ex-US range `[10%, 14%]` tagged `ESTIMATED_RANGE` (never labeled `CONTRACT_DISCLOSED`).

## 8. Legacy Model Comparison
Legacy scalar MCTS **rejected** `ALNY/zilebesiran` because a single scalar `economicShare = 0.50` across worldwide sales would overstate ex-U.S. economics (~3.5×–5× above low double-digit royalties!).

## 9. Regional Model Comparison
Regional model prices **US at 50% of Eligible Profit** minus 40% global approval dev costs and **ex-U.S. at royalty range** — **zero double counting** and **zero artificial overstatement**.

## 10. Valuation Eligibility
- **US leg**: **`VERIFIED` (`CONTRACT_DISCLOSED`)** for regional deterministic waterfall.
- **Ex-US leg**: **`PARTIAL` (`ESTIMATED_RANGE`)** — requires user royalty assumption for exact point value.
- **Global Scalar MCTS**: Remains **excluded** (scalar compatibility check returns `false`).

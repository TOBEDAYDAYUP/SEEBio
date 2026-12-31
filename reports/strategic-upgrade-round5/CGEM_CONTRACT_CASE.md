# CGEM — CLN-081 / TAS6417 (Zipalertinib) Real Contract Case Study

- **Generated**: 2026-12-31T23:14:56+00:00
- **Counterparty**: Taiho Oncology, Inc.
- **Primary Filing**: [Form 8-K Exhibit 99.2 (2022-06-21)](https://www.sec.gov/Archives/edgar/data/1789972/000119312522182838/d278047dex992.htm) (`0001193125-22-182838`)
- **Latest Periodic Cross-Check**: `0001193125-26-454417` (2026-09-30) — Note: `License and Collaboration Agreements` (https://www.sec.gov/Archives/edgar/data/1789972/000119312526454417/R12.htm)
- **Current Agreement Status**: **`ACTIVE_PENDING_EXACT_COST_SHARE`**

## 1. Original Agreement Summary
Strategic collaboration to jointly develop and co-commercialize **CLN-081 / TAS6417 (zipalertinib)** in EGFR exon 20 insertion-positive NSCLC. Upfront cash **`$275M`**, plus up to **`$130M`** in regulatory milestones.

## 2. Evidence Index
- `ev:CGEM:cln081:8k` — Form 8-K EX-99.2 (`0001193125-22-182838`, SHA `2bf4120150401360`)
- `ev:CGEM:cln081:latest_q` — Latest 10-Q Collaboration note excerpt: _stone obligations have been incurred under the Genrix License Agreement. Taiho Agreements Cullinan has a co-development agreement with an affiliate of Taiho Pharmaceutical Co., Ltd ("Taiho"), pursuant to which the Company is collaborating to develop zipalertinib for the treatment of a genetically defined subset of patients with non-small cell lung cancer ("NSCLC"), and Taiho will commercialize zipalertinib. For the agreed-upon indication, Taiho and Cullinan share development costs equally, and each party will receive 50 % of any future pre-tax profits from potential U.S. sales of zipalertinib _
- Matched clauses (`cost/royalty/amendment/terminated`):
  - `ll commercialize zipalertinib. For the agreed-upon indication, Taiho and Cullinan share development costs equally, and each party will receive 50 % of any future pre-tax profits from potential U.S. sales of zipalertinib , subject to certain adjustments. `
  - `additional indications that Taiho chooses to develop independently, Taiho will bear all development costs until it has sufficient data from such indication to support a commercial purpose or submission of zipalertinib for such indication. At such time, 5`
  - `0 % of Taiho's independent development costs, subject to certain adjustments, will be deducted from future pre-tax profits for potential U.S. sales of zipalertinib. In November 2025, Taiho inde`

## 3. Territory Map
| Canonical Region(s) | Contractual Territory | Rights Holder | Interest Type |
| :--- | :--- | :--- | :--- |
| `US` | United States | CGEM / Taiho | **50/50 Future Profits** (`CONTRACT_DISCLOSED`) |
| `WORLDWIDE_EX_US` | Outside the U.S. | Taiho exclusive | No CGEM sales / royalty undisclosed |

## 4. Commercial Rights Graph
`CGEM` ↔ `CLN-081 (zipalertinib)` ↔ `Taiho Oncology`: U.S. co-development & co-commercialization (equal U.S. profit share); ex-U.S. exclusive to Taiho.

## 5. Economic Waterfall (Illustrative $400M US Net / $300M ex-US Net)
- **US**: Net `$400M` − COGS `$40M` − Comm `$120M` = Eligible Profit `$240M` × **50%** = **`$120M` pre-tax** (exact shared dev cost split **`UNKNOWN`** — flagged!).
- **Ex-US**: Taiho exclusive (`$0` direct sales attributed to CGEM).

## 6. Unknown Terms
- **Development cost-share %** is NOT explicitly stated in EX-99.2 (preserved as `UNKNOWN`, never defaulted to 50%!).
- Post-2022 full Exhibit 10 amendment history requires manual docket verification (`status=ACTIVE_PENDING_EXACT_COST_SHARE`).

## 7. Scenario Assumptions
- US profit split `50%` = `CONTRACT_DISCLOSED`; dev cost split requires explicit user assumption.

## 8. Legacy Model Comparison
Legacy scalar MCTS **excluded** `CGEM/CLN-081` because scalar `0.50` worldwide would wrongly credit 50% of ex-U.S. sales to CGEM.

## 9. Regional Model Comparison
Regional model cleanly separates **U.S. 50/50 profit share** from **ex-U.S. Taiho exclusive**, preserving missing `costSharePct` as `UNKNOWN`.

## 10. Valuation Eligibility
- **Status**: **`PARTIAL_REGIONAL_SCENARIO`** (NOT promoted to global Tier A `verified_asset_rights.json` until exact Exhibit 10 cost-share % & post-2022 amendment status are confirmed).

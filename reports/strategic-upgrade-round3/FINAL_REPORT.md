# SEE BIO — Strategic Upgrade Round 3 Final Forensic Audit Report

- **Branch**: `feat/strategic-upgrade-round3` (from `feat/strategic-upgrade-round2` @ `0ddb8e624c99adb506ddf62d9122526e971f1d90`)
- **Date**: `2026-12-31`
- **Production Safety**: `main` untouched; NO production deployment; NO paid subscriptions; Codex's 7 uncommitted files in `/Users/tommy123/Documents/ChatGPT/SEEBio` untouched.
- **Data Quality Score (EXACT unchanged Round 1 weights)**: **`62.83 → 61.95 / 100` (`-0.88` pts)** — intentionally **lower** because Round 3 revoked `83` unverified zero-debt claims & `5` false positives rather than inflating vanity metrics!

---

## Direct Answers to All 16 Required Questions

1. **162 家零债务公司中有多少真正符合严格验证要求？**
   **`74 / 162` (`45.7%`)** — 其中 `73` 家为 **`VERIFIED_RECONCILED_ZERO`**（主表负债残差与未分类负债均 `<= max($500K, 2% Total Liabilities)`），`1` 家为 **`VERIFIED_EXPLICIT_ZERO`**（附注明确确认 `$0` 借款）。另 **`83` 家**被诚实撤销恢复为 **`UNKNOWN`**（`68` 家未分类负债/残差 >2%，`15` 家因 `www.sec.gov` 临时 `429` 限流未取到主表，待冷却后重试）。
2. **发现多少假阳性零债务记录？**
   **`5` 家真假阳性（已在主表 10-Q 逐行确认并更正入库）**：
   - **`ADPT`**: **`$335,379,000`**（`Convertible senior notes, net`）
   - **`CDT`**: **`$1,201,000`**（`Convertible promissory notes payable at fair value`）
   - **`IOVA`**: **`$1,000,000`**（`Note payable - current`）
   - **`AKTX`**: **`$754,000`**（`Convertible notes, net $673K + Notes payable, net $81K`）
   - **`SKYE`**: **`$35,763`**（`Insurance premium loan payable`）
   *(注：初版解析器曾将 `KLRA`, `SPTX`, `ALZN`, `LABT` 的 `Convertible preferred stock` 误计为债务，已在人工复核中修复排除并重跑全量 `R3-01` + 新增回归测试。)*
3. **完整债务真实覆盖率是多少？**
   **`195 / 670` (`29.10%`)**（fresh & strictly verified：`93` 家 `VERIFIED_POSITIVE_DEBT` + `101` 家 `VERIFIED_RECONCILED_ZERO` + `1` 家 `VERIFIED_EXPLICIT_ZERO`，其中 `R3-02` 在修复优先股解析器后新补回 `44` 家：`28` 零债务 + `16` 正债务）。尚未达 60% 目标，主因：`Unclassified Liability` (`123`)、`Missing Standard Tag` (`132`，受 `www.sec.gov` 429 影响)、`Partial Debt Disclosure` (`99`)、`IFRS/Currency` (`67`)、`Stale` (`29`)。
4. **91 家 Round 2 `VERIFIED_BRIDGE` 中有多少通过独立复核？**
   - **`FINANCIAL_BRIDGE_VERIFIED`（现金+债务+资产负债+资本结构 4 项严格通过）**：**`26 / 91`**
   - **`ECONOMIC_RIGHTS_VERIFIED`**：**`0 / 91`**（因为 **89/91 实际上为 `no_active_programs`**，0 条活跃试验绝不等同于经济权益已核验！）
   - **`INTEGRATED_VALUATION_VERIFIED`**：**`0 / 91`**
   - **91 家债务重分类**：`VERIFIED_POSITIVE_DEBT: 36`、`VERIFIED_RECONCILED_ZERO: 25`、**`UNKNOWN (已撤销): 30`**。
5. **全库有多少家公司具备完整估值链条（`INTEGRATED_VALUATION_VERIFIED`）？**
   **`0 / 670`**（诚实披露：药物层面商业收入与利润率仍为模型估算，`DRUG_VALUATION_INPUTS_VERIFIED = 0`，且仅 `4` 家完成 MCTS 基准计算）。全库 9 维统计：`ACCOUNTING=522`、`LIQUIDITY=548`、`DEBT=195`、`CAPITAL_STRUCTURE=306`、`FINANCIAL_BRIDGE=93`、`ECONOMIC_RIGHTS=0`、`DRUG_INPUTS=0`、`MODEL_CALC=4`、`INTEGRATED=0`。
6. **221 条 SEC 经济权益线索实际处理了多少？**
   **`221 / 221`（100%）** 已真实拉取原文并解析分类（附注扫描因 `www.sec.gov` 临时 `429` 返回 `0` 行，待冷却后补跑）。
7. **其中有多少是真正的药物相关合同？**
   **`90 / 221` (`40.7%`)**（`23` License、`20` Acquisition、`19` Collaboration、`6` Amendment、`5` Royalty Purchase、`5` Co-development、`5` Asset Purchase、`5` Supply、`2` Commercialization）。**其余 `131 / 221` (`59.3%`) 已剔除**（`94` Financing、`32` Unrelated Material、`5` Employment）。
8. **新增多少已核实经济权益（写入 MCTS / Tier A）？**
   **`0` 条自动晋升为 MCTS Tier A**（维持原有 **`11` 条**严格原文核验 Tier A 关系，`2,149/2,149` 权益一致性 `0` 差异）；在 `pit.sqlite` `verified_agreements` 中**新结构化保存了 `8` 条具有原文证据的药物合同**（`1` 条 `ECONOMIC_TERMS_VERIFIED` + `7` 条 `RIGHTS_VERIFIED`）及 `82` 条 `REQUIRES_REVIEW`（删减条款保持 `UNKNOWN`，绝不从 `"low single-digit"` 臆造数字！）。
9. **有多少明确披露了经济条款？**
   原有 `11` 条 Tier A 具有明确可建模 `economicShare`/`costShare`；本轮 `221` 条线索中 **`1` 条**达 `ECONOMIC_TERMS_VERIFIED`、`7` 条达 `RIGHTS_VERIFIED`（其余 `82` 条涉及删减条款或需人工对应资产名称）。
10. **936 条资本结构稀释工具中有多少仍确认有效？**
    **`466 / 936` (`49.8%`)** 仍为 **`Outstanding`**（较 Round 2 `583 active` **下调 `117` 条**）；其余：`265 Unknown Status`、`168 Expired`、`19 Redeemed`（已核实零债务公司的历史可转债）、`18 Superseded`（重复期间）；检出 **`18` 条反向拆股风险警告**（`units > 1.5× actual shares`）。
11. **29 条 `UNCERTAIN_CASH_BASIS` P0 解决了多少？**
    **PARTIAL（受 `www.sec.gov` HTTP `429` 影响）**：首次拉取在限流前已核实解决 **`12 / 29`**（日志保留）；修正优先股解析器重跑第二遍时因 `www.sec.gov` 返回 `429`，安全记录 **`0 / 29`** 且未写入任何未核实覆盖。待 SEC 限流冷却后重跑 `scripts/r3_audit_cash_basis.py` 即可落地。
12. **历史记录（PIT）是否能够跨更新周期持久化？**
    - **本地隔离验证通过**：`10/10` 独立 PIT 泄漏/重述/修订/别名/冷重启测试全绿；`build_pit_snapshot.py` 连续两次运行幂等（`+206` → `0`）。
    - **生产 CI 持久化尚未验证 (`liveMainCiVerified = false`)**：`.github/workflows/refresh.yml` 的 PIT 更新逻辑**仅存在于未合并的功能分支**；只读 `gh run list` 显示 `main` 最近 3 次 `Research data` CI 运行（`2026-12-31T03:01Z / 07:57Z / 12:40Z`）均为 **`failure`**。
13. **20 家公司深度研究档案是否完成？**
    **`20 / 20` 份真实溯源 Markdown 档案已落盘**（`reports/strategic-upgrade-round3/dossiers/{TICKER}.md` + `COMPANY_DEEP_COVERAGE.json`）。就绪度：`leadAssetIdentified 19/20`、`nextCatalystVerified 18/20`、`cashCoverageVerified 18/20`、`capitalStructureVerified 10/20`、`economicTermsAvailable 6/20`、`leadAssetOwnershipVerified 5/20`、`financialsReconciled 5/20`、`integratedValuationReady 0/20`。
14. **独立 Golden Dataset 通过率是多少？**
    **`48 / 48` (`100.0%`)** 独立原始 SEC `data.sec.gov` 核验项 PASS（修复 `ARWR` 日期同步 Bug 前为 **`47 / 48`**）；全量 20×15 = `300` 格：`184 PASS / 116 INSUFFICIENT_EVIDENCE / 0 FAIL`。
15. **哪些错误是先前所有自动化测试（125 TS + 74 pytest）都没有发现的？**
    1. **`5` 家 Round 2 零债务假阳性**（`ADPT $335.38M`, `CDT $1.20M`, `IOVA $1.00M`, `AKTX $754K`, `SKYE $35.8K`）。
    2. **`83` 家 Round 2 零债务未满足严格 2% 残差/未分类负债证明**（导致 `91` 家 `VERIFIED_BRIDGE` 中 `30` 家债务被撤销、`89` 家仅因无活跃试验而被误看作“完整桥”）。
    3. **`ARWR` `short_term_inv_date` (`2026-03-31`) 与 `short_term_inv_usd` (`$1.130B`, `2026-09-30` 10-K) 不同步 Bug**（已在 `sec_concept_registry.py`、`enrich-sec-companyfacts.py` 和 `public.sqlite` 中修复！）。
    4. **`18` 条资本结构工具反向拆股异常** + **`117` 条伪 active 历史/已赎回工具**。
    5. **`131 / 221` SEC 候选“经济权益”线索实为融资/无关/雇佣协议**，以及 **`main` 上最近 3 次 `Research data` CI 连续失败**。
16. **当前版本是否具备小规模内部或外部免费研究测试条件？**
    - **小规模内部/受邀免费研究测试：条件性可用（YES, WITH EXPLICIT DISCLAIMERS）** — 现金、美元债务（经严格审计子集）、股本、市场行情、临床注册表变更、双模式 PIT 历史以及 9 维可信度披露已达到可透明溯源水平，且 `Disclosed (SEC)` vs `Model Estimate` vs `User Assumption` 清晰区分。
    - **付费商业化 / 公开再分发 / 自动目标价发布：NO** — Yahoo Finance 非商业日线、仅 `1.15%` 活跃试验核实权益、PoS `INSUFFICIENT_EVIDENCE`、`main` CI 失败及 `www.sec.gov` 待冷却补扫均须在商业化前解决。

---

## Round 2 → Round 3 Before / After 摘要

| 指标 | Round 2 | Round 3 | 变化 | 说明 |
|---|---:|---:|---:|---|
| **DQ Score（原权重未改）** | 62.83 | **61.95** | **-0.88** | 严格撤销未证实零债务导致真实回落 |
| **完整且未过期债务** | 234 | **195** | **-39** | 撤销 `83` + 纠偏 `5` 假阳性 + 主表恢复 `44` |
| **严格验证零债务** | 162 | **102** | **-60** | `74` R3-01 留存 + `28` R3-02 新证实（<=2% 残差） |
| **严格 Equity Bridge（legacy）** | 91 | **79** | **-12** | 新 9 维矩阵仅 `26/91` 通过 `FINANCIAL_BRIDGE_VERIFIED`、`0/91` `INTEGRATED` |
| **PIT Facts (`pit_facts`)** | 19,510 | **19,716** | **+206** | 完整记录 Round 3 审计修订历史 |
| **Quarantine Open / Resolved** | 342 / 47 | **324 / 65** | **-18 / +18** | 幂等收敛 |
| **资本工具 Confirmed Outstanding** | 583 | **466** | **-117** | 检出 `18` 反向拆股风险、`19` 已赎回 |
| **IFRS 多货币折算记录** | 0 | **199** (`40` FX rates) | **+199** | 8 种货币真实 ECB/Frankfurter 历史汇率 + 10 ADR 比率 |
| **自动化验证** | `125` TS / `74` py | **`127` TS / `78` py** | **0 fail** | 含 `fx-adr`、`10` PIT 测试、`zero-debt` 回归测试、Migration `003` 往返、Golden `48/48` |

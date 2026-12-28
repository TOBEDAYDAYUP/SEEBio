# SEEBIO 第三轮独立审查整改报告（7 项必修任务 + 3 项 Codex PR #1 审查意见）

- **整改日期**：2026-12-27 / 2026-12-28
- **目标分支 / PR**：`fix/second-review-r01-r12` · [PR #1](https://github.com/TOBEDAYDAYUP/SEEBio/pull/1)（**未合并 `main`、未部署生产环境**）
- **基线提交**：`4ff5ee75c9bfb9805a5df9170db935318f4ce100`（含 R2 `ae1c7ed` / `1bf6c37`）
- **冻结数据日期 (`as_of`)**：`2026-12-22` · **模型版本**：`p0-v2`
- **主仓库状态**：写锁规范持有与释放；Codex 既有未提交文件（`CHANGELOG.md`、`HANDOFF.md`、`STATUS.md`、`logs/codex.md`、`docs/*.png`）全程未触碰。

---

## 1. 7 项必修任务 + 3 项 Codex 意见验收矩阵

| 任务 / 来源 | 状态 | 根因与修复要点 | 修改文件 | 测试与实测证据 |
| --- | --- | --- | --- | --- |
| **Task 1 + Codex #2**（临床延期每阶段重复叠加） | **PASS** | `stepLedgerOnce`、`analyticProgram`、`rnpvChoice`、`fixedBaseChoice` 及 Python 镜像此前在每个剩余阶段都叠加 `delayAddQ`（Ph1 `+12m` 变成 `+48m`）。现统一为 **`once_per_program_current_stage`**：仅在项目**当前起始阶段**叠加一次，并统一 Catalyst Timeline (`shiftIsoByMonths`)、Cash Runway、Static rNPV 与 MCTS 语义。 | `lib/valuation.ts`, `scripts/precompute-mcts.py`, `scripts/verify_ledger_parity.py`, `lib/catalysts.ts`, `components/ValuationBrief.tsx`, `components/ValuationModel.tsx`, `pages/api/mcts/[symbol].ts` | `tests/r3-audit-fixes.test.ts`（Ph1 `2+2+2+2` 延期 `+2Q` → `q=10` 获批而非 `q=16`；`Rare/Orphan` Ph1 `+12m` 保持 `PoS > 0`）；`verify_ledger_parity.py` 5/5 PASS（`delay_add_2q` 10Q 获批 `$1.25B`）；`TEVA delay` MCTS 由 `$2,942.95M` 修正至 **`$3,385.13M`**。 |
| **Task 2 + Codex #3**（OCF 独立新鲜度与 `NBP` 复核） | **PASS** | 移除年报代理后，6 家公司的过期历史单季 OCF（如 `NBP` 2020-12-31 `+$152.258M`）被提升为当前 `ocf_q_usd`。现增加独立新鲜度检查（`>180d` 或滞后 `cash_date >110d`）：过期单季隔离到 `ocf_stale_q_usd`/`ocf_stale_q_period`，`ocf_is_stale=1`，清空 `ocf_q_usd` 与 `ocf_4q_avg_usd`；`computeCashRunway` 独立返回 `stale_ocf`（即便 `allowStaleCash=true` 也绝不返回 `Cash-Generating`）。 | `scripts/enrich-sec-companyfacts.py`, `lib/biotech-finance.ts`, `lib/public-types.ts`, `lib/public-data.ts`, `pages/api/v1/companies.ts`, `components/ValuationBrief.tsx`, `components/PublicRecords.tsx` | `tests/test_sec_ocf.py` (`NBP` 2020-12-31 隔离 + `2023-12-31` `-$45.95M` 年报代理分离 + `EOCN` 滞后拦截)；`tests/r3-audit-fixes.test.ts`（`allowStaleCash=true` 下仍为 `stale_ocf`）；全库 594/594 刷新完成并隔离 6 家过期单季。 |
| **Task 3 + Codex #1**（估值来源不得标 `Verified`） | **PASS** | `Commercial DCF` 与 `Pipeline MCTS` 源自假设参数/archetype 模型，此前被默认或显式标为绿色 `Verified`。现新增 **`model_estimate`（`Model Estimate`，中性灰标）**，并在 `computePerShareBridge` 内强制将两项估值组件若误传 `verified` 也纠正为 `model_estimate`；绿色 `Verified` 仅保留给 SEC 事实字段。 | `lib/biotech-finance.ts`, `components/ValuationBrief.tsx`, `tests/r2-valuation-r01-r02-r03-r11.test.ts` | `tests/r3-audit-fixes.test.ts` 验证即使传入 `marketedProvenance="verified"` / `pipelineProvenance="verified"` 也会被归一化为 `model_estimate`；`tests/r2-valuation-r01-r02-r03-r11.test.ts` 已同步断言 `model_estimate`。 |
| **Task 4**（同报告期债务重构与 `TEVA` 逐项核对） | **PASS** | 原逻辑混用不同 `end` 日期（如 `TEVA` 误把 2017 `LongTermDebt` `$28.829B` 与 2026-09-30 `LongTermDebtCurrent` `$4.038B` 相加得 `$32.867B`）、可能重复计入且将缺失端默认为 `0`。现重构为 `extract_debt_same_period`：严格锚定单一报告期 `target_period`（无 `cash_date` 时先用 `resolve_latest_anchor_period` 统一锚点）、优先聚合标签、去重 `ShortTermBorrowings == LongTermDebtCurrent` 别名（如 `HCM`）、缺失端绝不补 `0`（返回 `total_debt_usd=NULL` 与 `partial_lt_only` / `partial_st_only`）。 | `scripts/enrich-sec-companyfacts.py`, `lib/public-types.ts`, `lib/public-data.ts`, `pages/api/v1/companies.ts`, `components/ValuationBrief.tsx` | `TEVA` 核对一致：**`$16.718B`**（`LongTermNotesAndLoans $12.680B` + `DebtCurrent $4.038B`）；`GILD` 锚定 `2026-09-30` 为 `$26.231B`；`LLY $49.503B`、`JNJ $44.651B`、`ABBV $80.903B`、`PFE $62.671B`、`AMGN $54.007B`、`SRPT $857.364M`、`HCM $93.160M`；`RVMD`/`MRNA`/`REGN` 标为 `partial_lt_only` 且 `totalDebtUsd=null`。 |
| **Task 5**（Watchlist Snapshot 完整结构校验） | **PASS** | 原 `parseWatchBaseline` 仅检查 `version === 2` 和 `Array.isArray(items)`，遇到 `{"version":2,"items":[null]}` 会被当作 `saved` 并在下游崩溃。现新增 `isValidWatchSnapshotItem` 对 v2 与 legacy 数组逐项严格校验，同时校验 `savedAt`、`scope`、`companyIds`、`companyCount`、`itemCount`；`deduplicateAnnouncements` 亦做防御过滤。 | `lib/watchlist-monitor.ts` | `tests/r3-audit-fixes.test.ts` 覆盖 9 种畸形/null/缺字段载荷均返回 `status="corrupted"` 且 `deduplicateAnnouncements` 零异常。 |
| **Task 6**（概率校准严格 `predictionDate < outcomeKnownDate`） | **PASS** | 此前仅拒绝 `pred > known`，缺时间戳时同日样本可混入。现强制校验严格 ISO 日期/带时区时间戳：双方均含可靠带时区时间戳时要求 `predictionTimestamp < outcomeKnownTimestamp`（且 `pred <= known`）；缺失时间戳时**严格要求 `predictionDate < outcomeKnownDate`**（同日样本剔除）。同时校验 `splitDateIso` 与 `asOfDate`。 | `lib/calibration.ts` | `tests/r3-audit-fixes.test.ts` 覆盖同日无时间戳剔除、同日有严格先后时区时间戳放行、逆序时间戳剔除及 `2024-02-30` 非法日期剔除。 |
| **Task 7**（事件收益单交易日缺失检测与日历不确定性） | **PASS** | 原 `detectGap` 仅判断相邻交易日自然日差 `> 5`，漏检单日缺失（如周三 gap=2d、周五 gap=4d）。现内置标准美股节假日 `isUsMarketHoliday` 并按工作日逐日比对（支持传入经核实的 `tradingCalendarDates` 或 `benchmarkBars`），输出 `missingTradeDates`；未提供已核实日历时**强制**输出非空 `calendarUncertainty` 与 `overlapUncertainty`。 | `lib/event-study.ts` | `tests/r3-audit-fixes.test.ts` 验证 MLK/Presidents' Day 不误报、单删周三 `2026-02-11` 与单删周五 `2026-02-13` 均被精准检出、未核实日历必披露不确定性、传入自定义完整日历可清除不确定性。 |

---

## 2. TEVA 原始 SEC 财报债务逐项核对（Q3 2026 Form 10-Q）

- **申报文件**：Form 10-Q，报告期截止 `2026-09-30`，提交日期 `2026-11-03`，Accession `0000818686-26-000006`（`R2.htm` 资产负债表、`R51.htm` 短期债务附注、`R52.htm` 长期债务附注）。

| 资产负债表 / 附注科目 | XBRL Tag | 报告期 | 金额 (USD) | 说明 |
| --- | --- | --- | ---: | --- |
| Short-term debt（短期债务 / 当期到期长债） | `us-gaap:DebtCurrent`（= `LongTermDebtCurrent` = `SeniorNotesCurrent`） | `2026-09-30` | **`$4,038,000,000`** | 仅取一次，不与子项重复相加 |
| Senior notes and loans（非流动长期票据与贷款） | `us-gaap:LongTermNotesAndLoans` | `2026-09-30` | **`$12,680,000,000`** | 对应 `$16,786M` `SeniorNotes` − `$4,038M` `SeniorNotesCurrent` − `$69M` 未摊销发行成本（百万取整） |
| **合计有息账面金融债务（不含经营租赁）** | `LongTermNotesAndLoans + DebtCurrent` | **`2026-09-30`** | **`$16,718,000,000`** | **修复前错误值 `$32,867,000,000`**（误加 2017-12-31 `LongTermDebt $28,829M`） |
| Operating lease liabilities（非流动，未计入金融债） | `us-gaap:OperatingLeaseLiabilityNoncurrent` | `2026-09-30` | `$266,000,000` | 单独披露，未并入有息金融债 |

---

## 3. 全库数据覆盖率对比（`company_financials`，594 家，`as_of=2026-12-22`）

| 指标 | 第二轮 (R2) | 第三轮 (R3) | 变化说明 |
| --- | ---: | ---: | --- |
| SEC 抓取成功 / 失败 | `594 / 0` | **`594 / 0`** | 5-ticker 重复运行幂等 `PASS` |
| 真实新鲜单季 OCF（`ocf_q_usd IS NOT NULL`） | `566` (`95.3%`) | **`560` (`94.3%`)** | 剥离 `6` 家过期历史单季 OCF |
| 严格连续 4Q 均值（`ocf_4q_count = 4`） | `532` (`89.6%`) | **`530` (`89.2%`)** | 剔除过期队列（`invalid 4Q = 0`） |
| 过期独立单季 OCF（`ocf_is_stale = 1`） | 未独立标记 | **`6` (`1.0%`)** | `HCM` (`2019-12-31`), `NBP` (`2020-12-31`, `+$152.258M`), `TXMD` (`2023-03-31`), `CMMB` (`2023-06-30`), `SCNI` (`2023-06-30`), `EOCN` (`2025-12-31`) |
| 部分 `1–3Q` 单季（`ocf_avail_q_count 1..3`） | `14` | **`12`** | 仅保留新鲜单季 |
| 仅年报 `/4` 代理（`annual_div4_proxy`） | `17`（泄漏 `0`） | **`17`（泄漏 `0`）** | `ocf_q_usd` 严格 `NULL` |
| 无 OCF 数据（`None`） | `11` | **`11`** | — |
| **同报告期完整债务（`complete`）** | 未区分完整性 | **`97` (`16.3%`)** | 其中新鲜 `≤180d`: **`90`**，过期 `>180d`: **`7`**（`complete` 中 `NULL` 总债 = `0`） |
| **仅长期债务（`partial_lt_only`）** | 误将缺失短期补 `0` | **`101` (`17.0%`)** | `total_debt_usd` 严格 `NULL`（含 `RVMD`/`MRNA`/`REGN`/`BIIB`） |
| **仅短期债务（`partial_st_only`）** | 误将缺失长期补 `0` | **`34` (`5.7%`)** | `total_debt_usd` 严格 `NULL` |
| **无同报告期债务（`unavailable`）** | — | **`362` (`60.9%`)** | `partial`/`unavailable` 中非空总债 = **`0`** |

- **`NBP` 专项复核**：`cash_date = 2025-12-31`（过期）、`ocf_q_usd = NULL`、`ocf_method = "stale_standalone_ocf"`、`ocf_is_stale = 1`、`ocf_stale_q_usd = $152,258,000`（`2020-12-31`，距 `as_of` `2,182d`）、`ocf_annual_proxy_usd = -$45,949,500`（`2023-12-31`）、`debt_completeness = "unavailable"`（旧 `2023-12-31` 短期借款 `$4.221M` 不再跨期混用）。

---

## 4. TEVA 四情景重算对比（`p0-v2`, `4,096 rollouts × 1,000 CRN paths`）

| 情景 | R&D Budget | MCTS 均值 (SE) | Static rNPV 策略均值 (SE) | 无约束 Analytic rNPV | 耗尽率 (MCTS / rNPV) | 配对差 (95% CI) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `baseline` | `$1,838.25M` | `$3,600.51M` (`$91.50M`) | `$3,601.21M` (`$91.53M`) | `$3,696.93M` | `0.0% / 0.0%` | `-$0.70M` (`$0.31M`, **`[-$1.31M, -$0.10M]`**) |
| `cost` (+35%) | `$1,838.25M` | `$3,495.21M` (`$90.48M`) | `$3,496.66M` (`$90.49M`) | `$3,479.91M` | `0.0% / 0.0%` | `-$1.45M` (`$0.84M`, `[-$3.10M, +$0.21M]`) |
| **`delay` (+6m, 修正后)** | `$1,838.25M` | **`$3,385.13M`** (`$86.48M`) | **`$3,385.19M`** (`$86.49M`) | **`$3,502.41M`** | `0.0% / 0.0%` | **`-$0.06M`** (`$0.18M`, `[-$0.41M, +$0.29M]`) |
| *delay（修正前叠加 Bug）* | *`$1,838.25M`* | *`$2,942.95M`* | *`$2,937.98M`* | *`$3,239.26M`* | *`0.0% / 0.0%`* | *`+$4.97M` (`[-$3.06M, +$12.99M]`)* |
| `tight` (-50% cash) | `$919.12M` | `$3,109.24M` (`$84.78M`) | `$3,104.59M` (`$84.62M`) | `$3,696.93M` | `15.3% / 15.4%` | `+$4.64M` (`$4.68M`, `[-$4.53M, +$13.81M]`) |

- **P0 红线核验（2,688 行全库）**：`budget > cash` = **`0`** · 非 `completed` 含非空 `ruin_pct` = **`0`** · `asset_sale_pct != 0` = **`0`** · `SRPT/NCT06952686` = **`WITHDRAWN` (`PHASE3`, `2030-11-30`)**。
- **`baseline` 诚实披露**：`95% CI [-$1.31M, -$0.10M]` 严格低于 `0`，不笼统称为零均值波动。

---

## 5. 自动化测试、构建与本地 API 核验

- `npx next typegen && npm run check` (`tsc --noEmit`)：**`0` errors**
- `node --test --experimental-strip-types tests/*.test.ts`：**`52 passed / 0 failed / 0 skipped`**（含新增 `tests/r3-audit-fixes.test.ts` 6 组边界测试）
- `.venv/bin/python -m pytest -q`：**`24 passed / 0 failed`**（含新增 `test_r3_stale_standalone_ocf_quarantined_like_nbp` 与 `test_r3_same_period_debt_no_cross_period_no_double_count_no_zero_coercion`）
- `.venv/bin/python scripts/verify_ledger_parity.py`：**`5 / 5 passed`**（`delay_add_2q` 验证 10Q 非叠加获批 `$1.25B`）
- `scripts/enrich-sec-companyfacts.py`：**`594/594 ok, 0 failed`（63.2s）** + 5-ticker 幂等 **`PASS`**
- `scripts/precompute-mcts.py --scenarios delay`（672 条，7.77s）+ `--tickers teva`（4 条，1.92s）：**`PASS`**
- `npm run build`（Next.js 16.4.6 webpack）& `git diff --check`：**`PASS`**
- 本地 API (`http://localhost:3100`) 实测：`TEVA` `$16,718M complete@2026-09-30`、`NBP` `stale_standalone_ocf stale=True`、`RVMD` `partial_lt_only` `totalDebtUsd=null`、`GILD` `$26,231M complete@2026-09-30`、`HCM` `$93.16M complete@2025-12-31`、`CSV` 11 行表头对齐、`/api/mcts/teva` 含 `delaySemantics: "once_per_program_current_stage"`。

---

## 6. 剩余限制与说明

1. `R05`、`R06` 的浏览器端 `localStorage` 手工损坏/切换注入限制沿用第二轮说明（本轮已补全结构校验 `isValidWatchSnapshotItem` 及 9 组单测）。
2. 无付费交易所官方节假日日历源；默认使用 `isUsMarketHoliday`（标准 NYSE/Nasdaq 法定假日），未传 `tradingCalendarDates` 时强制披露不确定性。
3. 债务完整率 `complete = 97 / 594`（`16.3%`）反映未强制将缺失短期/长期债务项默认为 `$0` 的严格口径；部分仅披露长期债务或可转债的药企保留 `debtLtUsd` 与 `partial_lt_only` 状态供人工核实或填写假设。

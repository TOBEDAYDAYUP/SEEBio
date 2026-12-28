# SEEBIO 第四轮最终合并前整改报告（R4-01 & R4-02）

- **整改日期**：2026-12-28
- **目标分支 / PR**：`fix/second-review-r01-r12` · [PR #1](https://github.com/TOBEDAYDAYUP/SEEBio/pull/1)（**HOLD / 未合并 `main` / 未部署生产环境**）
- **基线提交**：`ae85a8344b13c698dda030c791fd8b0d160fbeb2`
- **冻结数据日期 (`as_of`)**：`2026-12-22` · **模型版本**：`p0-v2`
- **本轮范围**：严格仅处理 **R4-01 (Stale Debt Propagation)** 与 **R4-02 (Missing Trading Bars and Event Returns)**；无无关重构、无新增付费服务、未改动 `database/public.sqlite`、`database/mcts.sqlite` 或任何模型参数。

---

## 1. 修复前后对比

### R4-01 — Stale Debt Propagation（P0）

| 项目 | 修复前 (`ae85a834`) | 修复后 (R4) |
| --- | --- | --- |
| `ValuationBrief.tsx` 债务解析 | 直接调用 `resolveProvenancedUsd(fin?.totalDebtUsd, debtOverrideStr)`，**忽略 `debtIsStale` 与 `debtCompleteness`** | 调用 `resolveDebtForValuation(...)`，将 **完整性 (`completeness`)** 与 **新鲜度 (`freshness`)** 严格分离；**仅 `complete` + 明确 `fresh`** 可默认进入估值 |
| `HCM` 实测案例 (`$93.16M @ 2025-12-31`, `complete`, `debtIsStale=true`) | 默认将 `$93.16M` 过期债务直接计入每股权益桥并显示绿色 `Verified` | 保留原值 `historicalDebtUsd=$93.16M` 与 `2025-12-31` 作为历史参考，**默认 `valuationDebtUsd=null`**、徽章显示 `Stale (>180d)`，压制 `Base` / `Post-Financing` / `If-Converted` 每股结果（绝不归零） |
| 旧数据库缺少 `debtIsStale`/`debtCompleteness` 字段 | 缺少字段可能被误当新鲜完整数据 | 缺 `debtCompleteness` → `unknown_freshness_excluded`；缺 `debtDate` 与 `debtIsStale` → `freshness="unknown"` → 默认排除并压制（绝不假设新鲜） |
| 手动覆盖与清除 | 无过期债务提示 | 手动覆盖（含 `0`）在 `Base`/`Post`/`If-Converted` 统一标记 `user_assumption`（`Assumption`），同时保留历史 SEC 参考；点击 `Clear` 立即恢复默认受限状态 |
| `/api/v1/companies`（JSON & CSV） | 仅暴露原始债务与 `debtIsStale` | 保留全部原始历史字段，新增 **`debtFreshness`**、**`debtValuationEligible`**、**`debtValuationStatus`**、**`valuationDebtUsd`**（`HCM`/`RVMD`/`NBP` 均为 `null`；`TEVA` 为 `16718000000`） |

### R4-02 — Missing Trading Bars and Event Returns（P1 / Event Study Release Blocker）

| 项目（ChatGPT 独立复现：2026-12-07..16 删除 2026-12-09，事件日 2026-12-09） | 修复前 (`ae85a834`) | 修复后 (R4) |
| --- | --- | --- |
| `alignedTradeDate` | `2026-12-10`（缺失预期交易日后错误压缩索引） | **`2026-12-09`**（严格按预期交易日历对齐，不压缩） |
| `ret1dPct` (`post1d`) | `0.9900990099009901`（错误使用 `102/101 - 1`） | **`null`**（`windowValidity.post1d = { valid: false, status: "invalid", reason: "missing_end_bar" }`） |
| `pre1dRetPct`（不受影响窗口 `[12-07, 12-08]`） | 随索引错位受干扰 | **`+1.0%`**（`status: "valid"`） |
| `ret5dPct`（内部缺 `12-09` 但起止 `12-08` 与 `12-15` 完整） | 随索引压缩偏移一天 | **`+10.0%`**（固定日历端点 `111.1/101 - 1`，`status: "valid_with_internal_gaps"`, `internalGapDates: ["2026-12-09"]`） |
| 合法周末 / 法定休市日（MLK Day） | — | 正确顺延至下一交易日且 `missingBarsDetected = false`（`afterHours` 不双重顺延） |
| Benchmark-adjusted returns / 停牌 / 统计汇总 / 导出 | 缺统一每窗口有效性与汇总防护 | 基准收益使用同一日历与停牌规则；`summarizeEventStudyDistribution` 严格剔除 `null`（绝不以 `0` 计入均值/胜率）；`serializeEventStudyRow` 为 JSON/CSV 统一输出字段 |

---

## 2. 24 项新增必需测试矩阵（`tests/r4-stale-debt-and-event-study.test.ts`）

### R4-01（12 / 12 PASS）
1. `Complete + Fresh` → `eligible`, `verified`, 正常计算每股价值
2. `Complete + Stale` → `stale_excluded`, `provenance="stale"`, `valuationDebtUsd=null`, 保留历史值与日期并压制桥
3. `Partial LT` → `partial_excluded`, 不补 `0`
4. `Partial ST` → `partial_excluded`, 不补 `0`
5. `Unavailable` → `unavailable_excluded`, 压制桥
6. `Unknown freshness`（旧 DB 缺失元数据） → `unknown_freshness_excluded`, 不假设新鲜
7. `Verified zero debt` → `eligible`, `verified_zero`, `valuationDebtUsd=0`
8. `Stale + Manual override` → `Base`、`Post-Financing (Unconverted)`、`If-Converted` 全部统一为 `user_assumption`
9. `Clear override` → `Base`、`Post-Financing`、`If-Converted` 全部恢复 `stale_excluded` 压制状态
10. `HCM regression`（真实 SQLite 行 `$93,160,000 @ 2025-12-31`）→ `stale_excluded`, `valuationDebtUsd=null`；直传原始值且 `debtIsStale=true` 亦被桥压制
11. `RVMD regression`（真实 SQLite 行 `partial_lt_only $487,880,000`）→ `partial_excluded`, `valuationDebtUsd=null`
12. `TEVA regression`（真实 SQLite 行 `$16,718,000,000 @ 2026-09-30`）→ `eligible`, `verified`, `valuationDebtUsd=16718000000`

### R4-02（12 / 12 PASS）
1. `Missing event-day bar`（ChatGPT `2026-12-07..16` 删除 `2026-12-09` 完整复现）
2. `Missing previous close`（基准收盘缺失，6 窗口全置 `invalid`/`missing_baseline_bar`）
3. `Missing 5D endpoint`（仅 `post5d=null`，`post1d` 正常、`post20d` `valid_with_internal_gaps`）
4. `Missing 20D endpoint`（仅 `post20d=null`，`post1d`/`post5d` 正常）
5. `Missing internal bar`（固定端点 `post5d` 正常计算并标 `valid_with_internal_gaps`）
6. `Missing benchmark bar`（原始 `post5d` 正常，超额 `excessReturns.post5dPct=null`）
7. `Weekend alignment`（周六对齐周一，无缺失且不双重顺延）
8. `Market holiday alignment`（MLK Day 对齐周二，无缺失且不双重顺延）
9. `Verified trading halt`（端点停牌返回 `null`/`verified_trading_halt`，`post5d` 标内部停牌）
10. `Insufficient future observations`（标 `sampleOngoing=true`，未来窗口返回 `null`/`insufficient_future_observations`）
11. `Unverified calendar`（强制输出非空 `calendarUncertainty` & `overlapUncertainty`，仍拒绝索引压缩）
12. `Independent window validity` + `summarizeEventStudyDistribution`（`null` 不计为 `0`，均值 `10%` 而非 `5%`）+ `serializeEventStudyRow`

---

## 3. 回归验证、P0 红线与 TEVA MCTS 不变性

- `npx next typegen && npm run check` (`tsc --noEmit`)：**`0` errors**
- `node --test --experimental-strip-types tests/*.test.ts`：**`76 passed / 0 failed / 0 skipped`**
- `.venv/bin/python -m pytest -q`：**`24 passed / 0 failed`**（1 项既有 Starlette/httpx 弃用警告）
- `.venv/bin/python scripts/verify_ledger_parity.py`：**`5 / 5 passed`**
- `npm run build`（Next.js 16.4.6 webpack）& `git diff --check`：**`PASS`**
- **P0 红线（`database/mcts.sqlite` 2,688 行）**：`budget > cash` = **`0`** · 非 `completed` 含非空 `ruin_pct` = **`0`** · `asset_sale_pct != 0` = **`0`** · `SRPT/NCT06952686` = **`WITHDRAWN` (`PHASE3`, `2030-11-30`)**
- **TEVA 四个 Pipeline MCTS Mean 不变性核验**（逐位一致）：
  - `baseline`：**`$3,600,507,996.83`**（无变化）
  - `cost`：**`$3,495,213,840.92`**（无变化）
  - `delay`：**`$3,385,129,402.60`**（无变化）
  - `tight`：**`$3,109,235,501.92`**（无变化）
- **全库债务适用性分布（`594` 家，`as_of=2026-12-22`）**：
  - `eligible` (`complete` + `fresh`)：**`90`** (`15.2%`)
  - `stale_excluded` (`complete` + `stale`)：**`7`** (`ADAG`, `ALDX`, `HCM`, `MENS`, `PRGO`, `QGEN`, `ZYBT`)
  - `partial_excluded` (`partial_lt_only` `101` + `partial_st_only` `34`)：**`135`** (`22.7%`)
  - `unavailable_excluded`：`362` (`60.9%`)

---

## 4. 验证范围声明

- **已在本分支本地测试验证**：全部 24 项 R4 边界测试 + 52 项既有 TS 测试 + 24 项 Python 测试 + 5 项账本一致性 + `tsc` + `next build` + `git diff --check` + SQLite 红线与 TEVA MCTS 不变性。
- **线上 Preview API 实测证据**：本报告提交推送并待 Vercel Preview 构建 `READY` 后，实测 URL、响应 JSON/CSV 摘录与 GitHub Codex Review 最新结果将一并附加于 PR #1 评论及最终交付回复中。
- **未在真实浏览器自动化重测（`NOT TESTED`）**：本轮未在无头浏览器中重新点击 `HCM` 覆盖输入框与 `Clear` 按钮（组件逻辑已通过 `resolveDebtForValuation` + `computePerShareBridge` 单测覆盖并经 `next build` 编译验证）。

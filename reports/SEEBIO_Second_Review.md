# SEEBIO 第二轮独立复审整改报告（R01–R12 + P2-14）

- **复审日期**：2026-12-26（对应任务书 2026-12-25）
- **参考基线**：`origin/main` `9c434d7`（包含任务书指定参考 `f73d464`；相比 `576dcbc` 仅更新了 `database/market.sqlite` 与 `database/trials.sqlite`，无代码差异）
- **隔离工作分支 / Worktree**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`
- **提交记录**：核心修复 commit `1bf6c37`，收尾测试/守卫/报告 commit 紧随其上（`git log -n 2` 可查，均未合并至 `main`）
- **冻结数据日期 (`as_of`)**：`2026-12-22` · **模型版本**：`p0-v2`
- **主仓库状态**：未合并 `main`、未推送 `origin/main`、未部署生产环境；Codex 既有未提交文件（`CHANGELOG.md`、`HANDOFF.md`、`STATUS.md`、`logs/codex.md`、`docs/*.png`）全程未触碰。

---

## 1. 环境验证状态总览

| 环境 | 状态 | 说明 |
| --- | --- | --- |
| **本地单元测试与构建** | **VERIFIED** | `tsc --noEmit`: 0 errors · TS tests: `46/46` pass (0 fail, 0 skip) · Python pytest: `22/22` pass · Ledger parity: `5/5` pass · SEC 5-ticker idempotency: pass · `next build`: clean · `git diff --check`: clean |
| **本地预览 (`http://localhost:3100`)** | **VERIFIED (with 1 limitation)** | API `/api/mcts/teva`、`/api/v1/companies`、`/api/v1/catalysts`（JSON/CSV/headers，`X-RateLimit-Policy` 已统一为 `advisory only (not enforced server-side); 60 req/min recommended per IP`）与 Chromium 实景验证 `TEVA`/`NSRX`/`RVMD`/`BLTE`/`NVO(58)`/`Watchlist`（重保存后 `0` 误报且刷新保持）均已通过；`Watchlist` 的 `localStorage` 手工注入/切换账号/损坏 JSON 场景因 `webview_browser` 禁止 `page.evaluate` 未在浏览器内注入（已由单测覆盖）。 |
| **生产环境 (`https://seebio.vercel.app`)** | **NOT_DEPLOYED** | 仅只读抽测当前线上 `/api/mcts/teva`（`p0-v2`, `completed`, `$1,838.25M`）。本轮修复严格保留在 `fix/second-review-r01-r12`，待用户批准后合并与发布。 |

---

## 2. R01–R12 + P2-14 验收矩阵

| ID | 状态 | 原始复现与根因 | 修改文件与函数 | 修复前后数值 / 测试名称与结果 | 证据路径与剩余限制 |
| --- | --- | --- | --- | --- | --- |
| **R01** | **PASS** | 原可转债同时加债又加转股数，且混用 `discountPct`。 | `lib/biotech-finance.ts` (`computeFinancingDilution`)；`components/ValuationBrief.tsx` | 修复前：单列混合加债与股数。修复后：`$500M / 100M股 / 筹$80M @ $4 / 溢价25% / 费2%` → 净入账 `$78.4M`、转股价 `$5`；未转股 **`$4.984`**、全转股 **`$4.9862`**。`tests/r2-valuation-r01-r02-r03-r11.test.ts` PASS；浏览器 `TEVA` 双列 `-$15.951` vs `-$15.671`（`+16.00M` 股）。 | commit `1bf6c37`。限制：未建模票息、赎回/回售、capped call 及内嵌期权价值（已在 UI 显式声明）。 |
| **R02** | **PASS** | 入口将未知债务/受限现金/HQ 强转为 `0`，`CommonOutstanding` 冒充稀释股，`rightsUnverified` 未接 UI。 | `lib/biotech-finance.ts` (`resolveProvenancedUsd`, `computePerShareBridge`)；`components/ValuationBrief.tsx` | 5 态溯源；覆盖框字符串默认 `""` + `Clear`；保留 `$11.50` 正常例；债务 `null` 压制、`0`→`verified_zero`、手填 `"0"`→`user_assumption`；`CommonOutstanding` 默认压制。测试：`r2-valuation-r01-r02-r03-r11.test.ts` PASS；浏览器 `RVMD` 填 `0`→`Assumption`+`Clear`→恢复 `Unavailable`；`rightsUnverified` 与 `NSRX` 均压制。 | commit `1bf6c37`。无未闭环限制。 |
| **R03** | **PASS** | 原 `bridgePost` 直接对净 Pipeline NPV 乘 `(1 - costIncreasePct/100)`，负 NPV 会反向变好。 | `lib/valuation.ts` (`stressFixedCashFlows`, `runCompanyMcts`)；`components/ValuationBrief.tsx`；`components/ValuationModel.tsx` | 修复前：净值 `-$100M` 成本 `+20%` → `-$80M`。修复后：压力仅乘未来成本现金流 → **`-$140M`**；`TEVA` `+20%` 成本与 `+6m` 延期实测：`Fixed baseline $2.55B vs Re-optimized MCTS $2.69B (delta $142M)`。测试：`r2-valuation-r01-r02-r03-r11.test.ts` PASS。 | commit `1bf6c37`。`modelStatus !== "completed"` 时禁用重估输入并提示限制。 |
| **R04** | **PASS** | `components/PublicRecords.tsx` 硬编码 `list.slice(0, 12)`，NVO 58 条仅显示 12 条。 | `lib/catalysts.ts` (`sliceGroupItems`)；`components/PublicRecords.tsx` | 修复前：仅可见 12/58。修复后：`165 companies · 1,523 events`、导出 `Export CSV/JSON (1523)`；NVO 初始 12 + `Show more (+25)` + `Show all (58)` 显示全部 **`58` 条唯一记录** + `Collapse to 12`。测试：`r2-workflows-r04-r05-r06.test.ts`（0/1/12/13/58 全覆盖）PASS。 | commit `1bf6c37` + polish commit。无未闭环限制。 |
| **R05** | **PARTIAL** | 原快照无版本/时间/范围，空关注可覆盖基线，且存在 `.slice(0, 64)` EDGAR URL 截断碰撞。 | `lib/watchlist-monitor.ts` (`parseWatchBaseline`, `saveWatchBaseline`)；`components/StockDesk.tsx` | 收紧 `saveWatchBaseline` 禁止任何空列表/0 条目保存（含首次访问）；先写存储再更新状态；按 `storage`（账号前缀）隔离。修复 `.slice(0, 64)` 后浏览器 `TEVA+SRPT`（80 条）：点击保存 → **`0` 误报行**，刷新后保持 `No date or status changes detected since your last saved baseline snapshot.`。测试：`r2-workflows-r04-r05-r06.test.ts` PASS。 | 截图：`.../browser_evidence/43e832b1-c6fd-41cc-9022-e510b9736801/final_step_30.png`（修复前复现）及 `.../final_step_43.png`（修复后 0 误报）。限制：`webview_browser` 禁止 `page.evaluate`，未在浏览器内直接注入损坏 JSON / 切换账号场景。 |
| **R06** | **PARTIAL** | 原 `computeWatchDiffs` 用 `else if` 丢失同期状态变更；跨公司同 URL 误去重；filing ID 截断碰撞。 | `lib/watchlist-monitor.ts` (`computeWatchDiffs`, `deduplicateAnnouncements`)；`components/StockDesk.tsx` | 单测覆盖：双变更（`date_and_status_changed` 输出 2 条 `old → new`）、仅改日期、仅改状态、不变、重复公告、同日不同试验、跨公司同 URL 均 PASS。 | 截图同 R05（`final_step_43.png`）。限制：`webview_browser` 禁止直接改写 `localStorage`，未在浏览器内注入同一试验双变更截图。 |
| **R07** | **PASS** | 原用 20 个自然日且按同日排除全部事件。 | `lib/event-study.ts` (`computeEventWindowStudy`) | 改按**交易日索引差 `<= 20`**，仅排除自身 `eventId`，保留同日其他事件，按 ID 去重；缺日历或时点输出 `overlapUncertainty`。测试：`r2-stats-r07-r10-r12-movers.test.ts` PASS（`overlappingEvents = 2`：同日+第20交易日；第21日排除）。 | commit `1bf6c37`。无付费交易所节假日库，已显式披露不确定性。 |
| **R08** | **PASS** | P1 把 22 条 `annual_div4` 混入 `ocf_q_usd` 并称 98.1% 真实单季。 | `scripts/enrich-sec-companyfacts.py` (`extract_standalone_ocf`)；`lib/public-data.ts`；`pages/api/v1/companies.ts`；`components/ValuationBrief.tsx`；`components/PublicRecords.tsx` | 全量 594/594 刷新（`failed=0`）+ 5-ticker 重复运行幂等一致：**`566`** 真实单季（95.3%）、**`17`** `annual_div4_proxy`（`ocf_q_usd=NULL`，0 泄漏）、**`11`** 无数据。测试：`tests/test_sec_ocf.py` `5/5` PASS；浏览器 `NSRX`/`BLTE` 均标 `Unavailable` + `annual_div4_proxy`。 | commit `1bf6c37` + 幂等验证。无未闭环限制。 |
| **R09** | **PASS** | 原 `avg4` 允许 2 条数据出“4Q 均值”且重算不清理旧值。 | `scripts/enrich-sec-companyfacts.py` (`extract_standalone_ocf`, `apply_enrichment_result`) | 严格连续 4 个有效单季（间隔 `75..110d`）：由旧 **`583`** 纠正至 **`532`** 家（89.6%），部分 `1–3Q` **`14`** 家单独标注；`ocf_4q_avg_usd!=NULL AND ocf_4q_count!=4` = **`0`**；成功覆写清零旧均值，失败保留标 `fetch_failed_stale`。测试：`tests/test_sec_ocf.py` PASS。 | commit `1bf6c37`。无未闭环限制。 |
| **R10** | **PASS** | 原 `evaluateTimeSplitCalibration` 在测试集空时回退 `valid`，在训练集空时用测试集算基准。 | `lib/calibration.ts` (`evaluateTimeSplitCalibration`) | 强制 `predictionDate` 与 `outcomeKnownDate`；空测试返回 `insufficient_test_split`；空训练返回 `insufficient_train_split`；延迟结果禁入训练；正常例 **`Brier = 0.065`**；改测试标签不变训练基准（`0.5`）。测试：`r2-stats-r07-r10-r12-movers.test.ts` PASS。 | commit `1bf6c37`。仍无经审计公司级真实标签集，保持 `baseline_only`。 |
| **R11** | **PASS** | 原 `delayMonths` 未被融资函数或管道消费。 | `lib/valuation.ts` (`stressFixedCashFlows`, `runCompanyMcts`)；`components/ValuationBrief.tsx`；`components/ValuationModel.tsx` | 单测：`13.4 - 9 = +4.4 mo`，`+6 mo` 延期 → **`-1.6 mo`**；`$100 @ 10%` 延后 12 mo → **`$90.91`**；股数不变。浏览器 `TEVA` 显示 `6 mo → 2 Q discrete MCTS rounding`；快照与 `Reset Scenario` 同步。 | commit `1bf6c37`。无未闭环限制。 |
| **R12** | **PASS** | 原缺 `pre1d` 与 `pre20d` 却称 `±1/5/20`。 | `lib/event-study.ts`；`components/MethodologyView.tsx`；`docs/API_V1_AND_MCP_SPEC.md` | 补齐 6 原始收益窗口（`pre1d/pre5d/pre20d/post1d/post5d/post20d`）与端点公式；拒混用 `adjClose`/`close`（`mixed_rejected`）；区分 `sampleOngoing`/`missingBarsDetected`/`verifiedHalt`；`IV` 保持 `unavailable`。测试：`r2-stats-r07-r10-r12-movers.test.ts` PASS。 | commit `1bf6c37`。无未闭环限制。 |
| **P2-14 (附加)** | **PASS** | 原 5–19 个观察值无提示称为完整 20 日均量。 | `lib/movers.ts` | 新增 `avgVolumeDays`、`isPartialVolumeWindow`、`avgVolumeLabel`（`"${n}D partial avg vol (<20 obs)"`）及更新 `denominatorLabel`。测试：`r2-stats-r07-r10-r12-movers.test.ts` PASS。 | commit `1bf6c37`。无未闭环限制。 |

---

## 3. P0 红线与 TEVA 四情景配对置信区间（冻结快照 `2026-12-22`）

- **`budget > cash`（无外部融资、现金 ≥ 0）**：**`0`**（2,688 行全库核验）
- **非 `completed` 状态含非空 `ruin_pct`**：**`0`**
- **`asset_sale_pct != 0`**：**`0`**
- **`SRPT / NCT06952686`**：`WITHDRAWN`、`PHASE3`、`2030-11-30`，已被催化筛选剔除。
- **Python / TypeScript 账本一致性（`scripts/verify_ledger_parity.py`）**：**5 / 5 场景逐季完全一致**：
  - `baseline_12q`：12Q | 期末现金 `$77,000,000.00` | 峰值估值 `$1,250,000,000.00` | DCF 现金入账 `$0.00`
  - `zero_cash`：4Q | `$0.00`
  - `cost_stress_1.2x`：12Q | `$72,000,000.00`
  - `delay_add_2q`：14Q | `$109,000,000.00`
  - `asset_sale_25pct`：12Q | `$389,500,000.00` | DCF 现金入账 `$312,500,000.00`
- **TEVA 四情景配对 CRN 差值（`n = 1,000`，`p0-v2`）**：
  - `baseline`：budget `$1,838.25M` · MCTS `$3,600.51M` vs rNPV `$3,601.21M` · ruin `0.0% / 0.0%` · **diff `−$0.70M` (SE `$0.31M`, 95% CI `[−$1.31M, −$0.10M]`)** — *区间严格低于 0，不应笼统称为零均值随机波动。*
  - `cost`：budget `$1,838.25M` · MCTS `$3,495.21M` vs rNPV `$3,496.66M` · ruin `0.0% / 0.0%` · diff `−$1.45M` (SE `$0.84M`, 95% CI `[−$3.10M, +$0.21M]`)
  - `delay`：budget `$1,838.25M` · MCTS `$2,942.95M` vs rNPV `$2,937.98M` · ruin `0.0% / 0.0%` · diff `+$4.97M` (SE `$4.10M`, 95% CI `[−$3.06M, +$12.99M]`)
  - `tight`：budget `$919.12M` · MCTS `$3,109.24M` vs rNPV `$3,104.59M` · ruin `15.3% / 15.4%` · diff `+$4.64M` (SE `$4.68M`, 95% CI `[−$4.53M, +$13.82M]`)

---

## 4. 本地预览 API 核验（`http://localhost:3100`）

- `GET /api/mcts/teva` → `modelVersion="p0-v2"`, `status="completed"`, `budget=$1,838,250,000`, `ruin=0%`
- `GET /api/v1/companies?ticker=TEVA&limit=5` → HTTP 200, `X-API-Version: 1.0`, `X-RateLimit-Policy: advisory only (not enforced server-side); 60 req/min recommended per IP`, `rowCount=1`, `ocfMethod="standalone_3m"`, `totalDebtUsd=32867000000`, `sharesKind="DilutedWeightedAvg"`
- `GET /api/v1/catalysts?ticker=NVO&limit=2` → HTTP 200, `X-API-Version: 1.0`, `X-RateLimit-Policy: advisory only (not enforced server-side); 60 req/min recommended per IP`
- `GET /api/v1/companies?ticker=NSRX&limit=5` → `ocfQUsd=null`, `ocfAnnualProxyUsd=-257250`, `ocfMethod="annual_div4_proxy"`
- `GET /api/v1/companies?limit=10` JSON vs CSV → JSON `rowCount=10`, CSV `11` 行（1 表头 + 10 行）
- `GET /api/v1/catalysts?ticker=NVO&hideInferred=1&limit=500` JSON vs CSV → JSON `rowCount=32`, CSV `33` 行（1 表头 + 32 行）
- `MCP`：`docs/API_V1_AND_MCP_SPEC.md` 明确标注为草案文档，未部署在线 MCP 服务。

---

## 5. 证据路径与复现命令

- 浏览器截图（修复前 EDGAR 截断误报复现）：`/Users/tommy123/.gemini/antigravity/brain/b49703d3-efd8-4385-bd2d-926fd81dcd15/browser_evidence/43e832b1-c6fd-41cc-9022-e510b9736801/final_step_30.png`
- 浏览器截图（修复后 0 误报且刷新持久化验证）：`/Users/tommy123/.gemini/antigravity/brain/b49703d3-efd8-4385-bd2d-926fd81dcd15/browser_evidence/43e832b1-c6fd-41cc-9022-e510b9736801/final_step_43.png`
- 机器可读测试摘要：`reports/second_review_summary.json`
- 复现命令（在 `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review` 下）：
  - `npx next typegen && npm run check`
  - `node --test --experimental-strip-types tests/*.test.ts`
  - `.venv/bin/python -m pytest -q`
  - `.venv/bin/python scripts/verify_ledger_parity.py`
  - `npm run build`
  - `git diff --check`

# SEEBIO 第二轮独立复审整改报告（R01–R12 + P2-14）

- **复审日期**：2026-12-26（对应任务书 2026-12-25）
- **参考基线**：`origin/main` `9c434d7`（包含任务书指定参考 `f73d464`；相比 `576dcbc` 仅更新了 `database/market.sqlite` 与 `database/trials.sqlite`，无代码差异）
- **隔离工作分支 / Worktree**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`
- **冻结数据日期 (`as_of`)**：`2026-12-22` · **模型版本**：`p0-v2`
- **主仓库状态**：未合并 `main`、未推送 `origin/main`、未部署生产环境；Codex 既有未提交文件（`CHANGELOG.md`、`HANDOFF.md`、`STATUS.md`、`logs/codex.md`、`docs/*.png`）全程未触碰。

---

## 1. 环境验证状态总览

| 环境 | 状态 | 说明 |
| --- | --- | --- |
| **本地单元测试与构建** | **VERIFIED** | `tsc --noEmit`: 0 errors · TS tests: `45/45` pass · Python pytest: `22/22` pass · Ledger parity: `5/5` pass · `next build`: clean · `git diff --check`: clean |
| **本地预览 (`http://localhost:3100`)** | **VERIFIED (with 1 note)** | API `/api/mcts/teva`、`/api/v1/companies`、`/api/v1/catalysts`（JSON/CSV/headers）与 Chromium 实景验证 `TEVA`/`NSRX`/`RVMD`/`BLTE`/`NVO`/`Watchlist` 已执行；`Watchlist` 的 `localStorage` 手工改写因 `webview_browser` 禁止 `page.evaluate` 未在浏览器内注入（已由单测覆盖）。 |
| **生产环境 (`https://seebio.vercel.app`)** | **NOT_DEPLOYED** | 仅只读抽测当前线上 `/api/mcts/teva`（`p0-v2`, `completed`, `$1,838.25M`）。本轮修复严格保留在 `fix/second-review-r01-r12`，待用户批准后合并与发布。 |

---

## 2. R01–R12 + P2-14 验收矩阵

| ID | 状态 | 根因与修复文件/函数 | 实测关键证据与数值 | 剩余限制 |
| --- | --- | --- | --- | --- |
| **R01** | **PASS** | `lib/biotech-finance.ts` (`computeFinancingDilution`) + `components/ValuationBrief.tsx`：拆分 `discountPct` 与 `conversionPremiumPct`；可转债输出互斥 `unconverted` / `ifConverted` 双腿，手续费仅扣一次，保留原债，加简化条款声明。 | 单测：`$500M / 100M股 / 筹$80M @ $4 / 溢价25% / 费2%` → 净入账 `$78.4M`、转股价 `$5`；未转股 **`$4.984`**、全转股 **`$4.9862`**。浏览器 `TEVA` 双列实测：`-$15.951` vs `-$15.671`（`+16.00M` 股，含声明）。 | 未建模票息、赎回/回售、capped call 及内嵌期权价值（已在 UI 显式声明）。 |
| **R02** | **PASS** | `lib/biotech-finance.ts` (`resolveProvenancedUsd`, `computePerShareBridge`) + `components/ValuationBrief.tsx`：引入 5 态溯源（`verified`/`verified_zero`/`unavailable`/`user_assumption`/`not_applicable`）；覆盖框改为字符串默认 `""` + `Clear`；区分毛非受限现金/总债/净现金；接通 `rightsUnverified` 与基本股代理开关 `allowBasicSharesAsProxy`。 | 单测：`$11.50` 正常例保留；债务 `null` 压制、`0` 标 `verified_zero`、手填 `"0"` 标 `user_assumption`；`CommonOutstanding` 默认压制。浏览器 `RVMD` 初始压制 → 填 `0` 变 `Assumption` + 出现 `Clear` → 点 `Clear` 恢复 `Unavailable`；`rightsUnverified` 勾选即时压制；`NSRX` 压制并列 4 条原因。 | — |
| **R03** | **PASS** | `lib/valuation.ts` (`stressFixedCashFlows`, `runCompanyMcts`) + `components/ValuationBrief.tsx` + `components/ValuationModel.tsx`：移除 `netNpv * (1 - costPct/100)`；成本压力仅作用于未来成本现金流；输出 `fixedPolicyStressedMeanUsd` 与重优化 MCTS 差值，避免与情景下拉重复加压。 | 单测：收入 PV `$100M`、成本 PV `$200M`、原净值 `-$100M`、成本 `+20%` → **`-$140M`**（非 `-$80M`）；正净值与零成本测试通过。浏览器 `TEVA` `+20%` 成本与 `+6mo` 延期实测：`Fixed baseline policy: $2.55B vs Re-optimized MCTS: $2.69B (delta: $142M)`。 | 当 `modelStatus !== "completed"` 时禁用管道重估输入并提示限制。 |
| **R04** | **PASS** | `components/PublicRecords.tsx`：将 `list.slice(0, 12)` 改为按 Ticker 独立 `expandedLimits` 状态，增加 `Show more (+25)`、`Show all (N)`、`Collapse to 12` 与剩余数；工具栏区分 `companies` 与 `events`；切换任何筛选器均重置分页与展开状态。 | 浏览器 `Catalysts → Phase 3 → Group by ticker → NVO`：`165 companies · 1,523 events`、导出 `Export CSV (1523)` / `Export JSON (1523)`；展开 `NVO` 初始 `12` 条 → 点 `Show all (58)` 展示全部 **`58` 条唯一记录**并出现 `Collapse to 12`。 | — |
| **R05** | **PARTIAL** | `lib/watchlist-monitor.ts` (`parseWatchBaseline`, `saveWatchBaseline`) + `components/StockDesk.tsx`：v2 快照含 `savedAt/companyCount/itemCount/scope`，兼容旧数组；空列表禁止覆盖已有非空基线；先写存储再更新状态；按 `storage`（账号前缀）重载；**修复浏览器复现出的 `.slice(0, 64)` EDGAR URL 截断碰撞 bug**。 | 单测：v2/旧数组/损坏 JSON/空覆盖拒绝/写入异常保留原基线全通过。浏览器实测：关注 `TEVA`+`SRPT` → 保存 `2 companies · 80 items` → 刷新后持久化成功。 | `webview_browser` 禁止 `page.evaluate`，未在浏览器内直接注入损坏 JSON / 切换账号场景；`.slice(0, 64)` 修复后已重跑构建与单测，但未再次打开 Chromium 截图确认 `0` 误报行。 |
| **R06** | **PARTIAL** | `lib/watchlist-monitor.ts` (`computeWatchDiffs`, `deduplicateAnnouncements`) + `components/StockDesk.tsx`：去掉 `else if`，同一事件同时输出 `changes[]`（`date_and_status_changed`）；URL 去重限定在同 Ticker 内避免跨公司误去重；使用稳定完整 URL 作为 filing ID。 | 单测：同一 NCT `2027-03-15/RECRUITING → 2027-06-30/SUSPENDED` 同时输出 2 条 `old → new`；跨公司同 URL 保留 2 条。 | 受限于 `webview_browser` 无 `localStorage` 注入能力，未能在实时浏览器直接构造同一试验双变更并截图。 |
| **R07** | **PASS** | `lib/event-study.ts` (`computeEventWindowStudy`)：改按**交易日索引差 `<= 20`** 计算重叠事件，仅排除自身 `eventId`，保留同日其他独立事件，按 ID 去重；缺失日历或时点输出 `overlapUncertainty`。 | 单测：同日另一事件计入、`EV-SELF` 排除、重复 ID 去重、第 20 个交易日（自然日 >20）计入、第 21 个交易日不计入（`overlappingEvents = 2`）。 | 无付费交易所官方节假日库，依赖输入价格条日期序列并显式标明不确定性。 |
| **R08** | **PASS** | `scripts/enrich-sec-companyfacts.py` (`extract_standalone_ocf`) + `lib/public-data.ts` + `pages/api/v1/companies.ts` + `components/ValuationBrief.tsx` + `components/PublicRecords.tsx`：严格同财年差分与季度间隔校验；`annual_div4_proxy` 独立存入 `ocf_annual_proxy_usd`，`ocf_q_usd` 严格置 `NULL` 并排除出已验证风险筛选。 | pytest `5/5` 全过（Q1/H1/9M/FY → `-10/-25/-30/-40M`；FY-only → `ocf_q_usd=None`, proxy=`-30M`）。全量 **594/594** 刷新成功（`failed=0`）：`566` 家真实单季、`17` 家 `annual_div4_proxy`（`ocf_q_usd!=NULL` 计数 = **`0`**）。浏览器 `NSRX`/`BLTE` 均显示 `Unavailable` + `annual_div4_proxy`。 | — |
| **R09** | **PASS** | 同脚本：`ocf_4q_avg_usd` 强制要求连续 4 个有效单季（间隔 `75..110d`、去重、无代理值）；不足 4 季单独写入 `ocf_avail_avg_usd` + `ocf_avail_q_count`；抓取成功覆写清零旧派生值，失败保留旧值并标 `fetch_failed_stale`。 | pytest 覆盖 2Q/3Q/缺季/重算清零旧均值。全库核验：严格 4Q 由旧 `583` 纠正至 **`532`** 家；`1–3Q` 部分均值 **`14`** 家；`ocf_4q_avg_usd!=NULL AND ocf_4q_count!=4` = **`0`**。 | — |
| **R10** | **PASS** | `lib/calibration.ts` (`evaluateTimeSplitCalibration`)：强制 `predictionDate` 与 `outcomeKnownDate`；测试集为空返回 `insufficient_test_split`；训练集为空（且无冻结外部基准）返回 `insufficient_train_split`；延迟结果不得泄漏入训练集；基准仅来自训练期或冻结外部值。 | 单测：`0.8→1, 0.3→0` 得精确 **`Brier = 0.065`**；全训练/全测试/延迟结果/改变测试标签不变训练基准（`0.5`）均通过。 | 仍无经审计公司级真实标签集，线上保持 `baseline_only`。 |
| **R11** | **PASS** | `lib/valuation.ts` + `components/ValuationBrief.tsx` + `components/ValuationModel.tsx`：`delayMonths` 联动催化窗口余量、连续现金流折现（`stressFixedCashFlows`）及离散季度 MCTS（`Math.round(delayMonths / 3)`，显式披露），绝不改变股数；快照与 `Reset Scenario` 完整同步。 | 单测：`13.4 - 9 = +4.4 mo`，`+6 mo` 延期 → **`-1.6 mo`**；`$100 @ 10%` 延后 12 mo → **`$90.91`**。浏览器 `TEVA` 实测 `6 mo → 2 Q discrete MCTS rounding`。 | — |
| **R12** | **PASS** | `lib/event-study.ts` + `components/MethodologyView.tsx` + `docs/API_V1_AND_MCP_SPEC.md`：补齐全部 6 个原始收益窗口（`pre1d/pre5d/pre20d/post1d/post5d/post20d`）与端点说明；拒绝混用 `adjClose`/`close`（`mixed_rejected`）；区分 `sampleOngoing`/`missingBarsDetected`/`verifiedHalt`；无基准时不称超额收益。 | 单测 6 窗口逐项精确核对通过；混用 `adjClose`/`close` 被拒返回 `null`；`IV` 保持 `unavailable`。 | — |
| **P2-14 (附加)** | **PASS** | `lib/movers.ts`：新增 `avgVolumeDays`、`isPartialVolumeWindow`、`avgVolumeLabel`；5–19 日观察窗显式标注 `${n}D partial avg vol (<20 obs)`，更新 `denominatorLabel`。 | 单测：10 根 bar（前 9 根用于均量）→ `avgVolumeDays=9`, `isPartialVolumeWindow=true`, 标签匹配 `9D partial`。 | — |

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
  - `baseline`：budget `$1,838.25M` · MCTS `$3,600.51M` vs rNPV `$3,601.21M` · ruin `0.0% / 0.0%` · **diff `−$0.70M` (SE `$0.31M`, 95% CI `[−$1.31M, −$0.10M]`)** — *注意：区间严格低于 0，不应笼统称为零均值随机波动。*
  - `cost`：budget `$1,838.25M` · MCTS `$3,495.21M` vs rNPV `$3,496.66M` · ruin `0.0% / 0.0%` · diff `−$1.45M` (SE `$0.84M`, 95% CI `[−$3.10M, +$0.21M]`)
  - `delay`：budget `$1,838.25M` · MCTS `$2,942.95M` vs rNPV `$2,937.98M` · ruin `0.0% / 0.0%` · diff `+$4.97M` (SE `$4.10M`, 95% CI `[−$3.06M, +$12.99M]`)
  - `tight`：budget `$919.12M` · MCTS `$3,109.24M` vs rNPV `$3,104.59M` · ruin `15.3% / 15.4%` · diff `+$4.64M` (SE `$4.68M`, 95% CI `[−$4.53M, +$13.82M]`)

---

## 4. 本地预览 API 核验（`http://localhost:3100`）

- `GET /api/mcts/teva` → `modelVersion="p0-v2"`, `status="completed"`, `budget=$1,838,250,000`, `ruin=0%`
- `GET /api/v1/companies?ticker=TEVA&limit=5` → HTTP 200, `X-API-Version: 1.0`, `X-RateLimit-Policy: advisory only (not enforced server-side); 60 req/min recommended per IP`（注：`catalysts.ts` 已同步修正该响应头）, `rowCount=1`, `ocfMethod="standalone_3m"`, `totalDebtUsd=32867000000`, `sharesKind="DilutedWeightedAvg"`
- `GET /api/v1/companies?ticker=NSRX&limit=5` → `ocfQUsd=null`, `ocfAnnualProxyUsd=-257250`, `ocfMethod="annual_div4_proxy"`
- `GET /api/v1/companies?limit=10` JSON vs CSV → JSON `rowCount=10`, CSV `11` 行（1 表头 + 10 行）
- `GET /api/v1/catalysts?ticker=NVO&hideInferred=1&limit=500` JSON vs CSV → JSON `rowCount=32`, CSV `33` 行（1 表头 + 32 行）
- `MCP`：`docs/API_V1_AND_MCP_SPEC.md` 明确标注为草案文档，未部署在线 MCP 服务。

---

## 5. 证据路径与复现命令

- 浏览器最终截图：`/Users/tommy123/.gemini/antigravity/brain/43e832b1-c6fd-41cc-9022-e510b9736801/browser_evidence/43e832b1-c6fd-41cc-9022-e510b9736801/final_step_30.png`
- 机器可读测试摘要：`reports/second_review_summary.json`
- 复现命令（在 `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review` 下）：
  - `npx next typegen && npm run check`
  - `node --test --experimental-strip-types tests/*.test.ts`
  - `.venv/bin/python -m pytest -q`
  - `.venv/bin/python scripts/verify_ledger_parity.py`
  - `npm run build`
  - `git diff --check`

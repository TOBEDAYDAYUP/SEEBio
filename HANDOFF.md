# 给双 Agent 下一轮开发的交接（Codex / Antigravity）

2026-12-15 Toronto。本项目由 OpenAI Codex 与 Google Antigravity（即使底层切换 Claude 亦保持 `antigravity` 身份）共同维护。工作前必须完整阅读 `AGENTS.md` 规定的全部文件及双方完整日志（`logs/codex.md`、`logs/antigravity.md`），先运行 `python3 handoff.py review` 核实状态，改动/测试前取锁并仅在会话内存保存 `$TOKEN`。

## 现场与已完成核验
- **Git 与目录**：根目录 `/Users/tommy123/Documents/ChatGPT/SEEBio`，`main...origin/main [ahead 1]`（HEAD `ac520a2`），工作区保留 15 个已跟踪文件的历史未提交修改及实验室/网站未跟踪文件。**严禁未经授权清理工作区、提交归属不明改动或推送远端**。
- **Codex 交接成果（2026-12-15）**：完成 M0–M5 实验室代码、双 Agent 协作文档、互斥锁 `handoff.py`、版本化归档 `lab/archive.py`、独立重放 `scripts/check_depletion.py`、中文报告 `reports/CURRENT_RESEARCH_REPORT.md` 与 `experiments/index.json`。
- **Antigravity 首次独立技术审查（2026-12-15）**：
  - 复核通过：`make test` 11/11 通过（3.17s，1 项 Starlette 弃用警告）；`scripts.check_depletion` 确认 `143/1000`（14.3%，Wilson 95% CI `[12.27%, 16.61%]`）完全可复现（53.68s）；无未来信息泄漏；M1/M2 解析及精确值、CPU/MPS 复现一致；`handoff.py` 互斥可靠。
  - **重要遗留进程提醒**：现场存在 PID `5339`（`uvicorn lab.api:app --host 127.0.0.1 --port 8765`，13:41 启动，加载旧版内存代码）。如需重启 API 或占用了 8765 端口，需先向用户确认或使用 8766 端口独立验证。
  - **审查新发现摘要**（详细路径、行号与量化证据见 `logs/antigravity.md` 与 `docs/KNOWN_ISSUES.md`）：
    1. `[P0]` `npm run check` 在 `components/CompanyFactors.tsx:7` 报 `TS2724`（`reportFor` 缺失）；该文件及 `lib/factors.ts` 为未跟踪零引用半成品，且 5 个 SQLite 库均无结构化财报表。
    2. `[P1]` `MCTS - Flat` 在基准下仅 `+7.78`（95% CI `[-15.38, +30.91]`，无显著差异）；`SCALE=1000` 与绝对折现使 `MCTS(32)` 近似均匀采样，从而在 `cost`/`delay` 下错选负 rNPV 早期项目导致排序反转（提高预算至 128/256 可恢复）。另发现 `lab/search.py:80` 限时截断误回传 `0.0`、`budget<len(actions)` 顺序饥饿，以及 4/5 压力情景下 `Milestone` 均值高于 `MCTS`。
    3. `[P1]` `Neural` 劣化（`-66.10`）源于 PUCT `FPU=0` 引发 `q=0` 动作饥饿（5/11 动作 0 访问，98.2% 路径僵化走 `2→7→9`）、12 回合样本第 3 轮后过拟合仍存末轮权重、特征缺失成本/时长/概率，且总转移数少 `7.5×`。
    4. `[P1/P2]` `lab/archive.py` 不验写锁 token、不检 `cancel` 标记、`algorithm` 硬编码、`model.pt` 非原子写；`lab/api.py` 重启后将仍在跑子进程误判 `failed`；`lab/finance.py` DCF 单位/项目差异未接入、`demo()` 跨路径取样隐患。

## 最短操作路径
在根目录使用 `.venv/bin/python`（取锁后执行测试/实验）：
- `make test`：运行 11 项 Python 单元测试（含锁、归档、环境与 API）。
- `.venv/bin/python -m scripts.check_depletion`：只读逐季重放核验 `143/1000`。
- `make dev`（端口 `8765`；若 `PID 5339` 仍在运行，请用 `.venv/bin/python -m uvicorn lab.api:app --host 127.0.0.1 --port 8766`）。
- 归档实验：`make demo`、`make smoke`、`make benchmark`、`make train`、`make experiment ARGS="--n 10 --budget 32"`、`.venv/bin/python -m lab.archive --resume ID`、`make report`。
- 网站类型检查：`npm run check`（当前阻塞于 `components/CompanyFactors.tsx:7`）。

## 下一阶段修复优先级建议
1. **P0（网站编译）**：向用户确认 `components/CompanyFactors.tsx`、`lib/factors.ts` 与未提交改动的归属及财报数据源方案后，修复 `TS2724` 并验证 `npm run check` 与 `npm run build`。
2. **P1（搜索与公平实验）**：征得模型/算法修改授权后，修复 `lab/search.py`（未访问顺序打乱、限时截断安全退出、UCT 探索尺度与 PUCT FPU）及 `lab/neural.py`（早停、特征、压力重训），并在多种子、等转移/大样本等墙钟下复核 `cost`/`delay`/`Neural`。
3. **P1（工程可靠性）**：加固 `lab/archive.py` 锁校验与 `cancel` 检查、`lab/api.py` 进程存活性识别、`tests/test_archive.py` 中途断点测试，并清理确认遗留的旧进程与无效中断目录。
## 2026-12-15 最新进展（P0 / P1 修复后待统一整理文档）
- **P0 已解决**：`PID 5339` 已停止；`lib/factors.ts` 补齐 `reportFor`（无财报源时全 `null` 不造假），`tests/factors.test.ts` 3/3 通过，`npm run check` 与 `npm run build` 均通过。
- **P1 已解决并完成多种子归档验证**：已更新 `lab/search.py`、`lab/neural.py`、`lab/run.py`、`lab/archive.py` 与 `tests/test_lab.py`（`make test` 14/14 通过）。6 组新归档均通过逐季现金流审计：`base` 多种子（`n=300`）`MCTS=470.59`、`Neural=450.48`（`Neural - MCTS` CI 跨零），`half` 场景 `Neural=471.64` 显著优于 `MCTS=379.64`，`cost`/`delay`/`shock`/`extended` 全部反超 `Milestone`。详见 `logs/antigravity.md`。
- **当前待办**：按用户计划，下一轮先执行工程文档统一整理（同步 `docs/`、`reports/CURRENT_RESEARCH_REPORT.md`、`CHANGELOG.md`、`ROADMAP.md` 等），并酌情处理 P2 工程加固项（归档锁校验、`cancel` 校验、API 重启状态、DCF 单位）。
## 2026-12-18 线上发布与交接状态（完整续跑指南见 `docs/CLERK_AND_NEXT_PHASE_HANDOFF.md`）
- **GitHub `main`**：已同步 Clerk 认证外壳（`@clerk/nextjs` + `proxy.ts` + `/sign-in` + `/sign-up` + 完整 `SettingsHub`）、Wealthsimple 风格高级股价互动图表、`Overview` 一体化旗舰 Dashboard、8 套原创编辑风小插画、`ProductModal` 与直白估值改版（`https://github.com/TOBEDAYDAYUP/SEEBio`）。
- **Vercel 生产环境**：项目 `seebio`（`prj_elmqLHZhKQwOFpd4i3NdJ3eFJXvv`，团队 `SPTL`），线上地址 `https://seebio.vercel.app/`。
- **下一棒指引**：请优先阅读 [docs/CLERK_AND_NEXT_PHASE_HANDOFF.md](file:///Users/tommy123/Documents/ChatGPT/SEEBio/docs/CLERK_AND_NEXT_PHASE_HANDOFF.md)，内含 3 分钟 Clerk 密钥激活步骤及后续 P1–P4 工程任务（云端状态同步、Stripe 订阅、自动定时刷库与文档整理）。写锁在推送后释放并核验 `free`。

## 2026-12-18 Toronto · Codex 最新交接
从 2d44311 继续，本轮改动留在工作区，未推送。先读 docs/CLERK_AND_NEXT_PHASE_HANDOFF.md 末节。默认图表与访客路径通过本机测试。下一步需专属 Clerk、Supabase 与隔离 Stripe 测试配置，按末节验收，生产订阅仍关闭。不要在无关 Supabase 项目建表。无本轮后台服务。

## 2026-12-18 06:42 Toronto · Clerk 接续
已提供插件卡片。待用户在 Mac 终端完成 Clerk CLI 登录后复查 whoami，按用户指定的现有应用执行 link，再仅拉取 dev 到 Git 忽略的 .env.local。勿运行 init。重新构建后验证注册、登录、退出。

## 2026-12-18 06:48 Toronto · Clerk 本地开发已连接
已连接用户指定的 My Application 开发实例，密钥仅在 Git 忽略的 .env.local。proxy.ts 修正同址重写循环。Chrome 已验证真实注册登录表单与访客保护，尚待用户身份验证、退出及跨设备测试。未部署。勿重新 init。

## 2026-12-18 06:59 Toronto · 部署暂停
原 Vercel 生产版保留。自动审批拒绝 market.sqlite 外发，待用户明确授权。Clerk production 未创建，待自有域名。Vercel CLI 提示需账户 2FA。

## 2026-12-18 07:10 Toronto · 已发布
https://seebio.vercel.app 生产 dpl_GnFvSAdJaLpamA7g7jJPgwz9d1RA 由本地文件直接部署，GitHub 未同步。Clerk 默认生产实例使用 /__clerk 代理，域名更换时同步修改 ClerkShell。邮箱密码表单、访客工作台、LLY 历史已验证，真实注册、邮件投递、Google OAuth、云同步与支付未验收。

2026-12-18 Toronto · Clerk 生产密码最少 8 位，含大写和数字，特殊符号可选。线上代理已复核。


## 2026-12-18 Toronto · Antigravity Disease Hub (v1) + Overview 动量荐股 & 箭头指引更新
- 已合流保留 Codex 的 Clerk `/__clerk` 生产代理、`WorkspaceSync`、`pricing`、`api/user/state`、`api/billing/*` 并上线 **Disease & Market Intelligence Hub (v1)**（`lib/disease-intel.ts`、`components/DiseaseIntelligence.tsx`、`tests/disease-intel.test.ts`）。
- 本轮新增工作台 `→` / `←` 箭头导航、服务端全市场 `1M`/`6M` 动量计算（`lib/market.ts`）、`Overview` 自动选股引擎（`lib/overview-featured.ts`：`1M` 涨幅最快且 `6M > 0`），以及主图眉行右侧小齿轮弹窗 + `SettingsHub` 云同步联动（`lib/workspace-state.ts` 扩展 `overviewMode` / `overviewTicker`）。
- 全部检查通过（`npm run check`、`node --test` 16/16、`npm run build`、`make test` 14/14），写锁已释放确认 `free`。下一步可按需要演进 Disease v2。
2026-12-19 Toronto · 本地完成 10 张医药投资 SVG 插画，入口见 components/SpotIllustration.tsx，明暗预览 docs/illustrations-preview.png。尚未发布。

2026-12-19 15:17 Toronto · 10 张插画已部署至 https://seebio.vercel.app ，生产版本 dpl_5TqZ8rb6KxWY1cHSDLc3XgUZ77GG。直接从本地发布，未推送 GitHub。

2026-12-19 15:29 Toronto · 本地完成 Settings 三分区、估值表行内情景计算和静态指标卡悬停修复。预览 docs/settings-day.png 与 docs/settings-mobile.png。访客路径通过，登录态管理面板未实测。本轮未发布。

2026-12-19 15:38 Toronto · Settings 三分区、估值行内计算和静态卡片修复已部署 https://seebio.vercel.app 生产 dpl_AvV3fck6qEX4aT8DnU3RqzEsnkkE。正式站五页访客检查通过。直接从本地发布，GitHub 尚未同步。

2026-12-19 15:48 Toronto · Overview 筛选布局与 Drugs 箭头已发布至 seebio.vercel.app，dpl_5GnNrb2YtJdYquAQoppAmUgtFfqn READY，390/1440 访客复测通过，未推送 GitHub。

2026-12-19 16:03 Toronto · M6 本地数据验收通过。12/18 日线 669/670（SCNI 保留 12/04），FDA 3931 条关联 74 家，试验 2050 条关联 368 家，SEC 新增 5735。GitHub Actions 分源更新，待生产验证。财务字段未刷新，跨设备缺专属 Supabase。

2026-12-19 16:06 Toronto · M6 数据已上线 dpl_DwRpu47pakzyQJHj5jjChq82sgzY。GitHub 853811c 的自动发布因作者未关联被拦，改用已授权 Vercel 直接部署，生产 API、390/1440 验证通过。定时刷新工作流加发布状态检查，首次定时推送仍待验证。专属云同步待确认。

2026-12-19 18:23 Toronto · M6 续验。GitHub main f0b7c03 对应生产 READY；正式快照 670 家、FDA 3931、试验 2050。云端价格 50553053469 通过，无新行，SCNI 缺失。FDA 50552978994 云端 404，本机 scripts/refresh-local.py fda 验证通过，默认只检查，--publish 才推送。尚未安装 Mac 定时任务，未创建 Supabase。下一次有新行情须核实机器人发布。

## 2026-12-29 Toronto · Round 5.1 (Home, Navigation & Global Search Redesign — PR Review Pending)
- **分支 / Worktree**：`feature/round-5-1-home-navigation` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`（基于生产基线 `d0cd098972ab40825f3aa05780fca97086b049cf`）。**未合并 `main`、未部署生产、未启动 Round 5.2**。
- **核心改动**：按已批准视觉参考重构设计令牌（Light `#F8F8F5/#FFFFFF/#20211F/#787974/#E9EAE5/#789C89/#245B45`，Dark 暖石墨 `#161715/#1E201D/#2B2D28`）、Google Fonts（`Newsreader` + `Inter`）、可折叠左侧栏（`244px ↔ 68px`，5 主导航 + 3 底部项 + 账户弹窗保留全部二级研究模块入口 + 移动端抽屉）、全新 `/workspace` Home（动态时间/用户问候与轻量合法化学结构 `MolecularArt`、Hero 全局搜索、`My watchlist` 真实 30 日历史 sparkline 与增删持久化、`Upcoming catalysts` 精度保留时间轴、`Recent updates` 真实动态），以及全站内页紧凑 `⌘K` 搜索弹窗。
- **保护边界**：`database/`、`scripts/`、`lib/valuation.ts`、`lib/biotech-finance.ts`、`lib/event-study.ts`、`lib/calibration.ts`、`app/api/user/state/` 全部零改动。
- **待办**：等待用户与 ChatGPT 视觉审阅 PR #2 与 Vercel Preview 后，再决定合并或进入 Round 5.2。

## 2026-12-29 Toronto · Round 5.1 Pre-Merge Corrections（3 项 Codex P2 全部闭环）
- 已在 `feature/round-5-1-home-navigation`（PR #2）修复 3 项 Codex P2：`#5086873087`（严格按 `ownershipAudit.interventions` 区分试验干预与在研资产，排除对照组/背景药/第三方及非特异性治疗，未验证权益使用中性标签 `Trial intervention (<TICKER>-sponsored · <PHASE>)` 且高证据等级优先去重）、`#5086873094`（搜索/催化剂/更新保留精确 `trial=NCT...` 参数，`Pipeline` 自动筛选并弹出对应试验详情）、`#5086873104`（`shouldHandleRowKeyActivation` + Remove 按钮 `onKeyDown` `stopPropagation` 阻断 `Enter`/`Space` 冒泡导航）。
- 加固并实测验证 `Escape` 退出与焦点恢复（Hero 搜索保留焦点于输入框，Modal 搜索焦点恢复至触发按钮）。
- 7 张实景截图打包于 `reports/SEEBIO_Round_5_1_Screenshots.zip` 供外部审查下载。未合并 `main`、未部署生产、未启动 Round 5.2。

## 2026-12-29 Toronto · Round 5.1 Final Visual Approval Corrections（最终视觉审批微调）
- 按 ChatGPT 视觉审批意见完成 3 项限定微调（严守 Scope Freeze，零金融模型/数据库/权益规则改动）：
  1. **桌面端主内容宽度**：`.ws-home` 由 `min(880px, 100%)` 增至 `min(1000px, 100%)`（`+13.6%`）；侧栏折叠后扩展至 `min(1120px, 100%)`（超宽屏 `1920px` 仍保持合理居中留白）。
  2. **Watchlist 行情说明前置**：新增动态辅助函数 `formatWatchlistMarketMeta` / `formatIsoDateReadable`，将 `30-session trend · 1D change · Close Dec 21, 2026 · Delayed` 直接置于 `My watchlist` 标题下方，消除走势图与 1D 涨跌周期误解；底部页脚精简为公共数据源快照说明，避免重复。
  3. **移动端公司名规范化**：新增通用法人后缀规范化函数 `formatCompanyDisplayName`（无任何单公司硬编码例外，全量 `670` 家公司校验通过），移动端改为 `价格 / 1D 涨跌` 纵向堆叠布局，使 `390px` 与 `320px` 均完整单行显示 `Johnson & Johnson`、`Bristol-Myers Squibb`、`Merck & Co.`（无截断）；完整法定名称保留于 `title`、`aria-label` 与公司详情页 `<h1>`。
- 自动化验证：`tsc` `0` 错误 · TS **`100/100`** PASS · pytest **`62/62`** PASS · `next build` PASS · 6 视口零横向溢出 · 0 控制台/hydration 错误。已更新 7 张最新截图打包于 `reports/SEEBIO_Round_5_1_Screenshots.zip`。
- 登录态说明：本地隔离 worktree 无已授权 Clerk 测试会话，真实登录态问候与云端同步写入诚实标记为 `NOT TESTED`。未合并 `main`、未部署生产、未启动 Round 5.2。

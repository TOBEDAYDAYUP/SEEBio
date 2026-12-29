# SEE BIO 本地实验室
## M0 已完成
make setup 通过，requirements.lock 与 reports/device.json。M3 16 GiB，macOS 27.2，Python 3.14，PyTorch 2.15，MPS 可用。1024 行矩阵含搬运及同步，CPU 1.737 ms，Metal 0.841 ms，最大绝对差 0.000032。下一步核账。
## M1 已完成
make test 与 make demo 通过。reports/demo/index.html、paths.csv、summary.json（路径 8 逐笔账）。10 万条，均值 −0.585179，解析 −0.979691，SE 0.517830。任务书零折现示例误差 0.09，20+35+42+5.46=102.46，154.7−102.46=52.24。下一步精确算例。
## M2 已完成
make test 通过，reports/exact.json 记录微型动态规划。首步项目 2，价值 651.520104。期限敏感性随 M4 运行。下一步策略对照。
## M3 已完成
make test 5 项通过。lab/search.py 提供五种策略，附 Milestone 对照。微型 MCTS 首步项目 2。下一步六策略独立测试与轨迹导出。
## M4 核心已通过
make smoke 微型 4 条，make benchmark 基准 100 条，MPS 训练与 CPU 加载推理成功。reports/{smoke,benchmark,stress,timed,depth128}，压力各 10 条、墙钟 3ms 各 10 条、128 搜索 3 条。make test 7 项通过，含隐藏事件与恢复。基准耗时约 12.5 秒，峰值约 485 MB，预计千条 125 秒、磁盘约 140 MB。已启动 .venv/bin/python -m lab.run standard --n 1000，见 reports/standard.log。下一步本地交互和验收。
M4 千条已完成，reports/standard/progress.json 为 7000/7000，详细指标在 summary.json。每条路径独立保存，已保留单独的 100 条计时。

## M5 已完成本地验收

- make dev 启动 http://127.0.0.1:8765/ 。独立 FastAPI 与浏览器界面，现有网站工作区保留。make test 最终 8 项通过，无失败。Starlette 的 httpx 测试客户端出现一项弃用提示。
- Chrome 桌面端改折现率至 5%，运行 100000 条，刷新、导出 ZIP 并复算，reports/replay/paths.csv 与导出逐字节一致，摘要完全一致。另跑 2 条六策略并回放第 2 季，390px 三页无横向页面溢出。取消返回 cancelled。
- reports/sensitivity 五组各 100 条。make report 生成 reports/report.html。执行 .venv/bin/python -m lab.audit 核验 422346 个季度的合法动作、金额和折现，详见 reports/audit.json。
- 中文手册 lab/GUIDE.md，复现命令 lab/README.md，输入 configs/base.json。固定计划忽略预算限制，另报资金缺口。网络训练用 Metal，单状态推理和搜索用 CPU。墙钟实验每组 10 条、128 搜索每组 3 条，只作诊断。未运行十万条嵌套搜索，未验证跨设备训练一致性。
- 恢复时先核对 git status 和 reports 下的 config、progress、summary。同一 ID 单进程续跑，命令 .venv/bin/python -m lab.run long32 --n 2000 --budget 32 。下一步可按需要扩展压力实验。

## 2026-12-15 Toronto · 双 Agent 交接复核（以本节为当前口径）

M0 本机通过，跨机未测。M1 固定计划、M2 微型 DP、M3 五策略已测试。M4 六策略及附加对照可运行，千条 MCTS 逐季重放一致，143/1000，Wilson 95% [12.27%,16.61%]。压力结果存在反转。M5 本地 UI 与 API 已实现，本轮验证归档子进程，网页历史验收见上，重启恢复不完整。旧网站 npm run check 因 TS2724 失败。

本轮 make test 11 通过，1 弃用警告。make demo、train、experiment、smoke、benchmark、report 均执行。Metal 百条基准 reports/f647b8e25f304e58bed32dd624cf4029，14.16 秒。独立重放 54.69 秒。新实验按 docs/EXPERIMENT_DESIGN.md，替代上文旧长跑入口。重要结论见 reports/CURRENT_RESEARCH_REPORT.md。下一步先读 HANDOFF.md 和双方日志，现场锁以 python3 handoff.py review 为准。
## 2026-12-15 Toronto · Antigravity 首次独立技术审查与交接核验（当前口径）

- **测试与数据核验（已持锁实测）**：`make test` 11/11 通过（3.17s，1 项 Starlette 弃用警告）；`.venv/bin/python -m scripts.check_depletion` 逐季重放 1000 条一致，确认 `143/1000`（14.3%，Wilson 95% CI `[12.27%, 16.61%]`），实测用时 53.68s；`npm run check` 复现 `TS2724`（`components/CompanyFactors.tsx:7` 缺失 `reportFor`）；接口与重放检查未发现未来信息泄漏；`benchmark` 与 `f647...` (MPS) 七策略均值差 `0.0000`，CPU vs MPS 路径 0–1 数值一致。
- **新增关键审查结论（详见 `logs/antigravity.md` 与 `docs/KNOWN_ISSUES.md`）**：
  1. 基准下 `MCTS - Flat` 配对差 `+7.78`（95% CI `[-15.38, +30.91]`），两者无统计显著差异；因 `SCALE=1000` 叠加绝对折现 `df[q]` 使 UCT 探索项过大，在 `budget=32` 下近似均匀采样。
  2. `cost`/`delay` 反转原因为负 rNPV 项目增多后，`rNPV` 停止启动早期低值项目，而 `MCTS(32)` 因每动作仅 2–5 次高方差 rollout 反复错选负值早期项目并延迟高价值审批项目；只读诊断（前 20 路径）提高预算至 128/256 可单调恢复。
  3. `Neural` 劣化源于 PUCT `FPU=0` 导致 `q=0` 时 5/11 动作 0 访问（98.2% 路径僵化走 `2→7→9`）、12 回合小样本第 3 轮后过拟合仍存末轮权重、特征缺失成本/时长/概率，且总转移数比 MCTS 少 7.5×。
  4. 定位 `lab/search.py:80` 在 `ms>0`/步数上限中断时向 `Neural` 错误回传 `future=0.0`、`lab/search.py:41` 未打乱未访问顺序、`lab/archive.py` 不校验锁 token、以及遗留进程 `PID 5339` 占用 `127.0.0.1:8765`。
- **当前边界**：本次仅做独立只读审查与测试复核，未修改任何源码、配置或模型假设；待用户明确下一阶段指令后实施修复。
## 2026-12-15 Toronto · P0 与 P1 修复及多种子验证完成（当前口径）

- **P0 已修复通过**：已停止旧版 `PID 5339`；`lib/factors.ts` 实现严格不造假的 `reportFor`，新增 `tests/factors.test.ts`（3/3 通过）。`npm run check`、`node --test tests/factors.test.ts` 与 `npm run build` 均通过（0 错误）。
- **P1 搜索与神经网络已修复并验证**：
  - `lab/search.py` 修复未访问动作洗牌、相对折现 UCT (`C_UCT=0.3`)、规划内无泄漏 CRN + 控制变量基线、PUCT FPU 均值初始化 (`C_PUCT=1.0`)、混合叶评估 (`ROLLOUT_MIX=0.5`) 与限时截断保护。
  - `lab/neural.py` 扩展至 116 维可观测特征、双头网络、早停保存与原子落盘；`lab/run.py` 为压力情景单独训练（`shock` 保持盲测）；`lab/archive.py` 支持 `--seed`。
  - `make test` 14/14 通过；6 组新归档（`de6cb6eb...`、`3b778ccc...`、`ca186c74...`、`448efb33...`、`ac82f1ae...`、`79dbbd12...`）全部通过 `lab.audit.audit()`（217,162 季度），`experiments/index.json`（23 目录）与 `reports/archive.html` 已更新。
  - 多种子合并基准（`n=300`）：`MCTS=470.59`、`Neural=450.48` 均显著优于 `rNPV=157.13`（`Neural - MCTS = -20.11 [-62.65, +23.87]`，消除此前劣化）；`half` 下 `Neural=471.64` 显著高于 `MCTS=379.64`；`cost`/`delay` 下 `MCTS` 与 `Neural` 大幅回升并全面反超 `Milestone`；3ms 墙钟受 CPU 推理延迟影响 `Neural` 略低于 `MCTS`。
- **下一步**：按用户安排进入工程文档统一整理阶段（同步文档、研究报告、变更记录及评估 P2 工程加固项）。
## 2026-12-15 Toronto · GitHub 推送与 Vercel 生产部署上线

- **GitHub**：已获用户授权将本地修改与新增文件提交（`a566f73`）并推送至 `TOBEDAYDAYUP/SEEBio` 的 `main` 分支（`984461b..a566f73`）。
- **Vercel**：已在团队 `SPTL` 创建项目 `seebio`（`prj_elmqLHZhKQwOFpd4i3NdJ3eFJXvv`）并完成生产部署（`dpl_FBBLJgWi3ST8tfRGXgV5jL2Dc6xK`，状态 `READY`），主域名 `https://seebio.vercel.app/` 与 `/api/coverage` 实测返回 `200 OK`。
- **说明**：当前本地仅留有本轮部署日志更新（未再触发重复部署），待下一轮统一整理工程文档。
## 2026-12-15 Toronto · 线上图表、排版、筛选排序与 JNJ 数据修复上线

- 已修复 `app/globals.css` 深色模式变量缺失导致的图表全黑问题，并升级 `components/PriceChart.tsx`（默认 6M 渐变面积阴影、`1M..Max` 日线周期、`2Y/Max` 周线聚合、自动对数轴 `Log`）、`components/Issuer.tsx` 卡片间距与 `components/StockDesk.tsx` 默认按产品数排序。
- 补全 `scripts/refresh-public.py` 与 `scripts/refresh-trials.py` 中 `JNJ`（Janssen/Actelion 等）及主流药企别名并刷新 SQLite（总 FDA 参考升至 3,462 条，`JNJ` 142 项产品 + 15 项试验）。
- 已推送 `3bf6fe5` 至 GitHub 并通过 Vercel `dpl_8FEsikp7WFttNf7dUtLeymMBXpRD` 重新部署上线（`https://seebio.vercel.app/` 与 `/api/coverage` 均已验证 `200 OK`）。提示：本地可按需设置 `git config user.email` 匹配 Vercel 账号邮箱，避免 Git 推送自动部署被团队校验拦截。
## 2026-12-15 Toronto · 全站 UX/UI、侧边栏与信息架构自我迭代上线

- 已完成第三方视觉审计并实施全站重塑（`0775bfd` -> `bc90371` -> `977aec5`）：消除 `Overview`/`Watchlist` 及 `Companies`/`Stock Screener` 功能重复，重构侧边栏为 `Research`（含此前隐藏的 `Drugs`/`Clinical Trials`/`Diseases`/`Catalysts`）、`Analysis`（`Compare`/`AI Research`）与 `Portfolio`（`Watchlist` 整合 `Milestones`），顶栏挂载日/夜主题切换并去掉双大标题堆叠，优化日/夜配色、整洁图表刻度及窄屏响应式表格拟合。
- 验证结果：`npm run check`、`node --test tests/factors.test.ts`、`npm run build`、`make test`（14 passed）全通过；Vercel 生产构建 `dpl_BQQQNeGpssugXNTovfyL5yJrfhqJ` 为 `READY`，真实浏览器实景核验日/夜核心路由均无报错与溢出。
## 2026-12-16 Toronto · FDA 专利/SEC 财报融合、临床协议弹窗与 MCTS 自动估值上线

- `scripts/refresh-public.py` 融合 Drugs@FDA 获批/在售状态、FDA Orange Book 专利/独占期及 SEC XBRL 财报重建 `database/public.sqlite`（670 公司 / 3,462 产品 / 577 SEC 财报），新增 Supabase 镜像脚本 `scripts/sync-supabase.py` 与 `database/postgres_schema.sql`。
- 新增 `/api/trial/[nct]` 与 `StudyModal` 临床研究详情弹窗；上线 `lib/valuation.ts` 与 `ValuationModel`（公司产品自动 10Y DCF、专利悬崖筛选与销量/利润率/最新获批排序、MCTS vs 静态 rNPV 交互式估值与预填公式）；Overview 龙头卡片整卡可点，侧边栏 `AI Research` 已替换为 `MCTS Valuation`。
- 验证与线上状态：`npm run check`、`node --test tests/factors.test.ts tests/valuation.test.ts`、`npm run build` 与 `make test`（14 passed）全通过；已推送 `9eaa1be`，Vercel `dpl_AdUGuW687BLRjwkDBQJtsxkYuMrQ` 为 `READY`，实景交互复核通过。
## 2026-12-16 Toronto · 试验库扩库（371 企）、4,096×1,000 离线 MCTS 库与表格排版根治

- 修复 `app/theme.css` 全局 `overflow-wrap: anywhere` 导致的表首列四字竖排折行问题，精简 `ValuationModel` 明细表为 6 列并约束外层 Grid `minmax(0, 1fr)`；`scripts/refresh-trials.py` 扩库至 **371 家覆盖公司 / 2,108 项试验**（优先实验新药）。
- 新增 `scripts/precompute-mcts.py`、`database/mcts.sqlite`（4.80 MB，1,480 条 4,096 树展开 × 1,000 CRN 路径预计算记录）及 `/api/mcts/[symbol]`，展示 `5Y 专利悬崖营收`、`95% CI`、`P10/P50/P90` 及最多 16 项活跃管线分支访问占比；推送 `09ccb7a`，Vercel `dpl_ApUtPKRN7KPW4tfmfFwVMMMhAwri` 为 `READY`，真实浏览器实景复核通过。

## 2026-12-18 Toronto · 圆角字标、粒子 Hero、胶囊侧栏、可点产品详情与直白估值改版

- 更新 `SEEBIO` 圆角字标 SVG（暗/亮/登录/社交全覆盖），新增首页 `BioParticles` 动态粒子汇聚背景；左侧导航及核心按钮全面升级为 `border-radius: 999px` 胶囊造型，清除 `RESEARCH WORKSPACE` 及卡片冗余 `.eyebrow` 注释标签；`PriceChart.tsx` 保持不变。
- 新增 `ProductModal` 药品详情弹窗并接入 `Issuer -> Products` 与全局 `Drugs` 列表（支持点击查看专利期限、估值与关联临床试验并一键跳转单药预测）；`ValuationModel.tsx` 全面改写为面向活跃投资者的直白语言（含熊/中/牛三栏情景区间、直白单药计算器与可展开的深度 MCTS 统计抽屉）。
- `npm run check`、`node --test`（6/6）、`npm run build`、`make test`（14/14）全部通过。

## 2026-12-18 Toronto · `Companies` 合并入 `Overview` 旗舰 Dashboard + 编辑风插画改版

- 侧边栏取消独立 `Companies` 并整合进 `Overview`（兼容 `/workspace?view=companies` 与 `screener` 路由）：顶部搜索与筛选横幅（配原创耳机/收音机/磁带插画）→ 中央大号可切换股价图 → 6 家龙头药企卡片 → 插画覆盖指标、催化剂与全量 670 家公司目录。
- 新增 `components/SpotIllustration.tsx`（8 套原创编辑风矢量小插画），接入首页 6 大卡片、Overview、Drugs、Trials、Diseases、Catalysts、Compare、Valuation 与 Watchlist，并优化 `Valuation Breakdown` 在 1280px 下的列宽适配。
- `npm run check`、`node --test`（6/6）、`npm run build`、`make test`（14/14）全部通过。

## 2026-12-18 Toronto · Wealthsimple 风格高级股价图表升级

- 升级 `components/PriceChart.tsx` 与 `components/PriceChart.module.css`：清除点击蓝色聚焦框，实现全图即时二维十字准星（含右侧价格与底部日期标签）、Mac 触控板双指平移与捏合缩放 + 鼠标拖拽 + `− / + / Reset` 缩放、一级按钮 + 平铺二级菜单 `Indicators ▾`（Current Price / 1D Avg / 5D MA / 20D MA / Volume / RSI 14 / MACD / Log）与 `Draw ▾`（Trendline / Horizontal Level / Price Range / Undo / Clear），并删除图表底部 `Compare ticker` 输入框。
- `npm run check`、`node --test`（6/6）、`npm run build`、`make test`（14/14）全部通过。

## 2026-12-18 Toronto · Clerk 认证外壳、完整 Settings 中心与 Codex 交接文档上线

- 安装 `@clerk/nextjs` 并接入生产安全外壳（`proxy.ts`、`components/ClerkShell.tsx`、`app/sign-in/[[...sign-in]]`、`app/sign-up/[[...sign-up]]`、首页与工作台顶栏 `Log in / Sign up / UserButton`）；`Settings` 页升级为完整 `SettingsHub`（账户与邮箱验证、主题、默认图表样式 `Line/Candles`、表格紧凑度、本地数据 JSON 备份导出与重置）。
- 新增 [docs/CLERK_AND_NEXT_PHASE_HANDOFF.md](file:///Users/tommy123/Documents/ChatGPT/SEEBio/docs/CLERK_AND_NEXT_PHASE_HANDOFF.md) 供下一位 Agent（Codex / ChatGPT）接力完成 Clerk 密钥激活后的云同步、订阅与定时刷库。

## 2026-12-18 Toronto · Codex 本地更新，尚未部署
图表默认蜡烛和四项指标、日期避让、窄屏布局、画线与估值本地持久化已验证。P1 同步、P2 订阅外壳已编译，缺外部服务配置，不能视为已上线。类型检查、生产构建、Node 10/10、Python 14/14 通过。详见 docs/CLERK_AND_NEXT_PHASE_HANDOFF.md 末节。

## 2026-12-18 06:42 Toronto · Clerk 授权待完成
本地注册与登录预览均为 200，访客状态接口 401。CLI whoami 返回 auth_required。未生成密钥，未修改线上环境。

## 2026-12-18 06:48 Toronto · Clerk 本地开发已连接
已连接用户指定的 My Application 开发实例，密钥仅在 Git 忽略的 .env.local。proxy.ts 修正同址重写循环。Chrome 已验证真实注册登录表单与访客保护，尚待用户身份验证、退出及跨设备测试。未部署。勿重新 init。

## 2026-12-18 06:59 Toronto · 部署暂停
原 Vercel 生产版保留。自动审批拒绝 market.sqlite 外发，待用户明确授权。Clerk production 未创建，待自有域名。Vercel CLI 提示需账户 2FA。

## 2026-12-18 07:10 Toronto · 已发布
https://seebio.vercel.app 生产 dpl_GnFvSAdJaLpamA7g7jJPgwz9d1RA 由本地文件直接部署，GitHub 未同步。Clerk 默认生产实例使用 /__clerk 代理，域名更换时同步修改 ClerkShell。邮箱密码表单、访客工作台、LLY 历史已验证，真实注册、邮件投递、Google OAuth、云同步与支付未验收。

2026-12-18 Toronto · Clerk 生产密码最少 8 位，含大写和数字，特殊符号可选。线上代理已复核。

## 2026-12-18 Toronto · 箭头面包屑、Overview 动量自动荐股与自定义切换上线

- 已将工作台顶部路径分隔符与详情页返回键统一改为箭头（`Workspace → Diseases → Obesity & Weight Management`、`← Back to Diseases` / `← Back to Overview`）。
- 服务端 `lib/market.ts` 与 `lib/overview-featured.ts` 新增全市场 `1M` / `6M` 动量计算与 `Overview` 自动选股（默认展示近 1 个月涨幅最高且近 6 个月呈正趋势的个股），在 `Overview` 主图 `TICKER · USD · Daily · Log` 右侧接入小齿轮快捷弹窗并在 `SettingsHub` 与 `workspace-state.ts` 同步持久化（支持 `Auto-recommend` 与 `Custom company`）。
- `npm run check`、`node --test`（16/16）、`npm run build` 与 `make test`（14/14）全部通过，待推送部署线上复核。

2026-12-19 Toronto · 本地完成 10 张医药投资 SVG 插画，入口见 components/SpotIllustration.tsx，明暗预览 docs/illustrations-preview.png。尚未发布。

2026-12-19 15:17 Toronto · 10 张插画已部署至 https://seebio.vercel.app ，生产版本 dpl_5TqZ8rb6KxWY1cHSDLc3XgUZ77GG。直接从本地发布，未推送 GitHub。

2026-12-19 15:29 Toronto · 本地完成 Settings 三分区、估值表行内情景计算和静态指标卡悬停修复。预览 docs/settings-day.png 与 docs/settings-mobile.png。访客路径通过，登录态管理面板未实测。本轮未发布。

2026-12-19 15:38 Toronto · Settings 三分区、估值行内计算和静态卡片修复已部署 https://seebio.vercel.app 生产 dpl_AvV3fck6qEX4aT8DnU3RqzEsnkkE。正式站五页访客检查通过。直接从本地发布，GitHub 尚未同步。

## 2026-12-29 Toronto · Round 4 已 CLOSED；Round 5.1 最终视觉微调完成待批准合并
- **生产基线**：`main` @ `d0cd098972ab40825f3aa05780fca97086b049cf`（Round 4 正式关闭）。
- **Round 5.1 分支**：`feature/round-5-1-home-navigation`（PR #2 与 Vercel Preview，未合并 `main`、未部署生产、未启动 Round 5.2）。
- **完成内容**：全新 Home、可折叠侧栏与移动端抽屉、暖石墨深色模式与 `Newsreader` + `Inter` 字体体系；已完成 3 项 Codex P2 修复与 3 项最终视觉审批微调（`.ws-home` `1000px` / 折叠 `1120px`、`My watchlist` 下方动态周期与延迟行情说明、通用法人后缀规范化与移动端双行价格列使 `390px`/`320px` 完整单行显示公司名且保留法定全称）。
- **验证状态**：`tsc` 0 错误 · TS **`100/100`** PASS · Python **`62/62`** PASS · `next build` PASS · 6 视口（`1920`→`320`）零横向溢出 · 0 控制台/hydration 错误 · 3 项 Codex P2 与 `Escape` 退出/焦点恢复均已通过 · 最新 7 张截图打包于 `reports/SEEBIO_Round_5_1_Screenshots.zip`。金融模型与 SQLite 数据库零改动；登录态 Clerk 会话本地未实测（`NOT TESTED`）。

2026-12-19 15:48 Toronto · Overview 筛选布局与 Drugs 箭头已发布至 seebio.vercel.app，dpl_5GnNrb2YtJdYquAQoppAmUgtFfqn READY，390/1440 访客复测通过，未推送 GitHub。

2026-12-19 16:03 Toronto · M6 本地数据验收通过。12/18 日线 669/670（SCNI 保留 12/04），FDA 3931 条关联 74 家，试验 2050 条关联 368 家，SEC 新增 5735。GitHub Actions 分源更新，待生产验证。财务字段未刷新，跨设备缺专属 Supabase。

2026-12-19 16:06 Toronto · M6 数据已上线 dpl_DwRpu47pakzyQJHj5jjChq82sgzY。GitHub 853811c 的自动发布因作者未关联被拦，改用已授权 Vercel 直接部署，生产 API、390/1440 验证通过。定时刷新工作流加发布状态检查，首次定时推送仍待验证。专属云同步待确认。

2026-12-19 18:23 Toronto · M6 续验。GitHub main f0b7c03 对应生产 READY；正式快照 670 家、FDA 3931、试验 2050。云端价格 50553053469 通过，无新行，SCNI 缺失。FDA 50552978994 云端 404，本机 scripts/refresh-local.py fda 验证通过，默认只检查，--publish 才推送。尚未安装 Mac 定时任务，未创建 Supabase。下一次有新行情须核实机器人发布。

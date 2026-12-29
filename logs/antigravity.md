# Antigravity 工作日志

## 2026-12-15 14:19 至 14:22 America/Toronto · Google Antigravity（Gemini 4 Neon (High) 审查与交接）

- **Agent 名称**：`antigravity`
- **底层模型**：Gemini 4 Neon (High)（规划与审查）
- **本次任务**：首次正式接手 SEE BIO 项目，执行独立技术审查与交接核验（严格只审不改业务代码、配置文件与金融模型假设，不修改 `logs/codex.md` 及历史实验数据）。
- **起始状态**：
  - `python3 handoff.py review` 返回 `{"state": "free"}`。
  - Git 状态：`main...origin/main [ahead 1]`（HEAD `ac520a2`），工作区存在 15 个已跟踪文件的未提交修改及大量未跟踪文件（实验室代码、协作文档、网站新组件及本地报告）。
  - 现场遗留进程：检出 PID `5339`（13:41 启动，命令为 `Python -m uvicorn lab.api:app --host 127.0.0.1 --port 8765`），当前占用 `127.0.0.1:8765` 并运行旧版进程内存代码。
- **完整阅读清单**：
  - 16 份必读文件全文：`GEMINI.md`、`AGENTS.md`、`README.md`、`PROJECT_MAP.md`、`STATUS.md`、`ROADMAP.md`、`HANDOFF.md`、`CHANGELOG.md`、`docs/DECISIONS.md`、`docs/KNOWN_ISSUES.md`、`logs/codex.md`、`logs/antigravity.md`（初始为空）、`docs/SEE_BIO_CODEX.md`、`docs/ORIGINAL_WEB_BRIEF.md`（分段读完全部 1660 行）、`docs/COLLABORATION_BRIEF.md`、`reports/CURRENT_RESEARCH_REPORT.md`。
  - 核查的核心源码、测试、配置、文档与数据：`configs/base.json`、`Makefile`、`handoff.py`、`tsconfig.json`、`package.json`、`.gitignore`、`lab/{finance,environment,search,neural,run,archive,api,audit,device,report}.py`、`scripts/{check_depletion,experiment_index,report_index,inventory,refresh-evidence}.py`、`tests/test_{lab,handoff,archive}.py`、`components/{CompanyFactors,Issuer}.tsx`、`lib/{factors,coverage-types,public-data}.ts`、`docs/{ALGORITHMS,FINANCIAL_MODELS,MATHEMATICAL_FOUNDATIONS,EXPERIMENT_DESIGN}.md`、`reports/{standard,sensitivity,timed,depth128,benchmark,f647b8e25f304e58bed32dd624cf4029}/summary.json`、`reports/standard/training.json`、`reports/exact.json`、`reports/audit.json`、`experiments/index.json` 以及 5 个 SQLite 数据库表结构。

### 独立审查发现与证据

1. **[P0] 原有 Next.js 网站编译阻断（`reportFor` 缺失与半成品未接入）**
   - 位置：`components/CompanyFactors.tsx:7,41,81` 引用 `../lib/factors` 中不存在的 `reportFor` 导出；`lib/factors.ts:1-75` 仅定义了 `Report`、`ratioAxes`、`companyAxes` 等，无 `reportFor`。
   - 实测：`npm run check`（`tsc --noEmit`）报错 `TS2724: '"../lib/factors"' has no exported member named 'reportFor'` 并以状态码 1 退出。
   - 补充核实：`CompanyFactors` 与 `CompanyComparison` 均在未跟踪文件 `components/CompanyFactors.tsx` 中，全仓除自身外零引用；进一步检查 `database/*.sqlite` 五个数据库（`evidence.sqlite` 仅含 `profiles` 672 行与 `disclosures` 3667 行；`public.sqlite`、`market.sqlite`、`prices.sqlite`、`trials.sqlite` 均无财报数值表），`lib/coverage-types.ts:26-29` 的 `Coverage` 类型亦无结构化财报字段。因此 `reportFor` 缺失并非单行导出遗漏，而是结构化财报数据源尚未建立。

2. **[P1] MCTS 算法细节缺陷与 `cost`/`delay` 排序反转机理**
   - **绝对折现与固定缩放导致过度探索**：`lab/environment.py:72` 返回当季绝对折现奖励 `income*df[s.q+1] - (fee+cost)*df[s.q]`，而 `lab/search.py:4,65` 使用固定分母 `SCALE = 1000.` 与探索系数 `sqrt(2)`（`v/n/SCALE + sqrt(2*log(total+1)/n)`）。在 `budget=32`、11 个合法动作下，各分支仅访问 2–6 次，探索项约 `1.5–2.6` 远大于归一化价值差（`0.05–0.5`），导致搜索退化为近似均匀采样。
   - **基准 `MCTS - Flat` 无统计显著差异**：对 `reports/standard`（`n=1000`）配对重算得 `MCTS - Flat = +7.78`（SE `11.97`，2000 次 bootstrap 95% CI `[-15.38, +30.91]`，跨零），Codex 原报告未给出该对照区间。
   - **成本上涨（`cost` +25%）与研发延迟（`delay` +2 季）排序反转根因**：
     - 基准 `base` 下 9/10 项目独立 rNPV 为正（仅项目 0 为 `-0.98`）；`cost` 场景下 6/10 项目 rNPV 转负（项目 0–4、6），`delay` 场景下 4/10 转负（项目 0–2、4）。
     - 因此启发式 `rNPV` 自动停止启动低值/负期望早期项目（`cost` 早期项目 0–4、6 平均启动 `0.00` 次、总支出 `637.1M`、耗尽率降至 `21%`、均值升至 `456.96`；`delay` 早期启动 `1.51` 次、支出 `627.8M`、耗尽率 `18%`、均值 `413.39`）。
     - 反观 `MCTS(budget=32)` 受限于每动作仅 2–5 次高方差 `rNPV` rollout，无法准确识别负 rNPV 分支，在每季重规划中反复启动负期望早期项目（`cost` 早期启动 `8.58` 次、总支出 `1129.8M`、均值跌至 `153.58`；`delay` 早期启动 `8.38` 次、支出 `877.4M`、均值跌至 `132.73`）且推迟启动高价值审批阶段项目 10（`rNPV` 必在 `q=0` 启动，MCTS 平均延至 `q=3.2/4.0`）。
     - 只读敏感性诊断（`cost` 与 `delay` 前 20 条路径）：提高搜索预算单调改善 MCTS 表现——`cost` 均值：`MCTS(32)=-19.5 → MCTS(128)=+129.4 → MCTS(256)=+169.6`（vs `rNPV=217.6`）；`delay` 均值：`MCTS(32)=+74.9 → MCTS(128)=+183.9 → MCTS(256)=+203.6`（vs `rNPV=350.6`），证实 `budget=32` 不足以覆盖 11 动作×高方差二元临床结果，而非 MCTS 理论劣于短视规则。另发现 5 个压力场景中有 4 个（`half`/`cost`/`delay`/`shock`）极简 `Milestone` 策略均值高于 `MCTS` 且 `0%` 耗尽。
   - **未访问动作顺序偏置**：`lab/search.py:41,65-66` 先打乱 `order` 供 `Flat` 使用，但 `MCTS` 按 `max(node, key=score)` 遍历 `tree[s]` 插入顺序（`[-1, 0, ..., 9]`），遇到多个 `math.inf`（`n==0`）时固定先访问 `-1, 0, 1...`，在 `budget=8`（`lab/api.py:18` 合法选项）下尾部高值项目 7、8、9 永远获得 0 次访问。
   - **死代码与限时/步数截断回传 Bug**：`lab/search.py:55-59` 中 `if s not in tree: future=expand(s)` 在主循环第 43 行和第 70–74 行保证下永远不可达；更严重的是，第 55 行因 `ms>0` 或 `transitions>=limit` 中断时，对于 `Neural` 策略，第 80 行 `if not w.done(s) and name!="Neural": break` 放行，导致第 82–85 行将未评估叶节点的 `future=0.0` 错误回传并累加访问计数。

3. **[P1] Neural + MCTS 表现低于普通 MCTS（-66.10，95% CI [-93.85, -37.70]）的四重根因**
   - **PUCT 未访问动作 FPU=0 导致严重动作饥饿**：`lab/search.py:64` 对 `n=0` 分支令 `v/max(1,n)/SCALE = 0`，而 `q=0` 附近真实估值约为 `+529`（归一化 `+0.529`）。未访问分支缺少先验价值基准，且 `priors` 近均匀（`0.080–0.113`），只要首个高先验动作（如项目 2）获得一次正 rollout/叶估值（`+0.57`），其余尚未访问的分支得分始终落后于已访问分支。实查 `reports/standard/base-0.json`：`q=0` 时 11 个合法动作中有 5 个（含高价值项目 8）访问次数为 **0**，动作 2 独占 14/32 次访问；1000 条基准路径中 `Neural` 有 982 条第 1 季选项目 2、982 条第 2 季选项目 7、1000 条第 3 季选项目 9，策略僵化。
   - **样本极少且过拟合未做早停**：`lab/neural.py:23-55` 仅用 `12` 个教师回合（`reports/standard/training.json` 为 422 训练行、65 验证行）、`budget=16` 教师和单轨 Monte Carlo 实际回报训练 24 轮；验证损失在第 3 轮即达最低 `1.2727`，第 23 轮已过拟合至 `1.3949`，但代码直接保存末轮权重。
   - **特征缺失与分布外复用**：`lab/neural.py:7-11` 特征未编码阶段成本、阶段时长、成功概率、折现率、管理费或剩余现金流压力，且 `k/4` 将终止态 `-2/-1` 与在研态 `0..4` 混为一维线性特征；`lab/run.py:82-87` 压力情景直接复用 `base` 权重而不重训。
   - **预算口径不对等**：`reports/standard` 中 `MCTS` 消耗 `16,661,803` 次转移，`Neural` 仅消耗 `2,210,650` 次转移（少 `7.5×`）与 `738,658` 次 CPU 单状态推理，两者未在等转移预算或可信大样本等墙钟下公平对比。

4. **[P1] 比较公平性、统计代表性与模型局限**
   - **`rNPV` 缺少管理费现金流约束**：`lab/environment.py:37` 仅要求 `cash - fee >= cost`，`rNPV` 不会为在研项目预留后续季度管理费跑道，在 `half` 场景（初始现金 250M）前 100 条路径中有 72 条固定在第 12 季耗尽（`ruin=89%`）。
   - **诊断性小样本过小且未多种子验证**：`reports/timed`（`n=10`）与 `reports/depth128`（`n=3`）自由度极低，CI 跨度数百至上千且共享主种子 `42` 前缀流。
   - **`lab/finance.py:45-48` DCF 模式潜在逻辑瑕疵**：`payment()` 按年度 `y` 以 `(1+c.rate)**y` 折现（`configs/base.json` 定义 `units: "USD million / quarter"`，与季度折现 `df` 混合需明确说明，且 `y=1..exclusive+10` 完全未乘 `p.scale` 或项目差异字段，导致启用 `mode="dcf"` 时所有 10 个项目商业获批回款完全相同）。
   - **`lab/finance.py:90-102` 样例账本逻辑瑕疵**：`demo()` 按阶段重算 `alive.argmax()` 选取 `sample`，若不同样本存活分支不同，记录的 `ledger` 可能跨路径拼接（当前因成本/支付确定性且首条存活路径固定未触发，但设计脆弱）。

5. **[P1/P2] 归档、双 Agent 锁与 API 可靠性缺陷**
   - **归档不验证写锁凭证且存在归属与 TOCTOU 风险**：`lab/archive.py:39-40` 仅读取 `.agent-lock` 的 `agent` 字段，不校验 `token`，无锁直接运行会标成 `"local"`，他人持锁期间运行会被错误归属到持锁 Agent；且文件锁为相对路径 `reports/<id>/writer.lock`，不校验规范路径。
   - **`--resume` 未检查 `cancel` 标记**：`lab/archive.py:32-37` 允许已取消（含 `cancel` 文件）但未生成 `complete.json` 的目录继续运行，与 `lab/api.py:55` 将含 `cancel` 视为 `cancelled` 的状态机矛盾。
   - **API 重启状态误判**：`lab/api.py:54-55` 重启后内存 `jobs` 清空，若子进程仍在后台执行，`status()` 会误将其判为 `failed`。
   - **元数据与容错瑕疵**：`lab/archive.py:45` 硬编码 `algorithm` 字符串与真实实现脱耦；`lab/archive.py:25-26` 若无 `.git` 或 `git` 报错则无法创建归档；`lab/neural.py:55,58` 非原子写入 `model.pt` 与 `training.json`；`handoff.py:42` 锁记录缺 `pid` 与主机信息，增加故障确认难度；`tests/test_archive.py:9-15` 仅测试 `run()` 结束后抛异常，未覆盖中途缺失 `base-1.json` 时的断点重算；`.gitignore:29-31` 忽略 `database/*.sqlite` 但实际 5 个库中已有 4 个由历史提交跟踪，`!database/evidence.sqlite` 反而在工作区保留未跟踪库。

6. **[交叉验证通过项]**
   - **14.3% 现金耗尽率真实可复现**：`.venv/bin/python -m scripts.check_depletion` 逐季重放 1000 条 `reports/standard` 路径，确认 `143/1000 = 14.3%`，Wilson 95% CI `[12.27%, 16.61%]`，耗尽组均值 `-444.47`，未耗尽组 `+498.17`，所有 `trace`、`npv`、`cash`、`approved`、`ruin` 逐字段全匹配。
   - **无未来信息泄漏**：`lab/run.py:22-40` 将 `events` 均匀数表隔离在 `draw` 闭包内，`choose()` 仅接收不可见未来事件的 `rng`；`tests/test_lab.py:66-71` 对 `base` 与 `shock` 首步不变性通过（但仅测单一路径，且未对各阶段全序列做独立反事实测试）。
   - **M1/M2 解析与精确值核对一致**：`analytic()` 零折现成本 `102.46`、净值 `52.24`（`configs/base.json` 正确修正了 `docs/SEE_BIO_CODEX.md:39` 的 `102.55/52.15` 笔误）；微型 DP `reports/exact.json` 最优动作 `1`、价值 `651.5201041531617`。
   - **CPU/MPS 与历史 Benchmark 复现一致**：比对 `reports/benchmark`（历史）与 `reports/f647b8e25f304e58bed32dd624cf4029`（MPS, n=100）七策略均值差均为 `0.0000`；比对 `reports/standard`（MPS）与 `reports/15c280b65e474ae0b63e5f4460c5061c`（CPU）前两条路径，`MCTS` 与 `Neural` 的 NPV 逐位一致。
   - **双 Agent 写锁基础并发安全可靠**：`handoff.py` 使用 `fcntl.flock` 串行化申请与原子 `os.replace`，哈希存 `digest`，`test_lease` 通过。

- **创建 / 修改 / 删除的文件及理由**：
  - 本次审查严格执行“只审不改业务代码/实验数据/对方日志”要求，**未新建、未删除任何文件，未修改任何源码或 `logs/codex.md`**。
  - 仅在持有 `antigravity` 写锁期间更新以下 5 份协作/文档文件：
    1. `logs/antigravity.md`：首次追加完整独立审查日志。
    2. `STATUS.md`：追加 2026-12-15 Antigravity 独立审查与核验结论节。
    3. `HANDOFF.md`：同步双 Agent 交接状态、遗留进程 `PID 5339` 警示及修复优先级。
    4. `docs/KNOWN_ISSUES.md`：补充本次独立核查定位的具体代码行号与机理边界。
    5. `CHANGELOG.md`：追加本次独立审查与交接核验记录。
- **关键命令与实测结果（均在取得 `antigravity` 写锁期间执行）**：
  - `python3 handoff.py review` → `{"state": "free"}`
  - `npm run check`（只读）→ `components/CompanyFactors.tsx:7` 报 `TS2724`，退出码 `1`
  - `make test` → `11 passed, 1 warning in 3.17s`（Starlette/httpx 弃用警告），退出码 `0`
  - `.venv/bin/python -m scripts.check_depletion` → `n=1000, k=143, wilson=[0.12266731749770307, 0.16606498806098316], depleted=-444.4673525661435, solvent=498.1691016519739, weighted_loss=-63.55883141695852, seconds=53.677906667000116`，退出码 `0`
  - 只读诊断脚本：核验 `MCTS - Flat` 配对区间、Neural `q=0` 分支饥饿、`cost`/`delay` 场景 `rNPV` vs `MCTS(32/128/256)` 表现、5 个 SQLite 表结构、`benchmark` vs `f647...` 复现一致性及现场进程 `PID 5339`。
- **数据路径与未决风险**：
  - 核心实测数据仍位于 `reports/standard`、`reports/sensitivity`、`reports/benchmark`、`reports/f647b8e25f304e58bed32dd624cf4029`、`reports/15c280b65e474ae0b63e5f4460c5061c`。
  - 未决风险：旧版 uvicorn `PID 5339` 仍在监听 `127.0.0.1:8765`；`npm run check` 与 `next build` 均无法通过；`MCTS` 探索尺度、`Neural` PUCT FPU 与限时截断回传 bug 尚未修复；`cost`/`delay` 大样本多种子复核尚未执行。
- **对下一位 Agent 的建议**：
  1. 向用户确认工作区未提交旧站修改归属（尤其是 `components/CompanyFactors.tsx` 与 `lib/factors.ts`）以及是否停止遗留进程 `PID 5339` 后，先按 `P0` 处理 `reportFor` 编译阻塞。
  2. 获得修改模型/引擎授权后，按 `P1` 顺序修复 `lab/search.py`（未访问动作打乱、限时截断不误回传、UCT 动态尺度或贴现后剩余回报尺度、PUCT FPU 均值/先验估值），并在多种子与等预算/等转移数下重跑 `cost`/`delay`/`Neural` 对照。
  3. 修复 `lab/archive.py` 写锁鉴权、`cancel` 状态校验、`lab/api.py` 重启子进程状态识别及 `test_archive.py` 中途断点覆盖。
- **完成状态**：已完成首次接手、独立技术审查、测试复核与双 Agent 文档交接更新；写锁已释放并验证 `free`。
## 2026-12-15 14:42 至 15:02 America/Toronto · Google Antigravity（Gemini 4 Neon (High) · P0 与 P1 修复及多种子复核）

- **Agent 名称**：`antigravity`
- **底层模型**：Gemini 4 Neon (High)
- **本次任务**：按用户授权执行 P0（Next.js `reportFor` 编译阻塞与遗留进程 `PID 5339` 清理）和 P1（`lab/search.py`、`lab/neural.py`、`lab/run.py`、`lab/archive.py` 算法与实验可靠性修复，多种子及等墙钟对照验证），暂保留文档统一整理至下一阶段。
- **起始状态**：`python3 handoff.py review` 为 `free`；现场存在旧版 `uvicorn` 进程 `PID 5339`；`npm run check` 报 `TS2724`。

### 创建 / 修改 / 终止项及技术依据

1. **P0 修复（停止旧进程 + 补齐无造假 `reportFor` + 缺失值单元测试）**
   - 终止旧版后台进程 `PID 5339`（释放 `127.0.0.1:8765`）。
   - 修改 `lib/factors.ts`：新增 `emptyReport()` 与 `reportFor(data, company)`，仅读取可选 `Coverage.financials` 中经过有限数值/单位/日期/来源校验的 `Observation`，无财报数据源时全字段返回 `null`（绝不引入 `lib/financials.ts` 的虚构演示数据），使 `CompanyFactors` / `CompanyComparison` 诚实展示 `Unavailable` / `Unscored`。
   - 新建 `tests/factors.test.ts`（3 项 `node:test` 用例）：验证无财报表时返回全 `null` 与 `Unscored`、有效/无效观测值过滤、以及 3 家同行分位数与异常日期/非正分母拦截。
   - 实测：`npm run check`（`tsc --noEmit`）通过（0 错误）；`node --test tests/factors.test.ts` 3/3 通过；`npm run build` 编译与静态页面生成通过。

2. **P1 搜索、神经网络与归档参数修复**
   - 修改 `lab/search.py`：
     - 在 `expand(s)` 中对合法动作洗牌，消除 `budget < len(actions)` 时高索引项目（7/8/9）被确定性饿死的问题。
     - 将 UCT 探索尺度改为按节点相对折现缩放（`denom = SCALE * w.df[s.q]`，并经独立验证种子 `seed=100` 选定 `C_UCT = 0.3`、`C_PUCT = 1.0`、`ROLLOUT_MIX = 0.5`）。
     - 在规划内部（严格仅使用规划 `rng`，无任何未来事件泄漏）为 `Flat`/`MCTS`/`Neural` 引入公共随机数（CRN）与 `rNPV` 基线控制变量（Control Variate）：每个情景 `k` 仅计算一次基准 `v_ref` 且其状态转移如实计入 `transitions` 与时间/步数上限；枝估值以 `(sum(ref_vals[:n]) + v) / n` 无偏还原。
     - 修复 `Neural` PUCT：将未访问分支 FPU 从绝对 `0.0` 改为当前节点已访问优势均值（`sum(x[1])/total`）；叶节点采用混合评估 `(1 - ROLLOUT_MIX) * net_val + ROLLOUT_MIX * rnpv_rollout`；移除死代码并将截断保护 `if not completed or not path: break` 统一应用于全部搜索策略，消除 `ms>0` 或步数上限截断时向 `Neural` 错误回传 `future=0.0` 的 Bug。
   - 修改 `lab/neural.py`：特征扩展至 116 维可观测特征（含现金跑道、残余管理费、折现率及逐项目阶段成本/概率/当前 rNPV/合法性/状态 one-hot），升级 `PolicyValueNet`（`116→96→64` Tanh 双头网络），教师预算增至 24、训练 100 轮（AdamW `lr=3e-3, weight_decay=1e-4`），价值目标改为 `0.5 * realized + 0.5 * teacher_root_v` 并按 `SCALE * w.df[s.q]` 归一化；基于验证损失早停保存最优权重，并使用 `.tmp` + `os.replace` 原子落盘。
   - 修改 `lab/run.py` 与 `lab/archive.py`：`lab/run.py` 为已知非基准压力情景（`half`/`cost`/`delay`/`extended`）分别训练并加载对应权重（`shock` 仍严格盲测使用 `base` 权重）；`lab/archive.py` 新增 `--seed` 参数、动态读取算法超参串并更新默认训练回合数为 48。
   - 修改 `tests/test_lab.py`：新增 3 项测试（`budget=8` 高索引覆盖与 `Neural` `ms=0.001` 截断安全及多分支访问、全 10 项目多季度隐藏未来不变性、神经网络早停校验）。

### 实测测试与多种子归档实验结果

- **测试结果**：
  - `make test`：14/14 全部通过（8.41s，含 1 项预期 Starlette/httpx 弃用警告）。
  - `npm run check`：通过（0 错误）。
  - `node --test tests/factors.test.ts`：3/3 通过。
  - `npm run build`：通过。
- **中途中断与恢复实证**：`task-193` 因 `| head -n 1` 触发 `BrokenPipeError` 中止后，核实无残留 `lab.archive` 进程，使用 `handoff.py recover antigravity d4ac20f84cdffe63ec64843f --confirmed-stopped` 安全恢复锁，并成功 `--resume` 续跑 3 个中断归档目录。
- **新归档实验（均通过 `lab.audit.audit()` 逐季现金守恒与折现校验，总计 217,162 个季度）**：
  - `reports/de6cb6eb280547338c11ac72194d28ef`（`base`, `n=100`, `budget=32`, `seed=42`, `24,973` 季）
  - `reports/3b778ccca73e45639cfbaf227d81983b`（`base`, `n=100`, `budget=32`, `seed=101`, `24,845` 季）
  - `reports/ca186c74d90d442bb2b820d5337e823b`（`base`, `n=100`, `budget=32`, `seed=202`, `25,441` 季）
  - `reports/448efb336357479886370931f75ccc59`（`half/cost/delay/shock/extended`, `n=50`, `budget=32`, `seed=42`, `64,833` 季）
  - `reports/ac82f1aeab2b4a779d22ba8f0f90243b`（`half/cost/delay/shock/extended`, `n=50`, `budget=32`, `seed=101`, `64,544` 季）
  - `reports/79dbbd124aaa49ba91d084c63a2a5893`（`base`, `n=50`, `ms=3`, `seed=42`, `12,526` 季）
- **合并统计对比（修复前 vs 修复后）**：
  - **基准 `base`（多种子 `42/101/202` 合并 `n=300`）**：`rNPV = 157.13 (46.0% 耗尽)` | `Flat = 480.92 (11.3%)` | `MCTS = 470.59 (14.7%)` | `Neural = 450.48 (13.3%)` | `Milestone = 239.81 (0.0%)`。配对差：`MCTS - rNPV = +313.46 [+237.35, +392.67]`；`Neural - rNPV = +293.35 [+211.37, +370.37]`；`Neural - MCTS = -20.11 [-62.65, +23.87]`（**消除此前 `-66.10` 的显著劣化**）。
  - **压力情景（多种子 `42/101` 合并 `n=100`/组）**：
    - `half`：`rNPV = -50.31 (85%)` | `MCTS = 379.64 (24%)` | `Neural = 471.64 (24%)`（`Neural - MCTS = +92.00 [+30.72, +156.95]`，显著胜出）。
    - `cost`：`rNPV = 496.75 (17%)` | `MCTS = 325.95 (16%)`（由 `153.58` 大幅回升）| `Neural = 361.88 (12%)`（由 `164.24` 大幅回升）；`MCTS - rNPV = -170.80 [-247.28, -100.58]`。
    - `delay`：`rNPV = 332.19 (21%)` | `MCTS = 263.04 (13%)`（由 `132.73` 大幅回升，且显著高于 `Flat = 199.99`）| `Neural = 265.24 (17%)`；`MCTS - rNPV = -69.15 [-113.00, -21.85]`。
    - `shock`（盲测）：`rNPV = 88.18 (52%)` | `MCTS = 257.57 (18%)` | `Neural = 264.91 (22%)`（由 `51.87` 大幅回升）；`MCTS - rNPV = +169.39 [+69.07, +279.04]`。
    - `extended`：`rNPV = 218.29 (47%)` | `MCTS = 506.68 (16%)` | `Neural = 452.86 (19%)`；`MCTS - rNPV = +288.38 [+164.18, +422.04]`。
    - 全部 5 个压力情景中 `MCTS` 与 `Neural` 均已反超极简 `Milestone`。
  - **3ms 等墙钟对照（`n=50`, `seed=42`）**：`Flat = 470.89 (3.20s)` | `MCTS = 471.38 (3.27s)` | `Neural = 338.77 (3.77s)`（`Neural - MCTS = -132.60 [-248.60, -21.32]`，受限于 CPU 单状态推理开销，在 3ms 超短墙钟下少跑约 24% 转移步数）。
- **未决项与下一步**：工程文档统一整理（含 `PROJECT_MAP.md`、`ROADMAP.md`、`docs/`、`CHANGELOG.md`、`reports/CURRENT_RESEARCH_REPORT.md` 同步及按需处理 P2 归档鉴权/API 重启识别/DCF 单位等项）待下一轮统一完成。写锁已释放并验证 `free`。
## 2026-12-15 15:06 至 15:14 America/Toronto · Google Antigravity（GitHub 推送与 Vercel 部署上线）

- **Agent 名称**：`antigravity`
- **底层模型**：Gemini 4 Neon (High)
- **本次任务**：经用户明确授权，将全部本地更新（Next.js 网站、SQLite 数据库、R&D 实验室源码与协作文档）提交并推送至 `TOBEDAYDAYUP/SEEBio` (`main`)，并在 Vercel 团队 `SPTL` 创建并部署 `seebio` 生产环境。
- **执行操作**：
  - 暂存前执行安全校验（确认无 `.env`、`.agent-*`、`.venv/`、`node_modules/`、`.pt` 权重或原始 `reports/*` 大文件），提交 `a566f73`（76 个文件）并推送至 `https://github.com/TOBEDAYDAYUP/SEEBio`（`984461b..a566f73 main -> main`）。
  - 通过 Vercel MCP `create_git_project` 在团队 `SPTL`（`team_fR6eo2rqJB0Ba91cgijI0lyG`）创建项目 `seebio`（`prj_elmqLHZhKQwOFpd4i3NdJ3eFJXvv`），绑定 `TOBEDAYDAYUP/SEEBio`（`main` 分支）并触发部署（`dpl_FBBLJgWi3ST8tfRGXgV5jL2Dc6xK`）。
- **验证结果**：
  - 部署状态：`READY`（`target: production`，构建约 43s，5 个 SQLite 数据库完整打包至服务端路由）。
  - 生产访问实测：`web_fetch_vercel_url` 请求 `https://seebio.vercel.app/` 与 `https://seebio.vercel.app/api/coverage` 均返回 HTTP `200 OK`。
  - 注：本部署记录仅留在本地工作区，留待下一轮“工程文档统一整理”后按需一并同步。写锁已释放并验证 `free`。
## 2026-12-15 15:18 至 15:37 America/Toronto · Google Antigravity（修复线上图表阴影/周线/对数轴、公司页间距、筛选排序与 JNJ/药企数据）

- **Agent 名称**：`antigravity`
- **底层模型**：Gemini 4 Neon (High)
- **修复内容**：
  1. `app/globals.css`：在 `:root` 补齐深色模式语义色变量（`--accent-mark: #22c55e`、`--negative-ink: #ef4444`、`--surface`、`--active-surface` 等），消除深色模式下 SVG K 线/折线/成交量柱变黑不可见的根因。
  2. `components/PriceChart.tsx`：移除无日内数据支撑的 `1D`/`5D` 按钮，改为 `["1M","3M","6M","YTD","1Y","2Y","Max"]`（默认 `6M`）；默认折线图改为带 `<linearGradient>` 趋势渐变阴影的面积图（按区间涨跌切换红/绿）；K 线超过 130 个交易日（如 `2Y`/`Max`）自动聚合为周线（`toWeekly`）并加粗柱体/影线；新增 `Log` 对数坐标切换（且高波动/拆股样本 `high/low >= 20` 自动开启），Y 轴大数字紧凑缩写并加宽左侧留白。
  3. `components/Issuer.tsx` & `components/Issuer.module.css`：在公司概览 Tab 用 `.stack`（`gap: 18px`）统一分隔 Company profile、三指标卡片、PriceChart 与最新披露/试验卡片。
  4. `components/StockDesk.tsx`：Stock Screener 默认排序改为 `products`（Linked products 降序，其次 Tracked trials 降序，再按 Ticker）。
  5. `scripts/refresh-public.py` & `scripts/refresh-trials.py`：依据 Drugs@FDA `Applications.txt` 精确核实并补全 `JNJ`（`JOHNSON AND JOHNSON`、`JANSSEN PHARMS`、`JANSSEN BIOTECH`、`ACTELION` 等）及 `ABT`/`TEVA`/`BMRN`/`ALNY`/`JAZZ`/`NBIX`/`SRPT`/`ACAD`/`RARE`/`IONS`/`INCY`/`UTHR`/`EXEL`/`ARGX`/`HALO`/`AXSM`/`BCRX`/`PFE`/`BMY`/`SNY`/`AMGN` 别名，并新增 `jnj`/`mrna`/`teva`/`jazz` ClinicalTrials.gov 发起人映射，重建 `database/public.sqlite`（670 公司、3,462 产品参考，`JNJ` 142 项）与 `database/trials.sqlite`（`JNJ` 15 项、`MRNA` 15 项等）。
- **验证与上线**：
  - `npm run check`、`node --test tests/factors.test.ts`（3/3）、`npm run build` 全通过。
  - 提交 `3bf6fe5` 并推送至 `TOBEDAYDAYUP/SEEBio` (`main`)；因本地 Git 未配置全球邮箱导致 Git 自动部署触发 `BLOCKED`，已通过 Vercel MCP `create_deployment` 触发生产构建 `dpl_8FEsikp7WFttNf7dUtLeymMBXpRD`（`READY`）。
  - 线上实测 `https://seebio.vercel.app/`（200 OK，含 `linearGradient` 与 `3,462` 产品统计）及 `https://seebio.vercel.app/api/coverage`（200 OK，`JNJ` 含 142 项产品与 15 项试验）。
## 2026-12-15 22:24 至 22:44 America/Toronto · Google Antigravity（第三方 UX/UI 与信息架构审计及全站审美自我迭代上线）

- **Agent 名称**：`antigravity`
- **任务来源**：用户要求从第三方用户视角深度审视线上所有界面、左侧边栏违和感、功能重复与一/二级菜单配置，并自我迭代升级。
- **第三方审计核心问题**：
  1. 菜单与功能严重重复：`Overview` 与 `Watchlist` 同质（空态均为股票拾取器 + 信息流）；`Companies` 与 `Stock Screener` 共用同一 `StockDirectory`；顶部导航右侧 AI/Alerts/Profile 图标与左侧边栏重复。
  2. 核心研究实体缺失与断链：落地页展示的 `Drugs`（3,462）、`Clinical Trials`（477）、`Diseases`（447）、`Catalysts` 在侧边栏完全不可见；`Drug & pipeline intelligence` 错链 `trials`。
  3. 视觉与窄屏排版缺陷：过负的标题字距、公司详情页双大标题堆叠、未对齐的主题切换入口缺失、左栏硬边激活条及 `992px` 下 `Pipeline` 宽表 / 卡片徽章挤压。
- **架构与界面重塑（涉及文件）**：
  - `app/globals.css`、`app/theme.css`：优化日/夜配色体系、字距与层级卡片系统，重做侧边栏弹性滚动 + 底部固定页脚与药丸激活态，修正 `@media` 层叠顺序（`max-width: 960px` 提前折叠抽屉、`max-width: 1240px` 双列领先股卡片、`nowrap`/`flex-shrink: 0` 防止代码徽章与按钮折行）。
  - `components/Workspace.tsx`：重构一/二级菜单为 **Research**（`Overview`, `Companies`, `Drugs`, `Clinical Trials`, `Diseases`, `Catalysts`）、**Analysis**（`Compare`, `AI Research`）、**Portfolio**（`Watchlist`，保留 `screener` / `alerts` URL 兼容）及底部 `Methodology`/`Data Sources`/`Settings`/`Collapse`；顶栏嵌入 `<ThemeQuickSwitch />` 并移除重复快捷图标；公司详情页隐藏外层冗余大标题；同步更新过时的 `Information` 文案。
  - `app/page.tsx`、`components/MarketPreview.tsx`、`components/PriceChart.tsx`、`components/PriceChart.module.css`：新增 `compact` 预览模式、消除 3D 倾斜、格式化 `3,462` 覆盖数、补充顶部主题切换、升级 `niceTicks` 整洁坐标刻度与多日期 X 轴刻度及编号工作流卡片。
  - `components/StockDesk.tsx`、`components/Issuer.tsx`、`components/Issuer.module.css`、`components/PublicRecords.tsx`、`components/ResearchFeed.tsx`：重塑 `Overview` 为四指标 KPI + 6 大龙头行情 + 催化日程与动态双栏控制台；合并 `Companies` 与可折叠 `Screener`；升级 `Compare` 为归一化双线对比图 + 共同适应症 + 全指标对比矩阵；升级 `AI Research` 示例提问与精确公司/临床试验检索；整合 `Watchlist` + `Followed Milestones` 分段标签；统一公司详情页头部、单行带计数标签页、可搜索分页产品表及适应不同屏宽的 `Pipeline` 列宽。
- **验证、推送与视觉验收**：
  - 本地验证（持 `antigravity` 写锁执行）：清理 `.next` iCloud 冲突类型副本后，`npx next typegen`、`npm run check`、`node --test tests/factors.test.ts`、`npm run build` 与 `make test`（14 passed）全部通过。
  - GitHub 推送 `0775bfd` -> `bc90371` -> `977aec5`（`TOBEDAYDAYUP/SEEBio` `main` 分支）。
  - Vercel 生产部署：`dpl_FrLhpnkfE985TtAg5P8vaEFcVCHG` -> `dpl_3jhtPFNrXvrwLaHEUv4p2aHVs4KJ` -> `dpl_BQQQNeGpssugXNTovfyL5yJrfhqJ`（`READY`，主域名 `https://seebio.vercel.app`）。
  - 真实浏览器视觉巡检：经多轮实景截图逐帧核验（日间/夜间模式、落地页、`Overview`、`Companies`/`Screener`、`JNJ` Overview/Products/Pipeline、`Compare`、`Watchlist`、`AI Research`），`992x835` 及 `1440x900` 均无控制台错误、无失败网络请求、无徽章折行或横向裁剪。
- **收尾状态**：已释放写锁并核验 `python3 handoff.py review` 为 `free`，建议后续可按需进入“工程文档统一整理”。
## 2026-12-16 02:44 至 02:57 America/Toronto · Google Antigravity（FDA 橙皮书专利/SEC XBRL 财报融合、临床详情弹窗、MCTS 自动估值与交互强化）

- **Agent 名称**：`antigravity`
- **任务来源**：用户要求解决 Overview 龙头卡片不可点、Products 缺专利期限筛选与销量/利润排序、Pipeline 无法点开研究详情、自动生成单药与公司总市场/MCTS 估值模型、移除边栏 `AI Research`、核实 `cportfolio`/`see_portfolio` 免费数据库及设计自动更新方案。
- **数据层扩展与核查**：
  - `scripts/refresh-public.py` 接入 Drugs@FDA（`Submissions.txt` 获批日期、`MarketingStatus.txt` 在售/停产状态）、FDA Electronic Orange Book（`patent.txt`/`exclusivity.txt`/`products.txt` + BLA 12 年法定独占期）及 SEC EDGAR XBRL Frames（`Revenues`/`RevenueFromContractWithCustomerExcludingAssessedTax`、`OperatingIncomeLoss`、`NetIncomeLoss`、`ResearchAndDevelopmentExpense`、`CashAndCashEquivalentsAtCarryingValue`）。
  - 重建 `database/public.sqlite`：`670` 家公司、`3,462` 条富信息 FDA 产品（含获批/在售/专利/独占期）、`577` 条 SEC XBRL 财报记录。
  - 核查 GitHub `TOBEDAYDAYUP/see_portfolio` 与 Vercel 团队 `SPTL`：确认 `see_portfolio` 当前生产配置为 `Upstash Redis` + 浏览器 `localStorage` + `SEC_USER_AGENT`（无托管 Postgres 环境变量），而团队 `SPTL` 下已装有 `Supabase Free Plan` 集成（`icfg_NQhY4ZeKL1Dy9y027NcoriL8`，500 MB 库容量 / 1 GB 文件存储），足以容纳当前约 56 MB 的全量 SQLite 镜像。已新增 `database/postgres_schema.sql` 与 `scripts/sync-supabase.py`（`--dry-run` 实测 `companies=670, products=3462, financials=577, trials=492`）。
- **核心功能与界面开发（主要文件）**：
  - `lib/public-types.ts`、`lib/public-data.ts`、`lib/coverage-types.ts`、`lib/coverage.ts`：向后兼容读取富产品字段与 SEC XBRL `financials`。
  - `pages/api/trial/[nct].ts` & `components/StudyModal.tsx`：实时代理 ClinicalTrials.gov v2 协议，点击任意研究弹出完整摘要、干预臂、主要终点与入排标准，并支持一键跳转 `Model in Market & MCTS →`。
  - `lib/valuation.ts` & `components/ValuationModel.tsx`：基于 SEC 财报锚定 + 治疗领域 Archetype（含 `Immunology` 单抗精确归类）与专利剩余期限 Cliff 衰减，自动生成每个产品的 10Y DCF 估值与预填公式参数，并在公司 `Market & MCTS` 标签及左侧 `Analysis -> MCTS Valuation` 运行含现金流耗尽与压力情景的蒙特卡洛树搜索决策仿真。
  - `components/StockDesk.tsx`、`components/Issuer.tsx`、`components/PublicRecords.tsx`、`components/Workspace.tsx`、`app/page.tsx`、`components/Icon.tsx`、`app/globals.css`：Overview 龙头药企整卡可点跳转、催化研究弹窗、Products `≤1Y / ≤5Y / ≤10Y / Protected / Active Rx` 筛选（动态刷新 `X of Y`）与销量/利润/最新获批排序、`Model →` 直跳并同步 URL `?tab=markets`、侧边栏用 `MCTS Valuation` 替代 `AI Research`。
- **验证与上线**：
  - `npx next typegen && npm run check`、`node --test tests/factors.test.ts tests/valuation.test.ts`（含 4 项 `valuation.test.ts`）、`npm run build`（含 `/api/trial/[nct]`）与 `make test`（14 passed）全部通过。
  - 提交 `75a6165` -> `9eaa1be` 并推送 GitHub `main`；Vercel 生产部署 `dpl_GmQpUgnhVCWaBKv7hqtD7FJJYw2f` -> `dpl_AdUGuW687BLRjwkDBQJtsxkYuMrQ`（`READY`）。
  - 真实浏览器实景复核 `https://seebio.vercel.app`（`0` 控制台/网络报错）：验证 JNJ 整卡跳转、`Expiring ≤ 5Y`（`17 of 142`）、销量排序、StudyModal（含白字按钮高对比度与 `Golimumab` `IMMUNOLOGY` 归类）、`Market & MCTS` 及全市场 `Drugs` 单行排版均正常。
- **收尾状态**：已释放写锁并核验 `python3 handoff.py review` 返回 `{"state": "free"}`。
## 2026-12-16 05:50 至 06:18 America/Toronto · Google Antigravity（修复表格四字竖排换行、371 药企试验全扫扩库、4,096×1,000 离线 MCTS 预计算库及外层网格限宽）

- **Agent 名称**：`antigravity`
- **任务来源**：用户反馈 `Market & MCTS` / 表格首列出现一行仅约 4 个字母、竖排折 7–8 行的排版问题，以及单个公司 MCTS 仅覆盖 3 个早期管线、希望扩大搜索样本量并将结果预存数据库后读取，同时请求专业工程与量化建模意见。
- **核心修复与功能升级**：
  1. **表格与网格排版根治（`app/theme.css`、`app/globals.css`、`components/ValuationModel.tsx`、`components/Issuer.tsx`、`components/PublicRecords.tsx`）**：
     - 定位 `.workbody .panel` 上的全局 `overflow-wrap: anywhere` 是导致浏览器将多词资产首列压窄至约 50px 竖排折行的根因；调整为容器 `break-word` + 表格内恢复 `normal`，新增 `.col-asset`（`min-width: 220px`）与 `.mcts-bar` 进度条，将 `ValuationModel` 明细表从 9 列精简为 6 列，并为 `ValuationModel` 外层 Grid 补齐 `minmax(0, 1fr)` 及 `select` 最大宽度限制，消除长下拉框把 KPI 卡片撑出右边界的溢出。
  2. **临床试验库全市场扩库（`scripts/refresh-trials.py`）**：
     - 改为 ClinicalTrials.gov v2 全行业在研干预试验批量扫描（`RECRUITING|NOT_YET_RECRUITING|ACTIVE_NOT_RECRUITING|ENROLLING_BY_INVITATION`，覆盖子公司别名 + 主发起人回填），并在干预提取中将新型实验分子排序置于化疗基石对比药（`Cyclophosphamide` 等）之前；`database/trials.sqlite` 从 33 家公司大幅扩展至 **371** 家覆盖药企、**2,108** 项试验（含 `JNJ` 30 项、`MRNA` 30 项等）。
  3. **深度 MCTS 预计算落盘与实时读取（`scripts/precompute-mcts.py`、`database/mcts.sqlite`、`pages/api/mcts/[symbol].ts`、`next.config.mjs`、`lib/valuation.ts`、`components/ValuationModel.tsx`、`scripts/sync-supabase.py`、`database/postgres_schema.sql`）**：
     - 为全部 370 家含临床试验药企 × 4 种情景（`baseline` / `cost` / `delay` / `tight`）预先执行 **4,096 次树搜索展开 × 1,000 条配对 CRN 轨迹**（单公司最多建模 **16** 条活跃研发管线），将结果与 `5Y 专利悬崖营收敞口`、`95% CI`、`P10 / Median / P90` 分位及各资产访问次数/占比写入 `database/mcts.sqlite`（仅 **4.80 MB**，全量并行耗时 73.69s），同步接入 `Supabase` 镜像脚本与 Next.js `outputFileTracingIncludes`；网页端默认直读 SQLite 预计算结果（切换非 10% WACC 时可触发 512–4,096 次浏览器实时重算）。
- **验证与上线**：
  - `npx next typegen`、`npm run check`、`node --test tests/factors.test.ts tests/valuation.test.ts`（含 4 项 `valuation` 单测）、`npm run build`（含 `/api/mcts/[symbol]`）与 `make test`（14 passed）全部通过。
  - `.gitignore` 放行 `!database/mcts.sqlite` 并推送 `e16d77b` -> `09ccb7a` 至 GitHub `main`；Vercel 生产构建 `dpl_Hj52tmzPhNRsXiAvke7uiWWM8X7k` -> `dpl_ApUtPKRN7KPW4tfmfFwVMMMhAwri` 为 `READY`（<https://seebio.vercel.app>）。
  - 真实浏览器实景复核：`JNJ` `Market & MCTS`、`Pipeline`（30 studies）与 `MRNA` 全局 `MCTS Valuation` 均显示 `SQLite Pre-Computed · 4,096 rollouts · 1,000 MC paths`、多词首列整洁无竖排折字、卡片与下拉框无右溢出。
- **收尾状态**：已释放写锁并核验 `python3 handoff.py review` 返回 `{"state": "free"}`。


## 2026-12-18 Toronto · 品牌圆角字标、粒子动效 Hero、胶囊侧栏、可点击产品弹窗与投资者直白估值改版

- **执行目标**：根据用户基于 Questrade 与 Quantica Labs (`quanlab.ca`) 风格参考提出的品牌圆角、动态粒子汇聚 Hero、侧边栏完整胶囊圆角、去冗余注释标签、`Products` 列表可点击详情，以及面向前 0.2%–20% 活跃投资者的直白易懂估值语言需求完成全站改造（保持股票价格图表 `PriceChart.tsx` 不变）。
- **核心改动**：
  1. **圆角 `SEEBIO` 品牌字标（`public/brand/logo.svg`、`logo-dark.svg`、`logo-light.svg`、`auth.svg`、`social.svg`）**：将原先硬直角矩形笔画替换为圆润几何圆角路径（`stroke-linecap="round" stroke-linejoin="round"` + 圆角 `E/B/I/O` 轮廓），暗/亮模式与 OG 图同步更新。
  2. **动态生物粒子汇聚 Hero（`components/BioParticles.tsx`、`app/page.tsx`）**：基于 HTML5 `<canvas>` 新增 `BioParticles` 组件（~220 颗医疗翡翠绿/薄荷绿粒子沿四臂涡旋汇聚流动 + 微弱分子连线与底部氛围辉光，支持 DPR 缩放、`IntersectionObserver` 离屏暂停与 `prefers-reduced-motion`），取代静态 `cell-field.svg`；去除首页冗余 `.kicker` 标语并将 `mcts` 卡片改为直白文案。
  3. **完整胶囊圆角导航与去注释化（`app/globals.css`、`app/theme.css`、`components/Workspace.tsx`、`components/StockDesk.tsx`、`components/ResearchFeed.tsx`）**：左侧导航项、主/次按钮、顶栏搜索与分段控件统一为 `border-radius: 999px`（左右半圆 + 中间直线，折叠后为正圆）；移除工作台顶部 `RESEARCH WORKSPACE` kicker、`Coverage snapshot` 日期条及卡片冗余 `.eyebrow` 标签；侧栏 `MCTS Valuation` 精简为 `Valuation`。
  4. **可点击 `Products` 详情弹窗（`components/ProductModal.tsx`、`components/Issuer.tsx`、`components/PublicRecords.tsx`、`components/StudyModal.tsx`）**：新建 `ProductModal`（展示 FDA 获批日期、药品类型与在售状态、专利/独占期倒计时、估测年销售额与 10 年估值、专利悬崖解读、关联临床试验列表、Drugs@FDA 官方链接及一键 `Customize Revenue Forecast →`），接入公司 `Products`（整行 + 药名均可点击）与全局 `Drugs` 目录，并支持 `?asset=` 深链直达该药预测计算器。
  5. **面向前 0.2%–20% 投资者的直白估值重构（`components/ValuationModel.tsx`）**：将 `Market & MCTS` 标签改为 `Valuation & Forecast`；将 `Disclosed SEC anchor` / `Commercial product DCF` / `Pipeline MCTS value` / `MCTS vs Static rNPV Policy Engine` 等晦涩学术术语替换为 `Reported Revenue & Cash`、`Est. Approved Drugs Value`、`Est. Clinical Pipeline Value`、`Pipeline Stress Test & R&D Cash Simulator`、三栏 `Bear Case / Typical Outcome / Bull Case` 区间卡与直白输入标签（`Target patient pool`、`Expected market share`、`Years before generics`、`Approval odds`、`R&D Priority`），同时将完整 4,096 × 1,000 MCTS vs rNPV 统计细节保留在可展开的 `How this simulation works & advanced stats` 抽屉中。
- **验证结果**：`npx next typegen`、`npm run check`、`node --test tests/factors.test.ts tests/valuation.test.ts`（6/6 通过）、`npm run build` 与 `make test`（14 passed）全部通过。


## 2026-12-18 Toronto · 合并 `Companies` 至 `Overview` 旗舰 Dashboard + 原创编辑风小插画与 Vercel 风格打磨

- **执行目标**：将左侧独立的 `Companies` 合并进 `Overview`，打造“顶部搜索栏 → 中央大号股价走势图 → 六家龙头药企卡片 → 覆盖统计、临床催化剂、更新动态与全量 670 家公司目录”一体化 Dashboard；同步引入 Vercel 风格卡片质感、原创编辑风 SVG 小插画（含耳机 + 复古收音机 + 录音带股价波浪等 8 套插画）与克制的表情符号点缀（`PriceChart.tsx` 内部逻辑保持不变）。
- **核心改动**：
  1. **原创编辑风插画组件（`components/SpotIllustration.tsx`）**：绘制 8 套双色矢量小插画（`pulse-radio` 耳机+收音机+磁带波浪、`capsule-lab` 胶囊+实验瓶+专利盾、`clinical-cassette` 临床记录板+磁带、`treasure-calc` 计算器+金币+决策树苗、`radar-scope` 雷达望远镜、`peer-scales` 对比天平、`bio-atlas` 疾病地球心电图、`filing-cabinet` SEC 档案册），自动适配日/夜主题。
  2. **合并 `Companies` 到 `Overview`（`components/Workspace.tsx`、`components/Issuer.tsx`、`components/StockDesk.tsx`）**：移除侧边栏独立 `Companies` 入口（`Research` 精简为 `Overview`、`Drugs`、`Clinical Trials`、`Diseases`、`Catalysts`），保留旧链接 `/workspace?view=companies` 与 `/workspace?view=screener` 兼容路由；公司详情页返回键与面包屑统一指向 `Overview`。
  3. **一体化 `Overview` 旗舰 Dashboard（`components/StockDesk.tsx`、`app/globals.css`）**：顶部集成全库搜索条、实时匹配快捷胶囊、筛选器抽屉与 `pulse-radio` 耳机收音机插画；中央放置大号可切换互动股价图（支持一键切换 `LLY`/`JNJ`/`ABBV`/`PFE`/`AMGN`/`MRNA` 或搜索结果股票）；下方紧接 6 家龙头药企卡片（支持卡内 `📈` 一键推上中央大图、点击整卡进公司详情）；其下排布 4 张带插画的覆盖指标卡、Watchlist 快捷条、临床催化剂与最新动态双栏，以及完整可筛选分页的 670 家公司目录。
  4. **全站插画与 1280px 表格防裁切优化（`app/page.tsx`、`components/PublicRecords.tsx`、`components/ValuationModel.tsx`、`app/globals.css`）**：首页 6 大功能卡全面换装原创 SVG 小插画；`Drugs`/`Clinical Trials`/`Diseases`/`Catalysts`/`Compare`/`Watchlist`/`Valuation` 均增设插画横幅与适度表情符号点缀（含 `🐻 Bear / ⚖️ Typical / 🐂 Bull` 情景卡片）；`Valuation Breakdown` 明细表补充 `.compact-table` 列宽优化，消除 1280px 宽度下 `R&D Priority` 右侧微裁切。
- **验证结果**：`npx next typegen`、`npm run check`、`node --test tests/factors.test.ts tests/valuation.test.ts`（6/6 通过）、`npm run build` 与 `make test`（14 passed）全部通过。


## 2026-12-18 Toronto · Wealthsimple 风格高级股价互动图表升级（`PriceChart.tsx`）

- **执行目标**：按用户参考 Wealthsimple 高级图表提出的需求重构 `components/PriceChart.tsx` 与 `components/PriceChart.module.css`。
- **核心改动**：
  1. **去除点击蓝框 + 全图即时二维十字准星**：在 `.stage svg:focus / :focus-visible` 清除默认聚焦框并禁止文本误选；取消原先 10px 窄半径命中限制，鼠标进入绘图区任意位置即刻追踪最近 K 线/交易日与实时鼠标价格纵线，并在右侧 Y 轴和底部 X 轴同步显示悬浮价格/日期标签。
  2. **触控板双指平移与捏合缩放 + 鼠标拖拽 + `− / + / Reset` 缩放**：引入连续视口区间 `[start, end]` 与原生 `{ passive: false }` `wheel` + Safari `gesturestart/gesturechange` 监听，支持触控板双指左右拖动平滑平移历史区段、双指捏合（`ctrlKey` / Safari手势）以鼠标为中心缩放、指针拖拽平移及工具栏 `− / + / Reset` 按钮。
  3. **一级按钮 + 平铺二级菜单（无三级菜单）**：
     - **`Indicators ▾`**：收纳 `Current Price Line`、`1D Avg (Session HLC/3)`、`5D Moving Average`、`20D Moving Average`、`Volume`、`RSI (14)`（独立副图，含 30/70 区间带）、`MACD (12, 26, 9)`（独立副图，含 MACD/Signal/柱状图）与 `Logarithmic Scale`，全历史预计算避免左边界空值。
     - **`Draw ▾`**：收纳 `Pointer / Drag Pan`、`Trendline`（2 点连线含实时橡皮筋预览）、`Horizontal Level`（1 点水平支撑/阻力线）、`Price Range Box`（2 点涨跌幅区间框）以及 `Undo` / `Clear all`，画图坐标基于 `(barIndex, price)` 存储，平移缩放时随行情同步移动。
     - 右侧提供 `Candles | Line` 图标切换与缩放按钮；右侧 Y 轴与底部时间周期栏（`5D / 1M / 3M / 6M / YTD / 1Y / 2Y / Max`）对齐 Wealthsimple 布局。
  4. **移除底部 `Compare ticker` 输入框**：删除图表下方 `Compare ticker` 表单（仅保留内部 `defaultPeer` prop 供独立 `Compare` 页使用）。
- **验证结果**：`npx next typegen`、`npm run check`、`node --test`（6/6）、`npm run build`、`make test`（14/14）全部通过。


## 2026-12-18 Toronto · Clerk 认证外壳 + 完整 Settings 中心 + Codex 续跑交接文档

- **执行目标**：在低额度约束下高效完成 Clerk 注册/登录/个人中心外壳、完整 `SettingsHub` 设置中心，并沉淀详尽的下一阶段交接指南供 Codex / ChatGPT 无缝接力。
- **核心改动**：
  1. 安装 `@clerk/nextjs`（0 漏洞），新增 Next.js 16 代理 [proxy.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/proxy.ts)（有密钥自动启用 `clerkMiddleware()`，无密钥平滑放行不影响静态构建）。
  2. 新增 [components/ClerkShell.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/ClerkShell.tsx)（`AuthProvider`、`HeaderAuthControls`、`ClerkAuthCard`、`SettingsHub`），替换旧版单文件登录页为标准 catch-all 路由 `app/sign-in/[[...sign-in]]/page.tsx` 与 `app/sign-up/[[...sign-up]]/page.tsx`。
  3. 接入 [app/layout.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/layout.tsx)、[app/page.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/page.tsx)、[components/Workspace.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Workspace.tsx)、[components/PriceChart.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PriceChart.tsx)（读取设置中的默认图表样式 `Line / Candles`）与 [app/globals.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/globals.css)。
  4. 新增详细续跑与交接手册 [docs/CLERK_AND_NEXT_PHASE_HANDOFF.md](file:///Users/tommy123/Documents/ChatGPT/SEEBio/docs/CLERK_AND_NEXT_PHASE_HANDOFF.md)（含 3 分钟 Clerk 密钥激活步骤、云端用户状态同步架构、Stripe 订阅分级与自动刷库清单）。
- **验证结果**：待下一步执行全套类型检查、单测、生产构建与 `make test`。


## 2026-12-18 Toronto · Disease & Market Intelligence Hub (v1) 上线与双 Agent 工作树合流

- **执行目标**：响应用户反馈，将 `Diseases` 从不可点击的原始病症计数列表升级为完整的 **Disease & Market Intelligence Hub (v1)**；同时完整保留并合流 Codex 此前落盘的 Clerk 生产代理、Stripe 外壳与云同步底座改动。
- **核心改动**：
  1. **疾病智能分析引擎（`lib/disease-intel.ts`、`tests/disease-intel.test.ts`）**：
     - 过滤 `Healthy Volunteers` 等非疾病标签，并合并同义条件（如 `NSCLC` / `Non-Small Cell Lung Cancer`、`Obesity` / `Overweight`、`Type 2 Diabetes` 等）。
     - 为 30 项核心高关注适应症配备明确标注来源的美国患病基数、年增速、治疗率、年费与核心机理/未满足需求简介（长尾适应症按 8 大治疗领域自动归类并显式标注 `Therapeutic category estimate`）。
     - 实现 7 大 **治疗方向分类器**（`GLP-1 / Incretin`、`ADCs & Bispecifics`、`Monoclonal Antibodies & Biologics`、`Targeted Oral Small Molecules`、`Cell / Gene / RNA`、`Vaccines & Immunotherapies`、`Receptor & Specialty Modulators`）。
     - 将临床试验与全市场获批 FDA 药品（结合 `flagshipIngredients` + 试验干预分子匹配 + `modelCompanyProducts` 基于 SEC 财报的估测年销售额与 10Y 估值）及竞争药企（股价、SEC 总营收/研发、Ph3/2/1 管线与近期催化）打通关联。
  2. **疾病探索总览与详情工作台（`components/DiseaseIntelligence.tsx`、`components/Workspace.tsx`、`app/globals.css`）**：
     - `Diseases` 目录升级为带 6 大热门疾病 Bento 卡、8 大治疗领域筛选与排序（试验数/市场规模/增速/获批药数）的可点击目录。
     - 点击任意疾病进入深度档案页：临床与竞争战局简介、4 项核心 KPI、10 年患者增长趋势图 + 实时单药峰值销售模拟器、可点击过滤的 7 大治疗方向卡片、已获批药品与估测销量表（点击弹出 `ProductModal` 并支持一键带入单药预测）、竞争药企排行榜、临床试验分期表（点击弹出 `StudyModal`）。
  3. **仓库状态同步**：合流保留 Codex 的工作树改动（`proxy.ts`、`ClerkShell.tsx`、`WorkspaceSync.tsx`、`app/pricing/`、`app/api/{user,billing}/`、`lib/{account,plan,workspace-state}.ts` 等），未触碰 `.env*` 私密文件。
- **验证结果**：`npx next typegen`、`npm run check`、`node --test tests/workspace-state.test.ts tests/factors.test.ts tests/valuation.test.ts tests/disease-intel.test.ts`（13/13 通过）、`npm run build` 与 `make test`（14/14 通过）全部通过。


## 2026-12-18 Toronto · 箭头面包屑与 Overview 智能推荐/自定义焦点股票上线

- **执行目标**：响应用户反馈，将工作台顶部路径面包屑与返回指引由 `/` 和 `‹` 统一升级为箭头（`→` / `←`）；并把 `Overview` 中央主图的默认推荐逻辑从固定 `LLY` 升级为“近 1 个月涨幅最快且近 6 个月呈上涨趋势（`1M > 0` 且 `6M > 0`）”自动选股，同时在图左上角 `TICKER · USD · Daily · Log` 右侧放置小齿轮快速设置并同步至 `Settings`（接入云同步）。
- **核心改动**：
  1. **箭头式路径导航与适应症显示规范化（[Workspace.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Workspace.tsx)、[DiseaseIntelligence.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/DiseaseIntelligence.tsx)、[Issuer.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Issuer.tsx)、[Company.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Company.tsx)）**：
     - 顶栏 `.workcrumb` 分隔符统一改为 `→`，疾病详情页实时映射规范适应症名称（如 `Workspace → Diseases → Obesity & Weight Management`），返回链接统一改为 `← Back to Diseases` / `← Back to Overview`，并为 `DiseaseIntelligence` 外层 Grid 补齐 `minmax(0, 1fr)`。
  2. **服务端 1M/6M 动量计算与纯函数选股逻辑（[coverage-types.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/coverage-types.ts)、[market.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/market.ts)、[coverage.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/coverage.ts)、[overview-featured.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/overview-featured.ts)、[workspace-state.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/workspace-state.ts)）**：
     - 在 `market.ts` 基于 `market.sqlite`（含 `prices.sqlite` 回退）采用与 `PriceChart` 一致的 UTC 月份回溯口径计算全量覆盖公司 `return1m`、`return6m` 与 `bars6m`。
     - 新建 `pickAutoFeaturedStock` 与 `resolveOverviewFeaturedStock`：自动挑选同时满足 `1M > 0`、`6M > 0` 且至少 `60` 根半年内交易日线中 `1M` 涨幅最高的股票（无符合条件时回退至 `LLY`），并在 `workspace-state.ts` 注册允许 `overviewMode`（`auto | custom`）与 `overviewTicker` 通过 Clerk/Supabase 同步校验。
  3. **图表眉行齿轮快捷设置与 Settings 双端联动（[Icon.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Icon.tsx)、[PriceChart.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PriceChart.tsx)、[PriceChart.module.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PriceChart.module.css)、[StockDesk.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/StockDesk.tsx)、[ClerkShell.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/ClerkShell.tsx)、[globals.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/globals.css)）**：
     - `PriceChart` 新增 `eyebrowExtra` 插槽，在 `Overview` 主图 `TICKER · USD · Daily · Log` 右侧放置小齿轮图标及入选说明徽章；点击小齿轮即可在 `Auto-recommend`（自动推荐 1M+6M 领涨股）与 `Custom company`（搜索并锁定任意公司）间秒级切换，`SettingsHub` 同步提供完整设置入口。
- **验证结果**：新增 [tests/overview-featured.test.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/tests/overview-featured.test.ts) 与 `workspace-state.test.ts` 扩展校验，`npx next typegen`、`npm run check`、`node --test`（16/16 通过）、`npm run build` 与 `make test`（14/14 通过）全部通过。

## 2026-12-20 Toronto · 全面开放注册、公开访问与 Alpaca IEX 实时行情接口

- **执行目标**：按用户要求将 SEEBIO 注册入口开放给所有人（恢复访客公开浏览与自由注册），并将 `/api/iex` Alpaca 实时行情接口完全开放给所有用户。
- **核心改动**：
  1. **开放注册与公开访问（[proxy.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/proxy.ts)、[page.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/sign-up/%5B%5B...sign-up%5D%5D/page.tsx)、[ClerkShell.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/ClerkShell.tsx)）**：
     - 移除 `c42cb08` 引入的成员注册时间截断 `cutoff`、`/sign-up` 跳转及 `/__clerk/sign_ups` 403 拦截，恢复标准 `clerkMiddleware()` 放行（保留同址重写兼容处理）。
     - 恢复 `/sign-up` 页面渲染 `<ClerkAuthCard mode="sign-up" />`，恢复顶栏、登录页底部与 `Settings` 面板的 `Sign up` / `Create account` 入口。
  2. **全面开放 Alpaca IEX 实时行情（[iex.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/pages/api/iex.ts)、[iex.test.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/tests/iex.test.ts)、[.env.example](file:///Users/tommy123/Documents/ChatGPT/SEEBio/.env.example)）**：
     - 移除 `IEX_OWNER_EMAIL` 与本地开发环境限制，允许所有访客与已登录用户请求 `/api/iex?symbol=TICKER`。
     - 保留安全与限流保护：`GET` 限制、严格 ticker 校验、同源 `Origin` 校验、`PK` 纸交易密钥前缀校验、5 秒内存请求合并与 `Cache-Control: public, max-age=5, s-maxage=5, stale-while-revalidate=5`；缺少密钥时返回 `204` 静默隐藏。
- **环境说明**：核查 Vercel 生产项目 `seebio` 当前仅配置 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 与 `CLERK_SECRET_KEY`，尚缺 `APCA_API_KEY_ID` 与 `APCA_API_SECRET_KEY`（本机 `.env.local` 已有 `PK` 纸交易密钥）。未把明文密钥写入聊天或代码库；待用户在 Vercel 后台补配该两项变量（并在 Clerk 后台确认未开启 `Invite-only`）后线上实时成交价将自动生效。

## 2026-12-22 Toronto · ChatGPT 独立审计整改 Phase P0（Tasks 01–06，模型版本 `p0-v2`）

- **执行目标**：按上传审计报告 `SEEBIO_Gemini_Audit_6f49427.pdf` 顺序执行 P0 全部 6 项可信度阻断修复（保留 `6f49427` 已验证的 Purple Book BLA 拆分、A–E 数据分级、去重活跃管线、生存储备、5 类催化溯源与 Alpaca 实时行情），未触碰 Codex 脏文档与 `logs/codex.md`。
- **核心修复**：
  1. **P0-01 取消虚构研发预算底线/封顶/兜底**：`lib/valuation.ts` 与 `scripts/precompute-mcts.py` 新增 `computeRdBudget` / `compute_rd_budget`（移除 `$180M` / `$4.5B` / `$650M`），先校验现金状态再乘压力系数；全库 SQL `budget > cash` 由 `261` 降至 **`0`**。
  2. **P0-02 动态 `as_of` SEC 现金与财报扩列**：`scripts/refresh-public.py` 移除硬编码 `CY2025Q3I/Q2I/2024Q4I`，强制 `end <= as_of`（拒绝 `CY2026Q4I` 11 条未来记录），扩展 `company_financials` 至 22 列（含 `cash_period`、`currency`、`fetched_at`、短期投资、`ocf_q_usd`、股本），运行 `--sec-only --as-of 2026-12-22` 刷新至 `594` 家财报、`571` 家现金（`max cash_date = 2026-10-31`）。
  3. **P0-03 严格分离现金账本与 DCF 估值奖励**：双端抽离 `stepLedgerOnce` / `step_ledger_once`（默认 `assetSalePct = 0.0`），10Y DCF 不再灌入可支配现金。`scripts/verify_ledger_parity.py` 12/12 季度逐格完全一致（估值入账 `$1.25B`、DCF 现金入账 `$0.00`）。
  4. **P0-04 移除全部硬编码 `1,000`**：重构 `components/ValuationModel.tsx`，全部文案/徽章/重置按钮绑定真实 `mcts.paths`、`mcts.rollouts`、`mcts.programs.length`，并展示预算公式拆解、模型版本与 `Trial Filtering Audit` 抽屉。
  5. **P0-05 统一 6 类模型状态与剔除记录**：重算 `database/mcts.sqlite`（`p0-v2`，`672 × 4 = 2,688` 行，4,096 rollouts × 1,000 CRN paths）：`completed=328`、`no_active_programs=212`、`unavailable_cash=99`、`stale_cash=31`、`not_covered=2`（`INCY`/`ROCHE`）；非 completed 状态 `ruin_pct` 全部为 `NULL`。
  6. **P0-06 强化催化筛选**：`lib/catalysts.ts` 与 `components/PublicRecords.tsx` 排除 `TERMINATED`/`WITHDRAWN`（如 `SRPT / NCT06952686`）、隔离 `SUSPENDED` 为独立标签、`company_guided` 强制要求明确未来日期/季度。
- **验证结果**：`verify_ledger_parity.py` 通过；`npm run check` 0 错误；`node --test --experimental-strip-types tests/*.test.ts` **27/27** 通过；`npm run build` 成功；`make test` **17 passed**；`git diff --check` 无异常；已生成独立复核报告 `reports/SEEBIO_P0_Remediation_Report_2026-12-22.pdf`。
- **TEVA 关键前后对照**：`tight (-50%)` 情景由旧 `$495.7M`（10Y DCF 混入现金）时的 `MCTS $2,863.1M vs rNPV -$469.6M (diff +$3,332.6M, ruin 23.7% vs 100.0%)` 收敛至 `p0-v2` 真实 `$919.1M` 预算下的 `MCTS $3,180.4M vs rNPV $3,181.0M (diff -$0.6M, ruin 16.5% vs 16.5%)`。
- **待续阶段**：P1（Tasks 07–11：YTD→单季现金流烧钱率与 Runway、融资稀释、每股权益桥、Watchlist diff、催化多维筛选）与 P2（Tasks 12–15）。

## 2026-12-22 Toronto · ChatGPT 独立审计整改 Phase P1（Tasks 07–11）

- **基线合并**：与远端 `origin/main` 3 次快照提交完成合并（`b8c3ab2`），确认 `database/mcts.sqlite`（`p0-v2`）`budget > cash = 0` 且已释放重启前锁。
- **核心交付**：
  1. **P1-07 现金流烧钱率与 Runway**：新增 `scripts/enrich-sec-companyfacts.py` 抓取 SEC `companyfacts`（`filed <= as_of`）并将 YTD OCF 转为单季（`593/594` 更新、`cash_filed_date=592`、`ocf_q_usd=583`、`ocf_4q_avg_usd=583`、`restricted_cash_usd=340`、`total_debt_usd=322`、`ytd_diff_9m_6m=519`）。`lib/biotech-finance.ts` 实现 `computeCashRunway`（`$125M / ($28M/3) = 13.4 mo`，净流入不返回负数，缺失不返回 `Infinity`）。
  2. **P1-08 融资与稀释模拟器**：`computeFinancingDilution` + `ValuationBrief.tsx` 支持 `Equity Follow-On / ATM / Convertible`、折价/费用/Shelf 限额警告与情景快照（`100M + $80M @ $4` → `+20M/+20%`、`-16.67%` 股权、`+$80M` 现金）。
  3. **P1-09 每股权益桥**：`ValuationBrief.tsx` 将 `Valuation & Forecast` 首屏重构为 **Cash Runway → Catalysts & Dilution → Per-Share Equity Bridge**（标注 `Scenario Valuation`，`($800M+$400M+$200M−$150M−$100M)/100M = $11.50`；缺股本或币种错配时自动压制）。
  4. **P1-10 Watchlist 变更检测与摘要**：`lib/watchlist-monitor.ts` + `components/StockDesk.tsx` 新增 `Changes & Digest` 标签（去重、`old → new` diff、周报订阅本地偏好与无邮件后端诚实提示）。
  5. **P1-11 催化多维筛选**：`components/PublicRecords.tsx` 新增 Phase / Timeframe / Cash Status / 隐藏推断窗口 / 按 Ticker 分组展开与严格来源 PDUFA 说明。
- **验证结果**：`npm run check` 0 错误；`node --test --experimental-strip-types tests/*.test.ts` **31/31** 通过；`npm run build` 成功；`make test` **17 passed**；`git diff --check` 无异常；已生成独立复核报告 `reports/SEEBIO_P1_Remediation_Report_2026-12-22.pdf`。
- **待续阶段**：P2（Tasks 12–15）。

## 2026-12-22 Toronto · ChatGPT 独立审计整改 Phase P2（Tasks 12–15，全部 15 项任务闭环）

- **基线**：接续 P1 提交 `7c79961`。
- **核心交付**：
  1. **P2-12 历史事件窗口收益研究（`lib/event-study.ts`）**：`±1/5/20` 交易日复权收益、盘后事件自动对齐次交易日、重叠事件与停牌/缺 bar 标志；无期权授权时 IV 严格返回 `unavailable`。
  2. **P2-13 时间切分获批概率校准（`lib/calibration.ts`）**：严格按日期切分的 `Brier Score` 与分桶校准；缺公司级标注结果时诚实返回 `mode: "baseline_only"` 与 4 档公开历史分期基准。
  3. **P2-14 异动与放量筛选器（`lib/movers.ts`）**：同时间戳排序（剔除错期证券）、20 日均量分母排除 `<= 0`，显式标注 `Close-based Movers`。
  4. **P2-15 版本化导出 / API v1 / MCP 规范**：新增 `lib/export-api.ts`、`pages/api/v1/companies.ts`、`pages/api/v1/catalysts.ts`、`docs/API_V1_AND_MCP_SPEC.md`，并在 `components/PublicRecords.tsx` Catalysts 栏新增同步筛选行数的 **Export CSV / JSON** 按钮；同步更新 `components/MethodologyView.tsx`。
- **验证结果**：`npm run check` 0 错误；`node --test --experimental-strip-types tests/*.test.ts` **35/35** 通过；`npm run build` 成功（含 `/api/v1/companies` 与 `/api/v1/catalysts`）；`make test` **17 passed**；`git diff --check` 无异常；已生成独立复核报告 `reports/SEEBIO_P2_Remediation_Report_2026-12-22.pdf`。
- **外部未解决边界**：商业期权 IV 授权、邮件推送后端、经审计历史临床结果标签库、以及在 Vercel 控制台确认最新推送构建上线（本机无全局 `vercel` CLI）。
- **收尾状态**：提交并推送 P2 后释放 `antigravity` 写锁，确认 `python3 handoff.py review` 返回 `{"state": "free"}`。

## 2026-12-26 Toronto · 第二轮独立复审整改（R01–R12 + P2-14，隔离分支 `fix/second-review-r01-r12`）

- **起始状态**：`origin/main` = `9c434d7`（含参考 `f73d464`），`as_of` = `2026-12-22`，模型版本 `p0-v2`；在 `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review` 创建隔离 worktree，未合并/推送 `main`，未部署生产，未触碰 Codex 遗留未提交文件。
- **完成内容**：
  - **Batch 1（R01/R02/R03/R11）**：可转债互斥双腿（未转股加债/全转股增股，手续费扣一次，分离 `conversionPremiumPct`）；5 态溯源与默认压制（未知债务/基本股未授权代理/不可用管线/权益未核实/币种冲突）；移除净 NPV 成本乘数改为未来成本现金流加压并对比固定基线 vs 重优化 MCTS；`delayMonths` 联动催化窗口余量、连续折现及离散季度 MCTS。
  - **Batch 2（R08/R09/R10/R07/R12 + P2-14）**：`scripts/enrich-sec-companyfacts.py` 副本验证后全量 594/594 刷新（真实单季 `566`、`annual_div4_proxy` `17` 且 `ocf_q_usd=NULL`、严格连续 4Q `532`、部分 1–3Q `14`）；严格时间切分校准（不回退训练/不用测试拟合基准）；交易日重叠识别与完整 6 窗口 `±1/5/20` 收益（拒混用复权与原始收盘）；部分成交量窗口显式标注。
  - **Batch 3（R04/R05/R06）**：分组催化支持 `Show more (+25)` / `Show all` / `Collapse to 12` 与筛选重置；Watchlist 快照 v2 安全写入/禁空覆盖/兼容旧数组与双变化 `changes[]`；修复实景浏览器发现的 SEC URL `.slice(0, 64)` 截断碰撞误报 `date changed` 问题；统一 `catalysts.ts` 建议限流响应头。
- **验证**：`tsc --noEmit` 0 错误；TS 测试 `45/45`；Python pytest `22/22`；`verify_ledger_parity.py` `5/5`（含零现金/成本/延期/资产出售）；`next build` 成功；`git diff --check` 无异常；实景浏览器验证 `TEVA`/`NSRX`/`RVMD`/`BLTE`/`NVO(58)`/`Watchlist`（`localStorage` 手工注入在 `webview_browser` 受限，R05/R06 诚实标为 `PARTIAL`）。
- **报告路径**：`reports/SEEBIO_Second_Review.md`、`reports/second_review_summary.json`。
- **收尾状态**：提交于分支 `fix/second-review-r01-r12`（待用户审阅批准后合并部署），主仓库释放写锁至 `free`。

## 2026-12-26 Toronto · 收尾补强与 0 误报复核（接续 `1bf6c37`）

- **补充改动**：`lib/watchlist-monitor.ts`（`saveWatchBaseline` 禁止任何空列表/0 条目保存，含首次访问）；`lib/catalysts.ts` + `components/PublicRecords.tsx`（抽离纯函数 `sliceGroupItems`）；扩展 `tests/r2-workflows-r04-r05-r06.test.ts` 覆盖 R04 `0/1/12/13/58`、R05 首次空保存拒写与 `guest/userA/userB` 隔离、R06 七类变更边界。
- **验证**：`npm run check` 0 错误；TS 测试 **`46/46`**；Python pytest **`22/22`**；`verify_ledger_parity.py` **`5/5`**；5-ticker SEC OCF 重复运行幂等完全一致；`GET /api/v1/catalysts` 响应头确认 `X-RateLimit-Policy: advisory only (not enforced server-side); 60 req/min recommended per IP`；Chromium 实景复核 `Watchlist -> Changes & Digest`（`TEVA+SRPT` 80 条）点击保存及刷新后均为 **`0` 误报行**（`final_step_43.png`）。
- **收尾状态**：更新 `reports/SEEBIO_Second_Review.md` 与 `reports/second_review_summary.json`，提交至 `fix/second-review-r01-r12`（未合并/未推送 `main`、未部署生产），释放主仓库写锁至 `free`。
- **验证结果**：`npx next typegen`、`npm run check`、`node --test tests/*.test.ts`（18/18 通过）、`git diff --check` 与 `npm run build` 全部通过。未触碰 Codex 工作区未提交的日志与预览截图。

## 2026-12-21 Toronto · 机构级数据严谨性与量化透明化升级（4 大核心问题根治）

- **执行目标**：逐项根治用户审查指出的 4 个核心问题——① 生物药独占期错误（DEGEVMA 351(k) 生物类似药误加 12 年）、② 药物收入虚假精确性（`$423.28M`）、③ TEVA 静态 rNPV vs MCTS 差值 `$14.3B` 异常与统计透明度缺失、④ 临床完成日期与结果公布日期混淆。
- **核心改动**：
  1. **问题一 · FDA Purple Book 集成与独占期规则严格拆分（[refresh-public.py](file:///Users/tommy123/Documents/ChatGPT/SEEBio/scripts/refresh-public.py)、[public-types.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/public-types.ts)、[public-data.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/public-data.ts)）**：
     - 接入官方 FDA Purple Book 月度 CSV（`purplebook-search-November-data-download.csv`），解析全部 `BLA Number` 段落并与 `database/public.sqlite` 全量 207 条 BLA 匹配（命中 199 条）；同时从 Orange Book 单独拆分 `ODE*` 孤儿药独占期。
     - `products` 新增 `regulatory_pathway`、`orphan_exclusivity_expiry`、`reference_product` 三列：严格区分 `NDA` / `ANDA` / `BLA 351(a)` / `BLA 351(k) Biosimilar` / `BLA 351(k) Interchangeable` / `Unknown`。
     - **彻底移除“所有 BLA 统一 +12 年”逻辑**：全库 `'BLA 12Y statutory'` 降至 **0** 条；`TEVA` `DEGEVMA` (`761481`) 正确标为 `BLA 351(k) Interchangeable`（`Ref: Xgeva`、`protection_expiry = NULL`），`PONLIMSI` (`761385`) 标为 `BLA 351(k) Interchangeable`（`Ref: Prolia`、`protection_expiry = NULL`），`AJOVY` (`761089`) 标为 `BLA 351(a)`（Purple Book 未发布确切到期日，不臆造确定日期），68 条 `BLA 351(a)` 与 3 条 `351(k) Interchangeable` 显示 FDA 官方核实的孤儿药/首仿互换独占期。
  2. **问题二 · 数据质量分级 A–E 与去虚假精度区间展示（[valuation.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/valuation.ts)、[ProductModal.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/ProductModal.tsx)、[Issuer.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Issuer.tsx)、[PublicRecords.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PublicRecords.tsx)、[DiseaseIntelligence.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/DiseaseIntelligence.tsx)）**：
     - 新增 `DataQualityGrade`（`A–E`）与 `formatQualityUsd`：`Grade A` 显示精确财报值，`Grade B` 显示 `~$420M`，`Grade C/D` 强制以两位有效数字区间展示（如 `$270M–$570M`），`Grade E` 显示 `N/A`。
     - 生物类似药（`351(k)`）去除原研加成并将利润率上限设为 24%；获批不足 6 个月的新药（如 `DEGEVMA`）、已退市或无 SEC 营收锚定的产品降为 `Grade E (N/A)`；成熟在售且有公司 SEC 营收锚定的产品标为 `Grade D · SEC Allocation`（±35% 区间 + 上市爬坡权重 + 明确免责提示）。
  3. **问题三 · MCTS 公平基准、在研去重、Wilson 95% CI 与机构级 Methodology（[precompute-mcts.py](file:///Users/tommy123/Documents/ChatGPT/SEEBio/scripts/precompute-mcts.py)、[valuation.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/valuation.ts)、[pages/api/mcts/[symbol].ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/pages/api/mcts/%5Bsymbol%5D.ts)、[ValuationModel.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/ValuationModel.tsx)、[MethodologyView.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/MethodologyView.tsx)、[Workspace.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Workspace.tsx)）**：
     - 查明 TEVA 原 `$14.3B` 异常差值的两大根因：① 管线纳入了 10 项 2009–2024 年已结束/终止历史试验与重复剂量臂（及把联用对照 `Pembrolizumab` 误作 Teva 管线）；② `rnpv_act` 无运营费用生存缓冲导致 100% 确定性破产（`-$937.67M`）。
     - 修复为严格仅取 `ACTIVE_STATUSES` 非健康受试者试验、优先识别药企代码并按归一化词干去重，并为静态 rNPV 策略加入与期限匹配的运营费缓冲；重算 `database/mcts.sqlite`（**1,476 条，4.35 MB**）。
     - **TEVA 复算结果**：管线净化为 **5 个活跃去重项目**（`TEV-56248`, `TEV-53408`, `TEV-48574`, `TEV-56286`, `TEV-56278`）；基准下 `Static rNPV Policy = $3.52B ± $0.18B (ruin 2.0%)`、`Dynamic MCTS = $3.52B ± $0.18B (ruin 2.0%)`、`Diff = $0.00B ± $0.00B`；`Tight Cash (-50%)` 压力下 `Static = -$0.47B (ruin 100.0%)` vs `MCTS = $2.86B ± $0.19B (ruin 23.7%)`、`Paired Lift = +$3.33B ± $0.19B`。
     - 新增 `wilsonCi95` 精确 Wilson 95% 置信区间、二项 SE 与配对差值 SE，明确标注“仅反映蒙特卡洛抽样误差”；全面重写 `MethodologyView.tsx`。
  4. **问题四 · 临床完成日期与结果公布/催化日期严格区分（[catalysts.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/lib/catalysts.ts)、[PublicRecords.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PublicRecords.tsx)、[StockDesk.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/StockDesk.tsx)）**：
     - 严格拆分 `Primary Completion Date`（ClinicalTrials.gov 注册库）、`Expected Data Readout`（模型推断窗口：Ph2/3 `+2–4m`、Ph1 `+1–3m`）、`Company-Guided Catalyst`（SEC 披露）、`Regulatory Decision Date`（FDA 官方获批）与 `Actual Completed` 五类并配筛选标签与来源声明；`Overview` 卡片改标 `PCD`。
- **验证结果**：`npx next typegen`、`npm run check`（0 错误）、`node --test tests/*.test.ts`（**23/23 通过**，新增 `tests/catalysts.test.ts` 及扩展 `tests/valuation.test.ts`）、`git diff --check`、`npm run build` 与 `make test`（**17 passed**）全部通过。


## 2026-12-27 / 2026-12-28 America/Toronto · 第三轮独立审查整改（7 项必修 + 3 项 Codex PR #1 审查意见）

- **工作分支 / Worktree**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`（PR #1，未合并 `main`、未部署生产，主仓库与 Codex 7 个未提交文件全程未动）。
- **完成内容**：
  1. **Task 1 + Codex #2**：`lib/valuation.ts`、`scripts/precompute-mcts.py`、`scripts/verify_ledger_parity.py`、`lib/catalysts.ts`、`components/ValuationBrief.tsx`、`pages/api/mcts/[symbol].ts` 统一延期语义为 `once_per_program_current_stage`（仅当前阶段叠加一次，不跨后续阶段累加）；重算全库 672 条 `delay` 与 `TEVA` 4 情景（`TEVA delay` MCTS 由 `$2,942.95M` 修正为 `$3,385.13M`）。
  2. **Task 2 + Codex #3**：`scripts/enrich-sec-companyfacts.py` 与 `lib/biotech-finance.ts` 新增独立 OCF 新鲜度（`>180d` 或滞后 `cash_date >110d`），隔离 6 家过期单季（含 `NBP` 2020-12-31 `+$152.258M`），`allowStaleCash=true` 下亦严格返回 `stale_ocf`。
  3. **Task 3 + Codex #1**：新增 `model_estimate` 来源标签，`Commercial DCF` 与 `Pipeline MCTS` 绝不显示绿色 `Verified`。
  4. **Task 4**：重构 `extract_debt_same_period` 严格锚定单一报告期并杜绝重复计入与缺失补 `0`；核对 `TEVA` Q3 2026 10-Q（`0000818686-26-000006`）实际总有息金融债为 `$16.718B`（`LongTermNotesAndLoans $12.680B + DebtCurrent $4.038B`），修正 `GILD` `$26.231B`、`LLY` `$49.503B`、`JNJ` `$44.651B`、`PFE` `$62.671B`、`SRPT` `$857.364M`、`HCM` `$93.160M` 等；全库 `complete=97`（`16.3%`）、`partial_lt_only=101`、`partial_st_only=34`、`unavailable=362`。
  5. **Task 5**：`lib/watchlist-monitor.ts` 新增 `isValidWatchSnapshotItem` 逐项严格校验 v2/legacy 快照，阻断 `{"version":2,"items":[null]}` 等损坏数据。
  6. **Task 6**：`lib/calibration.ts` 在无可靠带时区时间戳时严格要求 `predictionDate < outcomeKnownDate`（同日剔除）。
  7. **Task 7**：`lib/event-study.ts` 新增 `isUsMarketHoliday` 及逐工作日缺失检测（单删周三/周五均可检出），未验证日历强制披露不确定性。
- **验证结果**：`tsc` `0` errors · TS `52/52` pass · Python pytest `24/24` pass · Ledger parity `5/5` pass · SEC 594/594 ok + 5-ticker 幂等 PASS · `npm run build` PASS · 本地 API 核验 PASS · `git diff --check` PASS。
- **报告产物**：`reports/SEEBIO_Third_Review.md`、`reports/third_review_summary.json`。


## 2026-12-28 America/Toronto · 第四轮最终合并前整改（R4-01 Stale Debt Propagation & R4-02 Calendar-Indexed Event Study）

- **工作分支 / PR**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`（PR #1，基线 `ae85a834`，未合并 `main`，未部署生产，Codex 7 个未提交文件全程未动）。
- **核心改动**：
  1. **R4-01 (P0)**：`lib/biotech-finance.ts` 新增 `stale` 溯源状态、`assessDebtFreshness` 与 `resolveDebtForValuation`，分离债务完整性与新鲜度；仅 `complete` + 明确 `fresh` 债务可默认进入估值，过期/部分/未知/缺新鲜度字段均排除（`valuationDebtUsd=null`，保留历史原值与日期）；加固 `computePerShareBridge`；`components/ValuationBrief.tsx` 同步更新 `Base`/`Post-Financing`/`If-Converted`、历史参考提示与 `Clear` 恢复；`pages/api/v1/companies.ts` 在 JSON/CSV 新增 `debtFreshness`、`debtValuationEligible`、`debtValuationStatus`、`valuationDebtUsd`。
  2. **R4-02 (P1)**：重构 `lib/event-study.ts` 严格按预期交易日历对齐与取数（禁止缺失交易日后压缩索引），精准修复 ChatGPT `2026-12-09` 复现案例（`alignedTradeDate="2026-12-09"`, `ret1dPct=null`, `pre1d` 有效, `post5d` `valid_with_internal_gaps`），补齐每窗口独立 `windowValidity`、`excessWindowValidity`、`summarizeEventStudyDistribution`（排除 `null`，绝不当作 `0`）与 `serializeEventStudyRow`。
  3. 同步更新 `components/MethodologyView.tsx` 与 `docs/API_V1_AND_MCP_SPEC.md`，新增 `tests/r4-stale-debt-and-event-study.test.ts`（24 项必需边界测试）。
- **验证结果**：`tsc` `0` errors · TS `76/76` pass · Python pytest `24/24` pass · Ledger parity `5/5` pass · `npm run build` PASS · `git diff --check` PASS · P0 红线全 `0` · TEVA 四情景 Pipeline MCTS Mean 逐位不变。
- **报告产物**：`reports/SEEBIO_Fourth_Review.md`、`reports/fourth_review_summary.json`。

## 2026-12-29 — Round 4.1 Final Data Integrity Gate (PR #1, branch `fix/second-review-r01-r12`)
- **Scope**: Executed the 4 approved Round 4.1 data integrity fixes strictly on isolated worktree `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review` (`fix/second-review-r01-r12`); `main`, production (`seebio.vercel.app`), and Codex's 7 uncommitted files untouched; Round 5 UI redesign kept frozen.
- **P0 Debt Completeness**: Refactored `scripts/enrich-sec-companyfacts.py` (`extract_debt_same_period`) to prioritize comprehensive aggregates (`DebtAndCapitalLeaseObligations`), separate broad aggregates from narrow components (adding `ConvertibleDebtNoncurrent`), detect sibling contradictions (`OPK` reconciled to `$477.395M`, `NUVB` reconciled to `$285.425M`, `MCK` `$9.200B`), preserve carrying values on `SPRB`/`AQST`, and demote narrow-component-only issuers (`ARWR`, `CYRX`, `JNJ`, etc.) to `partial_component_only` (`total_debt_usd = NULL`, excluded from default valuation). Re-enriched all `594/594` issuers (`0` failures).
- **P0 Restricted Cash Integrity**: Removed cross-period `latest_instant` restricted cash fallback; added `extract_cash_and_restricted_same_period` enforcing exact `cash_date`, protecting against mistagged combined carrying values (`SRZN` `$100.988M` → `$635K`), stopping double-deduction on `unrestricted_reported` (`JNJ` restored `$16.91B`, `APUS`/`IMNN`), and pausing `EPRX`/`RMTX` as `uncertain_cash_basis`.
- **P0 Pipeline Ownership Integrity**: Created `data/verified_asset_rights.json` and `scripts/enrich-trials-ownership.py`; enriched all `2,112/2,112` trials (`0` fetch misses) with CT.gov v2 structural `armGroups`, `interventions`, `collaborators`, canonical asset alias deduplication, and ownership verification. Recomputed all `2,688` `database/mcts.sqlite` rows at `model_version = "p0-v3"` (`1,206` trials excluded; `JNJ` `$24.716B → $19.114B`; `TEVA` `$3.601B → $3.211B` with 50% Sanofi share on `TEV-48574`).
- **P1 Event Calendar Boundary**: Fixed `lib/event-study.ts` to extend overlap calendars across `[t0-20, t0+20]` without clipping out-of-calendar past events (`2020-01-02`) to index `0` or dropping post-calendar events (`2026-12-21`), disclosing `overlapCalendarCoverage` and `overlapUncertainty`.
- **Verification**: `tsc --noEmit` 0 errors; TS tests `85/85`; pytest `41/41`; `verify_ledger_parity.py` `5/5`; `npm run build` PASS; `git diff --check` PASS; SQLite P0 redlines all 0 violations.
- **Deliverables**: `reports/SEEBIO_Round_4_1_Integrity_Report.md`, `reports/round_4_1_summary.json`, `reports/financial_corrections.csv`, `reports/pipeline_ownership_audit.csv`, `tests/test_r41_integrity.py`, `tests/r41-integrity-gate.test.ts`.


## 2026-12-29 America/Toronto · Round 4.2 Targeted Ownership Integrity Fix (`p0-v4`)

- **工作分支 / PR**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`（PR #1，未合并 `main`，未部署生产，主仓库与 Codex 7 个未提交文件全程未动）。
- **核心改动**：
  1. **R4.2-01 (P0 · Python / TS Ownership Parity)**：在 `lib/valuation.ts`（`evaluateTrialOwnershipEligibility`）与 `scripts/precompute-mcts.py`（`evaluate_trial_ownership_eligibility`）实现逐项一致的 Fail-Closed 权益准入校验（缺失审计、`eligibleForValuation !== true`、缺失/无效 `selected`、非 `verified_economic_rights` 层级、非 `verified` 状态、非特定档案 URL 或 `edgar/browse/?CIK=`、`economicShare` ∉ `(0,1]`、`costShare` ∉ `[0,1]` 一律剔除，绝不回退默认 `1`）；新增 `MODEL_VERSION = "p0-v4"`、`unverified_pipeline_rights` 模型状态（禁止将未核实权益资产视为 `$0` 管线）与 `rightsCoverage` 披露；`scripts/verify_ownership_parity.py` 核验 **2,149** 项用例（37 项对抗合成 + 2,112 项真实试验），**差异 = `0`**，并确认 ChatGPT 复现的 `TEV-53408` 缺失审计用例返回 `unverified_pipeline_rights`、`programs=0`、`pipelineMctsMeanUsd=null`。
  2. **R4.2-02 (P0 · 5-Tier Economic Rights Evidence)**：重构 `scripts/enrich-trials-ownership.py` 与 `data/verified_asset_rights.json` v2.0；FDA NDA/BLA 申请人与药物代码前缀不再赋予 100% 权益，降级为 `verified_asset_association`（`economicShare=null, costShare=null, eligibleForValuation=false`）；仅 `orgStudyId` 命中降为 `inferred_sponsor_association`；新增 `MRNA` 代码截断 bug 修复（`strip_dose_and_route` 此前将 `mRNA-4157`/`mRNA-1273` 等截为 `mrna`，导致 25 个无关疫苗误匹配 `intismeran`）。
  3. **R4.2-03 (P1 · Source Traceability)**：彻底清除全部 `sec.gov/edgar/browse/?CIK=` 通用公司首页链接；仅保留 **11** 条经一手 SEC 10-K/10-Q/20-F 原文核验的 `verified_economic_rights` 条目（含修正 `JNJ`/`ABBV` `ibrutinib` 研发成本为 `60%/40%`），其余 **43** 条历史/代理/受限权益条目（含新增核查的 `TEVA` `tev-53408` Royalty Pharma `$500M`、`emrusolmin`/`tev-56286` MODAG、`duvakitug` Blackstone `$400M` 及 `RVMD` Royalty Pharma + BeOne）全部诚实降级为 `unverified`。
- **全库重算统计（`p0-v4`）**：`total=2,112` 项试验中，`verified_economic_rights=22`（6 个唯一资产）、`verified_asset_association=801`、`inferred_sponsor_association=83`、`unknown_economic_rights=1,068`、`excluded_non_sponsor=138`、`default_excluded=2,090`；活跃非 PK 覆盖率 `22/1,886 = 1.17%`；`company_mcts` 基线：`completed=4`（`JNJ`, `BMY`, `MRK`, `MRNA`）、`unverified_pipeline_rights=305`、`no_active_programs=230`。
- **验证结果**：`npx next typegen && npm run check` `0` 错误；TS 测试 **`89/89`** PASS；`.venv/bin/python -m pytest -q tests/` **`46/46`** PASS；`verify_ledger_parity.py` **`5/5`** PASS；`verify_ownership_parity.py` **`2,149/2,149`（`0` 差异）** PASS；`npm run build` PASS；`git diff --check` PASS。
- **报告产物**：`reports/SEEBIO_Round_4_2_Ownership_Report.md`、`reports/round_4_2_summary.json`、`reports/pipeline_ownership_audit.csv`。


## 2026-12-29 America/Toronto · Round 4.3 Refresh Reliability, BMY/MRK Diagnostic & Round 4 Closure (`p0-v4`)

- **工作分支 / PR**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`（PR #1，未合并 `main`，未部署生产，主仓库与 Codex 7 个未提交文件全程未动）。
- **收尾政策**：FINAL SCOPE FREEZE — Round 4.3 为 Round 4 最终开发迭代（无 Round 4.4 / 4.5）。
- **核心改动**：
  1. **R4.3-01 (P0 · 17 列 Schema 兼容与 UPSERT)**：重构 [refresh-trials.py](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r2-review/scripts/refresh-trials.py) 移除两处位置参数 11 列 `INSERT OR REPLACE`，改为显式 17 列 `ON CONFLICT(nct) DO UPDATE` + NULL 安全 `IS` 变更检测：未变化行保留 6 列权益字段，变化行重置为 `NULL` 强制重审，兼容 11 列历史库迁移，入库前确定性去重。
  2. **R4.3-02 (P0 · 原子暂存刷新与版本锁)**：暂存副本上先完成 `--only-missing --strict` 与 `--audit-only`（`check=True`）再做 `PRAGMA quick_check`、17 列校验、权益门禁与同步 `mcts.sqlite` 版本锁（`p0-v4`），发布前备份至 `database/.backups/`，发布失败自动回滚并写结构化 JSON 日志至 `database/.refresh-logs/`；`enrich-trials-ownership.py` 新增 `--only-missing`/`--strict`/`--pub-db` 且跳过无变更行写入；`precompute-mcts.py` 新增 `--tri-db`/`--pub-db`/`--out-db`/`--strict-version` 禁止混合版本更新；`.github/workflows/refresh.yml` 同步暂存与提交 `mcts.sqlite`；`.gitignore` 忽略备份与日志目录。
  3. **真实隔离刷新额外修复**：实测发现 Teva 在 CT.gov 的在研发起主体名称已变更为 `Teva Branded Pharmaceutical Products R&D LLC`，且旧 `fetch_sponsor` 未优先拉取活跃试验，导致增量刷新误删全部 9 项活跃试验；已修正 `SPONSORS["teva"]`、`EXTRA_ALIASES["teva"]` 与 `fetch_sponsor`（优先跨别名拉取活跃试验再补全历史），二次实测保留全部活跃试验并捕获 1 项新增 `NOT_YET_RECRUITING` 试验，重复执行 `added=0, updated=0, deleted=0`（逻辑行哈希一致）。
  4. **R4.3-04 (`BMY`/`MRK` 模型诊断 · 未改模型)**：两者均为 1 个已验证 NSCLC 3 期 `Oncology` 原型项目、`PoS=49.28%`、`0.5/0.5` 分成、非受限研发预算（`$4,308.3M` vs `$4,297.5M` vs 最大花费 `$245.5M`）及固定种子 `42`，故输出完全一致（`$944,515,041.99`）；观察到跨情景树搜索与评估共享 `rng` 导致抽样波动，列为 Backlog，不修改参数。
- **验证结果**：`npx next typegen && npm run check` `0` 错误；TS 测试 **`89/89`** PASS；`.venv/bin/python -m pytest -q tests/` **`59/59`** PASS（含新增 13 项 R4.3 回归测试）；`verify_ledger_parity.py` **`5/5`** PASS；`verify_ownership_parity.py` **`2,149/2,149`（`0` 差异）** PASS；`npm run build` PASS；`git diff --check` PASS。
- **报告产物**：`reports/SEEBIO_Round_4_3_Refresh_Report.md`、`reports/refresh_regression_summary.json`、`reports/SEEBIO_Round_4_Release_Readiness.md`（结论：**GO — Round 4 CLOSED，待用户批准合并上线**）。


## 2026-12-29 America/Toronto · 定点 Release Hotfix（GitHub Codex Review `#5084449807`）

- **工作分支 / PR**：`fix/second-review-r01-r12` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r2-review`（PR #1；严格零范围扩展，不改模型假设、不降权益标准、不启动 Round 5 UI）。
- **核心修复**（[refresh-trials.py](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r2-review/scripts/refresh-trials.py)）：
  - 新增 `_rollback_live_db` 独立跟踪 `trials.sqlite`（`live_trials_replaced` / `trials_existed_before`）与 `mcts.sqlite`（`live_mcts_replaced` / `mcts_existed_before`）替换与回滚状态。
  - 若 `after_publish` 或 `write_manifest`（含成功日志写入失败）在双库替换后异常，同时恢复两库至原备份 SHA256；首次建库无历史备份时删除新建库以恢复缺失状态；`refresh_failure` 写入包裹 `try/except`，不阻断双库回滚且不掩盖原始异常。
  - 失败清单记录 `rolledBackTrials`、`rolledBackMcts`、`rollbackErrors` 及双库回滚后 `liveChecksums`。
- **新增回归测试**（[test_r43_refresh_reliability.py](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r2-review/tests/test_r43_refresh_reliability.py)）：
  - #14 `test_post_publish_success_manifest_failure_rolls_back_both_databases`（子用例 A：注入 `refresh_ok` 写入失败并核验双库 SHA256 与失败清单；子用例 B：真实不可写 `log_dir` 文件阻断双日志仍完成双库 SHA256 回滚）
  - #15 `test_first_time_creation_post_publish_failure_removes_both_new_databases`
  - #16 `test_mixed_existing_trials_first_time_mcts_post_publish_failure_rollback`
- **验证结果**：`npx next typegen && npm run check` `0` 错误；TS 测试 **`89/89`** PASS；`.venv/bin/python -m pytest -q tests/` **`62/62`** PASS；`verify_ledger_parity.py` **`5/5`** PASS；`verify_ownership_parity.py` **`2,149/2,149`（`0` 差异）** PASS；`npm run build` PASS；`git diff --check` PASS；`database/*.sqlite` 零改动。


## 2026-12-29 America/Toronto · Round 5.1（Home, Navigation & Global Search Redesign）

- **分支 / Worktree**：`feature/round-5-1-home-navigation` @ `/Users/tommy123/Documents/ChatGPT/SEEBio-r5-1`（基于生产基线 `d0cd098972ab40825f3aa05780fca97086b049cf`，未合并 `main`、未部署生产、未启动 Round 5.2；主仓库与 Codex 7 个未提交文件全程未动）。
- **设计体系与字体**：
  - [layout.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/app/layout.tsx)：接入 `Newsreader`（编辑风衬线标题）与 `Inter`（现代无衬线正文与导航）。
  - [theme.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/app/theme.css) / [globals.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/app/globals.css)：浅色 `#F8F8F5/#FFFFFF/#20211F/#787974/#E9EAE5/#789C89/#245B45`，深色暖石墨 `#161715/#1E201D/#2B2D28`（非纯黑），保留 `light/dark/system` 与 `prefers-reduced-motion`。
- **新增纯逻辑与可复用组件**：
  - [global-search.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/global-search.ts)：公司/精确 Ticker 优先/常用简称别名/FDA 药物/活性成分/在研资产/NCT 试验分组检索。
  - [home-helpers.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/home-helpers.ts)：本地时间动态问候（无硬编码人名）、真实收盘摘要与陈旧提示、≥5 条真实收盘才绘图的 SVG sparkline、严守原始日期精度的催化剂筛选（剔除 `SUSPENDED` 及终止试验）与真实动态去重。
  - [MolecularArt.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/MolecularArt.tsx)（化学价态合法结构 `(S)-4-hydroxy-N-(1-(pyrazin-2-yl)ethyl)benzamide`）、[CompanyMark.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/CompanyMark.tsx)、[GlobalSearch.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/GlobalSearch.tsx)（Hero 与内页 `⌘K` Modal，加固 `isEscapeKey` 捕获监听与 `onKeyUp` 兜底）、[WorkspaceSidebar.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/WorkspaceSidebar.tsx)（`244px ↔ 68px` 折叠持久化、tooltip、移动端抽屉、账户菜单集成更多研究模块入口与主题切换）、[HomeView.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/HomeView.tsx)。
- **集成与兼容**：重构 [Workspace.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/Workspace.tsx)（`/workspace` 默认进入 Home，新增 `HelpView` 与顶部铃铛更新弹窗，保留 `/` 营销页及全部深链），[ClerkShell.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/ClerkShell.tsx) 导出 Clerk 安全 `useAccountSummary()`，[Theme.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/Theme.tsx) 导出 `useThemeMode()`，[Issuer.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/Issuer.tsx) 与 [PublicRecords.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/PublicRecords.tsx) 支持 `?drug=` / `?q=` 直达过滤。
- **验证与保护边界**：新增 [r51-home-search.test.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/tests/r51-home-search.test.ts)（6 项）；实测 6 视口（`1920/1440/1280/768/390/320`）零横向溢出、0 控制台/hydration 错误、11/11 深链通过；`database/`、`scripts/`、`lib/valuation.ts`、`lib/biotech-finance.ts`、`lib/event-study.ts`、`lib/calibration.ts`、`app/api/user/state/` 零改动。
- **已知限制**：`market.sqlite` 行情截至 `2026-12-21`（已诚实标注 `delayed snapshot`）；内置 `webview_browser` 测试沙箱中 `Escape` 按键未触发关闭状态变化（已加固捕获阶段监听与 `onKeyUp` 兜底，点击外部可正常关闭，待真机 Preview 复核）。


## 2026-12-29 America/Toronto · Round 5.1 Pre-Merge Corrections（3 项 Codex P2 闭环 + Escape 焦点恢复 + 截图 ZIP）

- **分支 / PR**：`feature/round-5-1-home-navigation`（PR #2；未合并 `main`、未部署生产、未启动 Round 5.2；主仓库与 Codex 7 个未提交文件全程未动）。
- **核心修复**：
  1. **Codex P2 `#5086873087`**（[global-search.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/global-search.ts)）：新增 `isNonspecificIntervention` 过滤安慰剂、对照/背景用药、`Rescue Medications`、`Standard of Care`、`FLOT Chemotherapy` 等非特异性干预；有 `ownershipAudit.interventions` 时严格排除非 `experimental`、`excluded_non_sponsor`、`excluded_*`、`third_party_owned`；移除无依据的 `"Investigational"` 标签，按证据等级使用 `Verified trial asset` / `Trial asset association` / 中性 `Trial intervention (<TICKER>-sponsored · <PHASE>)`；药物去重升级为证据等级优先（FDA `4` > 已验证权益 `3` > 资产关联 `2` > 中性 `1`）。
  2. **Codex P2 `#5086873094`**（[global-search.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/global-search.ts)、[Issuer.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/Issuer.tsx)、[home-helpers.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/home-helpers.ts)）：新增 `trialResearchUrl` 保留精确 `trial=NCT...` 参数；`Pipeline` 自动按 `?trial=` 过滤并一次性打开对应试验详情弹窗，关闭后保留筛选后的单条表格。
  3. **Codex P2 `#5086873104`**（[home-helpers.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/home-helpers.ts)、[HomeView.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/HomeView.tsx)）：新增 `shouldHandleRowKeyActivation`（限定 `event.target === event.currentTarget`），嵌套 `Remove` 按钮添加 `onKeyDown` `stopPropagation()`，避免 `Enter`/`Space` 误触发行跳转。
  4. **Escape 退出与焦点恢复**（[GlobalSearch.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/GlobalSearch.tsx)）：Hero 搜索使用 `suppressFocusOpenRef` 保持焦点于输入框且不重开下拉；内页 `GlobalSearchModal` 记录触发元素并在关闭后通过 `requestAnimationFrame` 恢复焦点至 `.ws-compact-search`。
- **验证与证据**：
  - 自动化：`npx next typegen` PASS · `npm run check` `0` 错误 · TS **`98/98`** PASS（新增 3 项 Codex P2 回归测试） · pytest **`62/62`** PASS · `npm run build` PASS · `git diff --check` PASS · 受保护目录/模型/DB 零改动。
  - 真实浏览器（`127.0.0.1:3106`）：`Pembrolizumab`（AZN 未出现在 Drugs）、`Rescue Medications`（0 药物结果）、`Rilvegostomig`（中性 `Trial asset association`）、`NCT06627647`（直达 `tab=pipeline&trial=NCT06627647` 并自动筛选与开窗）、`Enter`/`Space` 移除 `BMY` 不跳转且刷新后持久化、Hero 与 Modal `Escape` 退出与焦点恢复全部通过；6 视口零横向溢出、0 控制台错误、0 hydration 警告。
  - 登录态说明：本地隔离 worktree 未挂载生产 Clerk 会话（不复制主仓密钥文件），故真实登录态用户名问候与云端同步写入未在本轮实测，已在报告中诚实标注。
  - 7 张实景截图及 `MANIFEST.json` 已打包为单一可下载 ZIP：`reports/SEEBIO_Round_5_1_Screenshots.zip`。


## 2026-12-29 America/Toronto · Round 5.1 Final Visual Approval Corrections（最终视觉微调）

- **分支 / PR**：`feature/round-5-1-home-navigation`（PR #2，未合并 `main`、未部署生产、未启动 Round 5.2；主仓库与 Codex 7 个未提交文件全程未动）。
- **3 项限定改动**：
  1. **桌面端主内容宽度**（[globals.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/app/globals.css)）：`.ws-home` 由 `min(880px, 100%)` 增至 `min(1000px, 100%)`（`+13.6%`），折叠侧栏 `.ws-shell.is-collapsed .ws-home` 扩至 `min(1120px, 100%)`；同步平衡 `.ws-help`（`860px / 960px`）、`.ws-watch-row` 比例、`.ws-spark` 上限 `172px` 与 `prefers-reduced-motion`。
  2. **Watchlist 行情说明前置**（[home-helpers.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/home-helpers.ts)、[HomeView.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/HomeView.tsx)、[globals.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/app/globals.css)）：新增 `formatIsoDateReadable` 与 `formatWatchlistMarketMeta`（动态计算会话数、日期与延迟标记，无硬编码），在 `My watchlist` 标题正下方渲染 `30-session trend · 1D change · Close Dec 21, 2026 · Delayed`；底部页脚精简为 `Public data as of 2026-12-22 · ClinicalTrials.gov, Drugs@FDA & SEC EDGAR`，避免重复。
  3. **移动端公司名规范化**（[home-helpers.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/lib/home-helpers.ts)、[HomeView.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/components/HomeView.tsx)、[globals.css](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/app/globals.css)）：新增通用法人后缀规范化函数 `formatCompanyDisplayName`（零单公司硬编码例外，保留 `& Co.` 标准简称并含长度/冠词安全护栏），经全库 `670` 家公司只读校验零漏剥/零空值；`<= 700px` 采用 `价格 / 1D 涨跌` 纵向堆叠网格，保留 `title`、`aria-label` 与公司详情页完整法定名称。
- **验证与交付证据**：
  - 自动化：`npx next typegen` PASS · `npm run check` `0` 错误 · TS **`100/100`** PASS（[r51-home-search.test.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio-r5-1/tests/r51-home-search.test.ts) 新增 2 项测试） · pytest **`62/62`** PASS · `npm run build` PASS · `git diff --check` PASS · 受保护目录/模型/DB 零改动。
  - 实景浏览器（`127.0.0.1:3107`）：`1440×900` 展开 `1000px` / 折叠 `1120px`，`1920×1080` 展开 `1000px` / 折叠 `1120px`，`1280×800` 展开 `938.73px` / 折叠 `1114.73px`，`768×1024` 抽屉模式 `709.64px`，`390×844` 与 `320×568` 零横向溢出；`Johnson & Johnson`、`Bristol-Myers Squibb`、`Merck & Co.` 均完整单行显示，BMY 详情页 `<h1>` 保留 `Bristol-Myers Squibb Company`；`0` 控制台错误、`0` hydration 警告。
  - 认证会话状态：`NOT TESTED`（本地隔离 worktree 无已授权 Clerk 测试会话，仅验证访客模式及纯函数单测）。
  - 截图包：更新 7 张最新截图与 `MANIFEST.json` 至 `reports/SEEBIO_Round_5_1_Screenshots.zip`。

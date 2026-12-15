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

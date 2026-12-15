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

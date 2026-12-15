# Codex 工作日志

## 历史回顾 · 2026-12-15 14:04 Toronto 整理
依据 git log，2026-12-01 13:19 与 12-03 11:37（UTC−05）存在网站提交 984461b、ac520a2。此前有 Next.js 研究工作区与 SQLite 公开样本。本轮开始时另有未提交的网站修改及独立实验室。历史 STATUS.md、lab/、reports/standard 和 demo 表明 M0–M5 已有实现和运行记录。未保存的历史 Agent、具体执行时间和工作区版本无法从 Git 独立确认。早期记录中的 14.3% 已在本轮重算。

## 2026-12-15 13:58 至 14:05 America/Toronto · OpenAI Codex，GPT-6.3 Astra
任务为双 Agent 标准化和交接。开始时 main 领先本机 origin/main 一次提交，旧网站和实验室改动未提交，无 handoff.py 和双方日志。阅读用户协作要求、原实验任务书、AGENTS、README、STATUS、Makefile、现有引擎、API、测试、配置、实验记录、网站数据与部分界面源码。早期网站原文已归档。全目录清点与静态检查覆盖源文件，未逐行验证全部旧站业务。
新增 AGENTS 附加协议、GEMINI、地图、路线图、变更、交接、docs/、logs/、models/ 与 checkpoints/ 说明、handoff.py、lab/archive.py、scripts/{check_depletion,inventory,experiment_index,report_index}.py、tests/test_{archive,handoff}.py、experiments/index.json、中文报告。更新 .gitignore、README、STATUS、Makefile、lab/api.py。未删除既有文件。依据为保留代码版本与原始结果，避免固定目录重复写入。采用唯一目录、原子批次、互斥写锁、显式异常恢复。日志不保存锁凭证。
运行 git status、git diff --stat、pip check、npm ls、npm run check、硬件查询、MPS 张量计算、make test、make demo/train/experiment/smoke/benchmark/report、清点与索引脚本。inventory 初次把 app/coverage.json 目录当文件，增加 is_file 后通过。五库 quick_check 均 ok。旧站 TS2724，reportFor 缺失且无已核验财报映射，保留现场。Starlette 弃用警告待处理。
核查 .venv/bin/python -m scripts.check_depletion 54.69 秒，原始 1000 条全匹配。reports/ 下新增估值 5b04368f838748e189014122f77580c9 0.10 秒，训练 910b3899259e4dd593bdc0d342d889e2 1.02 秒，两路径 15c280b65e474ae0b63e5f4460c5061c 1.14 秒，smoke 6562628c3bbd492db59bbcdb9be3d3b1 0.54 秒。受限环境读 sysctl 失败，上述训练使用 CPU。完整硬件权限下基准 f647b8e25f304e58bed32dd624cf4029 使用 MPS，100 条 14.16 秒。最终 Python 测试 11 项通过，含锁竞争、错误身份、遗留恢复、断点和 API 子进程。交接材料已备妥。建议先按 ROADMAP 核实财务接口、压力反转与异机恢复。未提交或推送。

# 项目地图

项目根目录为 /Users/tommy123/Documents/ChatGPT/SEEBio。以下路径均相对根目录。

|位置|内容与入口|
|---|---|
|AGENTS.md、GEMINI.md、handoff.py|协作总则、Antigravity 指引、写锁|
|README.md、STATUS.md、ROADMAP.md、HANDOFF.md、CHANGELOG.md|运行、进度、计划、交班和变更|
|logs/|两位 Agent 各自追加的工作记录|
|docs/SEE_BIO_CODEX.md、ORIGINAL_WEB_BRIEF.md、COLLABORATION_BRIEF.md|实验室、早期网站和本次协作的原始任务书，当前用户范围优先|
|Makefile、requirements.lock、.venv/|Python 命令、精确版本与本地环境|
|configs/base.json、lab/finance.py|固定样例、校验、rNPV、DCF、分批模拟与 CSV|
|lab/environment.py、search.py、neural.py|状态、机会事件、微型 DP、选策、策略价值网络|
|lab/run.py、archive.py、device.py|原始实验内核、标准化归档入口、硬件测量|
|lab/api.py、index.html|FastAPI 与单页浏览器客户端|
|lab/report.py、audit.py、GUIDE.md、README.md|历史英文报告、现金守恒审计、中文手册和旧复现说明|
|scripts/check_depletion.py、inventory.py、experiment_index.py|只读重放、源文件与数据库清单、紧凑实验索引|
|reports/、experiments/index.json、models/、checkpoints/|本地大文件、可跟踪统计、权重与断点说明。CURRENT_RESEARCH_REPORT.md 是中文研究结论|
|tests/test_lab.py、test_handoff.py、test_archive.py|引擎与 API、互斥、归档恢复|
|package.json、package-lock.json、next.config.mjs、tsconfig.json、types/|Node 依赖、Next.js 与类型约定|
|app/、pages/api/|早期网站首页、workspace、登录、静态快照及覆盖、行情、披露、解读接口|
|components/|Workspace 路由，StockDesk 筛选与自选，Issuer 公司页，PriceChart 行情，ResearchFeed 动态，CompanyFactors 尚未接通。Company、Disease、Records 等保留旧演示页|
|lib/|coverage、market、public-data、sqlite 管理公开样本，research、financials、clinical 为旧演示模型，auth、provider 管理连接|
|database/|等价 data/。五个 SQLite 文件与可选账户 schema.sql。与模拟输入隔离|
|scripts/refresh-*.py、export-history.py|网站外部数据刷新和静态导出，交接时不运行|
|public/、.next/、out/|静态资产、构建缓存和旧导出，导出可能过期|
|docs/INVENTORY.json|源文件行数与 SHA-256、数据库行数及完整性。其他 docs 按主题查阅|

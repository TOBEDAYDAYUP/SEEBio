# 开发流程
按 AGENTS.md 读完历史、审查现场、说明任务后取锁。确认身份再写入。根目录运行命令，依赖隔离在 .venv，Node 依赖按 package-lock.json 固定。旧站遵守本地 Next 文档约束。改估值先写边界断言，改策略先验证微型精确解与未来事件隔离。新实验参考 EXPERIMENT_DESIGN.md。
提交前审查 git diff、git diff --cached、git status --short 和未跟踪项，避免批量添加。数据库、模型、原始输出和私密配置单独管理。按授权范围分离历史改动。更新 docs/INVENTORY.json 用 python3 scripts/inventory.py。完成后按 AGENTS.md 追加日志、更新状态交接、释放并复核。

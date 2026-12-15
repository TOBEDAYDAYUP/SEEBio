# 验收
make test 验证财务边界、时点、费用、合法动作、微型 DP、搜索、机会分布、未来隔离、路径恢复、API、双进程竞争与过期凭证、归档中断及估值子进程。锁测试复制到 pytest 临时目录，禁止对他人持有的真实锁演练。
运行 .venv/bin/python -m scripts.check_depletion 验证历史 1000 条及 Wilson 区间。需原始数据与原计算文件摘要匹配。只读检查其他批次可用 .venv/bin/python -c 'from lab.audit import audit,Path; print(audit(Path("reports/standard")))'。make smoke 验证训练加载，make benchmark 检查耗时，make report 汇总。每次记录 ID，禁止复用旧目录当新测试。
浏览器验收用独立本地端口。更改折现率、运行、刷新、导出，复算对比 CSV 和摘要。策略实验检查回放和取消，390px 检查整页溢出。旧站另行运行 npm run check。测试警告与缺口见 KNOWN_ISSUES.md。

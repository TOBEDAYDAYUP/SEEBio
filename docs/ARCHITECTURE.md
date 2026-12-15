# 运行边界
浏览器 lab/index.html → 同源 FastAPI /validate、/jobs、/jobs/{id}、/trace 和 /export → 独立 Python 子进程 → archive.execute → finance.demo 或 run.run → reports/ID。GET 读取状态，DELETE 请求终止。进程表仅驻内存。CLI 与 UI 使用同一引擎。World.step 接收抽样回调。评测表由 episode 持有，choose 只接收当期状态、规划模型、策略随机源和预算。
旧网站 Next.js App Router 与 Pages API 读取 SQLite，静态版本读取导出的 JSON。模拟服务不依赖网站账户、股票数据库或外部推理。新实验的原始路径随每个批次原子落盘，完整标志在结束写入。

# 实验运行与恢复

先取得写锁。记录研究问题并预定情景、预算、种子和样本量。先 smoke，再计时和扩展。固定计划与嵌套搜索分别计数。命令均在根目录执行，首次输出 reports/唯一ID。默认用 configs/base.json。

    make demo
    make smoke
    make benchmark
    make train ARGS="--n 12 --device auto"
    make experiment ARGS="--n 1000 --budget 32 --purpose baseline"
    make experiment ARGS="--n 100 --cases half cost delay shock extended --purpose sensitivity"
    make experiment ARGS="--n 10 --ms 3 --purpose timing"
    make experiment ARGS="--n 3 --budget 128 --purpose depth"
    .venv/bin/python -m lab.archive --resume ID
    .venv/bin/python -m lab.archive --repeat ID
    python3 scripts/experiment_index.py
    make report

训练的 n 为教师回合数，另加两个验证回合。实验 n 为每情景路径数。训练使用 auto/cpu/mps，搜索及逐状态推理用 CPU。模型特征随 training.json 保存。每个实验自己训练，独立训练入口用于检查学习过程。查看 progress.json 的 done/total，attempts.log 保留错误、开始时间与每次耗时，complete.json 表示完成。中断后先确认进程已停止，再按同 ID 续跑策略实验，完整路径复用，部分路径重算。完成后只能 repeat 到新 ID。配置或源摘要变化会拒绝续跑。独立估值和训练不支持中途续跑。硬中断可能只有开始记录。取消保留 cancel 标记，CLI 续跑前先用 repeat 建新记录。
manifest.json 包含名义持锁 Agent、Git 提交和工作区状态、配置及种子、算法参数、硬件、源码摘要、目的与复现命令。source/ 保存计算代码副本。API 另存 request.json，下载 ZIP 排除内部清单、运行日志与代码。输出 analysis.md、summary.json 或 training.json、原始路径与权重。失败目录保持原状。条件不明的历史实验不补造时间或 Agent。代码变化后 repeat 取旧输入和当前代码，严格复现须比对源码及依赖。
历史 reports/standard 等保留。直接调用 lab.run 和 lab.finance 为历史低层入口，存在固定路径覆盖风险。今后使用上述入口。reports/archive.html 为新汇总，reports/report.html 为原研究报告。experiments/index.json 为本地扫描生成的可追踪摘要，更新前检查内容。不同副本需另外转移大文件才能逐路径复核。

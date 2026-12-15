# 数据字典
configs/base.json 是输入模板，字段单位和阶段编码见 lab/GUIDE.md。model.paths 只用于单资产，组合看外层 n。每个场景编号从 0 开始。base-j.json 是该路径所有策略的数组，name 为策略，npv 为折现收益，cash 为终值，ruin 为管理费不足，approved 表示至少一次获批，rss 为 macOS 进程峰值字节，seconds 为本策略路径时间。trace 的 quarter 从 1 起，action −1 等待，其余是零基项目序号。events 为项目、阶段、成败。jobs 为阶段和剩余季，−2 清算、−1 失败、4 获批。
summary.json 中 tail 是下尾均值，negative 为负收益频率，delta 为相对 reference 的均值差，ci 为配对区间。progress.done 是策略路径数。训练 weights 在 model.pt。公开数据表行数见 INVENTORY.json，products 按申请关联，一行不等于一项独立收入来源。

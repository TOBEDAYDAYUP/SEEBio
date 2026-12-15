<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# SEE BIO 共同维护协议

本文件是 Codex 与 Google Antigravity 的项目协作总则，适用于任何底层模型。用户授权和运行环境约束优先。Toronto 时间使用 America/Toronto。

## 每个任务、重开项目或恢复上下文

1. 先运行 python3 handoff.py review。完整阅读 AGENTS.md、README.md、PROJECT_MAP.md、STATUS.md、ROADMAP.md、HANDOFF.md、CHANGELOG.md、docs/DECISIONS.md、docs/KNOWN_ISSUES.md、logs/codex.md、logs/antigravity.md、docs/SEE_BIO_CODEX.md、docs/ORIGINAL_WEB_BRIEF.md 和 docs/COLLABORATION_BRIEF.md。长文分段读完，双方日志从头读到尾。
2. 核对 git status -sb、git diff、git diff --cached、未跟踪文件、当前实现和原始结果。复查上一位的证据。代码和说明有出入时记录复核过程、原因和修复结果。先向用户说明进度、上一位成果、发现、本轮范围和验收方法。
3. 只读检查可并行。所有编辑、生成、安装、会写缓存的测试及实验必须先取得唯一写锁。持锁方负责其后台任务，交接前确认写入结束。锁为本地协作协议，普通编辑器不会自动遵守。不同工作副本不共享锁。不得手工删除锁或擅自抢占。
4. 在同一私有终端使用下列命令。AGENT 只能填自己的名称 codex 或 antigravity。TOKEN 仅在会话内保存，禁止输出到日志、文档、聊天、Git 或命令历史。检查失败立即停写。

    AGENT=codex
    TOKEN=$(python3 handoff.py start "$AGENT") || exit 1
    python3 handoff.py check "$AGENT" "$TOKEN"

5. 异常中断时，持有原凭证的原 Agent 可 check 后继续。凭证丢失时先联系原持有人或用户确认任务与子进程均已停止，核对 review 的 owner（agent 字段）、started 和公开 lease 编号。证据不足只能只读。经确认才运行 python3 handoff.py recover 原持有人 当前lease编号 --confirmed-stopped，记录依据并重新申请。禁止按时间自动清锁。
6. 不得隐藏失败结果、改条件美化数据、伪造实验或把模拟假设当披露。每次独立实验用新 ID，固定条件续跑。未经授权禁止删除或覆盖既有成果、破坏性操作、提交归属不明的修改、外发、远程推送、部署、付费、访问交易账户或改系统配置。排除密钥和凭证。
7. 只追加自己的日志。禁止改删历史、代写对方记录。记录 Toronto 日期时间、Agent/可知模型、任务、起始状态、完整阅读清单、发现与证据、增改删文件及理由、关键命令、技术依据、问题与修复、测试、数据路径、实测耗时、未决风险、下一步与完成状态。仅记录可验证事实与决策依据。
8. 结束前更新自己的日志、STATUS.md、HANDOFF.md、必要的 CHANGELOG.md 和相关文档。验证差异、归档、遗留进程和下一位可读性，再运行以下命令。释放后停止写入。

    python3 handoff.py finish "$AGENT" "$TOKEN"
    unset TOKEN
    python3 handoff.py review

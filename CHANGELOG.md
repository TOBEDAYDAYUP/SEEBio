# 变更记录
## 2026-12-15 · Antigravity 独立技术审查与交接核验
完成双 Agent 首次接手只读技术审查与验证测试（`make test` 11 通过、`scripts.check_depletion` 核验 143/1000 一致、`npm run check` 复现 TS2724）。追加 `logs/antigravity.md`，更新 `STATUS.md`、`HANDOFF.md`、`docs/KNOWN_ISSUES.md` 与本文件；未改动任何源码、金融假设、历史实验数据或 `logs/codex.md`。
## 2026-12-15 · 协作交接
增加共同规则、Antigravity 入口、项目地图、技术手册、原始任务书、个人日志、互斥锁、实验归档与摘要、独立耗尽重放和测试。Makefile 新实验使用唯一目录，make report 生成 archive.html。保留原有英文报告、原始数据、历史计算引擎和未提交网站修改。
## 历史基线
Git 984461b 与 ac520a2 为网站历史提交。实验室与部分网站改动在接管前已存在于工作区，未将它们归属于上述提交。历史验收以 STATUS.md 和本机原始记录为依据。

## 2026-12-18 · Local
- Default to candles with current price, MA5, volume and log scale. Avoid date collisions and fit narrow Overview screens.
- Persist drawings and valuation inputs. Add account-specific sync, revision checks, plan UI and disabled-by-default Stripe checkout and subscription callbacks.

## 2026-12-18 06:48 Toronto · Clerk 本地开发已连接
已连接用户指定的 My Application 开发实例，密钥仅在 Git 忽略的 .env.local。proxy.ts 修正同址重写循环。Chrome 已验证真实注册登录表单与访客保护，尚待用户身份验证、退出及跨设备测试。未部署。勿重新 init。

## 2026-12-18 07:10 Toronto · 已发布
https://seebio.vercel.app 生产 dpl_GnFvSAdJaLpamA7g7jJPgwz9d1RA 由本地文件直接部署，GitHub 未同步。Clerk 默认生产实例使用 /__clerk 代理，域名更换时同步修改 ClerkShell。邮箱密码表单、访客工作台、LLY 历史已验证，真实注册、邮件投递、Google OAuth、云同步与支付未验收。

2026-12-18 Toronto · Clerk 生产密码最少 8 位，含大写和数字，特殊符号可选。线上代理已复核。

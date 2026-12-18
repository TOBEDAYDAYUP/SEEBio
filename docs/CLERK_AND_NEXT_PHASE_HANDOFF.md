# SEEBIO 交接与下一阶段开发指南（Clerk 认证激活 · 云端同步 · 会员商业化）

> **生成时间**：2026-12-18（America/Toronto）  
> **交接方**：`antigravity` → **接棒方**：`codex`（OpenAI Codex / ChatGPT）或后续 `antigravity` 会话  
> **适用规范**：请严格遵守根目录 `AGENTS.md`（先运行 `python3 handoff.py review`，写操作前以自己的身份获取写锁，结束前释放写锁并更新日志）。

---

## 1. 当前项目全貌与线上状态

- **本地路径**：`/Users/tommy123/Documents/ChatGPT/SEEBio`
- **GitHub 仓库**：`https://github.com/TOBEDAYDAYUP/SEEBio`（分支 `main`）
- **Vercel 生产环境**：`https://seebio.vercel.app`（团队 `SPTL` / `team_fR6eo2rqJB0Ba91cgijI0lyG`，项目 `seebio` / `prj_elmqLHZhKQwOFpd4i3NdJ3eFJXvv`）
  - 注意：本地 Git 未配置与 Vercel 团队一致的全局邮箱时，`git push` 触发的自动部署可能被拦截，可通过 Vercel Dashboard / `vercel deploy --prod` 或 Vercel MCP `create_deployment` 触发生产构建。
- **技术栈与核心数据资产**：
  - **前端 / API**：Next.js `16.4.6`（`--webpack`，App Router + Pages API）、React `19.3.0`、TypeScript `5.9.3`、`@clerk/nextjs`（Core 3）、`@supabase/supabase-js`。
  - **SQLite 研究库**（已随 `next.config.mjs` `outputFileTracingIncludes` 打包至 Vercel Serverless）：
    - `database/public.sqlite`：670 家生物医药公司、3,462 条 FDA 药品（Drugs@FDA 获批/在售状态 + FDA Orange Book 专利/独占期 + BLA 12 年法定独占期）、577 家 SEC EDGAR XBRL 财报锚点。
    - `database/trials.sqlite`：371 家药企、2,108 条 ClinicalTrials.gov 活跃干预临床试验。
    - `database/mcts.sqlite`（4.80 MB）：370 家药企 × 4 情景 × 4,096 树展开 × 1,000 配对 CRN 轨迹预计算 MCTS 估值库（接口 `/api/mcts/[symbol]`）。
  - **离线实验室**：`lab/`（`make test` 14 项全通过，P0/P1 修复完成，多种子基准 `MCTS=470.59` / `Neural=450.48` 显著优于 `rNPV=157.13`）。

---

## 2. 本轮已完成的 Clerk 认证外壳与 Settings 中心

本次已为全站装好**零报错、生产安全的 Clerk 认证外壳**（未配置密钥时自动以预览态运行，绝不阻断 `next build`；填入两个环境变量后**无需改一行代码自动激活**）：

| 文件 | 职责 |
| :--- | :--- |
| [proxy.ts](file:///Users/tommy123/Documents/ChatGPT/SEEBio/proxy.ts) | Next.js 16 请求代理：检测到 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 与 `CLERK_SECRET_KEY` 后自动启用 `clerkMiddleware()`，否则直接放行。 |
| [components/ClerkShell.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/ClerkShell.tsx) | 统一封装 `AuthProvider`（位于 `<body>` 内符合 Clerk Core 3 规范）、`HeaderAuthControls`（未登录显示 `Log in / Sign up`，登录后显示用户名胶囊 + `<UserButton />`）、`ClerkAuthCard`（`<SignIn />` / `<SignUp />`）与全新 `SettingsHub`。 |
| [app/sign-in/[[...sign-in]]/page.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/sign-in/[[...sign-in]]/page.tsx) | Clerk 标准登录路由（支持邮箱 6 位验证码 OTP、密码、Google/Apple OAuth、找回密码）。 |
| [app/sign-up/[[...sign-up]]/page.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/sign-up/[[...sign-up]]/page.tsx) | Clerk 标准注册与邮箱验证路由。 |
| [app/layout.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/layout.tsx) | 在 `<body>` 内接入 `<AuthProvider>`。 |
| [app/page.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/app/page.tsx) & [components/Workspace.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/Workspace.tsx) | 首页顶栏与工作台顶栏统一挂载 `HeaderAuthControls`；`Settings` 视图升级为完整 `SettingsHub`（账户验证/安全 `<UserProfile />`、主题与默认图表样式 `Line/Candles`、表格紧凑度、本地数据统计与 JSON 备份导出/重置、数据源与政策入口）。 |
| [components/PriceChart.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PriceChart.tsx) | Wealthsimple 风格高级互动股价图（全图十字准星、双指平移/捏合缩放、`Indicators ▾` 含 1D Avg / MA5 / MA20 / Volume / RSI / MACD / Log、`Draw ▾` 趋势线/水平线/区间框），已联动读取 `seebio-chart-style` 设置。 |

---

## 3. 3 分钟激活真实 Clerk 注册与邮箱验证（用户操作清单）

用户只需执行以下任意一种方式注入密钥并重新部署即可立即启用真实注册与 6 位邮箱验证码：

### 方式 A（最推荐 — Vercel Marketplace 一键自动注入）
1. 打开 Vercel 后台 → 项目 `seebio` → **Integrations** → 搜索并添加 **Clerk**（免费额度 50,000 MRU，或本地 CLI 运行 `vercel integration add clerk`）。
2. Vercel 会自动向 Production / Preview 写入：
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
3. 在 Clerk Dashboard → **User & Authentication**：
   - **Email, Phone, Username**：开启 `Email address` + `Verify at sign-up (Email verification code)`。
   - **Social Connections**：按需打开 `Google` / `Apple` 一键登录。
   - **Attack Protection**：开启 Clerk 自带防机器人检测（免费内置）。
4. 触发一次 Vercel 重新部署（因为 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 需在构建期注入客户端包）。

### 方式 B（手动在 Clerk 官网创建）
1. 在 <https://dashboard.clerk.com> 创建免费应用，复制 `pk_...` 与 `sk_...`。
2. 在 Vercel `seebio` 项目 Settings → Environment Variables 添加上述两个变量，并在本地 `.env.local` 同步一份后重新部署。

---

## 4. 给下一位 Agent（Codex / Antigravity）的明确任务清单

> **产品定位提醒**：SEEBIO 面向**前 0.2%–20% 的活跃医药股投资者/交易者**（有付费意愿、懂交易但非量化博士）。所有新增界面必须延续：**直白投资者英文 + 胶囊圆角 (`999px`) + Vercel 利落卡片 + 原创编辑风插画（`SpotIllustration.tsx`）**，严禁堆砌晦涩学术缩写，严禁把模型估算伪装成官方披露。

### 任务 P1：用户数据云端同步（Clerk `userId` + Supabase Postgres）
- **现状**：Watchlist（`seebio-watchlist`）、持仓股数（`seebio-holdings`）、筛选预设（`seebio-public-screens`）、股价画图线与单药自定义估值目前仅存于浏览器 `localStorage`。
- **目标**：
  1. 在 [database/postgres_schema.sql](file:///Users/tommy123/Documents/ChatGPT/SEEBio/database/postgres_schema.sql) 追加表 `user_workspace_state`：
     - `clerk_user_id text primary key`
     - `watchlist jsonb not null default '[]'`
     - `holdings jsonb not null default '{}'`
     - `screener_presets jsonb not null default '{}'`
     - `chart_drawings jsonb not null default '{}'`（按 ticker 存趋势线/水平线/区间框）
     - `valuation_overrides jsonb not null default '{}'`（按 assetKey 存用户自定义患者池/定价/渗透率）
     - `preferences jsonb not null default '{}'`（theme / density / chartStyle）
     - `updated_at timestamptz not null default now()`
  2. 新建受 Clerk 保护的路由 `app/api/user/state/route.ts`（`GET` / `PUT`），使用 `const { userId } = await auth()`（`@clerk/nextjs/server`）鉴权，未登录返回 `401`。
  3. 前端在 `CLERK_ENABLED && isSignedIn` 时：首次登录自动合并 `localStorage` 到云端，之后变更防抖 800ms 写回 `/api/user/state`；未登录用户继续平滑使用 `localStorage`。

### 任务 P2：订阅分级与付费墙外壳（Stripe + Clerk `publicMetadata.plan`）
- **目标**：
  1. 定义两档权限：`free`（全站 Overview、670 家公司股价与基础指标、FDA 药品与临床试验浏览、基础估值查看）与 `pro`（无限云端自选与邮件提醒、自定义单药估值云保存、实时 4,096 深度压力测试与批量导出）。
  2. 新增 `app/pricing/page.tsx` 与 `app/api/billing/checkout/route.ts` / `webhook`（写入 Clerk `user.publicMetadata.plan = "pro"`），在 `SettingsHub` 顶部增加 `Plan & Billing` 管理卡片。

### 任务 P3：自动化数据定时刷新管道
- **目标**：在 `.github/workflows/refresh-data.yml` 配置每日/每周定时任务，按序运行：
  1. `python3 scripts/refresh-public.py`（注意 macOS/CI 环境统一使用 `curl` 或完整 CA 证书）
  2. `python3 scripts/refresh-trials.py`
  3. `python3 scripts/precompute-mcts.py`
  4. 可选 `python3 scripts/sync-supabase.py`（若已配置 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`）
  5. 仅当 SQLite 校验通过且记录数未异常暴跌时提交更新或同步云库。

### 任务 P4：小细节与工程文档收尾
1. **股价图微小 Z-order 打磨**（[components/PriceChart.tsx](file:///Users/tommy123/Documents/ChatGPT/SEEBio/components/PriceChart.tsx)）：将底部的 `xTickIndices` 日期刻度渲染顺序移到 `isInspecting` 十字准星 `<g>` 之前，避免悬停日期胶囊与底部刻度文字轻微重叠。
2. **统一整理早期历史实验室文档**：将 `docs/DECISIONS.md`、`CHANGELOG.md`、`ROADMAP.md` 与 `reports/CURRENT_RESEARCH_REPORT.md` 同步对齐至最新网站 + P1 修复后状态。

---

## 5. 交接必跑验收命令

```bash
cd /Users/tommy123/Documents/ChatGPT/SEEBio
find .next -name "* *" -delete 2>/dev/null || true
npx next typegen
npm run check
node --test tests/factors.test.ts tests/valuation.test.ts
npm run build
make test
```

> **提示**：由于 `/Users/tommy123/Documents` 位于 iCloud 同步目录，`.next/` 偶发产生带空格冲突副本（如 `routes.d 2.ts`），运行 `npm run check` 前务必先执行 `find .next -name "* *" -delete && npx next typegen`。

## 2026-12-18 Toronto · Codex 本地续接（优先于上文旧状态）

交接已核对，基线 2d44311。当前未发布。Vercel 项目 seebio 查得 envs 为空，当前 Supabase 连接没有 SEE BIO 项目。禁止借用其他项目。实际启用顺序如下。

1. 为 SEE BIO 选择独立的 Clerk 应用。在 Vercel 对应环境同时配置 NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY 与 CLERK_SECRET_KEY，设置 SITE_ORIGIN 为站点完整源（无末尾斜线）。在 Clerk 配置对应域名、验证方式、Google / Apple 提供方。只配密钥不能保证第三方登录已启用。重新构建并验证注册、退出、切换账号。
2. 选用专属 Supabase 项目，执行 database/postgres_schema.sql 末尾从 user_workspace_state 开始的建表、RLS 和授权段。添加 NEXT_PUBLIC_SUPABASE_URL 和仅服务端 SUPABASE_SERVICE_ROLE_KEY。所有密钥放在服务的安全设置中，勿粘贴到聊天或 Git。
3. 用两台设备、两个测试账号验收。访客数据首次导入前询问，云端同名项优先。账号缓存分区保留在浏览器，公用设备退出后应清理站点数据。GET/PUT /api/user/state 使用 Clerk 身份，800ms 防抖，全量上限 512000 字节。新设备打开时读取，非实时协同。并发旧版本返回 409，暂停写入，先导出备份再人工核对。暂不支持自动冲突解决或多标签实时合并。
4. Stripe 先使用隔离测试环境与测试 Clerk 应用。配置经确认的循环价格 STRIPE_PRO_PRICE_ID、STRIPE_SECRET_KEY、STRIPE_WEBHOOK_SECRET 和客户门户。回调 /api/billing/webhook 订阅 customer.subscription.created、updated、deleted 三类完整事件。仅在测试环境打开 BILLING_ENABLED=true 并重新构建。测试篡改签名、重复事件、升级、取消及重新订阅。支付回跳不授予权限，回调重新查询订阅并更新 Clerk publicMetadata.plan，必要时刷新会话。
5. 默认 BILLING_ENABLED=false，不收款。开启时 Free 仅在本机保存自定义估值，服务端保留之前的 Pro 估值，4096 档为前端选项限制。尚未实现邮件提醒、批量导出或付费自选数量策略。定价与权益确认、真实联调通过前保持生产关闭。
6. P4 与图表默认值已用本地 Chrome 验证。首次默认 Candles、现价线、MA5、成交量、对数轴。手动指定 Line 优先。无成交量或非正价格时沿用数据可用性限制。P3 定时数据刷新另行跟进。

## 2026-12-18 06:48 Toronto · Clerk 本地开发已连接
已连接用户指定的 My Application 开发实例，密钥仅在 Git 忽略的 .env.local。proxy.ts 修正同址重写循环。Chrome 已验证真实注册登录表单与访客保护，尚待用户身份验证、退出及跨设备测试。未部署。勿重新 init。

## 2026-12-18 07:10 Toronto · 已发布
https://seebio.vercel.app 生产 dpl_GnFvSAdJaLpamA7g7jJPgwz9d1RA 由本地文件直接部署，GitHub 未同步。Clerk 默认生产实例使用 /__clerk 代理，域名更换时同步修改 ClerkShell。邮箱密码表单、访客工作台、LLY 历史已验证，真实注册、邮件投递、Google OAuth、云同步与支付未验收。

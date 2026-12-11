# LUMINA · 摄影工作室 CMS

[![CI](https://github.com/creator2k/lumina-cms/actions/workflows/ci.yml/badge.svg)](https://github.com/creator2k/lumina-cms/actions/workflows/ci.yml)
[![Docker Publish](https://github.com/creator2k/lumina-cms/actions/workflows/docker-publish.yml/badge.svg)](https://github.com/creator2k/lumina-cms/actions/workflows/docker-publish.yml)

面向单店 / 多店摄影工作室的云端经营管理系统。浏览器打开即用，桌面、平板、手机同一套界面；客户、档期、套餐、收款、任务与报表在一处完成。

> 设计取向：**云端单写者 + 轻薄客户端**。不依赖门店里某台常开的电脑，不需要在主从数据库之间做冲突合并；数据在云服务器上，任何设备打开浏览器就能营业。

![LUMINA 总览](docs/screenshots/dashboard.png)

| 登录 | 档期日历 |
|---|---|
| ![登录](docs/screenshots/login.png) | ![档期](docs/screenshots/calendar.png) |

| 客户会员 | 订单收款 |
|---|---|
| ![客户](docs/screenshots/customers.png) | ![收款](docs/screenshots/finance.png) |

## 功能

- **总览仪表盘**：今日档期、本月营收、客户增长、待办任务、近 7 日营收趋势与最近动态。
- **档期日历**：按摄影师 / 影棚分列的时间轴，支持新建预约、改期、状态流转与**资源冲突检测**。
- **客户会员**：客户档案、标签、偏好、跟进时间线、消费统计、会员卡与储值流水。
- **套餐与卡种**：拍摄套餐、储值卡、次卡的价目与权益维护。
- **订单收款**：定金 / 尾款 / 全款、多种支付方式、部分收款、退款标记、日结。
- **任务交付**：拍摄、修片、交付、跟进四类任务的看板与负责人分配。
- **经营报表**：期间营收、支付方式、拍摄类型、客户贡献榜、摄影师业绩、CSV 导出。
- **员工与权限**：主理人 / 前台 / 摄影师三种角色，权限矩阵可在设置页查看。
- **数据安全**：SQLite WAL、在线快照、JSON 全量导出、每日备份脚本与异地备份指引。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| 组件 | Radix UI primitives + 自建设计系统（LUMINA 视觉） |
| 图表 | Recharts |
| 后端 | Node.js 24 + Hono |
| 数据库 | SQLite（Node 内置 `node:sqlite`，WAL 模式） |
| 鉴权 | HTTP-only Cookie 会话 + scrypt 密码哈希 |
| 部署 | Docker / Docker Compose，任意云服务器 |
| 备份 | `VACUUM INTO` 在线快照 + 可选 rclone 同步到对象存储 |

选择 SQLite 的原因：单店并发量很小，单写者模型天然避免多主冲突；云服务器上的 SQLite 只需一个数据卷，备份与恢复极其简单。若未来扩展到多店高并发，可在保持 API 契约不变的前提下迁移到 PostgreSQL。

## 快速开始（本地）

要求：**Node.js 24+**、pnpm 11+。

```bash
pnpm install
pnpm dev
```

- 前端：http://localhost:5173
- API：http://localhost:8787
- 首次启动会自动建库并写入演示数据。

也可以分开启动：

```bash
pnpm dev:server   # API + SQLite
pnpm dev:web      # Vite 前端
```

### 演示账号

| 角色 | 账号 | 密码 |
|---|---|---|
| 主理人 | `owner` | `studio123` |
| 前台 | `front` | `studio123` |
| 摄影师 | `photo` | `studio123` |

> 上线前请立刻修改默认密码，并在「工作室设置 → 员工与角色」中为每位员工建立独立账号。
> 演示账号入口只在 `pnpm dev` 时显示，生产构建的登录页不会预填账号密码（需要临时打开可设 `VITE_DEMO_LOGIN=1` 重新构建）。

### 常用脚本

```bash
pnpm dev          # 同时启动前后端
pnpm build        # 生产构建（前端 + 服务端）
pnpm start        # 运行生产构建
pnpm db:seed      # 初始化演示数据（空库时）
pnpm db:reset     # 清空数据库
pnpm backup       # 生成一份 SQLite 在线快照到 data/backups
pnpm test:smoke   # 对本地运行中的服务做健康 / 登录 / 核心接口冒烟检查
pnpm typecheck    # TypeScript 类型检查
```

## Docker 部署（推荐）

适用于腾讯云轻量应用服务器、阿里云 ECS、华为云、Vultr、Hetzner 等任意 Linux 云主机。

镜像由 GitHub Actions 自动构建，同时推送到 GHCR（公开，免登录）和阿里云 ACR（可选，配好 secrets 后自动双推），服务器上可以完全不留源码：

```bash
docker pull ghcr.io/creator2k/lumina-cms:latest
# 国内备用：docker pull registry.cn-hangzhou.aliyuncs.com/creator2k/lumina-cms:latest
```

也可以在服务器上自己构建（适合内网、离线或改了代码）：

```bash
cp .env.example .env   # 可选：修改端口 / Cookie 安全设置
docker compose up -d --build
```

访问 `http://服务器公网IP:8787`。数据保存在宿主机 `./data` 目录，重建容器不会丢失。

发版就是给提交打 tag：`git tag v0.1.0 && git push origin v0.1.0`，工作流会产出 `0.1.0` / `0.1` / `latest` 三个镜像标签。CI 与发布流程见 [.github/workflows](.github/workflows)。

### 用 1Panel 面板部署

服务器上装了 1Panel 时，按 **[docs/deploy-1panel.md](docs/deploy-1panel.md)** 操作：拉镜像（或本地构建）→ 1Panel 编排启动 → 反向代理上域名与 HTTPS → 计划任务备份。配套编排文件在 [`deploy/1panel/docker-compose.yml`](deploy/1panel/docker-compose.yml)，与根目录的 compose 相比只绑 `127.0.0.1:8787`、直接用 GHCR 镜像。

### 绑定域名与 HTTPS

生产环境强烈建议用 Caddy 或 Nginx 反向代理并开启 HTTPS。以 Caddy 为例：

```caddyfile
cms.example.com {
  encode gzip
  reverse_proxy 127.0.0.1:8787
}
```

然后在 `docker-compose.yml` 中把 `COOKIE_SECURE` 改为 `"true"`，重启容器。若使用 Nginx，请把 `client_max_body_size` 设为至少 `20m`（为后续合同 / 客片附件预留）。

### 云服务器规格建议

- 1–10 位员工、单店：**2 核 2G**、40G 系统盘即可；SQLite 与 Node 常驻内存约 200–400MB。
- 10–30 位员工、多店：4 核 4G；仍然单实例部署，SQLite 数据卷放在 SSD。
- 操作系统：Ubuntu 24.04 LTS / Debian 12。
- 防火墙只开放 22、80、443；8787 不直接暴露公网，由反向代理转发。
- 国内服务器需完成域名备案；海外客户可用 Cloudflare 代理，但国内访问 `workers.dev` / 部分海外节点可能不稳定，生产以国内云主机 + 国内域名更稳妥。

## 数据备份

### 手动快照

```bash
pnpm backup
# 或 Docker 内：
docker compose exec app node scripts/backup.mjs
```

快照生成在 `data/backups/lumina-*.db`，默认保留最近 30 份（`BACKUP_KEEP` 可调）。

### 每日自动备份 + 异地容灾

在服务器 crontab 中：

```cron
# 每天 03:00 生成快照
0 3 * * * cd /opt/lumina && docker compose exec -T app node scripts/backup.mjs >> /var/log/lumina-backup.log 2>&1

# 每天 03:10 同步到对象存储（需安装 rclone 并配置 remote）
10 3 * * * rclone sync /opt/lumina/data/backups oss:lumina-backups --min-age 1m >> /var/log/lumina-rclone.log 2>&1
```

建议同时保留：

- 本机最近 30 天快照；
- 异地对象存储（阿里云 OSS / 腾讯云 COS / Cloudflare R2 / Backblaze B2）；
- 每月一次**恢复演练**：把最新快照复制到测试目录，启动一个临时容器验证能登录、能查到最近订单。

### 恢复

```bash
# 停止应用
docker compose down
# 用快照替换数据库（保留原库作为备份）
cp data/lumina.db data/lumina.db.before-restore
cp data/backups/lumina-YYYYMMDD-HHMMSS.db data/lumina.db
# 清理 WAL/SHM
rm -f data/lumina.db-wal data/lumina.db-shm
docker compose up -d
```

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8787` | API / 静态资源端口 |
| `DATA_DIR` | `./data` | SQLite 与备份目录 |
| `NODE_ENV` | `development` | 生产环境设为 `production` |
| `COOKIE_SECURE` | 生产默认 `true` | 未启用 HTTPS 时设为 `false` |
| `BACKUP_KEEP` | `30` | 本地快照保留数量 |

复制 `.env.example` 为 `.env` 后可被 Docker Compose 读取。

## 权限模型

| 能力 | 主理人 | 前台 | 摄影师 |
|---|:---:|:---:|:---:|
| 客户查看 / 建档 | ✓ | ✓ | 只读 |
| 客户编辑 / 跟进 | ✓ | ✓ | — |
| 充值 / 改余额 | ✓ | ✓ | — |
| 套餐价目维护 | ✓ | — | — |
| 预约排期 | ✓ | ✓ | 查看自己的档期 |
| 改期 / 取消 | ✓ | ✓ | — |
| 任务 / 交付 | ✓ | ✓ | 自己的任务 |
| 财务日结 / 对账 | ✓ | ✓ | — |
| 员工与权限 | ✓ | — | — |
| 备份 / 导出 | ✓ | — | — |

后端在每个写接口做角色校验；前端仅做导航隐藏，不作为安全边界。

## 目录结构

```
.
├── src/                    # React 前端
│   ├── components/         # UI、布局、图表、金额输入
│   ├── pages/              # 登录、总览、日历、客户、套餐、收款、任务、报表、设置
│   ├── contexts/           # 登录态
│   ├── lib/                # API 客户端、格式化、常量
│   └── styles.css          # LUMINA 设计系统
├── server/                 # Hono API
│   ├── db.ts               # SQLite、schema、事务、工具
│   ├── auth.ts             # scrypt、会话、角色中间件
│   ├── seed.ts             # 演示数据
│   ├── routes/             # 领域路由
│   └── index.ts            # 应用入口 / 静态资源
├── shared/types.ts         # 前后端共享类型
├── scripts/backup.mjs      # 在线快照 + 保留策略
├── Dockerfile
├── docker-compose.yml
└── README.md
```

## API 概览

所有接口前缀 `/api`，除 `/api/auth/login`、`/api/auth/me`、`/api/health` 外均需会话 Cookie。

- `POST /api/auth/login` / `POST /api/auth/logout` / `GET /api/auth/me`
- `GET/POST/PATCH /api/customers`、`POST /api/customers/:id/followups`
- `GET/POST/PATCH /api/catalog/packages`、`/api/catalog/card-types`、`/api/catalog/resources`
- `GET/POST /api/catalog/member-cards`、`POST /api/catalog/member-cards/:id/recharge|consume`
- `GET/POST/PATCH/DELETE /api/bookings`
- `GET/POST /api/finance/orders`、`POST /api/finance/orders/:id/payments`
- `GET /api/finance/payments`、`/api/finance/ledger`、`/api/finance/daily`、`POST /api/finance/daily-close`
- `GET/POST/PATCH /api/tasks`
- `GET /api/dashboard`、`GET /api/reports`
- `GET/POST/PATCH /api/users`、`GET/PATCH /api/settings`、`POST /api/settings/backup`、`GET /api/settings/export`

## 后续扩展

当前版本已覆盖「能开业」的核心闭环。以下能力建议按需扩展：

1. **照片选片 / 交付**：对象存储 + 带时效的分享链接，不要放进 SQLite BLOB。
2. **微信生态**：服务号模板消息、企业微信通知、微信支付 / 支付宝商户号。
3. **打印**：小票、合同、交付单模板。
4. **多店**：在业务表增加 `store_id`，API 层按门店过滤；数据量上来后迁移 PostgreSQL。
5. **移动端原生壳**：PWA 已支持添加到主屏幕；如需推送/相机能力，再用 Capacitor 或 React Native 包一层，避免重写业务。
6. **审计与合规**：敏感操作审计日志、客户数据导出与删除、PIPL 告知同意。

## 说明

- 本仓库为可运行的完整 MVP，演示数据中的姓名、电话、金额均为虚构。
- 默认使用 SQLite 单实例；不要在同一数据卷上启动多个应用容器写入。
- 生产上线前请完成：修改默认密码、启用 HTTPS、设置 `COOKIE_SECURE=true`、配置异地备份与恢复演练。

# 用 1Panel 部署 LUMINA CMS

目标形态很简单：**一个容器**（Node 24 + Hono + SQLite）+ **1Panel 的网站反向代理**（OpenResty）对外提供域名与 HTTPS。数据只有一个目录 `/opt/lumina/data`。

镜像由 GitHub Actions 构建并推送到 GHCR（[`.github/workflows/docker-publish.yml`](../.github/workflows/docker-publish.yml)），服务器通常不需要源码，只负责拉镜像 + 跑容器。

1Panel v2 与 v1 的菜单名字略有差别，下面按 v2 写，括号里给出 v1 的位置。

---

## 0. 准备清单

| 项目 | 要求 |
|---|---|
| 服务器 | 2 核 2G / 40G 起（1–10 人单店够用），Ubuntu 24.04 LTS 或 Debian 12 |
| 1Panel | 已安装且能正常启动容器（1Panel 会自动装好 Docker） |
| 域名 | A 记录解析到服务器公网 IP；国内主机需先完成备案 |
| 防火墙 | 只放通 22、80、443（1Panel → 主机 → 防火墙，**云厂商安全组也要同步**） |
| 端口 | 8787 不对公网开放，只在本机回环地址上给反向代理用 |

> 走「服务器本地构建」路线时不要买 1 核 1G 的机器：`pnpm build` 很容易被 OOM Killer 杀掉。走 GHCR 拉镜像则 1G 也能跑。

---

## 1. 获取镜像

### 1A. 直接拉镜像（推荐，服务器上不需要源码）

两个仓库内容完全一致、标签也一致，任选其一：

| 来源 | 地址 | 说明 |
|---|---|---|
| GHCR（公开） | `ghcr.io/creator2k/lumina-cms` | 无需登录，全球可达 |
| 阿里云 ACR（个人版 · 杭州） | `registry.cn-hangzhou.aliyuncs.com/creator2k/lumina-cms` | 国内快；阿里云同地域 ECS 可用内网地址 `registry-vpc.cn-hangzhou.aliyuncs.com/creator2k/lumina-cms` 免公网流量 |

常用标签：

| 标签 | 来源 |
|---|---|
| `latest` | `main` 分支最新一次成功构建 / 最新一次发版 |
| `0.1.0`、`0.1` | 推送 `v0.1.0` 这类 tag 时生成 |
| `sha-abc1234` | 每次提交的不可变标签，回滚用 |
| `main` | 分支名标签 |

GHCR 是公开包，直接拉：

```bash
docker pull ghcr.io/creator2k/lumina-cms:latest
```

ACR 要登录一次（用户名是阿里云账号全名或 RAM 用户，密码是容器镜像服务控制台设置的「固定密码」）：

```bash
docker login registry.cn-hangzhou.aliyuncs.com -u '<阿里云账号>'
docker pull registry.cn-hangzhou.aliyuncs.com/creator2k/lumina-cms:latest
```

登录凭据保存在 `/root/.docker/config.json`，1Panel 或服务器重启后依然有效。

> 若 GHCR 拉取返回 `401`/`unauthorized`，说明包被改回了私有：在 GitHub 的 Packages 设置里改回 public，或按 ACR 的方式登录后再拉。

### 1B. 服务器本地构建（内网 / 离线 / 想改代码时）

```bash
mkdir -p /opt/lumina && cd /opt/lumina     # 用 1Panel 文件管理上传源码，或 git clone
docker build -t lumina-cms:0.1.0 .
```

- 也可以用 1Panel 界面：容器 → 镜像 → 构建镜像 → 路径选择 `/opt/lumina/Dockerfile`，镜像名 `lumina-cms`、标签 `0.1.0`
- 构建上下文就是 Dockerfile 所在目录，源码必须在这个目录里
- 国内网络加速：

```bash
docker build --build-arg NPM_REGISTRY=https://registry.npmmirror.com/ -t lumina-cms:0.1.0 .
```

- 2G 内存机器先加 swap，否则 `vite build` 可能被 OOM：

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

- 拉基础镜像慢：1Panel → 容器 → 设置（镜像加速）里配 registry mirror 后重试
- 构建日志：主机 → 文件，看 `…/1panel/tmp/docker_logs/image_build_*.log`

---

## 2. 准备数据目录

```bash
mkdir -p /opt/lumina/data
```

容器入口脚本会把 `/app/data` 下的文件 chown 给容器内的 `node` 用户，所以宿主目录不要设成只读挂载。

---

## 3. 用 1Panel 编排启动容器

1. 容器 → 编排 → 创建编排
2. 名称填 `lumina`，分组随意，选「**编辑**」
3. 把本仓库 [`deploy/1panel/docker-compose.yml`](../deploy/1panel/docker-compose.yml) 的内容整段粘贴进去 → 确认

也可以选「路径选择」指向服务器上的 `/opt/lumina/deploy/1panel/docker-compose.yml`（如果不打算在服务器上留源码，就用手工粘贴）。

编排的关键设置（文件里已写好）：

- `image: ghcr.io/creator2k/lumina-cms:latest` —— 拉镜像部署，不在服务器上构建
- `ports: "127.0.0.1:8787:8787"` —— 只监听本机，公网进不来
- `volumes: /opt/lumina/data:/app/data` —— 库、WAL、备份都在这一个目录
- `COOKIE_SECURE: "false"` —— 配好 HTTPS 后改成 `"true"` 再重建
- `healthcheck` 每分钟探一次 `/api/health`，编排详情里能看到健康状态

启动后自测：

```bash
curl http://127.0.0.1:8787/api/health     # {"ok":true,"version":"0.1.0"}
curl -I http://127.0.0.1:8787/            # 200，返回前端首页
docker logs --tail 50 lumina-cms          # 应看到 LUMINA CMS API listening on http://localhost:8787
```

首次启动会自动建库并写入一套演示数据（只在数据库为空时执行），不用手动 seed。

---

## 4. 反向代理 + HTTPS

1. 网站 → 创建网站 → 选「**反向代理**」（v1：网站 → 反向代理 → 创建）
2. 主域名填 `cms.example.com`，端口 `80`
3. 代理地址填 `http://127.0.0.1:8787`
4. 创建完成后回到网站列表，点该站点 → HTTPS → 申请 Let's Encrypt 证书（域名要已解析、80 端口可达）→ 开启 HTTPS 并勾选强制跳转

值得顺手做的配置（网站 → 配置 / 配置文件）：

```nginx
client_max_body_size 20m;   # 给以后的合同、客片附件留余量
```

gzip 可在 1Panel 的 OpenResty 全局配置里开启；前端资源本身是带哈希名的静态文件，问题不大。

> 1Panel 的 OpenResty 跑在宿主机上，所以 `127.0.0.1:8787` 一定可达。若你把 OpenResty 换成了容器化部署，代理地址要改成宿主机内网 IP 或容器网络名。

---

## 5. 上线收尾（别跳过）

1. 用 `https://cms.example.com` 打开，账号 `owner` / 密码 `studio123` 登录
2. **立刻改密码**：设置 → 员工与角色 → 编辑 owner → 「重设密码」
3. 给每位员工建独立账号（主理人 / 前台 / 摄影师三种角色），把 `front`、`photo` 两个演示账号停用或改掉
4. HTTPS 正常后，回到编排把 `COOKIE_SECURE` 改成 `"true"`，重建容器。
   - 顺序别反：`true` + 纯 HTTP 访问时浏览器不会保存会话 Cookie，表现是「登录成功后又被弹回登录页」
5. 检查防火墙：只留 22 / 80 / 443；`docker ps` 里端口应显示 `127.0.0.1:8787->8787/tcp`
6. 设置 → 工作室设置里把店名、联系方式等改成真实信息

---

## 6. 备份与恢复

数据只有 `/opt/lumina/data` 一个目录：`lumina.db`（+ `-wal` / `-shm`）和 `backups/`。

**不要直接 `cp` 正在使用的 `lumina.db`**——WAL 模式下会拷到不一致的中间状态。正确做法是先做在线快照（`VACUUM INTO`），再备份快照目录。

在 1Panel → 计划任务里建两条：

**任务 1：每天 03:00 生成在线快照**（类型：Shell 脚本）
```bash
docker exec lumina-cms node scripts/backup.mjs >> /var/log/lumina-backup.log 2>&1
```
默认保留最近 30 份（`BACKUP_KEEP`），快照落在 `/opt/lumina/data/backups/`。页面上也能手动点一次：设置 → 备份。

**任务 2：每天 03:20 备份目录到对象存储**（类型：备份目录）
- 目录：`/opt/lumina/data/backups`
- 保留份数：7
- 备份账号：先在 1Panel 的「备份账号」页（计划任务/设置里，版本不同位置略有差异）添加阿里云 OSS / 腾讯云 COS / S3 / WebDAV，再选「上传到…」

**恢复（会覆盖现库，先留副本）**
```bash
docker stop lumina-cms
cp /opt/lumina/data/lumina.db /opt/lumina/data/lumina.db.before-restore
cp /opt/lumina/data/backups/lumina-YYYYMMDD-HHMMSS.db /opt/lumina/data/lumina.db
rm -f /opt/lumina/data/lumina.db-wal /opt/lumina/data/lumina.db-shm
docker start lumina-cms
```

建议每月做一次恢复演练：把最新快照恢复到测试目录，起一个临时容器验证能登录、能查到最近订单。

---

## 7. 升级与回滚

**拉新镜像（1A 路线）**

```bash
docker pull ghcr.io/creator2k/lumina-cms:latest
cd /opt/1panel/docker/compose/lumina   # 1Panel 编排目录，路径以你的实际安装目录为准
docker compose up -d
```

或者 1Panel → 容器 → 编排 → 编排详情 → 重建（会重新拉取 `latest`）。

**指定版本 / 回滚**：把编排里的 `image` 改成 `ghcr.io/creator2k/lumina-cms:0.1.0` 或 `sha-abc1234`，再重建。数据卷不动，SQLite 结构向后兼容，但**跨大版本仍建议先备份**。

**本地构建路线（1B）**：`git pull` 或重新上传源码 → `docker build -t lumina-cms:0.1.1 .` → 编排里改 tag → 重建。

---

## 8. 持续集成 / 持续部署（GitHub Actions）

仓库里有两条工作流，推代码就会跑：

| 工作流 | 触发 | 做什么 |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) | push 到 `main`、PR、手动 | 装依赖 → 类型检查 → 构建 → 用构建产物起服务跑一遍 health / 登录 / dashboard 冒烟 |
| [`docker-publish.yml`](../.github/workflows/docker-publish.yml) | push 到 `main`、推 `v*` tag、手动 | 构建镜像 → 推 GHCR（配了 ACR secrets 时同时推阿里云 ACR）→ 把镜像拉下来真跑一遍做冒烟 |

发版方式：

```bash
git tag v0.1.0 && git push origin v0.1.0    # 产出 0.1.0、0.1 标签，并把 latest 指到该提交
```

想换镜像名/所有者，改两处：`docker-publish.yml` 里的 `env.IMAGE`，以及 `deploy/1panel/docker-compose.yml` 的 `image:`（GHCR 要求全小写）。

### 同步到阿里云 ACR

流水线已经内置「一次构建、双仓库推送」：只要在仓库里配好 4 个 secrets，之后每次构建都会同时推 GHCR 和 ACR，镜像内容与标签完全一致；没配就自动跳过，只推 GHCR。

仓库里已经设好两个非敏感项：`ACR_REGISTRY=registry.cn-hangzhou.aliyuncs.com`、`ACR_NAMESPACE=creator2k`。你只需要补两个凭据。**在装有 gh 的机器上**（服务器上没有 gh 也没关系）：

```bash
gh secret set ACR_USERNAME -b '<阿里云账号全名或 RAM 用户名>' --repo creator2k/lumina-cms
gh secret set ACR_PASSWORD --repo creator2k/lumina-cms    # 交互式粘贴「固定密码」，不进 shell 历史
```

没有 gh CLI 时，直接在网页里加这两个 secret：
https://github.com/Creator2K/lumina-cms/settings/secrets/actions → **New repository secret**，名称分别填 `ACR_USERNAME`、`ACR_PASSWORD`，值粘贴进去。

> ACR 推送是独立一步且允许失败：凭据写错或网络不通只会让运行摘要里出现一条警告，GHCR 的 `latest` 仍会正常更新，不会连带把发布搞崩。

前置条件（阿里云控制台）：

1. 开通「容器镜像服务 ACR」个人版，地域选杭州（与 `ACR_REGISTRY` 对应）
2. 创建命名空间 `creator2k`；仓库名 `lumina-cms`（多数情况首次推送会自动建仓库，若报 `repository does not exist` 就先在控制台手动建一个同名私有仓库）
3. 在 ACR → 访问凭证 里设置「固定密码」，它就是 `ACR_PASSWORD`

> **兼容性说明**：buildx 默认会给镜像附带 provenance / SBOM 证明清单（`application/vnd.oci.empty.v1+json`），阿里云 ACR 个人版不认识这种清单类型，推送时会报 `denied: unknown manifest class`。工作流里已经用 `provenance: false` + `sbom: false` 关掉，**不要加回来**；GHCR 侧也因此少了一个 `unknown/unknown` 的空架构条目，拉取更干净。

配好后再推一次代码（或手动触发 Docker Publish），运行摘要里会同时列出两套镜像地址。

服务器侧切换成 ACR 镜像，只需改编排里的一行：

```yaml
image: registry.cn-hangzhou.aliyuncs.com/creator2k/lumina-cms:0.1.0
```

并在服务器 `docker login registry.cn-hangzhou.aliyuncs.com`（阿里云同地域 ECS 可把地址换成 `registry-vpc.cn-hangzhou.aliyuncs.com`，走内网、不计公网流量）。

服务器要真正做到「推代码即上线」，可以把 1Panel 计划任务里的 Shell 脚本设成每 10 分钟执行一次：

```bash
docker pull ghcr.io/creator2k/lumina-cms:latest && docker compose -f /opt/1panel/docker/compose/lumina/docker-compose.yml up -d
```

（`docker compose up -d` 在镜像没变时是空操作，不会重启容器；有变化时才滚动重建。介意「自动更新不可控」就别开，手动重建更稳。）

---

## 9. 常见问题

| 现象 | 原因与处理 |
|---|---|
| 域名访问 502 | 容器没起或端口不通：`docker ps`、`docker logs lumina-cms`、`curl 127.0.0.1:8787/api/health` 三步定位 |
| 登录成功又跳回登录页 | `COOKIE_SECURE=true` 但走的是 HTTP；或反向代理没透传 Cookie。先用 HTTPS，再确认 `Set-Cookie` 带 `Secure` |
| `docker pull` 报 `unauthorized` | GHCR 包是私有的，或 ACR 仓库没登录：`docker login registry.cn-hangzhou.aliyuncs.com`（ACR 个人版仓库默认私有） |
| ACR 推送报 `denied: unknown manifest class` | 阿里云 ACR 不认 buildx 的 provenance/SBOM 清单，确认 workflow 里 `provenance: false`、`sbom: false` 还在 |
| ACR 推送报 `invalid reference format` | `ACR_REGISTRY` / `ACR_NAMESPACE` 里混进了大写、空格、`https://` 或结尾斜杠，改成纯小写主机名 + 命名空间 |
| 构建被 kill / OOM | 加 swap（见 1B），或换 4G 机器 / 改用 GHCR 镜像 |
| `ERR_PNPM_IGNORED_BUILDS` | pnpm 11 要求显式放行安装脚本，`pnpm-workspace.yaml` 的 `allowBuilds: {esbuild: true}` 不能删 |
| 容器日志 `Cannot find module ...` | 镜像启动命令与构建产物路径不一致。本仓库是 `node dist/server/server/index.js`，与 `tsc -p tsconfig.server.json` 输出一致 |
| 数据「变空了」 | 数据卷没对上：确认 `/opt/lumina/data/lumina.db` 存在、编排挂的是这个路径。同一数据卷只允许跑一个容器（SQLite 单写者） |
| 时间差 8 小时 | 编排里 `TZ=Asia/Shanghai` 已设，别删；宿主 `date` 也要正确 |
| 磁盘慢慢涨 | 容器日志已在编排里限制 10m×3；另外定期清理 1Panel → 工具箱 → 缓存，以及 `docker image prune` |
| 想换端口 | 同时改编排的 `ports` 与 `PORT`，并同步反向代理地址 |

---

## 10. 参数速查

| 项 | 值 |
|---|---|
| 镜像 | `ghcr.io/creator2k/lumina-cms:latest` / `registry.cn-hangzhou.aliyuncs.com/creator2k/lumina-cms:latest`（本地构建则是 `lumina-cms:0.1.0`） |
| 容器名 | `lumina-cms` |
| 容器端口 | `8787`（宿主只绑 `127.0.0.1`） |
| 数据目录 | `/opt/lumina/data`（`lumina.db`、`backups/`） |
| 健康检查 | `GET /api/health` |
| 关键环境变量 | `NODE_ENV=production`、`PORT=8787`、`DATA_DIR=/app/data`、`TZ=Asia/Shanghai`、`COOKIE_SECURE`、`BACKUP_KEEP` |
| 默认账号 | `owner` / `studio123`（上线第一件事就是改掉） |


## 应用内更新

首次部署 v0.2.0 后，可参考[在线更新部署指南](online-update.md)连接主机更新服务。新建空库可预先设置 `INITIAL_OWNER_PASSWORD`，只创建主理人账号。

# LUMINA

摄影工作室管理系统，集中管理拍摄档期、客户会员、套餐、订单收款和交付进度，支持员工权限与经营报表。

## Docker Compose 部署

在装有 Docker 和 Compose v2 的 Linux x86_64 服务器上执行以下命令。首次启动会生成主理人密码，请保存终端显示的密码。

```sh
mkdir -p lumina && cd lumina
curl -fsSL https://raw.githubusercontent.com/Creator2K/lumina-cms/main/docker-compose.yml -o docker-compose.yml
(umask 077; test -f .env || echo "INITIAL_OWNER_PASSWORD=$(openssl rand -hex 16)" > .env)
grep '^INITIAL_OWNER_PASSWORD=' .env
docker compose up -d
```

打开 `http://服务器地址:8787`，用 `owner` 和初始密码登录。已有数据库沿用原账号和密码。公网部署请配置 HTTPS 反向代理，并在 `.env` 中设置 `COOKIE_SECURE=true` 后再次执行 `docker compose up -d`。

数据库和更新前的快照保存在 `./data`，请定期异地备份。只有更新服务挂载宿主机的 Docker 套接字，拥有管理容器的权限，请使用可信镜像。主理人可在「系统 → 版本更新」中一键安装，数据库随应用启动自动迁移。

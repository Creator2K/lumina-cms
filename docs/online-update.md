# LUMINA 在线更新

## 使用范围

主理人打开「系统 → 版本更新」。手机端在右上角头像菜单中打开。刷新状态读取本机状态，检查更新才会访问发布源。网络异常时保留上一次成功获取的说明。历史记录可展开、跳页、切换每页条数，页码保存在地址栏。

默认从 `Creator2K/lumina-cms` 的 GitHub Releases 读取正式版本，忽略草稿和预发行。应用层可用 `UPDATE_REPO` 指定其他仓库，私有仓库可在应用环境加入只读 `UPDATE_TOKEN`。检查更新不需要主机程序。没有发布正式版时，页面显示随应用提供的说明。

## 首次启用在线安装

适用于单实例、Linux、本地 SQLite 数据卷、Docker Compose V2，服务名为 `app`。需要 Python 3.9+ 和 Docker CLI。先手动部署包含该功能的版本，启动并登录一次。首次升级旧库前，先保存可恢复的数据库快照。更换所有演示账号密码，停用不用的账号。当前主理人仍使用演示密码时无法切换版本。

以下以 `/opt/lumina` 为例。主机文件 `docker-compose.yml` 和项目名必须与正在运行的编排一致。1Panel 用户请填写实际编排目录和项目名，后者可以在下方输出的 NAME 列找到。`DATA_DIR` 指宿主机路径，不能填写容器内的 `/app/data`。

```sh
docker compose ls
cd /opt/lumina
docker compose -p lumina -f docker-compose.yml ps -q app
curl -fsS http://127.0.0.1:8787/api/health
```

确认只返回目标容器 ID，健康接口返回当前版本。把仓库中的 `deploy/updater.py` 和 `deploy/lumina-updater.service` 放到该目录的 `deploy` 下。若主机只有镜像，可单独复制这两个文件。根据实际目录和项目名修改服务文件。主机更新程序需要能读写目标数据库和编排目录、操作 Docker，并有目标镜像仓库的拉取权限。应用容器无需 Docker 套接字。私有仓库在运行服务的系统账号下登录对应镜像仓库。

```sh
sudo install -m 0644 deploy/lumina-updater.service /etc/systemd/system/lumina-updater.service
sudo systemctl daemon-reload
sudo systemctl enable --now lumina-updater
sudo systemctl status lumina-updater
```

刷新页面，检查「在线更新已启用」。如果使用阿里云镜像，将服务文件的 `UPDATE_IMAGE` 改为实际仓库路径（不带标签），确认同版本正式标签已推送成功。若修改服务配置，重新加载 systemd 并重启服务。

## 发布、安装和恢复

1. 维护者修改 `package.json` 的 `version`，打与之匹配的 `vX.Y.Z` 标签。仓库的 Docker 发布流水线会生成 `X.Y.Z` 镜像，健康检查通过后创建 GitHub Release。可在该 Release 编辑说明。普通 main 构建和仅有标签的历史版本不会自动成为线上正式版。
2. 在营业间隙暂停录入，从版本页检查更新，一小时内确认安装。应用先在数据目录的 `backups` 写入 `before-install-*.db`。主机程序拉取指定版本并保留旧镜像，重建 app 服务，验证健康接口的版本。重启期间短暂断开，页面会轮询状态，成功后点击「重新载入页面」。
3. 健康检查失败时程序尝试恢复原镜像。手动回退同样会先备份。仅切换程序镜像，数据库保留当前数据，发布时需要保持数据库向前兼容。不可逆迁移应安排人工升级和恢复演练。定期单独归档升级快照，普通备份的清理脚本不会删除这些文件。
4. 升级后生效的镜像覆盖文件是 `.lumina-version.json`，上一版记录为 `.lumina-previous.json`。保留本地 `lumina-local` 镜像。手工重建时使用下面的两个文件。1Panel 单独重建可能退回面板原有镜像配置，应先将其同步到已验证版本。

```sh
docker compose -p lumina -f docker-compose.yml -f .lumina-version.json up -d --no-build --pull never app
journalctl -u lumina-updater -n 100
```

如果更新服务中断，请先核对健康接口、运行镜像和日志，再重启更新服务。若新旧程序都无法启动，先停更新服务和应用、保存当前数据卷，再按 README 中的恢复步骤使用兼容快照。恢复快照会丢失快照生成之后录入的业务数据。

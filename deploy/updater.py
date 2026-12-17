"""Dedicated Compose worker. Only this service has access to the Docker socket."""
import fcntl
import json
import os
import re
import sqlite3
import subprocess
import time
import urllib.request
from pathlib import Path

root = Path.cwd()
data = Path(os.getenv("DATA_DIR", root / "data"))
image = os.getenv("UPDATE_IMAGE", "ghcr.io/creator2k/lumina-cms")
health = os.getenv("HEALTH_URL", "http://127.0.0.1:8787/api/health")
compose = ["compose", "-f", os.getenv("COMPOSE_FILE", "docker-compose.yml")]
override = root / ".lumina-version.json"
previous = root / ".lumina-previous.json"
version = re.compile(r"\d{1,7}\.\d{1,7}\.\d{1,7}", re.ASCII)


def docker(*args, timeout=120):
    return subprocess.check_output(["docker", *args], text=True, timeout=timeout).strip()


def save(path, payload):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload))
    tmp.replace(path)


def current():
    with urllib.request.urlopen(health, timeout=3) as response:
        result = json.load(response)
        return result["version"] if result["ok"] else None


def switch(ref, expected):
    save(override, {"services": {"app": {"image": ref, "pull_policy": "never"}}})
    docker(*compose, "-f", str(override), "up", "-d", "--no-deps", "--no-build", "--pull", "never", "--force-recreate", "app")
    for _ in range(120):
        try:
            if current() == expected:
                return
        except (OSError, ValueError):
            pass
        time.sleep(1)
    raise RuntimeError("health check failed")


def execute(job):
    action, source, target = job
    if not version.fullmatch(target) or current() != source or not version.fullmatch(source):
        raise ValueError("version mismatch")
    container = docker(*compose, "ps", "-q", "app")
    old = docker("inspect", "--format", "{{.Image}}", container)
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", old):
        raise ValueError("missing local image")
    # Tag the exact running image before recreating the container.
    backup = "lumina-local:" + old[7:23]
    docker("tag", old, backup)
    if action == "install":
        ref = image + ":" + target
        try:
            docker("pull", ref, timeout=900)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            print(error, flush=True)
            return "failed", "镜像下载失败，当前版本未更改。请检查网络后重试。"

    elif action == "rollback":
        meta = json.loads(previous.read_text())
        ref = meta["image"]
        if target != meta["version"] or not re.fullmatch(r"lumina-local:[a-f0-9]{16}", ref):
            raise ValueError("missing previous image")
        docker("image", "inspect", "--format", "{{.Id}}", ref)
    else:
        raise ValueError("unknown operation")
    try:
        switch(ref, target)
    except Exception:
        switch(backup, source)
        return "failed", "切换失败，已恢复到 v" + source
    save(previous, {"version": source, "image": backup})
    return "success", "版本切换成功，当前为 v" + target


def bind_host_data(container):
    # Compose runs inside the worker but bind paths are resolved by the host daemon.
    source = docker("inspect", "--format",
                    '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Source}}{{end}}{{end}}', container)
    # Docker Desktop can return a Windows host path even to Linux containers.
    if re.match(r"^[A-Za-z]:[\\/]", source):
        source = "/run/desktop/mnt/host/" + source[0].lower() + source[2:].replace("\\", "/")
        # Never let Compose create an empty database at a guessed mount.
        local = docker("inspect", "--format", "{{.Image}}", container)
        docker("run", "--rm", "--mount", "type=bind,source=" + source + ",target=/probe,readonly",
               "--entrypoint", "test", local, "-f", "/probe/lumina.db")
    if not source.startswith("/") or ":" in source or "\n" in source:
        raise ValueError("invalid data mount")
    os.environ["LUMINA_DATA_DIR"] = source


def main():
    container = docker(*compose, "ps", "-q", "app")
    if not container:
        raise RuntimeError("Cannot find running app in the selected Compose project")
    if os.getenv("LUMINA_SIDECAR"):
        bind_host_data(container)
    lock = (root / ".lumina-worker.lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    db = sqlite3.connect((data / "lumina.db").resolve().as_uri() + "?mode=rw", uri=True, timeout=10)
    with db:
        db.execute("UPDATE update_jobs SET status='failed',message='更新服务中断，请核对当前版本' WHERE status='running'")
    while True:
        with db:
            stamp = int(time.time() * 1000)
            last = json.loads(previous.read_text())["version"] if previous.exists() else ""
            db.execute("INSERT OR REPLACE INTO settings VALUES('updateWorker',?)",
                       (json.dumps(dict(heartbeat=stamp, previous=last)),))
            db.execute("UPDATE update_jobs SET status='failed',message='任务超时，请重新检查' WHERE status='queued' AND created<?", (stamp-120000,))
            row = db.execute("SELECT id,action,source,target FROM update_jobs WHERE status='queued' ORDER BY id LIMIT 1").fetchone()
            if row:
                db.execute("UPDATE update_jobs SET status='running',message='正在准备镜像并验证服务' WHERE id=?", (row[0],))
        if row:
            try:
                status, message = execute(row[1:])
            except Exception as error:
                print(error, flush=True)
                status, message = "failed", "更新未完成，请检查服务健康状态和更新服务日志"
            with db:
                if status == "success":
                    db.execute("INSERT OR REPLACE INTO settings VALUES('updateWorker',?)",
                               (json.dumps(dict(heartbeat=int(time.time() * 1000), previous=row[2])),))
                db.execute("UPDATE update_jobs SET status=?, message=? WHERE id=?", (status, message, row[0]))
        time.sleep(3)


if __name__ == "__main__":
    main()

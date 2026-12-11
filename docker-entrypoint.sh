#!/bin/sh
set -e
mkdir -p "${DATA_DIR:-/app/data}/backups"
chown -R node:node "${DATA_DIR:-/app/data}"
exec su-exec node "$@"

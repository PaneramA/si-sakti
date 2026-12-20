#!/bin/sh
set -e

STORAGE_DIR="${FILE_STORAGE_ROOT:-/app/storage/uploads}"
mkdir -p "$STORAGE_DIR"
chown -R nextjs:nodejs "$STORAGE_DIR"

exec setpriv --reuid=1001 --regid=1001 --clear-groups "$@"

#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p backups

stamp=$(date +%F-%H%M)
sqlite3 data/cuotiben.db ".backup 'backups/cuotiben-$stamp.db'"
gzip -f "backups/cuotiben-$stamp.db"
tar -czf "backups/uploads-$stamp.tar.gz" -C data uploads 2>/dev/null || true
find backups -type f -mtime +30 -delete

echo "backup done: backups/cuotiben-$stamp.db.gz"

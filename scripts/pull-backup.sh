#!/usr/bin/env bash
# Copies a fresh database backup from the server to this computer, so a lost
# or unpaid server never takes the only copy with it.
#
#   ./scripts/pull-backup.sh deploy@<server-ip>
#
# Run it before every deploy, and ideally weekly. Backups land in
# ~/Computerra-backups/ (outside the repo, never committed).
set -euo pipefail

TARGET="${1:?Usage: $0 deploy@<server-ip>}"
DEST="$HOME/Computerra-backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DEST"

echo "Making a fresh dump on the server…"
ssh "$TARGET" "docker exec softclub-postgres pg_dump -U softclub -d softclub_store --format=custom" \
  > "$DEST/softclub-$STAMP.dump"

SIZE=$(wc -c < "$DEST/softclub-$STAMP.dump" | tr -d ' ')
if [ "$SIZE" -lt 1024 ]; then
  echo "Backup looks empty ($SIZE bytes) — check the server before deploying." >&2
  exit 1
fi
echo "Saved $DEST/softclub-$STAMP.dump ($SIZE bytes)."

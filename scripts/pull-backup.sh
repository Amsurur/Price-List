#!/usr/bin/env bash
# Копирует свежий бэкап базы магазина с сервера к вам на Mac, чтобы потеря
# сервера не уносила с собой единственную копию.
#
#   ./scripts/pull-backup.sh            # сервер кассы (Host kassa), магазин computerra
#   ./scripts/pull-backup.sh <host> <контейнер-базы>
#
# Запускайте перед каждой выкаткой и хотя бы раз в неделю. Бэкапы кладутся в
# ~/Computerra-backups/ (вне проекта, в git не попадают).
set -euo pipefail

HOST="${1:-kassa}"
CONTAINER="${2:-computerra-db-1}"
DEST="$HOME/Computerra-backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DEST"

echo "Делаю свежий дамп на сервере…"
ssh "$HOST" "docker exec $CONTAINER pg_dump -U softclub -d softclub_store --format=custom </dev/null" \
  > "$DEST/computerra-$STAMP.dump"

SIZE=$(wc -c < "$DEST/computerra-$STAMP.dump" | tr -d ' ')
if [ "$SIZE" -lt 1024 ]; then
  echo "Бэкап подозрительно маленький ($SIZE байт) — проверьте сервер." >&2
  exit 1
fi
echo "Сохранено: $DEST/computerra-$STAMP.dump ($SIZE байт)."

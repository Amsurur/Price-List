#!/bin/sh
# Ночной бэкап базы магазина: ~/apps/computerra/backups/, хранятся 14 дней.
# Запускается cron'ом в 03:30 (строку добавляет scripts/deploy-computerra.sh).
# Касса не затрагивается: работает только с контейнером computerra-db-1.
set -eu
cd "$(dirname "$0")"
mkdir -p backups
F="backups/computerra-$(date +%Y%m%d-%H%M%S).dump"
docker compose exec -T db pg_dump -U softclub -d softclub_store --format=custom > "$F" </dev/null
[ -s "$F" ] || { echo "бэкап пустой: $F" >&2; rm -f "$F"; exit 1; }
find backups -name 'computerra-*.dump' -mtime +14 -delete
echo "бэкап готов: $F ($(wc -c < "$F") байт)"

#!/bin/sh
# Выкатка магазина на сервер кассы. Запускать на Mac из папки проекта:
#   sh scripts/deploy-computerra.sh
# Что делает: сборка образов на Mac (сервер слабый — там не собираем) →
# копирование образов и compose.yml на сервер → бэкап базы магазина → запуск.
# Кассу не трогает: ни её папку, ни её контейнеры. Нужен `Host kassa` в ~/.ssh/config.
# .env магазина на сервере (~/apps/computerra/.env) не перезаписывается никогда.
set -eu
cd "$(dirname "$0")/.."
TAG=$(git rev-parse --short HEAD)
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Внимание: есть незакоммиченные изменения — они тоже попадут в образы."
fi
docker info >/dev/null 2>&1 || { echo "Docker не запущен: откройте Docker Desktop и повторите."; exit 1; }

echo "== сборка образов под сервер (x86_64, $TAG) — несколько минут"
docker buildx build --platform linux/amd64 -f apps/api/Dockerfile \
  -t computerra-api:latest -t "computerra-api:$TAG" --load .
docker buildx build --platform linux/amd64 -f apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_API_URL=http://api:3001/api \
  -t computerra-web:latest -t "computerra-web:$TAG" --load .

echo "== копирование образов на сервер"
docker save computerra-api:latest "computerra-api:$TAG" computerra-web:latest "computerra-web:$TAG" \
  | gzip -1 | ssh -o ConnectTimeout=15 kassa 'gunzip | docker load'
ssh -o ConnectTimeout=15 kassa 'mkdir -p ~/apps/computerra/backups'
scp -q deploy/computerra/compose.yml deploy/computerra/backup.sh deploy/computerra/env.example \
  kassa:apps/computerra/

ssh -o ConnectTimeout=15 kassa 'bash -s' <<'REMOTE'
set -e
cd ~/apps/computerra
chmod +x backup.sh
if [ ! -f .env ]; then
  echo "Нет ~/apps/computerra/.env. Создайте его по образцу env.example и запустите выкатку ещё раз."
  exit 3
fi
chmod 600 .env
# Сеть apps создаёт касса (infra/compose.yml кассы) — здесь её только ждём.
# Создавать её отсюда нельзя: у сети не было бы ярлыков compose кассы, и её
# следующая выкатка упала бы.
if ! docker network inspect apps >/dev/null 2>&1; then
  echo "Нет Docker-сети apps. Сначала выкатите кассу с правкой Caddy (она создаёт эту сеть)."
  exit 4
fi
if docker compose ps --status running --services </dev/null 2>/dev/null | grep -qx db; then
  echo "== бэкап базы магазина перед обновлением"
  sh backup.sh
fi
echo "== запуск"
docker compose up -d --wait </dev/null
docker compose ps --format "table {{.Service}}\t{{.State}}\t{{.Status}}" </dev/null
docker compose logs --tail 30 api </dev/null 2>&1 | grep -E "Migration|successfully started|ERROR" || true
if command -v crontab >/dev/null; then
  LINE='30 3 * * * $HOME/apps/computerra/backup.sh >> $HOME/apps/computerra/backups/cron.log 2>&1'
  ( crontab -l 2>/dev/null | grep -v 'apps/computerra/backup.sh' || true; echo "$LINE" ) | crontab -
  echo "== ночной бэкап в 03:30 включён"
else
  echo "Внимание: cron не установлен — ночного бэкапа магазина нет."
fi
REMOTE
echo DEPLOY_DONE

# Магазин Computerra на сервере кассы

Адрес: **https://computerra.tayori.tj**. Сервер тот же, что у кассы (`ssh kassa`).
Касса и магазин — два отдельных проекта Docker; общий у них только Caddy кассы,
который принимает HTTPS и передаёт запросы магазину.

## Что где лежит

| Где | Что |
|---|---|
| Mac: `~/Desktop/Projects/Price-List` | Код магазина |
| Mac: `deploy/computerra/compose.yml` | Как магазин запускается на сервере |
| Mac: `scripts/deploy-computerra.sh` | Выкатка (сборка на Mac → сервер) |
| Mac: `scripts/make-admin-hash.sh` | Хэш пароля админки для `.env` |
| Mac: `scripts/pull-backup.sh` | Свежий бэкап базы магазина к вам на Mac |
| Mac: `~/Computerra-backups/` | Бэкапы, скачанные на Mac |
| Сервер: `~/apps/computerra/` | `compose.yml`, `.env` (секреты), `backup.sh` |
| Сервер: `~/apps/computerra/backups/` | Ночные бэкапы (03:30, хранятся 14 дней) |
| Репозиторий кассы: `infra/caddy/Caddyfile` | Блок `computerra.tayori.tj` → `computerra-web:3000` |
| Docker-сеть `apps` | Общая для Caddy кассы и витрины магазина |

## Контейнеры магазина

| Контейнер | Лимит памяти | Сети | Наружу |
|---|---|---|---|
| `computerra-db-1` (PostgreSQL 16) | 256 МБ | только своя внутренняя | нет |
| `computerra-api-1` (NestJS) | 256 МБ | своя + выход наружу (Telegram) | нет |
| `computerra-web-1` (Next.js) | 320 МБ | своя + `apps` (к Caddy кассы) | нет |

## Выкатить новую версию

На Mac, из папки проекта, с запущенным Docker Desktop:

```
sh scripts/deploy-computerra.sh
```

Скрипт собирает образы на Mac (сервер слабый), копирует их на сервер, делает
бэкап базы магазина и перезапускает только магазин. Касса не затрагивается.

## Бэкап себе на Mac

```
./scripts/pull-backup.sh
```

Раз в неделю и перед каждой выкаткой.

## Полезные команды на сервере

| Команда (из `~/apps/computerra`) | Что делает |
|---|---|
| `docker compose ps` | Состояние контейнеров магазина |
| `docker compose logs --tail 50 api` | Последние записи API |
| `docker compose restart web` | Перезапустить витрину |
| `sh backup.sh` | Бэкап прямо сейчас |

**Никогда** не запускайте `docker compose down -v` — `-v` удаляет базу.

## Восстановить базу из бэкапа

```
cd ~/apps/computerra
docker compose exec -T db pg_restore -U softclub -d softclub_store --clean --if-exists < backups/<файл>.dump
docker compose restart api
```

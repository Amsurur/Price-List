# Deploying the store redesign (PR 21)

The server tracks `feature/ru-localization`. Merging PR 21 into it and
rebuilding on the server deploys the redesign. Do the steps in order.

## 0. Before anything: a backup that leaves the server

From this computer:

```
./scripts/pull-backup.sh deploy@<server-ip>
```

Don't continue unless it prints "Saved … (N bytes)".

## 1. Merge PR 21

Merge it into `feature/ru-localization` on GitHub.

## 2. Turn on migrations (once)

On the server, in `~/Price-List/.env`:

```
DB_SYNCHRONIZE=false
DB_MIGRATIONS_RUN=true
```

The baseline migration only adds what's missing (new columns and the
`shop_settings` table) and leaves existing data alone. See
`documents/09-migrations.md`.

## 3. Pull and rebuild

```
ssh deploy@<server-ip>
cd ~/Price-List
git status                # should be on feature/ru-localization, clean
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs api --tail 50
```

In the logs, look for `Migration Baseline… has been executed successfully`
(first deploy only) and `Nest application successfully started`.

## 4. Check it saves

1. Open the store: products and prices show as before.
2. Admin → **Настройки**: fill in address, phone, Telegram, hours. Reload the
   store: they appear in the footer.
3. Admin → **Товары**: open one product, add a brand, save, reopen. It's kept.
4. Reserve something yourself on the store, then move it through the board
   (Связались → Готова к выдаче → Выдано) and cancel or finish it.
5. Reload the admin pages: everything is still there.

## If something goes wrong

Restore the backup from step 0:

```
scp ~/Computerra-backups/softclub-<stamp>.dump deploy@<server-ip>:~/
ssh deploy@<server-ip>
docker exec -i softclub-postgres pg_restore -U softclub -d softclub_store --clean --if-exists < ~/softclub-<stamp>.dump
```

and redeploy the previous commit (`git checkout <old-commit>` then the
rebuild command above).

#!/bin/sh
# Делает хэш пароля для входа в админку магазина. Запускать на Mac:
#   sh scripts/make-admin-hash.sh
# Пароль вводится скрыто и никуда не сохраняется. Скрипт печатает строку
# ADMIN_PASSWORD_HASH='…' — её целиком вставьте в ~/apps/computerra/.env на сервере.
set -eu
cd "$(dirname "$0")/../apps/api"
printf "Новый пароль админки: "; stty -echo; read -r P; stty echo; echo
printf "Ещё раз: "; stty -echo; read -r P2; stty echo; echo
[ "$P" = "$P2" ] || { echo "Пароли не совпали."; exit 1; }
[ "${#P}" -ge 10 ] || { echo "Нужно хотя бы 10 символов."; exit 1; }
P="$P" node -e 'require("bcrypt").hash(process.env.P, 12).then((h) => console.log("ADMIN_PASSWORD_HASH=\x27" + h + "\x27"))'

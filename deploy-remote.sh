#!/usr/bin/env sh
# Обновить сервер, собрав образы у себя: на сервере только запуск, без сборки.
# Нужен, когда серверу не хватает памяти и диска на сборку фронтенда (1 ГБ, общий с другими сайтами).
#
#   DEPLOY_HOST=root@93.183.92.164 sh deploy-remote.sh
#
# Запускать у себя (Linux, macOS или Git Bash на Windows) с работающим Docker, из закоммиченного
# и запушенного состояния. На сервере в DEPLOY_DIR (по умолчанию /opt/bytearena) лежит клон
# репозитория и заполненный .env. Миграции базы бэкенд применяет сам при старте.
set -eu
cd "$(dirname "$0")"

HOST="${DEPLOY_HOST:?Укажите сервер: DEPLOY_HOST=user@host sh deploy-remote.sh}"
DIR="${DEPLOY_DIR:-/opt/bytearena}"

# Собираем ровно то, что лежит в git: compose-файлы на сервере должны совпадать с образами
if [ -n "$(git status --porcelain)" ]; then
  echo "Есть незакоммиченные изменения: закоммитьте или уберите их перед выкладкой" >&2
  exit 1
fi
SHA=$(git rev-parse HEAD)
git fetch -q origin
if [ -z "$(git branch -r --contains "$SHA")" ]; then
  echo "Коммит $SHA не запушен: сервер берёт код из GitHub" >&2
  exit 1
fi

# Защита от опасных настроек, как в deploy.sh
ssh "$HOST" "cd $DIR && grep -qE '^COOKIE_SECURE=true[[:space:]]*\$' .env" || {
  echo "В .env на сервере должно быть COOKIE_SECURE=true: снаружи сайт работает по https" >&2
  exit 1
}
if ssh "$HOST" "grep -qE '^DEBUG_AUTH_ENABLED=true[[:space:]]*\$' $DIR/.env"; then
  echo "В .env на сервере DEBUG_AUTH_ENABLED=true: вход без Discord должен быть выключен" >&2
  exit 1
fi

echo "== Код на сервере: $SHA"
# -f: файлы проекта на сервере руками не правят, они всегда должны совпадать с git (.env не в git)
ssh "$HOST" "cd $DIR && git fetch -q origin && git checkout -q -f --detach $SHA"

# NEXT_PUBLIC_* Next.js вписывает в код при сборке, поэтому берём их из .env сервера
server_env() {
  ssh "$HOST" "sed -n 's/^$1=//p' $DIR/.env" | tr -d '\r' | tail -n 1
}
NEXT_PUBLIC_API_MOCKS=$(server_env NEXT_PUBLIC_API_MOCKS)
NEXT_PUBLIC_DISCORD_URL=$(server_env NEXT_PUBLIC_DISCORD_URL)
export NEXT_PUBLIC_API_MOCKS="${NEXT_PUBLIC_API_MOCKS:-false}" NEXT_PUBLIC_DISCORD_URL
# DOMAIN нужен compose-файлу только для Caddy на сервере; для сборки подойдёт любое значение
export DOMAIN="${DOMAIN:-build}"

echo "== Сборка образов"
docker compose -f docker-compose.prod.yml build backend frontend

echo "== Перенос образов на сервер"
docker save bytearena-backend bytearena-frontend | gzip | ssh "$HOST" "gunzip | docker load"

echo "== Запуск"
# Если в .env на сервере задан COMPOSE_FILE (например, режим за прокси), compose берёт файлы оттуда
ssh "$HOST" "cd $DIR && C='docker compose' && { grep -q '^COMPOSE_FILE=' .env || C='docker compose -f docker-compose.prod.yml'; } \
  && \$C up -d --no-build --remove-orphans && docker image prune -f >/dev/null && \$C ps"

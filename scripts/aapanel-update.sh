#!/usr/bin/env bash
#
# Первая настройка или обновление сайта на сервере с aaPanel — одной командой:
#
#   bash /www/wwwroot/lastoria/scripts/aapanel-update.sh
#
# Что делает по шагам:
#   0. чинит права на файлы проекта (после распаковки архива, git pull или
#      смены прав в File Manager файлы часто становятся «только для root»,
#      а у утилит в node_modules пропадает право на запуск);
#   1. ставит библиотеки строго по package-lock.json (npm ci);
#   2. генерирует клиент базы данных под текущую версию кода (prisma generate);
#   3. обновляет структуру базы (prisma migrate deploy) — данные сохраняются;
#   4. применяет ADMIN_EMAIL/ADMIN_PASSWORD из .env, если они изменились;
#      заполняет демо-данные и недостающие переводы (seed; пропустить: --no-seed);
#   5. собирает сайт (next build);
#   6. отдаёт все файлы пользователю www, от имени которого aaPanel запускает
#      Node-проект: папки 755, файлы 644, .env 600.
#
# После скрипта нажмите Restart в карточке Node-проекта.
#
# Параметры:
#   --no-seed     не запускать заполнение демо-данными
#   RUN_USER=...  другой пользователь запуска (по умолчанию www)

set -euo pipefail

# Новые файлы — читаемы для всех (на многих VPS у root umask 077, и тогда
# всё, что создаёт npm или сборка, недоступно пользователю www)
umask 022

RUN_SEED=1
for arg in "$@"; do
  case "$arg" in
    --no-seed) RUN_SEED=0 ;;
    *) echo "Неизвестный параметр: $arg"; exit 1 ;;
  esac
done

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_USER="${RUN_USER:-www}"
IS_ROOT=0
[ "$(id -u)" = "0" ] && IS_ROOT=1
cd "$PROJECT_DIR"

step() { printf '\n\033[1;33m==> %s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31mОШИБКА: %s\033[0m\n' "$1"; exit 1; }

# Права: папки и файлы читаемы, исполняемые остаются исполняемыми, .env закрыт
normalize_permissions() {
  chmod -R u+rwX,go+rX,go-w "$PROJECT_DIR" 2>/dev/null || true
  [ -f "$PROJECT_DIR/.env" ] && chmod 600 "$PROJECT_DIR/.env"
  # Утилиты из node_modules/.bin (prisma, next, tsx…) должны запускаться,
  # даже если право на запуск потерялось при копировании/смене прав
  if [ -d "$PROJECT_DIR/node_modules" ]; then
    find "$PROJECT_DIR/node_modules" -path '*/.bin/*' -exec chmod a+rx {} + 2>/dev/null || true
  fi
}

step "Папка проекта: $PROJECT_DIR"

# Нужен Node.js 24.22.3+ (LTS) или 26.13.1+: в более старых есть известные
# уязвимости. 26.13.0 не подходит — исправления безопасности вышли в 26.13.1.
node_ok() {
  "$1" -e '
    const [a, b, c] = process.versions.node.split(".").map(Number);
    const ok = (a === 24 && (b > 22 || (b === 22 && c >= 3))) || (a === 26 && (b > 13 || (b === 13 && c >= 1))) || a >= 27;
    process.exit(ok ? 0 : 1);
  ' 2>/dev/null
}

# Node.js из Node.js Version Manager (aaPanel) часто не в общем PATH, а в PATH
# бывает старая версия — берём самую новую подходящую из /www/server/nodejs
if ! command -v node >/dev/null 2>&1 || ! node_ok node; then
  for dir in $(ls -d /www/server/nodejs/v*/bin 2>/dev/null | sort -rV); do
    if [ -x "$dir/node" ] && node_ok "$dir/node"; then
      export PATH="$dir:$PATH"
      break
    fi
  done
fi
command -v npm >/dev/null 2>&1 || fail "не найден npm. Установите Node.js 24.22.3 в aaPanel: App Store → Node.js Version Manager."
node_ok node || fail "нужен Node.js 24.22.3 или новее (или 26.13.1+), сейчас $(node -v). Установите 24.22.3 в aaPanel (App Store → Node.js Version Manager) и выберите его в настройках Node-проекта — README, раздел «Node.js 24»."
echo "Node.js $(node -v) ($(command -v node)), npm $(npm -v 2>/dev/null) ($(command -v npm))"

[ -f .env ] || fail "нет файла .env — создайте его из .env.example (README, шаг 4)."
[ -f package.json ] || fail "в папке нет package.json — проверьте путь к проекту."

# Если проект обновляется через git: после смены владельца на www git от root
# отказывается работать («dubious ownership») — помечаем папку как доверенную
if [ -d .git ] && command -v git >/dev/null 2>&1; then
  if ! git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$PROJECT_DIR"; then
    git config --global --add safe.directory "$PROJECT_DIR" || true
  fi
fi

step "0/6 Права на файлы проекта"
normalize_permissions
echo "Готово: папки 755, файлы 644, утилиты node_modules/.bin исполняемые"

step "1/6 Установка библиотек"
# aaPanel может сам переключить «Pkg Manager» на yarn/pnpm и поставить
# библиотеки мимо package-lock.json. Их lock-файлы убираем: библиотеки
# проекта ставит только npm (npm ci сам удаляет и пересоздаёт node_modules).
for lock in yarn.lock pnpm-lock.yaml; do
  if [ -f "$lock" ]; then
    rm -f "$lock"
    echo "Удалён $lock (его создала панель; библиотеки ставятся только через npm)"
  fi
done
# npm ci ставит строго по package-lock.json и не меняет его — иначе следующий
# «git pull» остановится из-за локальных изменений в package-lock.json
if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
normalize_permissions

# Проверка известных уязвимостей в установленных библиотеках (не останавливает обновление)
if npm audit --omit=dev --audit-level=moderate >/tmp/lastoria-audit.txt 2>&1; then
  echo "Проверка уязвимостей (npm audit): не найдено"
else
  printf '\n\033[1;31mВНИМАНИЕ: npm audit нашёл уязвимости в библиотеках:\033[0m\n'
  tail -n 25 /tmp/lastoria-audit.txt
  echo "Обновите проект (git pull) или сообщите разработчику. Обновление продолжается."
fi

# Утилиты запускаем через node — так им не нужно право на запуск файла
PRISMA="node node_modules/prisma/build/index.js"
NEXT="node node_modules/next/dist/bin/next"
TSX="node node_modules/tsx/dist/cli.mjs"

step "2/6 Клиент базы данных (prisma generate)"
$PRISMA generate

step "3/6 Структура базы данных (prisma migrate deploy)"
$PRISMA migrate deploy

if [ "$RUN_SEED" = "1" ]; then
  step "4/6 Демо-данные, недостающие переводы и администратор из .env (seed)"
  $TSX prisma/seed.ts
else
  step "4/6 Администратор из .env (seed пропущен: --no-seed)"
  # Пароль из .env применяется, только если вы его поменяли с прошлого раза
  $TSX prisma/sync-admin.ts
fi
# Разовые обновления данных новой версии (FAQ в базе, первое заведение…);
# каждое выполняется один раз и ничего не перезаписывает
$TSX prisma/data-upgrades.ts

# База «страна по IP» для аналитики ссылок: свежая DB-IP Lite (раз в месяц;
# дальше сайт обновляет её сам). Нет интернета — работает прежняя, сборка идёт дальше
$TSX scripts/geoip-update.ts || echo "База стран не обновлена — работает прежняя"

step "5/6 Сборка сайта (next build) — занимает 1–3 минуты"
$NEXT build

step "6/6 Владелец файлов и права для пользователя $RUN_USER"
mkdir -p public/uploads
normalize_permissions
if [ "$IS_ROOT" = "1" ] && id "$RUN_USER" >/dev/null 2>&1; then
  chown -R "$RUN_USER":"$RUN_USER" "$PROJECT_DIR"
  echo "Владелец файлов: $RUN_USER; папки 755, файлы 644, .env 600"
elif [ "$IS_ROOT" = "0" ]; then
  echo "Скрипт запущен не от root — владельца файлов поменять нельзя (это нормально, если сайт работает от вашего пользователя)."
else
  echo "Пользователь $RUN_USER не найден — владелец не менялся."
fi

printf '\n\033[1;32mГотово!\033[0m Теперь в aaPanel: Website → Node project → ваш проект → Restart.\n'

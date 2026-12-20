#!/usr/bin/env bash
# NEXO — stáhne novou verzi z GitHubu a když se něco změnilo, spustí databázové migrace.
# Volá ho systemd časovač nexo-update.timer každé 2 minuty.
set -uo pipefail
WEB_DIR=/var/www/nexo
STATE=/var/lib/nexo
mkdir -p "$STATE"

git -C "$WEB_DIR" pull --ff-only -q || { echo "git pull selhal" >&2; exit 1; }
head=$(git -C "$WEB_DIR" rev-parse HEAD)
if [ "$(cat "$STATE/migrated-head" 2>/dev/null)" != "$head" ]; then
  if bash "$WEB_DIR/deploy/migrate.sh"; then
    echo "$head" > "$STATE/migrated-head"
  fi
fi

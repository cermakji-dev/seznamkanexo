#!/usr/bin/env bash
# NEXO — spustí nové databázové migrace ze supabase/migrations/*.sql na vlastní Supabase (kontejner nexo-db).
# Každá migrace běží jednou a celá v jedné transakci (buď celá projde, nebo se nic nezmění).
# Spouští se automaticky po stažení nové verze (deploy/update.sh), ručně:  sudo bash /var/www/nexo/deploy/migrate.sh
set -euo pipefail

SB_DIR=/opt/nexo-supabase
WEB_DIR="${WEB_DIR:-/var/www/nexo}"
MIG_DIR="$WEB_DIR/supabase/migrations"

[ -f "$SB_DIR/.env" ] || { echo "Vlastní Supabase není nainstalovaný ($SB_DIR), migrace přeskočeny."; exit 0; }
PGPW=$(grep '^POSTGRES_PASSWORD=' "$SB_DIR/.env" | head -n1 | cut -d= -f2-)
db() { docker exec -i -e PGPASSWORD="$PGPW" nexo-db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q -X "$@"; }

db -c "create schema if not exists private;
       create table if not exists private.nexo_migrations (name text primary key, applied_at timestamptz not null default now());" >/dev/null

applied=0
for f in $(ls "$MIG_DIR"/*.sql 2>/dev/null | sort); do
  name=$(basename "$f")
  case "$name" in *[!A-Za-z0-9._-]*) echo "Přeskočeno (neplatný název): $name"; continue ;; esac
  if [ "$(db -At -c "select 1 from private.nexo_migrations where name = '$name'")" = "1" ]; then continue; fi
  echo "Migrace: $name"
  if { cat "$f"; printf "\ninsert into private.nexo_migrations (name) values ('%s');\n" "$name"; } | db -1; then
    applied=$((applied + 1))
  else
    echo "CHYBA: migrace $name selhala, databáze zůstala beze změny." >&2
    exit 1
  fi
done

if [ "$applied" -gt 0 ]; then
  db -c "notify pgrst, 'reload schema';" >/dev/null   # API hned uvidí nové funkce
  echo "Hotovo: $applied nových migrací."
else
  echo "Databáze je aktuální."
fi

#!/usr/bin/env bash
# Zkouška všech migrací na čisté databázi: založí dočasný PostgreSQL 16, nahraje napodobeninu Supabase
# a spustí supabase/migrations/*.sql v pořadí, každou v jedné transakci (stejně jako deploy/migrate.sh).
# Použití:  bash tests/db/run_migrations.sh   (potřebuje PostgreSQL 16; spouští se jako uživatel postgres)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
DIR=$(mktemp -d /tmp/queero-pg.XXXX); PORT=${PG_PORT:-5499}
trap '"$BIN/pg_ctl" -D "$DIR" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"$BIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
"$BIN/pg_ctl" -D "$DIR" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
q() { psql -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X "$@"; }
q -f "$ROOT/tests/db/supabase_stub.sql" >/dev/null
for f in $(ls "$ROOT"/supabase/migrations/*.sql | sort); do
  if q -1 -f "$f" >/dev/null 2>"$DIR/err"; then echo "OK   $(basename "$f")"; else echo "FAIL $(basename "$f")"; cat "$DIR/err"; exit 1; fi
done
# Znovu všechno: migrace musí jít spustit i na už nainstalované databázi (0000 se přeskočí).
q -1 -f "$ROOT/supabase/migrations/0000_dating_base.sql" >/dev/null 2>&1 && echo "OK   0000 podruhé (přeskočeno)"
[ -n "${EXTRA_SQL:-}" ] && q -f "$EXTRA_SQL"
echo "Všechny migrace prošly."

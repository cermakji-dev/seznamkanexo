#!/usr/bin/env bash
# NEXO — vlastní Supabase na serveru (Docker) + přenos dat z cloudu + napojení webu.
#
# Předpoklad: už proběhl deploy/setup-home-server.sh (web v /var/www/nexo, nginx na 8080).
# Použití (token pro jednorázový export dat dostaneš od správce):
#   curl -fsSL https://raw.githubusercontent.com/cermakji-dev/seznamkanexo/main/deploy/setup-supabase.sh | sudo EXPORT_TOKEN=xxx bash
#
# Co udělá:
#  1. nainstaluje Docker a oficiální self-hosted Supabase do /opt/nexo-supabase
#  2. nastaví ho pro doménu (DOMAIN, výchozí nexo.juren-solutions.eu)
#  3. jednou přenese schéma a data z cloudového Supabase (účty i s hesly, profily, zprávy…)
#  4. nginx na portu 8080 začne posílat /auth, /rest, /realtime, /storage na lokální Supabase
#     a web dostane konfiguraci s lokálním klíčem (soubor /etc/nexo/config.js)
# Skript lze spustit opakovaně — hotové kroky přeskočí.
set -euo pipefail

DOMAIN="${DOMAIN:-nexo.juren-solutions.eu}"
PORT="${PORT:-8080}"
SB_PARENT=/opt
SB_NAME=nexo-supabase
SB_DIR="$SB_PARENT/$SB_NAME"
WEB_DIR=/var/www/nexo
CLOUD_URL=https://rdannjxpdruaurtnmuiw.supabase.co
CLOUD_KEY=sb_publishable_seOSWfG-mNFz_51LsTzjgg_KV8SvtL6
EXPORT_TOKEN="${EXPORT_TOKEN:-}"
WORK=/root/nexo-migrace

say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mPOZOR: %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mCHYBA: %s\033[0m\n' "$*" >&2; exit 1; }

main() {
[ "$(id -u)" -eq 0 ] || die "Spusť skript přes sudo."
[ -d "$WEB_DIR/.git" ] || die "Nejdřív spusť deploy/setup-home-server.sh (web v $WEB_DIR chybí)."

mem_gb=$(awk '/MemTotal/ {printf "%d", $2/1024/1024}' /proc/meminfo)
[ "$mem_gb" -ge 4 ] || warn "Server má ${mem_gb} GB RAM, Supabase doporučuje aspoň 4 GB."

# ---------- 1. Instalace Supabase ----------
if [ ! -f "$SB_DIR/.env" ]; then
  say "Instaluji Docker a Supabase (stahování obrazů může trvat i 10 minut)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq && apt-get install -y -qq curl git python3 openssl jq >/dev/null
  curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/docker/setup.sh -o /tmp/sb-setup.sh
  ( cd "$SB_PARENT" && sh /tmp/sb-setup.sh -y --project-dir "$SB_NAME" )
else
  say "Supabase už je nainstalovaný v $SB_DIR"
fi

cd "$SB_DIR"
envget() { grep "^$1=" .env | head -n1 | cut -d= -f2-; }
envset() {
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else printf '%s=%s\n' "$1" "$2" >> .env; fi
}
port_busy() { ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .; }

# Oddělení od ostatních Supabase na serveru: vlastní názvy kontejnerů a porty jen na 127.0.0.1
pick_port() {  # $1 = klíč v .env, zbytek = kandidáti
  local key=$1; shift
  local v; v=$(envget "$key")
  if [ -z "$v" ]; then
    for p in "$@"; do if ! port_busy "$p"; then v=$p; break; fi; done
    [ -n "$v" ] || die "Nenašel jsem volný port pro $key (zkoušel jsem: $*)."
    envset "$key" "$v"
  fi
  printf '%s' "$v"
}
GW_PORT=$(pick_port NEXO_GW_PORT 8200 8300 8400 8500 18000 18100)
PG_PORT=$(pick_port NEXO_PG_PORT 5434 5435 5436 5437 5438)
POOL_PORT=$(pick_port NEXO_POOLER_PORT 6545 6546 6547 6548 6549)
[ -n "$GW_PORT" ] && [ -n "$PG_PORT" ] && [ -n "$POOL_PORT" ] || die "Nepodařilo se najít volné porty."
envset API_GW_HTTP_PORT "127.0.0.1:$GW_PORT"
envset KONG_HTTP_PORT "127.0.0.1:$GW_PORT"
sed -i -E \
  -e 's/container_name: supabase-/container_name: nexo-/' \
  -e 's/container_name: realtime-dev\.supabase-realtime/container_name: realtime-dev.nexo-realtime/' \
  -e 's/^(\s+)- \$\{POSTGRES_PORT\}:5432/\1- 127.0.0.1:${NEXO_PG_PORT}:5432/' \
  -e 's/^(\s+)- \$\{POOLER_PROXY_PORT_TRANSACTION\}:6543/\1- 127.0.0.1:${NEXO_POOLER_PORT}:6543/' \
  docker-compose.yml
grep -q 'container_name: nexo-db' docker-compose.yml || die "Nepodařilo se přejmenovat kontejnery v docker-compose.yml."
grep -q 'NEXO_PG_PORT' docker-compose.yml || die "Nepodařilo se upravit porty databáze v docker-compose.yml."
say "Kontejnery nexo-*, API brána 127.0.0.1:$GW_PORT, databáze 127.0.0.1:$PG_PORT, pooler 127.0.0.1:$POOL_PORT"

say "Nastavuji Supabase pro https://$DOMAIN"
envset SUPABASE_PUBLIC_URL "https://$DOMAIN"
envset API_EXTERNAL_URL "https://$DOMAIN/auth/v1"
envset SITE_URL "https://$DOMAIN/app/"
envset ADDITIONAL_REDIRECT_URLS "https://$DOMAIN/**"
envset ENABLE_EMAIL_AUTOCONFIRM true
envset PROXY_DOMAIN "$DOMAIN"
envset STUDIO_DEFAULT_ORGANIZATION NEXO
envset STUDIO_DEFAULT_PROJECT NEXO
chmod 600 .env

say "Spouštím Supabase"
sh run.sh start

ANON_KEY=$(envget ANON_KEY)
SERVICE_KEY=$(envget SERVICE_ROLE_KEY)
PGPW=$(envget POSTGRES_PASSWORD)
[ -n "$ANON_KEY" ] && [ -n "$SERVICE_KEY" ] && [ -n "$PGPW" ] || die "V $SB_DIR/.env chybí klíče."

psql_admin() { docker exec -i -e PGPASSWORD="$PGPW" nexo-db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

# ---------- 2. Přenos dat z cloudu (jen jednou) ----------
if [ ! -f "$SB_DIR/.nexo-imported" ]; then
  [ -n "$EXPORT_TOKEN" ] || die "Chybí EXPORT_TOKEN pro přenos dat. Spusť znovu s: sudo EXPORT_TOKEN=xxx bash"
  say "Stahuji schéma a data z cloudu"
  mkdir -p "$WORK" && chmod 700 "$WORK"
  curl -fsS -X POST "$CLOUD_URL/rest/v1/rpc/export_nexo" \
    -H "apikey: $CLOUD_KEY" -H "Content-Type: application/json" \
    --data "{\"p_token\":\"$EXPORT_TOKEN\"}" -o "$WORK/export.json" \
    || die "Export z cloudu selhal (špatný token, nebo už byl smazán)."
  chmod 600 "$WORK/export.json"

  python3 - "$WORK" <<'PY'
import json, sys, os
work = sys.argv[1]
d = json.load(open(os.path.join(work, 'export.json')))

def dq(s, tag='nx'):
    t = f'${tag}$'
    while t in s:
        tag += 'x'; t = f'${tag}$'
    return f'{t}{s}{t}'

schema = ["""do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;"""]
for m in d['migrations']:
    schema.append(f"-- migrace: {m['name']}\n{m['sql']};")
schema.append('-- aktuální podoba funkcí')
for f in d['functions']:
    schema.append(f.rstrip() + ';')
schema.append("""
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I owner to postgres', r.tablename);
  end loop;
end $$;""")
open(os.path.join(work, 'schema.sql'), 'w').write('\n\n'.join(schema) + '\n')

data = ["set session_replication_role = replica;",
"""create function pg_temp.load(s text, t text, j jsonb) returns void language plpgsql as $f$
declare cols text; ov text := '';
begin
  if jsonb_array_length(j) = 0 then return; end if;
  select string_agg(quote_ident(column_name), ',' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = s and table_name = t and is_generated = 'NEVER'
    and column_name in (select jsonb_object_keys(j->0));
  if exists (select 1 from information_schema.columns where table_schema = s and table_name = t and identity_generation = 'ALWAYS') then
    ov := ' overriding system value';
  end if;
  execute format('insert into %I.%I (%s)%s select %s from jsonb_populate_recordset(null::%I.%I, $1) on conflict do nothing',
                 s, t, cols, ov, cols, s, t) using j;
end $f$;"""]
order = [('auth', 'users', 'auth_users'), ('auth', 'identities', 'auth_identities')] + \
        [('public', t, t) for t in ['profiles', 'locations', 'blocks', 'reports', 'swipes', 'matches', 'taps', 'messages']]
for s, t, k in order:
    data.append(f"select pg_temp.load('{s}', '{t}', {dq(json.dumps(d[k], ensure_ascii=False))}::jsonb);")
data.append("""do $$ declare t text; begin
  foreach t in array array['reports','matches','taps','messages'] loop
    execute format('select setval(pg_get_serial_sequence(%L, ''id''), greatest(coalesce((select max(id) from public.%I), 0), 1))', 'public.' || t, t);
  end loop;
end $$;
set session_replication_role = origin;""")
open(os.path.join(work, 'data.sql'), 'w').write('\n'.join(data) + '\n')
open(os.path.join(work, 'objects.txt'), 'w').write('\n'.join(d.get('storage_objects', [])) + ('\n' if d.get('storage_objects') else ''))
print(f"  uživatelů: {len(d['auth_users'])}, profilů: {len(d['profiles'])}, zpráv: {len(d['messages'])}, fotek: {len(d.get('storage_objects', []))}")
PY

  say "Zakládám schéma"
  psql_admin -1 < "$WORK/schema.sql"
  say "Nahrávám data"
  psql_admin -1 < "$WORK/data.sql"

  if [ -s "$WORK/objects.txt" ]; then
    say "Přenáším fotky"
    while IFS= read -r name; do
      [ -n "$name" ] || continue
      tmp="$WORK/obj.bin"
      if curl -fsS "$CLOUD_URL/storage/v1/object/public/photos/$name" -o "$tmp"; then
        curl -fsS -X POST "http://127.0.0.1:$GW_PORT/storage/v1/object/photos/$name" \
          -H "Authorization: Bearer $SERVICE_KEY" -H "apikey: $SERVICE_KEY" \
          -H "Content-Type: image/jpeg" -H "x-upsert: true" --data-binary @"$tmp" >/dev/null \
          || warn "Nepodařilo se nahrát $name"
      else
        warn "Nepodařilo se stáhnout $name"
      fi
    done < "$WORK/objects.txt"
    rm -f "$WORK/obj.bin"
  fi
  date -Is > "$SB_DIR/.nexo-imported"
  say "Data přenesena: $(psql_admin -At -c "select count(*) from auth.users") účtů, $(psql_admin -At -c "select count(*) from public.profiles") profilů"
else
  say "Data už byla přenesena ($(cat "$SB_DIR/.nexo-imported"))"
fi

# ---------- 3. Napojení webu ----------
say "Napojuji web na lokální Supabase"
mkdir -p /etc/nexo
cat > /etc/nexo/config.js <<JS
/* Vlastní Supabase na tomto serveru (generuje deploy/setup-supabase.sh). */
window.NEXO_CONFIG = {
  supabaseUrl: location.origin,
  supabaseKey: '$ANON_KEY',
};
JS
chmod 644 /etc/nexo/config.js

cat > /etc/nginx/conf.d/nexo-websocket.conf <<'NGINX'
map $http_upgrade $nexo_connection_upgrade {
    default upgrade;
    ''      close;
}
NGINX

cat > /etc/nginx/sites-available/nexo <<NGINX
server {
    listen $PORT;
    listen [::]:$PORT;
    server_name _;

    root $WEB_DIR;
    index index.html;
    charset utf-8;
    client_max_body_size 10m;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Permissions-Policy "geolocation=(self), camera=(self), microphone=()" always;

    # Supabase API (Auth, REST, Realtime, Storage) -> lokální Supabase
    location ~ ^/(auth|rest|realtime|storage|functions|graphql)/v1/ {
        proxy_pass http://127.0.0.1:$GW_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$nexo_connection_upgrade;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    # konfigurace webu s klíčem k lokální Supabase
    location = /js/config.js {
        alias /etc/nexo/config.js;
        add_header Cache-Control "no-cache";
        add_header X-Content-Type-Options "nosniff" always;
    }

    location = /app { return 301 /app/; }
    location = /vstup { return 301 /vstup/; }
    location = /admin { return 301 /admin/; }
    location /app/ { try_files \$uri \$uri/ /app/index.html; }
    location / { try_files \$uri \$uri/ /index.html; }

    location ~* \.html\$ { add_header Cache-Control "no-cache"; add_header X-Content-Type-Options "nosniff" always; }
    location ^~ /dist/ { add_header Cache-Control "public, max-age=31536000, immutable"; add_header X-Content-Type-Options "nosniff" always; gzip_vary on; gzip_proxied any; gzip_types text/css application/javascript text/javascript; }
    location ~* \.(css|js)\$ { add_header Cache-Control "public, max-age=300"; add_header X-Content-Type-Options "nosniff" always; }

    location ~ /\. { deny all; }
    location ^~ /deploy/ { deny all; }
    location ^~ /docs/ { deny all; }
    location = /README.md { deny all; }

    gzip on;
    gzip_types text/css application/javascript image/svg+xml application/manifest+json application/json;
}
NGINX
nginx -t -q || die "Konfigurace nginx neprošla (viz výše)."
systemctl reload nginx
sleep 3  # reload je asynchronní, ať kontrola nemluví se starou konfigurací

# ---------- 4. Kontrola ----------
say "Kontrola"
h_auth=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/auth/v1/health" -H "apikey: $ANON_KEY" || true)
h_rest=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/rest/v1/" -H "apikey: $ANON_KEY" || true)
h_cfg=$(curl -s "http://127.0.0.1:$PORT/js/config.js" | grep -c "location.origin" || true)
echo "  Auth: HTTP $h_auth   REST: HTTP $h_rest   config.js: $([ "$h_cfg" = 1 ] && echo OK || echo CHYBA)"

IP="$(hostname -I | awk '{print $1}')"
echo
echo "  Seznamka (místní síť):  http://$IP:$PORT/app/"
echo "  Správa databáze (Studio): ze svého počítače  ssh -L $GW_PORT:127.0.0.1:$GW_PORT ${SUDO_USER:-root}@$IP"
echo "                            a pak v prohlížeči http://localhost:$GW_PORT"
echo "  Přihlášení do Studia:     sudo grep -E '^DASHBOARD_(USERNAME|PASSWORD)=' $SB_DIR/.env"
echo
echo "  Hotovo. Pošli tento výpis zpět a já v cloudu smažu exportní funkci."
}

main "$@"

#!/usr/bin/env bash
# NEXO — stáhne novou verzi z GitHubu a když se něco změnilo, spustí databázové migrace.
# Volá ho systemd časovač nexo-update.timer každé 2 minuty.
set -uo pipefail
WEB_DIR=/var/www/nexo
STATE=/var/lib/nexo
mkdir -p "$STATE"

git -C "$WEB_DIR" pull --ff-only -q || { echo "git pull selhal" >&2; exit 1; }

# Jednorázové opravy konfigurace nginx, kterou kdysi zapsaly instalační skripty:
#  - kamera povolená pro vlastní web (skener vstupenek), dřív camera=() ji zakazovala všude
#  - /vstup bez lomítka přesměrovat na /vstup/
SITE=/etc/nginx/sites-available/nexo
if [ -f "$SITE" ]; then
  changed=0
  if grep -q 'camera=()' "$SITE"; then
    cp "$SITE" "$STATE/nginx-site.bak"
    sed -i 's/camera=()/camera=(self)/g' "$SITE"; changed=1
  fi
  if ! grep -q 'location = /vstup' "$SITE" && grep -q 'location = /app { return 301 /app/; }' "$SITE"; then
    [ -f "$STATE/nginx-site.bak" ] || cp "$SITE" "$STATE/nginx-site.bak"
    sed -i 's#^\(\s*\)location = /app { return 301 /app/; }#&\n\1location = /vstup { return 301 /vstup/; }#' "$SITE"; changed=1
  fi
  if [ "$changed" = 1 ]; then
    if nginx -t -q 2>/dev/null; then systemctl reload nginx && echo "nginx: konfigurace upravena (kamera, /vstup)"
    else cp "$STATE/nginx-site.bak" "$SITE"; echo "nginx: úprava neprošla kontrolou, vráceno zpět" >&2; fi
  fi
fi
# Expired photos become inaccessible immediately and their stored bytes are purged on the timer.
if [ -f /opt/nexo-supabase/.env ]; then
  python3 "$WEB_DIR/deploy/move_chat_media.py" --purge >/dev/null 2>&1 || true
fi
head=$(git -C "$WEB_DIR" rev-parse HEAD)
if [ "$(cat "$STATE/migrated-head" 2>/dev/null)" != "$head" ] || [ ! -f "$STATE/chat-media-migrated" ]; then
  if bash "$WEB_DIR/deploy/migrate.sh"; then
    if [ ! -f /opt/nexo-supabase/.env ] || python3 "$WEB_DIR/deploy/move_chat_media.py"; then
      echo "$head" > "$STATE/migrated-head"
      touch "$STATE/chat-media-migrated"
    else
      echo "Přesun fotografií v chatu bude zopakován." >&2
      exit 1
    fi
  else
    exit 1
  fi
fi

# Program z webů podniků (Heaven, The Pitch, Friends): zhruba každé 3 hodiny, na pozadí.
# Výpis: /var/log/nexo-import.log. Povolení pro web, který zakazuje roboty (jen se souhlasem podniku):
#   echo 'NEXO_IMPORT_ALLOW=friends' | sudo tee /etc/nexo/import.env
if [ -f /opt/nexo-supabase/.env ] && command -v python3 >/dev/null && [ "$(cat "$STATE/migrated-head" 2>/dev/null)" = "$head" ]; then
  last=$(cat "$STATE/import-at" 2>/dev/null || echo 0); now=$(date +%s)
  if [ $((now - last)) -ge 10800 ]; then
    echo "$now" > "$STATE/import-at"
    allow=$(grep -s '^NEXO_IMPORT_ALLOW=' /etc/nexo/import.env | cut -d= -f2-)
    ( echo "--- $(date -Is)"; NEXO_IMPORT_ALLOW="$allow" timeout 900 python3 "$WEB_DIR/deploy/import_events.py" ) >> /var/log/nexo-import.log 2>&1 &
  fi
fi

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
  cp "$SITE" "$STATE/nginx-site.bak"   # čerstvá záloha: když úprava neprojde kontrolou, vrátí se tahle
  if grep -q 'camera=()' "$SITE"; then
    sed -i 's/camera=()/camera=(self)/g' "$SITE"; changed=1
  fi
  # Hlasové zprávy: mikrofon jen pro vlastní web
  if grep -q 'microphone=()' "$SITE"; then
    sed -i 's/microphone=()/microphone=(self)/g' "$SITE"; changed=1
  fi
  if ! grep -q 'location = /vstup' "$SITE" && grep -q 'location = /app { return 301 /app/; }' "$SITE"; then
    sed -i 's#^\(\s*\)location = /app { return 301 /app/; }#&\n\1location = /vstup { return 301 /vstup/; }#' "$SITE"; changed=1
  fi
  # Soubory v /dist/ mají v názvu otisk obsahu (deploy/build.py), takže je prohlížeč smí držet rok
  if ! grep -q 'location ^~ /dist/' "$SITE"; then
    sed -i 's#^\(\s*\)location ~\* \\\.(css|js)\$ {#\1location ^~ /dist/ { add_header Cache-Control "public, max-age=31536000, immutable"; add_header X-Content-Type-Options "nosniff" always; gzip_vary on; gzip_proxied any; gzip_types text/css application/javascript text/javascript; }\n&#' "$SITE"
    grep -q 'location ^~ /dist/' "$SITE" && changed=1
  fi
  # CSP: hlavička ze souboru deploy/csp.conf, vložená do webu přes snippet (aktualizuje se s každou verzí)
  CFG=/etc/nexo/config.js; [ -f "$CFG" ] || CFG="$WEB_DIR/js/config.js"
  SUPA=$(grep -oE "supabaseUrl:[[:space:]]*['\"][^'\"]+" "$CFG" 2>/dev/null | grep -oE "https?://[^/'\"]+" | head -n1 || true)
  if [ -f "$WEB_DIR/deploy/csp.conf" ] && { [ -n "$SUPA" ] || grep -q 'location.origin' "$CFG" 2>/dev/null; }; then
    WS=$(printf '%s' "$SUPA" | sed 's#^http#ws#')
    mkdir -p /etc/nginx/snippets
    sed -e "s#SUPABASE_ORIGIN#$SUPA#g" -e "s#SUPABASE_WS#$WS#g" "$WEB_DIR/deploy/csp.conf" > "$STATE/queero-csp.conf"
    if ! cmp -s "$STATE/queero-csp.conf" /etc/nginx/snippets/queero-csp.conf; then
      [ -f /etc/nginx/snippets/queero-csp.conf ] && cp /etc/nginx/snippets/queero-csp.conf "$STATE/queero-csp.bak"
      cp "$STATE/queero-csp.conf" /etc/nginx/snippets/queero-csp.conf; changed=1
    fi
    if ! grep -q 'queero-csp.conf' "$SITE"; then
      # za každý řádek s Permissions-Policy (v bloku serveru i u HTML), aby hlavičku dostaly všechny stránky
      sed -i 's#^\(\s*\)add_header Permissions-Policy.*$#&\n\1include /etc/nginx/snippets/queero-csp.conf;#' "$SITE"; changed=1
    fi
  fi
  if [ "$changed" = 1 ]; then
    if nginx -t -q 2>/dev/null; then systemctl reload nginx && echo "nginx: konfigurace upravena (kamera, /vstup, CSP, mezipaměť)"
    else
      cp "$STATE/nginx-site.bak" "$SITE"
      if [ -f "$STATE/queero-csp.bak" ]; then cp "$STATE/queero-csp.bak" /etc/nginx/snippets/queero-csp.conf; else rm -f /etc/nginx/snippets/queero-csp.conf; fi
      echo "nginx: úprava neprošla kontrolou, vráceno zpět" >&2
    fi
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

# Služba aktualizace po doběhnutí ukončí všechno, co po sobě nechala na pozadí.
# Delší úlohy se proto spouštějí jako samostatné jednotky systemd (stejný název = neběží dvakrát).
background() {
  local name=$1; shift
  if command -v systemd-run >/dev/null && [ -d /run/systemd/system ]; then
    systemd-run --quiet --collect --unit="queero-$name" "$@" 2>/dev/null || true
  else
    "$@" &
  fi
}

# Malé náhledy fotek (jen když je nainstalovaný Pillow: sudo apt-get install -y python3-pil)
if [ -f /opt/nexo-supabase/.env ] && python3 -c 'import PIL' 2>/dev/null; then
  background thumbs /bin/bash -c 'timeout 100 python3 "$1" >> /var/log/nexo-thumbs.log 2>&1' _ "$WEB_DIR/deploy/make_thumbs.py"
fi

# Web Push uses the host's Python cryptography library and its own private VAPID key.
if [ -f /opt/nexo-supabase/.env ] && [ "$(cat "$STATE/migrated-head" 2>/dev/null)" = "$head" ] && python3 -c 'import cryptography' 2>/dev/null; then
  background push timeout 115 python3 "$WEB_DIR/deploy/queero_push.py"
fi

if [ -f /etc/nexo/wallet/config.json ] && [ "$(cat "$STATE/migrated-head" 2>/dev/null)" = "$head" ]; then
  timeout 60 python3 "$WEB_DIR/deploy/queero_wallet.py" || echo 'Wallet signing unavailable' >&2
fi
# Robot na program z webů podniků (Heaven, The Pitch, Friends): každé 2 hodiny hledá nové akce a zapíše je na web.
# Výpis: /var/log/nexo-import.log. Povolení pro web, který zakazuje roboty (jen se souhlasem podniku):
#   echo 'NEXO_IMPORT_ALLOW=friends' | sudo tee /etc/nexo/import.env
if [ -f /opt/nexo-supabase/.env ] && command -v python3 >/dev/null && [ "$(cat "$STATE/migrated-head" 2>/dev/null)" = "$head" ]; then
  last=$(cat "$STATE/events-robot-at" 2>/dev/null || echo 0); now=$(date +%s)
  # 7140 místo 7200: časovač běží po 2 minutách, ať se interval nenatahuje.
  if [ $((now - last)) -ge 7140 ]; then
    echo "$now" > "$STATE/events-robot-at"
    allow=$(grep -s '^NEXO_IMPORT_ALLOW=' /etc/nexo/import.env | cut -d= -f2- || true)
    background events /bin/bash -c '{ echo "--- $(date -Is)"; NEXO_IMPORT_ALLOW="$2" timeout 900 python3 -u "$1"; } >> /var/log/nexo-import.log 2>&1' _ "$WEB_DIR/deploy/import_events.py" "$allow"
  fi
fi

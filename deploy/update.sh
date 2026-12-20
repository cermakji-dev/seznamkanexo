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
head=$(git -C "$WEB_DIR" rev-parse HEAD)
if [ "$(cat "$STATE/migrated-head" 2>/dev/null)" != "$head" ]; then
  if bash "$WEB_DIR/deploy/migrate.sh"; then
    echo "$head" > "$STATE/migrated-head"
  fi
fi

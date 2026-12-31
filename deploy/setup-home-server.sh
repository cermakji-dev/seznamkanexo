#!/usr/bin/env bash
# NEXO — instalace na vlastní server (Ubuntu/Debian) za NAT, bez otevírání portů.
#  - nainstaluje nginx a git
#  - stáhne web z GitHubu do /var/www/nexo
#  - spustí ho na portu 8080 (nezasahuje do jiných webů na portu 80)
#  - každé 2 minuty si sám stáhne novou verzi z GitHubu
# Použití:  curl -fsSL https://raw.githubusercontent.com/cermakji-dev/seznamkanexo/main/deploy/setup-home-server.sh | sudo bash
# Jiný port: ... | sudo PORT=8090 bash
set -euo pipefail

PORT="${PORT:-8080}"
DIR=/var/www/nexo
REPO=https://github.com/cermakji-dev/seznamkanexo.git
SITE=/etc/nginx/sites-available/nexo

say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mCHYBA: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Spusť skript přes sudo."

if ss -ltnH "( sport = :$PORT )" 2>/dev/null | grep -q . && [ ! -f "$SITE" ]; then
  die "Port $PORT už používá jiná služba. Spusť znovu s jiným portem, např.:  ... | sudo PORT=8090 bash"
fi

say "Instaluji nginx a git"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nginx git >/dev/null

say "Stahuji web do $DIR"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only -q
elif [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
  die "$DIR už existuje a není prázdná. Přesuň ji jinam a spusť skript znovu."
else
  git clone -q --depth 1 "$REPO" "$DIR"
fi

say "Nastavuji nginx (port $PORT)"
cat > "$SITE" <<NGINX
server {
    listen $PORT;
    listen [::]:$PORT;
    server_name _;

    root $DIR;
    index index.html;
    charset utf-8;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Permissions-Policy "geolocation=(self), camera=(self), microphone=(self)" always;

    location = /app { return 301 /app/; }
    location = /vstup { return 301 /vstup/; }
    location = /admin { return 301 /admin/; }
    location /app/ { try_files \$uri \$uri/ /app/index.html; }
    location / { try_files \$uri \$uri/ /index.html; }

    location ~* \.html\$ { add_header Cache-Control "no-cache"; add_header X-Content-Type-Options "nosniff" always; }
    location ^~ /dist/ { add_header Cache-Control "public, max-age=31536000, immutable"; add_header X-Content-Type-Options "nosniff" always; gzip_vary on; gzip_proxied any; gzip_types text/css application/javascript text/javascript; }
    location ~* \.(css|js)\$ { add_header Cache-Control "public, max-age=300"; add_header X-Content-Type-Options "nosniff" always; }

    # interní soubory ven nepouštět
    location ~ /\. { deny all; }
    location ^~ /deploy/ { deny all; }
    location ^~ /docs/ { deny all; }
    location = /README.md { deny all; }

    gzip on;
    gzip_types text/css application/javascript image/svg+xml application/manifest+json;
}
NGINX
ln -sf "$SITE" /etc/nginx/sites-enabled/nexo
nginx -t -q || die "Konfigurace nginx neprošla (viz výše)."
systemctl enable --now nginx >/dev/null 2>&1
systemctl reload nginx

if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then
  say "Povoluji port $PORT ve firewallu (jen z místní sítě)"
  ufw allow from 192.168.0.0/16 to any port "$PORT" proto tcp >/dev/null
fi

say "Nastavuji automatické stahování nových verzí (každé 2 minuty)"
cat > /etc/systemd/system/nexo-update.service <<UNIT
[Unit]
Description=NEXO - stazeni nove verze z GitHubu
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/git -C $DIR pull --ff-only -q
UNIT
cat > /etc/systemd/system/nexo-update.timer <<UNIT
[Unit]
Description=NEXO - kontrola nove verze kazde 2 minuty

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now nexo-update.timer >/dev/null 2>&1

IP="$(hostname -I | awk '{print $1}')"
code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/app/" || true)"
say "Hotovo (test: HTTP $code)"
echo "  Web:       http://$IP:$PORT/"
echo "  Seznamka:  http://$IP:$PORT/app/"
echo "  Verze:     $(git -C "$DIR" log -1 --format='%h %s')"
echo
echo "  V místní síti funguje vše kromě polohy (ta vyžaduje HTTPS — přijde s Cloudflare Tunnelem)."

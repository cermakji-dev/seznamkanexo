#!/usr/bin/env bash
# NEXO — jednorázově přepne automatickou aktualizaci tak, aby kromě webu nahrávala i změny databáze.
# Použití:  sudo bash /var/www/nexo/deploy/install-auto-update.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Spusť přes sudo." >&2; exit 1; }
WEB_DIR=/var/www/nexo

git -C "$WEB_DIR" pull --ff-only -q

cat > /etc/systemd/system/nexo-update.service <<UNIT
[Unit]
Description=NEXO - stazeni nove verze z GitHubu a migrace databaze
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/bash $WEB_DIR/deploy/update.sh
UNIT
systemctl daemon-reload
systemctl enable --now nexo-update.timer >/dev/null 2>&1

echo "==> Spouštím migrace hned"
bash "$WEB_DIR/deploy/migrate.sh"
mkdir -p /var/lib/nexo && git -C "$WEB_DIR" rev-parse HEAD > /var/lib/nexo/migrated-head
echo
echo "Hotovo. Web i databáze se teď aktualizují samy každé 2 minuty."
echo "Záznam aktualizací:  journalctl -u nexo-update -n 50"

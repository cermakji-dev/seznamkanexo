#!/usr/bin/env bash
# NEXO — udělá z účtu administrátora (přístup na /admin/).
# Použití:  sudo bash /var/www/nexo/deploy/make-admin.sh tvuj@email.cz
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Spusť přes sudo." >&2; exit 1; }
EMAIL=$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')
case "$EMAIL" in *@*.*) ;; *) echo "Použití: sudo bash $0 email@example.cz" >&2; exit 1 ;; esac
case "$EMAIL" in *"'"*) echo "Neplatný e-mail." >&2; exit 1 ;; esac

PGPW=$(grep '^POSTGRES_PASSWORD=' /opt/nexo-supabase/.env | head -n1 | cut -d= -f2-)
res=$(docker exec -i -e PGPASSWORD="$PGPW" nexo-db psql -h 127.0.0.1 -U supabase_admin -d postgres -At -q -X -v ON_ERROR_STOP=1 -c "
  insert into public.members (user_id) select id from auth.users where email = '$EMAIL' on conflict do nothing;
  update public.members set is_admin = true where user_id = (select id from auth.users where email = '$EMAIL') returning member_no;")
if [ -n "$res" ]; then
  echo "Hotovo: $EMAIL je administrátor (člen č. $res). Administrace: /admin/"
else
  echo "Účet $EMAIL neexistuje. Nejdřív se s ním zaregistruj na webu nebo v seznamce." >&2
  exit 1
fi

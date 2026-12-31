#!/usr/bin/env bash
# Queero — zapne odesílání e-mailů: potvrzení registrace a obnovu hesla.
# Použití:  sudo bash /var/www/nexo/deploy/setup-email.sh
# Zeptá se na údaje k SMTP (heslo se nezobrazuje ani neukládá jinam než do /opt/nexo-supabase/.env), pošle zkušební
# e-mail a teprve když odejde, vypne testovací registraci bez ověření. Při chybě vrátí původní nastavení.
set -euo pipefail
SB_DIR="${SB_DIR:-/opt/nexo-supabase}"
OVERRIDE=docker-compose.email.yml
die() { printf 'CHYBA: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Spusť přes sudo."
[ -f "$SB_DIR/.env" ] || die "Vlastní Supabase není v $SB_DIR."
cd "$SB_DIR"
envget() { grep "^$1=" .env | head -n1 | cut -d= -f2- | tr -d "\"'" || true; }
PGPW=$(envget POSTGRES_PASSWORD); ANON=$(envget ANON_KEY); GW=$(envget KONG_HTTP_PORT); SITE=$(envget SITE_URL)
db() { docker exec -i -e PGPASSWORD="$PGPW" nexo-db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -At -q -X "$@"; }

read -rp "SMTP server (např. smtp.poskytovatel.cz): " HOST
read -rp "Port [587]: " PORT; PORT="${PORT:-587}"
read -rp "Přihlašovací jméno: " USERNAME
read -rsp "Heslo (nezobrazuje se): " PASS; echo
read -rp "Odesílací adresa (např. noreply@queero.eu): " FROM
read -rp "E-mail existujícího účtu Queero, kam poslat zkušební zprávu: " TEST
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port musí být číslo."
[[ "$HOST" =~ ^[A-Za-z0-9.-]+$ ]] || die "Neplatný server."
MAIL_RE='^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
[[ "$FROM" =~ $MAIL_RE && "$TEST" =~ $MAIL_RE ]] || die "Neplatný e-mail."
[[ -n "$USERNAME" && -n "$PASS" ]] || die "Chybí jméno nebo heslo."
case "$USERNAME$PASS" in *"'"*) die "Jméno ani heslo nesmí obsahovat apostrof ('). Vytvoř si u poskytovatele jiné." ;; esac
TEST=$(printf '%s' "$TEST" | tr '[:upper:]' '[:lower:]')
[ "$(db -c "select count(*) from auth.users where email = '$TEST'")" = 1 ] || die "Účet $TEST v Queero není, zkušební e-mail by neodešel."

BACKUP=$(mktemp .env.pred-emailem.XXXXXX); cp -p .env "$BACKUP"; chmod 600 "$BACKUP"
restore() {
  trap - ERR INT TERM
  cp -p "$BACKUP" .env; rm -f "$BACKUP"
  docker compose up -d --wait auth >/dev/null 2>&1 || true
  die "E-mail se nepodařilo zapnout, vráceno původní nastavení. Podrobnosti: docker logs nexo-auth --tail 30"
}
trap restore ERR INT TERM

cat > "$OVERRIDE" <<YML
services:
  auth:
    environment:
      GOTRUE_MAILER_SUBJECTS_CONFIRMATION: "Potvrď svůj e-mail"
      GOTRUE_MAILER_SUBJECTS_RECOVERY: "Nové heslo"
      GOTRUE_MAILER_TEMPLATES_CONFIRMATION: "${SITE%/app/}/assets/mail/potvrzeni.html"
      GOTRUE_MAILER_TEMPLATES_RECOVERY: "${SITE%/app/}/assets/mail/heslo.html"
YML
FILES=$(envget COMPOSE_FILE)
if [ -z "$FILES" ]; then FILES=docker-compose.yml; [ ! -f docker-compose.override.yml ] || FILES="$FILES:docker-compose.override.yml"; fi
case ":$FILES:" in *":$OVERRIDE:"*) ;; *) FILES="$FILES:$OVERRIDE" ;; esac

# Hodnoty jdou přes proměnné prostředí, ať se nevypíšou v seznamu procesů. Apostrofy: docker compose v nich nenahrazuje $.
SMTP_HOST="$HOST" SMTP_PORT="$PORT" SMTP_USER="'$USERNAME'" SMTP_PASS="'$PASS'" SMTP_ADMIN_EMAIL="$FROM" SMTP_SENDER_NAME=Queero \
ENABLE_EMAIL_AUTOCONFIRM=false COMPOSE_FILE="$FILES" python3 - <<'PY'
import os
keys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_ADMIN_EMAIL', 'SMTP_SENDER_NAME', 'ENABLE_EMAIL_AUTOCONFIRM', 'COMPOSE_FILE']
lines = [l for l in open('.env', encoding='utf-8').read().splitlines() if l.split('=', 1)[0] not in keys]
with open('.env', 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines + [f'{k}={os.environ[k]}' for k in keys]) + '\n')
PY
chmod 600 .env
echo "Restartuji přihlašování…"
docker compose up -d --wait auth

echo "Posílám zkušební e-mail na $TEST…"
CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 40 -X POST "http://${GW}/auth/v1/recover" \
  -H "apikey: $ANON" -H 'Content-Type: application/json' --data "{\"email\":\"$TEST\"}")
[ "$CODE" = 200 ] || { echo "Server odpověděl kódem $CODE." >&2; restore; }
read -rp "Přišel e-mail „Nové heslo“ (zkontroluj i spam)? [a/N] " OK
case "$OK" in a|A|ano|Ano) ;; *) restore ;; esac

db -c "revoke execute on function public.test_signup(text, text) from public, anon, authenticated;" >/dev/null
trap - ERR INT TERM
rm -f "$BACKUP"
echo "Hotovo. Nové účty musí potvrdit e-mail a na přihlášení je odkaz Zapomenuté heslo."

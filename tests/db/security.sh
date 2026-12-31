#!/usr/bin/env bash
# Queero — postaví prázdnou databázi ze všech migrací a zkouší se jako běžný uživatel dostat k cizím datům.
# Spuštění:  bash tests/db/security.sh      (potřebuje nainstalovaný PostgreSQL; nic nemění mimo dočasnou složku)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}
D=$(mktemp -d /tmp/queero-db.XXXXXX); RUN=()
if [ "$(id -u)" = 0 ]; then chown postgres "$D"; RUN=(setpriv --reuid="$(id -u postgres)" --regid="$(id -g postgres)" --init-groups); fi
trap 'cd /; "${RUN[@]}" "$BIN/pg_ctl" -D "$D/d" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
cd "$D"
"${RUN[@]}" "$BIN/initdb" -D "$D/d" -A trust -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$D/d" -o "-k $D -c listen_addresses='' -c fsync=off" -l "$D/log" -w start >/dev/null
P=(psql -h "$D" -U postgres -d postgres -q -X -At -v ON_ERROR_STOP=1)
"${P[@]}" < "$ROOT/tests/db/security_stub.sql" >/dev/null 2>&1
for f in $(ls "$ROOT"/supabase/migrations/*.sql | sort); do
  "${P[@]}" -1 < "$f" >/dev/null 2>"$D/err" || { echo "FAIL migrace $(basename "$f"): $(grep ERROR "$D/err")"; exit 1; }
done
echo "OK   všechny migrace na čisté databázi"
"${P[@]}" >/dev/null <<'SQL'
update private.queero_access set closed=false;
select public.test_signup(x||'@t.cz','heslo12345') from unnest(array['a','b','c','d','e']) x;
create table public.zz(k text primary key,id uuid); insert into zz select left(email,1),id from auth.users where email like '_@t.cz'; grant select on zz to public;
create function public.u(text) returns uuid language sql stable as 'select id from public.zz where k=$1';
insert into profiles(id,display_name,birthdate,sensitive_consent_at) select id,k||k,'1990-01-01',now() from zz;
insert into locations(user_id,lat,lng) select id,50.0755,14.4378 from zz where k<>'a';
update profiles set hide_distance=true where id=u('b');
update profiles set incognito=true where id=u('c');
insert into storage.objects(bucket_id,name) select 'photos',id||'/1.jpg' from zz;
insert into storage.objects(bucket_id,name) select 'albums',id||'/1.jpg' from zz;
insert into album_photos(owner,path) select id,id||'/1.jpg' from zz where k in('c','d');
insert into messages(sender,recipient,body) values(u('c'),u('d'),'tajné');
insert into album_shares(owner,viewer) values(u('d'),u('a'));
insert into blocks(blocker,blocked) values(u('d'),u('a'));
SQL
fails=0
# t "název" "očekávaný výstup (regex, celý)" "SQL" [uživatel]
t() {
  local out; out=$("${P[@]}" 2>&1 <<SQL | grep -v '^{"' | grep -vE '^(CONTEXT|LINE|DETAIL|SQL statement|PL/pgSQL)' | tr '\n' ' ' | sed 's/ *$//' || true
begin; select set_config('request.jwt.claims',json_build_object('sub',u('${4:-a}'),'role','authenticated')::text,true); set local role authenticated;
$3
rollback;
SQL
)
  if [[ "$out" =~ ^($2)$ ]]; then echo "OK   $1"; else echo "FAIL $1 — vyšlo: $out"; fails=$((fails+1)); fi
}
AT='"at":{"lat":50.0755,"lng":14.4378}'; BRNO='"at":{"lat":49.19,"lng":16.6}'
IN="(select count(*) from nearby('{\"max_km\":1,X}',200) where id=u('K'))"
near() { local q=${IN/X/$1}; printf '%s' "${q/K/$2}"; }
t "skrytá vzdálenost nejde dohledat filtrem" "t" "select $(near "$AT" b)=$(near "$BRNO" b);"
t "běžný profil filtr podle vzdálenosti dál respektuje" "1\|0" "select $(near "$AT" e),$(near "$BRNO" e);"
t "fotky: ne inkognito, ne ten, kdo mě blokuje" "a,b,e" "select string_agg(k,',' order by k) from storage.objects o join zz on o.name like zz.id||'/%' where bucket_id='photos';"
t "fotky inkognita vidí ten, komu napsal" "a,b,c,d,e|b,c,d,e" "select string_agg(k,',' order by k) from storage.objects o join zz on o.name like zz.id||'/%' where bucket_id='photos';" d
t "soukromé album po blokaci" "0\|0" "select (select count(*) from album_photos where owner<>auth.uid()),(select count(*) from storage.objects where bucket_id='albums' and name not like auth.uid()||'%');"
t "cizí zprávy, polohy, profily, členové, vstupenky, lajky, blokace" "0\|0\|1\|1\|0\|0\|0" "select (select count(*) from messages),(select count(*) from locations),(select count(*) from profiles),(select count(*) from members),(select count(*) from tickets),(select count(*) from swipes),(select count(*) from blocks);"
t "členství ani roli si nezvýší" "free\|\{\}" "update members set plan='plus',is_admin=true,roles='{admin}'; select plan,roles from members;"
t "sám se neověří" "f" "update profiles set verified=true where id=auth.uid() returning verified;"
t "datum zprávy určuje server" "t" "insert into messages(sender,recipient,body,created_at) values(auth.uid(),u('b'),'x','2099-01-01') returning created_at=now();"
t "datum tapu určuje server" "t" "insert into taps(from_id,to_id,kind,created_at) values(auth.uid(),u('b'),'hi','2099-01-01') returning created_at=now();"
t "online stav nejde podvrhnout" "f" "update profiles set last_active='2099-01-01' where id=auth.uid() returning last_active>now();"
t "heartbeat online stav dál nastavuje" "t" "do 'begin perform heartbeat(); end'; select last_active=now() from profiles;"
t "zpráva tomu, kdo mě blokuje" ".*row-level security.*" "insert into messages(sender,recipient,body) values(auth.uid(),u('d'),'x');"
t "zpráva cizím jménem" ".*row-level security.*" "insert into messages(sender,recipient,body) values(u('c'),u('b'),'x');"
t "administrace" ".*Jen pro administrátory.*" "select * from admin_events(false);"
t "privátní tabulky" ".*permission denied.*" "select * from private.queero_preferences;"
t "nepřihlášený nevidí nic" "0\|0\|0\|0" "set local role anon; select set_config('request.jwt.claims','{\"role\":\"anon\"}',true); select (select count(*) from nearby()),(select count(*) from conversations()),(select count(*) from storage.objects),(select count(*) from messages);"
t "e-mailová registrace je ve výchozím stavu vypnutá" "f" "select queero_email_ready();"
"${P[@]}" -c "revoke execute on function public.test_signup(text,text) from public,anon,authenticated"
t "po zapnutí e-mailů: hlásí připraveno, registrace bez ověření nejde" "t ERROR: +permission denied for function test_signup.*" "select queero_email_ready(); select test_signup('x@t.cz','heslo12345');"
[ "$fails" = 0 ] && echo "Vše v pořádku." || { echo "$fails selhalo"; exit 1; }

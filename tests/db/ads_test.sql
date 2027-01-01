-- Portál pro podniky: kdo co smí. Pouští se po migracích: EXTRA_SQL=tests/db/ads_test.sql bash tests/db/run_migrations.sh
\set ON_ERROR_STOP on
set session_replication_role = replica; -- registrace je uzavřená, testovací účty zakládáme mimo ni
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000ad01','boss@q.cz'), ('00000000-0000-0000-0000-00000000ad02','bar@q.cz'), ('00000000-0000-0000-0000-00000000ad03','cizi@q.cz');
set session_replication_role = origin;
insert into public.members (user_id) select id from auth.users where email in ('boss@q.cz','bar@q.cz','cizi@q.cz') on conflict do nothing;
update public.members set roles = array['admin'] where user_id = '00000000-0000-0000-0000-00000000ad01';
create or replace function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.ok(c boolean, name text) returns void language plpgsql as $$ begin if c is not true then raise exception 'SELHALO: %', name; end if; raise notice 'OK %', name; end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000ad03', false);
select pg_temp.ok(pg_temp.fails($$select public.partner_save_info('b52','{"copy":"x"}')$$), 'cizí účet neupraví podnik');
select pg_temp.ok(pg_temp.fails($$select public.ads_access('cizi@q.cz','b52',true)$$), 'cizí účet si nepřidělí přístup');
select pg_temp.ok(pg_temp.fails($$select * from public.ads$$) and pg_temp.fails($$select * from public.venue_partners$$), 'tabulky nejdou číst přímo');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000ad01', false);
select public.ads_access('BAR@q.cz','b52',true);
select public.admin_set_content('ads_prices','{"week":500,"month":1500}');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000ad02', false);
select pg_temp.ok((public.partner_home()->'venues') = '["b52"]', 'podnik vidí jen svůj podnik');
select public.partner_save_info('b52','{"copy":"Nový popis","url":"https://www.barb52.cz/"}');
select pg_temp.ok((select value->'b52'->>'copy' from public.site_content where key='venue_info') = 'Nový popis', 'popis se uloží');
select pg_temp.ok(pg_temp.fails($$select public.partner_save_info('b52','{"url":"javascript:alert(1)"}')$$) and pg_temp.fails($$select public.partner_save_info('b52','{"copy":"<img>"}')$$) and pg_temp.fails($$select public.partner_save_info('b52','{"plus":"x"}')$$), 'nebezpečný obsah neprojde');
select pg_temp.ok(pg_temp.fails($$select public.partner_save_info('heaven','{"lead":"x"}')$$), 'podnik neupraví cizí podnik');
select public.partner_save_ad('b52','{"title":"Karaoke v B52","url":"https://www.barb52.cz/","days":7,"placements":["web","dating"]}');
select pg_temp.ok(public.ads_public('web') = '[]', 'neschválená reklama se neukáže');
select pg_temp.ok(pg_temp.fails($$select public.ads_review(1,'approved')$$), 'podnik si neschválí vlastní reklamu');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000ad01', false);
select public.ads_review((select (public.partner_home()->'ads'->0->>'id')::bigint), 'approved');
select pg_temp.ok((public.partner_home()->'ads'->0->>'price_czk')::int = 500, 'cena podle ceníku');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000ad03', false);
select pg_temp.ok(jsonb_array_length(public.ads_public('web')) = 1 and jsonb_array_length(public.ads_public('dating')) = 1 and public.ads_public('komunita') = '[]', 'schválená je jen na zvolených místech');
reset role;
update public.members set plan='adfree', plan_until=null where user_id='00000000-0000-0000-0000-00000000ad03';
set role authenticated;
select pg_temp.ok(public.ads_public('dating') = '[]', 'Ad-Free nemá reklamy v seznamce');
reset role;

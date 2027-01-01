-- Dokupování vstupenek: sleva Queero+ jen jednou. EXTRA_SQL=tests/db/tickets_test.sql bash tests/db/run_migrations.sh
\set ON_ERROR_STOP on
set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000cc01','plus@q.cz'), ('00000000-0000-0000-0000-00000000cc02','free@q.cz');
set session_replication_role = origin;
insert into public.members (user_id) select id from auth.users where email in ('plus@q.cz','free@q.cz') on conflict do nothing;
update public.members set plan = 'plus', plan_until = null where user_id = '00000000-0000-0000-0000-00000000cc01';
insert into public.events (id, venue, title, starts_at, price_czk, published, members_only) values
 ('00000000-0000-0000-0000-0000000000e1','heaven','Test noc', now() + interval '3 days', 200, true, false),
 ('00000000-0000-0000-0000-0000000000e2','heaven','Jen členové', now() + interval '3 days', 200, true, true);
create or replace function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create or replace function pg_temp.ok(c boolean, name text) returns void language plpgsql as $$ begin if c is not true then raise exception 'SELHALO: %', name; end if; raise notice 'OK %', name; end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000cc01', false);
select pg_temp.ok((public.book_ticket('00000000-0000-0000-0000-0000000000e1', 3)).total_czk = 160 + 400, 'Queero+: sleva jen na první ze tří');
select pg_temp.ok((public.book_ticket('00000000-0000-0000-0000-0000000000e1', 1)).total_czk = 200, 'dokoupená je za plnou cenu');
select pg_temp.ok((select my_ticket_qty = 4 and my_price = 200 from public.event_list() where id = '00000000-0000-0000-0000-0000000000e1'), 'program sčítá vstupenky a ukazuje plnou cenu');
select pg_temp.ok(pg_temp.fails($$select public.book_ticket('00000000-0000-0000-0000-0000000000e1', 4); select public.book_ticket('00000000-0000-0000-0000-0000000000e1', 1)$$), 'nejvýš 8 na akci');
select pg_temp.ok(pg_temp.fails($$select public.book_ticket('00000000-0000-0000-0000-0000000000e2', 2)$$), 'akce jen pro členy: jedna');
select pg_temp.ok((public.book_ticket('00000000-0000-0000-0000-0000000000e2', 1)).total_czk = 160, 'akce jen pro členy se slevou');
select pg_temp.ok(pg_temp.fails($$select public.book_ticket('00000000-0000-0000-0000-0000000000e2', 1)$$), 'druhou na členskou akci nedostane');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000cc02', false);
select pg_temp.ok((public.book_ticket('00000000-0000-0000-0000-0000000000e1', 2)).total_czk = 400 and (public.book_ticket('00000000-0000-0000-0000-0000000000e1', 1)).total_czk = 200, 'bez Queero+ všechny stejně');
reset role;

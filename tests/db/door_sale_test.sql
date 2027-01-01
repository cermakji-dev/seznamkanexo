set session_replication_role = replica;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000d001', 'dvere@test.cz'), ('00000000-0000-0000-0000-00000000d002', 'host@test.cz');
set session_replication_role = origin;
insert into public.members(user_id, roles) values ('00000000-0000-0000-0000-00000000d001', array['door']) on conflict (user_id) do update set roles = excluded.roles;
insert into public.members(user_id, plan) values ('00000000-0000-0000-0000-00000000d002', 'plus') on conflict (user_id) do update set plan = 'plus', plan_until = null;
insert into public.events(id, venue, title, starts_at, price_czk, bookable) values ('00000000-0000-0000-0000-0000000000d1', 'heaven', 'Test', now() + interval '1 hour', 0, false);
select set_config('test.card', (select 'QUEERO-M:' || card_code from public.members where user_id = '00000000-0000-0000-0000-00000000d002'), false);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000d001', false);
do $$
declare r jsonb; ev uuid := '00000000-0000-0000-0000-0000000000d1';
begin
  r := public.door_sell(ev, current_setting('test.card'), 2, false, true, 200);
  assert (r->>'total')::int = 360, 'cena ' || r::text;
  r := public.door_sell(ev, current_setting('test.card'), 2, true, true, 200);
  assert r->>'code' is not null, 'bez kódu';
  r := public.door_sell(ev, current_setting('test.card'), 1, true, false, 200);
  assert (r->>'total')::int = 200, 'sleva podruhé ' || r::text;
  begin perform public.door_sell(ev, 'QUEERO-M:NEEXISTUJE', 1); raise 'prošlo';
  exception when others then assert sqlerrm like '%žádné kartě%', sqlerrm; end;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000d002', false);
  begin perform public.door_sell(ev, current_setting('test.card'), 1); raise 'prošlo';
  exception when others then assert sqlerrm <> 'prošlo', 'host prodává'; end;
  raise notice 'OK door sale';
end $$;

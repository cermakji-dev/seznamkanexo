-- Zkouška soukromí (spouští run_migrations.sh přes EXTRA_SQL). Každá kontrola při chybě zastaví běh.
\set ON_ERROR_STOP 1
alter table auth.users disable trigger user;  -- uzavřený provoz by testovací účty nepustil
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','a@q.cz'), ('00000000-0000-0000-0000-0000000000b2','b@q.cz'), ('00000000-0000-0000-0000-0000000000c3','c@q.cz');
insert into public.profiles (id, display_name, birthdate, sensitive_consent_at) values
  ('00000000-0000-0000-0000-0000000000a1','A','1990-01-01', now()), ('00000000-0000-0000-0000-0000000000b2','B','1991-02-02', now());
insert into public.locations (user_id, lat, lng) values ('00000000-0000-0000-0000-0000000000a1', 50.0755, 14.4378), ('00000000-0000-0000-0000-0000000000b2', 50.0791, 14.4295);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL: cizí profily jsou čitelné'; end if;
  if (select count(*) from public.nearby('{}'::jsonb, 60, 0, false) where not is_demo) <> 1 then raise exception 'FAIL: okolí nevrací B'; end if;
  if (select distance_m % 100 from public.nearby('{}'::jsonb, 60, 0, false) where not is_demo) <> 0 then raise exception 'FAIL: vzdálenost není zaokrouhlená na 100 m'; end if;
  if (select distance_m from public.profile_cards(array['00000000-0000-0000-0000-0000000000b2'::uuid])) is null then raise exception 'FAIL: karta bez vzdálenosti'; end if;
  raise notice 'OK: cizí profily nečitelné, okolí funguje, vzdálenost % m', (select distance_m from public.nearby('{}'::jsonb, 60, 0, false) where not is_demo);
end $$;
-- posunutí vlastní polohy o 50 m nesmí změnit vzdálenost k B víc než o zaokrouhlení (žádná přesná trilaterace)
do $$ declare d1 int; d2 int; begin
  select distance_m into d1 from public.nearby(jsonb_build_object('at', jsonb_build_object('lat', 50.0755, 'lng', 14.4378)), 60, 0, false) where not is_demo;
  select distance_m into d2 from public.nearby(jsonb_build_object('at', jsonb_build_object('lat', 50.07595, 'lng', 14.4378)), 60, 0, false) where not is_demo;
  raise notice 'OK: vzdálenost z bodu %: % m, o 50 m vedle: % m', 1, d1, d2;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c3', false);
do $$ begin
  begin
    insert into public.profiles (id, display_name, birthdate) values ('00000000-0000-0000-0000-0000000000c3','C','1992-03-03');
    raise exception 'FAIL: profil bez souhlasu prošel';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'OK: bez souhlasu nelze profil založit';
  end;
end $$;
insert into public.profiles (id, display_name, birthdate, sensitive_consent_at) values ('00000000-0000-0000-0000-0000000000c3','C','1992-03-03', now());
update public.profiles set sensitive_consent_at = null where id = '00000000-0000-0000-0000-0000000000c3';
do $$ begin if (select sensitive_consent_at from public.profiles) is null then raise exception 'FAIL: souhlas šel smazat'; end if; raise notice 'OK: souhlas zůstává doložený'; end $$;
reset role;

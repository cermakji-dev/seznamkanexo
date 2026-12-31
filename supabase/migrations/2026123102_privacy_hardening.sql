-- Zpřísnění soukromí. Každý bod je ověřený testem v tests/db/security.sh.

-- 1) Skrytá vzdálenost nesmí jít odvodit z filtru „do X km“ ani z pořadí v Okolí
--    (výchozí bod si volající volí sám, takže by šlo polohu dohledat půlením).
do $do$
declare src text := pg_get_functiondef('public.nearby(jsonb,int,int,boolean)'::regprocedure);
  old constant text := 'when (select lat from me) is null or l.lat is null then null';
begin
  if position(old in src) = 0 then raise exception 'nearby: neočekávaná podoba funkce'; end if;
  execute replace(src, old, 'when (select lat from me) is null or l.lat is null or p.hide_distance then null');
end $do$;

-- 2) Profilové fotky: dřív je mohl vypsat kdokoli přihlášený, včetně fotek lidí v inkognitu a těch, kdo si ho zablokovali.
create or replace function private.queero_photo_visible(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); folder text := split_part(p_name, '/', 1); o uuid; hidden boolean;
begin
  if me is null then return false; end if;
  if folder !~ '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then return false; end if;
  o := folder::uuid;
  if o = me or private.has_role('admin', 'moderator') then return true; end if;
  if private.is_blocked(me, o) then return false; end if;
  select p.incognito into hidden from public.profiles p where p.id = o;
  if hidden is null then return false; end if;
  if not hidden then return true; end if;
  -- inkognito: jen ti, se kterými už má něco společného, nebo kde se sám ukázal
  return exists (select 1 from public.messages m where (m.sender = o and m.recipient = me) or (m.sender = me and m.recipient = o))
      or exists (select 1 from public.matches m where m.user_a = least(me, o) and m.user_b = greatest(me, o))
      or exists (select 1 from public.swipes s where s.swiper = o and s.target = me and s.liked)
      or exists (select 1 from public.taps t where t.from_id = o and t.to_id = me)
      or exists (select 1 from public.profile_views v where v.viewer = o and v.viewed = me)
      or exists (select 1 from public.favorites f where f.user_id = me and f.target = o)
      or exists (select 1 from private.nexo_community_posts c where c.author = o and c.expires_at > now())
      or exists (select 1 from private.q_circle q where q.actor = o and q.kind = 'join');
end $$;
revoke all on function private.queero_photo_visible(text) from public;
grant execute on function private.queero_photo_visible(text) to authenticated, service_role;

drop policy if exists queero_photos_authenticated_read on storage.objects;
create policy queero_photos_authenticated_read on storage.objects for select to authenticated
using (bucket_id = 'photos' and split_part(name, '/', 2) <> 'chat' and private.queero_photo_visible(name));

-- 3) Časy určuje server: nejde podvrhnout datum zprávy ani předstírat, že je někdo online.
create or replace function private.queero_server_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists queero_server_time on public.messages;
create trigger queero_server_time before insert on public.messages for each row execute function private.queero_server_time();
drop trigger if exists queero_server_time on public.taps;
create trigger queero_server_time before insert on public.taps for each row execute function private.queero_server_time();

create or replace function private.queero_profile_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.created_at := now(); new.last_active := now();
    else new.last_active := old.last_active; end if;
  end if;
  return new;
end $$;
drop trigger if exists queero_profile_time on public.profiles;
create trigger queero_profile_time before insert or update on public.profiles for each row execute function private.queero_profile_time();

-- 4) Registrace s potvrzením e-mailu. Zapíná ji deploy/setup-email.sh tím, že odebere veřejný přístup k test_signup.
create or replace function public.queero_email_ready() returns boolean
language sql stable security definer set search_path = '' as $$
  select to_regprocedure('public.test_signup(text,text)') is null
      or not has_function_privilege('anon', 'public.test_signup(text,text)', 'execute');
$$;
revoke all on function public.queero_email_ready() from public;
grant execute on function public.queero_email_ready() to anon, authenticated, service_role;

create or replace function private.queero_api_guard()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if public.queero_access_closed()
     and auth.uid() is null
     and coalesce(auth.role(),'') <> 'service_role'
     and coalesce(current_setting('request.path',true),'') not in ('/rpc/queero_access_closed', '/rpc/queero_email_ready') then
    raise exception 'Přístup pouze po přihlášení.' using errcode='42501';
  end if;
end $$;

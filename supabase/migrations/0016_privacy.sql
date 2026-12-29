-- Queero — soukromí v seznamce.
-- 1) Cizí profily nejdou číst přímo z tabulky (dřív šlo přes API stáhnout přesné datum narození,
--    HIV status i profily v inkognitu). Ostatní lidi aplikace dostává jen přes funkce okolí a karet,
--    které vracejí věk místo data narození a respektují inkognito a skrytí.
-- 2) Vzdálenost už nejde zneužít k dopočítání polohy: poloha druhého se před výpočtem zaokrouhlí
--    na mřížku zhruba 300 m a výsledek na 100 m (od 10 km na celé km).
-- 3) Samostatný souhlas se zpracováním citlivých údajů (GDPR čl. 9) – bez něj nový profil nevznikne.

-- ---------- 1) Čtení profilů: jen vlastní ----------
do $$
declare r record;
begin
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'profiles' and cmd = 'SELECT' loop
    execute format('drop policy %I on public.profiles', r.policyname);
  end loop;
end $$;
create policy "vlastní profil – číst" on public.profiles for select to authenticated using (id = (select auth.uid()));
revoke select on public.profiles from anon;

alter table public.profiles add column if not exists sensitive_consent_at timestamptz;

-- ---------- 2) Hrubá vzdálenost ----------
create or replace function private.fuzzy_distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns integer language sql immutable set search_path = '' as $$
  select case when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null else (
    select case when d < 10000 then greatest(100, round(d / 100) * 100) else round(d / 1000) * 1000 end::int
    from (select public.distance_m(lat1, lng1, round(lat2 / 0.003) * 0.003, round(lng2 / 0.0045) * 0.0045) as d) x
  ) end
$$;
revoke execute on function private.fuzzy_distance_m(double precision, double precision, double precision, double precision) from public, anon, authenticated;

-- ---------- Okolí a karty profilů s hrubou vzdáleností ----------
create or replace function public.nearby(p_filters jsonb default '{}'::jsonb, p_limit integer default 60, p_offset integer default 0, p_exclude_swiped boolean default false)
returns table (id uuid, display_name text, age integer, bio text, tags text[], looking_for text[], height_cm integer, weight_kg integer,
  photos text[], distance_m integer, online boolean, last_active timestamptz, is_demo boolean, body_type text, "position" text,
  tribes text[], relationship text, meet_at text[], nsfw text, hiv_status text, last_tested date, gender text, pronouns text,
  smoking text, languages text[], verified boolean, favorite boolean, is_new boolean, has_album boolean)
language sql stable security definer set search_path = '' as $$
  with f as (
    select
      coalesce((p_filters->>'online')::boolean, false) as online,
      coalesce((p_filters->>'has_photo')::boolean, false) as has_photo,
      coalesce((p_filters->>'verified')::boolean, false) as only_verified,
      coalesce((p_filters->>'favorites')::boolean, false) as only_fav,
      coalesce((p_filters->>'min_age')::int, 18) as min_age,
      coalesce((p_filters->>'max_age')::int, 99) as max_age,
      (p_filters->>'max_km')::double precision as max_km,
      (p_filters->>'min_height')::int as min_h, (p_filters->>'max_height')::int as max_h,
      (p_filters->>'min_weight')::int as min_w, (p_filters->>'max_weight')::int as max_w,
      private.jarr(p_filters->'looking') as looking,
      private.jarr(p_filters->'positions') as positions,
      private.jarr(p_filters->'body_types') as body_types,
      private.jarr(p_filters->'tribes') as tribes,
      private.jarr(p_filters->'relationship') as relationship,
      private.jarr(p_filters->'meet_at') as meet_at,
      private.jarr(p_filters->'nsfw') as nsfw,
      private.jarr(p_filters->'gender') as gender,
      -- prozkoumat jinou čtvrť: vzdálenosti od zvoleného bodu
      case when jsonb_typeof(p_filters->'at') = 'object'
            and (p_filters->'at'->>'lat')::double precision between -90 and 90
            and (p_filters->'at'->>'lng')::double precision between -180 and 180
           then (p_filters->'at'->>'lat')::double precision end as at_lat,
      case when jsonb_typeof(p_filters->'at') = 'object'
            and (p_filters->'at'->>'lat')::double precision between -90 and 90
            and (p_filters->'at'->>'lng')::double precision between -180 and 180
           then (p_filters->'at'->>'lng')::double precision end as at_lng
  ), me as (
    select coalesce(f.at_lat, l.lat) as lat, coalesce(f.at_lng, l.lng) as lng
    from f left join public.locations l on l.user_id = auth.uid()
  ), cand as (
    select p.*, date_part('year', age(p.birthdate))::int as age_y,
      case when (select lat from me) is null or l.lat is null then null
           else private.fuzzy_distance_m((select lat from me), (select lng from me), l.lat, l.lng) end as dist,
      exists (select 1 from public.favorites fv where fv.user_id = auth.uid() and fv.target = p.id) as fav
    from public.profiles p
    left join public.locations l on l.user_id = p.id
    cross join f
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.show_in_grid and not p.incognito
      -- bez souhlasu se v okolí neukazuje (ukázkové profily a testovací účty z administrace ano)
      and (p.sensitive_consent_at is not null or p.is_demo or exists (select 1 from public.members m where m.user_id = p.id and m.is_test))
      and not private.is_blocked(auth.uid(), p.id)
      and (not p_exclude_swiped or not exists (select 1 from public.swipes s where s.swiper = auth.uid() and s.target = p.id))
      and (not f.online or p.last_active > now() - interval '5 minutes')
      and (not f.has_photo or cardinality(p.photos) > 0)
      and (not f.only_verified or p.verified)
      and (f.min_h is null or p.height_cm >= f.min_h) and (f.max_h is null or p.height_cm <= f.max_h)
      and (f.min_w is null or p.weight_kg >= f.min_w) and (f.max_w is null or p.weight_kg <= f.max_w)
      and (f.looking is null or p.looking_for && f.looking)
      and (f.positions is null or p.position = any(f.positions))
      and (f.body_types is null or p.body_type = any(f.body_types))
      and (f.tribes is null or p.tribes && f.tribes)
      and (f.relationship is null or p.relationship = any(f.relationship))
      and (f.meet_at is null or p.meet_at && f.meet_at)
      and (f.nsfw is null or p.nsfw = any(f.nsfw))
      and (f.gender is null or p.gender = any(f.gender))
  )
  select c.id, c.display_name, c.age_y, c.bio, c.tags, c.looking_for, c.height_cm, c.weight_kg, c.photos,
    case when c.hide_distance then null else c.dist end,
    c.last_active > now() - interval '5 minutes', c.last_active, c.is_demo,
    c.body_type, c.position, c.tribes, c.relationship, c.meet_at, c.nsfw,
    c.hiv_status, c.last_tested, c.gender, c.pronouns, c.smoking, c.languages, c.verified,
    c.fav, c.created_at > now() - interval '7 days',
    exists (select 1 from public.album_photos a where a.owner = c.id)
  from cand c cross join f
  where c.age_y between f.min_age and f.max_age
    and (f.max_km is null or c.dist is null or c.dist <= f.max_km * 1000)
    and (not f.only_fav or c.fav)
  order by c.dist nulls last, c.last_active desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;

-- Karty konkrétních lidí (detail profilu, lajky, návštěvy, oblíbení, chat): stejný tvar jako nearby,
-- ale i pro lidi mimo mřížku (inkognito, konverzace). Bez blokovaných.
create or replace function public.profile_cards(p_ids uuid[])
returns table (id uuid, display_name text, age integer, bio text, tags text[], looking_for text[], height_cm integer, weight_kg integer,
  photos text[], distance_m integer, online boolean, last_active timestamptz, is_demo boolean, body_type text, "position" text,
  tribes text[], relationship text, meet_at text[], nsfw text, hiv_status text, last_tested date, gender text, pronouns text,
  smoking text, languages text[], verified boolean, favorite boolean, is_new boolean, has_album boolean,
  album_shared_with_me boolean, i_shared_album boolean, is_match boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select l.lat, l.lng from public.locations l where l.user_id = auth.uid())
  select p.id, p.display_name, date_part('year', age(p.birthdate))::int, p.bio, p.tags, p.looking_for, p.height_cm, p.weight_kg, p.photos,
    case when p.hide_distance then null
         else private.fuzzy_distance_m((select lat from me), (select lng from me), l.lat, l.lng) end,
    p.last_active > now() - interval '5 minutes', p.last_active, p.is_demo,
    p.body_type, p.position, p.tribes, p.relationship, p.meet_at, p.nsfw,
    p.hiv_status, p.last_tested, p.gender, p.pronouns, p.smoking, p.languages, p.verified,
    exists (select 1 from public.favorites fv where fv.user_id = auth.uid() and fv.target = p.id),
    p.created_at > now() - interval '7 days',
    exists (select 1 from public.album_photos a where a.owner = p.id),
    private.album_shared(p.id, auth.uid()),
    exists (select 1 from public.album_shares s where s.owner = auth.uid() and s.viewer = p.id),
    exists (select 1 from public.matches m where m.user_a = least(auth.uid(), p.id) and m.user_b = greatest(auth.uid(), p.id))
  from unnest(p_ids) with ordinality as i(pid, ord)
  join public.profiles p on p.id = i.pid
  left join public.locations l on l.user_id = p.id
  where auth.uid() is not null and (p.id = auth.uid() or not private.is_blocked(auth.uid(), p.id))
  order by i.ord;
$$;

-- ---------- 3) Souhlas s citlivými údaji ----------
create or replace function private.profiles_consent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.sensitive_consent_at is null and not coalesce(new.is_demo, false)
     and current_user in ('authenticated', 'anon') then
    raise exception 'Bez souhlasu se zpracováním citlivých údajů nelze profil založit';
  end if;
  -- udělený souhlas zůstává doložený (odvolává se smazáním účtu)
  if tg_op = 'UPDATE' and old.sensitive_consent_at is not null then
    new.sensitive_consent_at := old.sensitive_consent_at;
  end if;
  return new;
end $$;
drop trigger if exists profiles_consent on public.profiles;
create trigger profiles_consent before insert or update on public.profiles
  for each row execute function private.profiles_consent();

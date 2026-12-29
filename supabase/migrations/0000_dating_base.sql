-- Queero — základní schéma seznamky: profily, polohy, swipy, matche, zprávy, tapy, blokace, nahlášení,
-- funkce okolí a ukázkové profily. Vzniklo v listopadu 2026 v cloudovém Supabase (6 migrací níže, beze změny)
-- a je uložené tady, aby šla celá instalace postavit z repozitáře na čisté databázi.
-- Na existující instalaci (public.profiles už existuje) se nic nespustí, jen se migrace zapíše jako hotová.
do $base$
begin
  if to_regclass('public.profiles') is not null then
    raise notice 'Základní schéma seznamky už existuje, přeskočeno.';
    return;
  end if;
  execute $sql$
-- ---------- dating_core (20261122) ----------
-- ============ PROFILY ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  birthdate date not null,
  bio text not null default '' check (char_length(bio) <= 500),
  tags text[] not null default '{}' check (cardinality(tags) <= 10),
  looking_for text[] not null default '{date}' check (looking_for <@ array['date','friends','tonight','chat']::text[]),
  height_cm int check (height_cm between 120 and 230),
  weight_kg int check (weight_kg between 35 and 250),
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  hide_distance boolean not null default false,
  show_in_grid boolean not null default true,
  is_demo boolean not null default false,
  last_active timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create or replace function public.profiles_validate() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.birthdate > (current_date - interval '18 years') then
    raise exception 'NEXO je pouze pro osoby starší 18 let';
  end if;
  if tg_op = 'UPDATE' then
    new.is_demo := old.is_demo;      -- uživatel si nemůže měnit
    new.created_at := old.created_at;
    if new.birthdate <> old.birthdate then
      raise exception 'Datum narození nelze změnit';
    end if;
  else
    new.is_demo := coalesce(new.is_demo, false) and current_user in ('postgres','supabase_admin');
  end if;
  return new;
end $$;
create trigger profiles_validate before insert or update on public.profiles
  for each row execute function public.profiles_validate();

-- ============ POLOHA (nikdy nečitelná pro ostatní) ============
create table public.locations (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  updated_at timestamptz not null default now()
);

-- ============ BLOKACE / NAHLÁŠENÍ ============
create table public.blocks (
  blocker uuid not null references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index on public.blocks (blocked);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references public.profiles(id) on delete cascade,
  reported uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('fake','spam','harassment','underage','inappropriate','other')),
  details text not null default '' check (char_length(details) <= 1000),
  created_at timestamptz not null default now()
);

create or replace function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a));
$$;

-- ============ SWIPY / MATCHE ============
create table public.swipes (
  swiper uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  liked boolean not null,
  created_at timestamptz not null default now(),
  primary key (swiper, target),
  check (swiper <> target)
);
create index on public.swipes (target) where liked;

create table public.matches (
  id bigint generated always as identity primary key,
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);
create index on public.matches (user_b);

-- ============ TAPY ============
create table public.taps (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('hi','flame','wink')),
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index on public.taps (to_id, created_at desc);

-- ============ ZPRÁVY ============
create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  image_path text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender <> recipient),
  check (char_length(body) > 0 or image_path is not null)
);
create index on public.messages (sender, recipient, created_at desc);
create index on public.messages (recipient, sender, created_at desc);

-- ============ RLS ============
alter table public.profiles  enable row level security;
alter table public.locations enable row level security;
alter table public.blocks    enable row level security;
alter table public.reports   enable row level security;
alter table public.swipes    enable row level security;
alter table public.matches   enable row level security;
alter table public.taps      enable row level security;
alter table public.messages  enable row level security;

create policy "profily vidí přihlášení (mimo blokace)" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or not public.is_blocked((select auth.uid()), id));
create policy "vlastní profil – vložit" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "vlastní profil – upravit" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "vlastní poloha – číst" on public.locations for select to authenticated using (user_id = (select auth.uid()));
create policy "vlastní poloha – vložit" on public.locations for insert to authenticated with check (user_id = (select auth.uid()));
create policy "vlastní poloha – upravit" on public.locations for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "vlastní poloha – smazat" on public.locations for delete to authenticated using (user_id = (select auth.uid()));

create policy "blokace – číst" on public.blocks for select to authenticated using (blocker = (select auth.uid()));
create policy "blokace – vložit" on public.blocks for insert to authenticated with check (blocker = (select auth.uid()));
create policy "blokace – smazat" on public.blocks for delete to authenticated using (blocker = (select auth.uid()));

create policy "nahlášení – vložit" on public.reports for insert to authenticated with check (reporter = (select auth.uid()));

create policy "swipy – číst vlastní" on public.swipes for select to authenticated using (swiper = (select auth.uid()));

create policy "matche – číst" on public.matches for select to authenticated using ((select auth.uid()) in (user_a, user_b));
create policy "matche – zrušit" on public.matches for delete to authenticated using ((select auth.uid()) in (user_a, user_b));

create policy "tapy – číst" on public.taps for select to authenticated using ((select auth.uid()) in (from_id, to_id));
create policy "tapy – poslat" on public.taps for insert to authenticated
  with check (from_id = (select auth.uid()) and not public.is_blocked(from_id, to_id));

create policy "zprávy – číst" on public.messages for select to authenticated using ((select auth.uid()) in (sender, recipient));
create policy "zprávy – poslat" on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and read_at is null and not public.is_blocked(sender, recipient));

-- Při blokaci zmizí match
create or replace function public.on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.matches
   where user_a = least(new.blocker, new.blocked) and user_b = greatest(new.blocker, new.blocked);
  return new;
end $$;
create trigger on_block after insert on public.blocks for each row execute function public.on_block();

-- ---------- dating_functions (20261122) ----------
create or replace function public.distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- Mřížka okolí (Grindr) i balíček karet (Tinder, p_exclude_swiped = true)
create or replace function public.nearby(
  p_limit int default 60, p_offset int default 0,
  p_max_km double precision default null,
  p_min_age int default 18, p_max_age int default 99,
  p_looking text default null, p_online_only boolean default false,
  p_exclude_swiped boolean default false
) returns table (
  id uuid, display_name text, age int, bio text, tags text[], looking_for text[],
  height_cm int, weight_kg int, photos text[], distance_m int, online boolean,
  last_active timestamptz, is_demo boolean
) language sql stable security definer set search_path = '' as $$
  with me as (
    select l.lat, l.lng from public.locations l where l.user_id = auth.uid()
  ), cand as (
    select p.*, date_part('year', age(p.birthdate))::int as age_y,
      case when (select lat from me) is null or l.lat is null then null
           else public.distance_m((select lat from me), (select lng from me), l.lat, l.lng) end as dist
    from public.profiles p
    left join public.locations l on l.user_id = p.id
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.show_in_grid
      and not public.is_blocked(auth.uid(), p.id)
      and (not p_exclude_swiped or not exists (select 1 from public.swipes s where s.swiper = auth.uid() and s.target = p.id))
      and (p_looking is null or p_looking = any(p.looking_for))
      and (not p_online_only or p.last_active > now() - interval '5 minutes')
  )
  select c.id, c.display_name, c.age_y, c.bio, c.tags, c.looking_for, c.height_cm, c.weight_kg, c.photos,
    case when c.hide_distance or c.dist is null then null
         when c.dist < 1000 then (round(c.dist / 10) * 10)::int
         else (round(c.dist / 100) * 100)::int end,
    c.last_active > now() - interval '5 minutes', c.last_active, c.is_demo
  from cand c
  where c.age_y between p_min_age and p_max_age
    and (p_max_km is null or c.dist is null or c.dist <= p_max_km * 1000)
  order by c.dist nulls last, c.last_active desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;

-- Swipe; vrací true, pokud vznikl match
create or replace function public.swipe(p_target uuid, p_liked boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); matched boolean := false; demo boolean;
begin
  if me is null then raise exception 'Nepřihlášen'; end if;
  if me = p_target or public.is_blocked(me, p_target) then return false; end if;
  insert into public.swipes (swiper, target, liked) values (me, p_target, p_liked)
    on conflict (swiper, target) do update set liked = excluded.liked, created_at = now();
  if p_liked then
    select is_demo into demo from public.profiles where id = p_target;
    if demo then  -- ukázkové profily lajkují zpět
      insert into public.swipes (swiper, target, liked) values (p_target, me, true) on conflict do nothing;
    end if;
    if exists (select 1 from public.swipes where swiper = p_target and target = me and liked) then
      insert into public.matches (user_a, user_b) values (least(me, p_target), greatest(me, p_target))
        on conflict do nothing;
      matched := true;
    end if;
  end if;
  return matched;
end $$;

-- Seznam konverzací
create or replace function public.conversations()
returns table (other uuid, display_name text, photos text[], last_body text, last_has_image boolean,
  last_at timestamptz, last_from_me boolean, unread int, is_match boolean, online boolean, is_demo boolean)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select case when m.sender = auth.uid() then m.recipient else m.sender end as other, m.*
    from public.messages m where auth.uid() in (m.sender, m.recipient)
  ), partners as (
    select other from mine
    union
    select case when user_a = auth.uid() then user_b else user_a end from public.matches where auth.uid() in (user_a, user_b)
  )
  select pr.other, p.display_name, p.photos,
    lm.body, lm.image_path is not null, coalesce(lm.created_at, mt.created_at), lm.sender = auth.uid(),
    (select count(*)::int from public.messages x where x.sender = pr.other and x.recipient = auth.uid() and x.read_at is null),
    mt.id is not null, p.last_active > now() - interval '5 minutes', p.is_demo
  from partners pr
  join public.profiles p on p.id = pr.other
  left join lateral (select * from mine where mine.other = pr.other order by created_at desc limit 1) lm on true
  left join public.matches mt on mt.user_a = least(auth.uid(), pr.other) and mt.user_b = greatest(auth.uid(), pr.other)
  where not public.is_blocked(auth.uid(), pr.other)
  order by 6 desc nulls last;
$$;

create or replace function public.mark_read(p_other uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages set read_at = now()
  where recipient = auth.uid() and sender = p_other and read_at is null;
$$;

create or replace function public.mark_taps_seen() returns void
language sql security definer set search_path = '' as $$
  update public.taps set seen = true where to_id = auth.uid() and not seen;
$$;

-- Aktivita + volitelně poloha
create or replace function public.heartbeat(p_lat double precision default null, p_lng double precision default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  update public.profiles set last_active = now() where id = auth.uid();
  if p_lat is not null and p_lng is not null then
    insert into public.locations (user_id, lat, lng, updated_at) values (auth.uid(), p_lat, p_lng, now())
      on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now();
  end if;
end $$;

-- Smazání účtu (GDPR)
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Nepřihlášen'; end if;
  delete from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text;
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.nearby, public.swipe, public.conversations, public.mark_read,
  public.mark_taps_seen, public.heartbeat, public.delete_account, public.is_blocked from public, anon;
grant execute on function public.nearby, public.swipe, public.conversations, public.mark_read,
  public.mark_taps_seen, public.heartbeat, public.delete_account, public.is_blocked to authenticated;

-- Realtime
alter publication supabase_realtime add table public.messages, public.taps, public.matches;

-- Úložiště fotek: veřejné čtení přes náhodnou cestu, zápis jen do vlastní složky
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "fotky – nahrát do vlastní složky" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotky – smazat vlastní" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- harden_functions (20261122) ----------
revoke execute on function public.on_block() from public, anon, authenticated;
revoke execute on function public.profiles_validate() from public, anon, authenticated;
-- is_blocked přesunout mimo veřejné API (aby nešlo zjišťovat cizí blokace)
create schema if not exists private;
grant usage on schema private to authenticated;
alter function public.is_blocked(uuid, uuid) set schema private;
revoke execute on function private.is_blocked(uuid, uuid) from public, anon;
grant execute on function private.is_blocked(uuid, uuid) to authenticated;

-- ---------- storage_list_and_demo_replies (20261122) ----------
create policy "fotky – výpis vlastní složky" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Ukázkové profily automaticky odpoví (aby šel chat vyzkoušet)
create or replace function private.demo_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare replies text[] := array[
  'Ahoj! 😊 Rád tě poznávám.', 'To zní dobře. Kdy máš čas?', 'Haha, souhlas. Jdeš v sobotu do Heaven?',
  'Co třeba kafe tenhle týden?', 'Jsem jen ukázkový profil, ale chat ti funguje skvěle 😉'];
begin
  if exists (select 1 from public.profiles where id = new.recipient and is_demo)
     and not exists (select 1 from public.profiles where id = new.sender and is_demo) then
    insert into public.messages (sender, recipient, body)
    values (new.recipient, new.sender, replies[1 + floor(random() * array_length(replies, 1))::int]);
    update public.messages set read_at = now() where id = new.id;
  end if;
  return new;
end $$;
revoke execute on function private.demo_reply() from public, anon, authenticated;
create trigger demo_reply after insert on public.messages for each row execute function private.demo_reply();

-- ---------- test_signup_without_email (20261122) ----------
-- TESTOVACÍ PROVOZ: registrace bez ověření e-mailu (žádný e-mail se neposílá).
-- Pro ostrý provoz smazat: drop function public.test_signup(text, text);
create extension if not exists pgcrypto with schema extensions;

create or replace function public.test_signup(p_email text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_email text := lower(trim(p_email));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Neplatný e-mail'; end if;
  if char_length(p_password) < 8 then raise exception 'Password should be at least 8 characters'; end if;
  if exists (select 1 from auth.users where email = v_email) then raise exception 'User already registered'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    reauthentication_token, phone_change, phone_change_token,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '', '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{"test_signup":true}', now(), now());

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email', now(), now(), now());
end $$;

revoke execute on function public.test_signup(text, text) from public;
grant execute on function public.test_signup(text, text) to anon, authenticated;

-- ---------- profile_categories_and_filters (20261122) ----------
alter table public.profiles
  add column body_type text check (body_type in ('slim','average','athletic','muscular','stocky','large')),
  add column position text check (position in ('top','vers_top','versatile','vers_bottom','bottom','side')),
  add column tribes text[] not null default '{}' check (tribes <@ array['bear','clean_cut','daddy','discreet','geek','jock','leather','otter','poz','rugged','sober','trans','twink','muscle','chub','fem']::text[]),
  add column relationship text check (relationship in ('single','dating','partnered','open','married','complicated')),
  add column meet_at text[] not null default '{}' check (meet_at <@ array['my_place','your_place','bar','cafe','restaurant','outdoors','event']::text[]),
  add column nsfw text check (nsfw in ('never','not_first','yes')),
  add column hiv_status text check (hiv_status in ('negative','negative_prep','positive','positive_undetectable','unknown')),
  add column last_tested date check (last_tested <= current_date + 1),
  add column gender text check (gender in ('man','trans_man','nonbinary','genderqueer','trans_woman','other')),
  add column pronouns text check (char_length(pronouns) <= 20),
  add column smoking text check (smoking in ('no','sometimes','yes')),
  add column languages text[] not null default '{}' check (cardinality(languages) <= 8);

alter table public.profiles drop constraint profiles_looking_for_check;
alter table public.profiles add constraint profiles_looking_for_check
  check (looking_for <@ array['date','friends','tonight','chat','relationship','networking']::text[]);
alter table public.profiles drop constraint profiles_tags_check;
alter table public.profiles add constraint profiles_tags_check check (cardinality(tags) <= 20);

create or replace function private.jarr(j jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j) = 'array' and jsonb_array_length(j) > 0
              then array(select jsonb_array_elements_text(j)) end;
$$;

drop function public.nearby(int, int, double precision, int, int, text, boolean, boolean);

create or replace function public.nearby(
  p_filters jsonb default '{}'::jsonb, p_limit int default 60, p_offset int default 0, p_exclude_swiped boolean default false
) returns table (
  id uuid, display_name text, age int, bio text, tags text[], looking_for text[],
  height_cm int, weight_kg int, photos text[], distance_m int, online boolean,
  last_active timestamptz, is_demo boolean,
  body_type text, "position" text, tribes text[], relationship text, meet_at text[], nsfw text,
  hiv_status text, last_tested date, gender text, pronouns text, smoking text, languages text[]
) language sql stable security definer set search_path = '' as $$
  with f as (
    select
      coalesce((p_filters->>'online')::boolean, false) as online,
      coalesce((p_filters->>'has_photo')::boolean, false) as has_photo,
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
      private.jarr(p_filters->'gender') as gender
  ), me as (
    select l.lat, l.lng from public.locations l where l.user_id = auth.uid()
  ), cand as (
    select p.*, date_part('year', age(p.birthdate))::int as age_y,
      case when (select lat from me) is null or l.lat is null then null
           else public.distance_m((select lat from me), (select lng from me), l.lat, l.lng) end as dist
    from public.profiles p
    left join public.locations l on l.user_id = p.id
    cross join f
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.show_in_grid
      and not private.is_blocked(auth.uid(), p.id)
      and (not p_exclude_swiped or not exists (select 1 from public.swipes s where s.swiper = auth.uid() and s.target = p.id))
      and (not f.online or p.last_active > now() - interval '5 minutes')
      and (not f.has_photo or cardinality(p.photos) > 0)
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
    case when c.hide_distance or c.dist is null then null
         when c.dist < 1000 then (round(c.dist / 10) * 10)::int
         else (round(c.dist / 100) * 100)::int end,
    c.last_active > now() - interval '5 minutes', c.last_active, c.is_demo,
    c.body_type, c.position, c.tribes, c.relationship, c.meet_at, c.nsfw,
    c.hiv_status, c.last_tested, c.gender, c.pronouns, c.smoking, c.languages
  from cand c cross join f
  where c.age_y between f.min_age and f.max_age
    and (f.max_km is null or c.dist is null or c.dist <= f.max_km * 1000)
  order by c.dist nulls last, c.last_active desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;

revoke execute on function public.nearby(jsonb, int, int, boolean) from public, anon;
grant execute on function public.nearby(jsonb, int, int, boolean) to authenticated;

-- Doplnit ukázkové profily
update public.profiles set body_type='athletic', position='vers_top', tribes='{clean_cut,jock}', relationship='single', meet_at='{cafe,bar}', nsfw='not_first', hiv_status='negative_prep', last_tested=current_date-40, gender='man', pronouns='on', smoking='no', languages='{Čeština,Angličtina}', looking_for='{date,friends,relationship}' where display_name='Tomáš' and is_demo;
update public.profiles set body_type='slim', position='bottom', tribes='{twink}', relationship='single', meet_at='{bar,event}', nsfw='yes', gender='man', smoking='sometimes', languages='{Čeština}', looking_for='{date,tonight,chat}' where display_name='Jakub' and is_demo;
update public.profiles set body_type='stocky', position='top', tribes='{bear,rugged}', relationship='open', meet_at='{my_place,bar}', nsfw='yes', hiv_status='negative', last_tested=current_date-90, gender='man', smoking='no', languages='{Čeština,Němčina}', looking_for='{friends,chat,tonight}' where display_name='Martin' and is_demo;
update public.profiles set body_type='average', position='versatile', tribes='{geek,otter}', relationship='single', meet_at='{restaurant,your_place}', nsfw='not_first', gender='man', smoking='no', languages='{Čeština,Angličtina,Francouzština}' where display_name='Lukáš' and is_demo;
update public.profiles set body_type='athletic', position='vers_bottom', tribes='{geek,jock}', relationship='single', meet_at='{cafe,outdoors}', nsfw='never', hiv_status='negative', gender='man', smoking='no', languages='{Čeština,Angličtina}', looking_for='{date,relationship}' where display_name='Ondřej' and is_demo;
update public.profiles set body_type='slim', position='side', tribes='{fem,twink}', relationship='complicated', meet_at='{event,bar}', nsfw='not_first', gender='nonbinary', pronouns='oni', smoking='sometimes', languages='{Čeština,Slovenština}' where display_name='Filip' and is_demo;
update public.profiles set body_type='muscular', position='top', tribes='{daddy,muscle,leather}', relationship='partnered', meet_at='{my_place,restaurant}', nsfw='yes', hiv_status='positive_undetectable', last_tested=current_date-30, gender='man', smoking='no', languages='{Angličtina,Čeština,Španělština}', looking_for='{friends,networking}' where display_name='David' and is_demo;
update public.profiles set body_type='average', position='vers_top', tribes='{clean_cut,discreet}', relationship='single', meet_at='{bar,your_place}', nsfw='yes', gender='man', smoking='yes', languages='{Čeština,Angličtina}', looking_for='{tonight,date,networking}' where display_name='Adam' and is_demo;
update public.profiles set tags = case display_name
  when 'Tomáš' then '{Architektura,Cyklistika,Káva,Design}' when 'Jakub' then '{Hudba,Party,Tanec}'
  when 'Martin' then '{Běh,Pivo,Příroda}' when 'Lukáš' then '{Vaření,Fotografie,Drag}'
  when 'Ondřej' then '{Věda,Film,Lezení}' when 'Filip' then '{Umění,Móda,Design}'
  when 'David' then '{Cestování,Jazyky,Jóga,Fitness}' when 'Adam' then '{Tanec,Technologie,Hudba}' else tags end
where is_demo;
$sql$;
end $base$;

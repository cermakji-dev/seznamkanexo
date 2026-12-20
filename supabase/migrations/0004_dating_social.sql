-- Seznamka: oblíbení, návštěvy a lajky, soukromé album, prozkoumat jinou čtvrť,
-- poloha a album ve zprávách, zrušení matche, inkognito, vrácení swipu a super like.

-- ============ PROFIL: inkognito a pravidla ============
alter table public.profiles add column if not exists incognito boolean not null default false;
alter table public.profiles add column if not exists rules_accepted_at timestamptz;

-- Dřív si uživatel „skrýval“ profil přes show_in_grid, které ale používá i moderace.
-- Kdo se skryl sám (bez záznamu o skrytí moderátorem), přejde na inkognito.
update public.profiles p set incognito = true, show_in_grid = true
where not p.show_in_grid
  and not exists (select 1 from public.audit_log a where a.action = 'profile.hide' and a.target_id = p.id::text);

-- show_in_grid = skrytí moderátorem; uživatel ho sám změnit nemůže.
create or replace function public.profiles_validate() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.birthdate > (current_date - interval '18 years') then
    raise exception 'NEXO je pouze pro osoby starší 18 let';
  end if;
  if tg_op = 'UPDATE' then
    new.is_demo := old.is_demo;
    new.created_at := old.created_at;
    if current_user not in ('postgres', 'supabase_admin') then
      new.verified := old.verified;
      new.show_in_grid := old.show_in_grid;
    end if;
    if new.birthdate <> old.birthdate then
      raise exception 'Datum narození nelze změnit';
    end if;
  else
    new.is_demo := coalesce(new.is_demo, false) and current_user in ('postgres', 'supabase_admin');
    new.verified := coalesce(new.verified, false) and current_user in ('postgres', 'supabase_admin');
    if current_user not in ('postgres', 'supabase_admin') then new.show_in_grid := true; end if;
  end if;
  return new;
end $$;

-- ============ OBLÍBENÍ ============
create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target),
  check (user_id <> target)
);
alter table public.favorites enable row level security;
drop policy if exists "oblíbení – vlastní" on public.favorites;
create policy "oblíbení – vlastní" on public.favorites for select using (user_id = (select auth.uid()));
drop policy if exists "oblíbení – přidat" on public.favorites;
create policy "oblíbení – přidat" on public.favorites for insert with check (user_id = (select auth.uid()));
drop policy if exists "oblíbení – odebrat" on public.favorites;
create policy "oblíbení – odebrat" on public.favorites for delete using (user_id = (select auth.uid()));
grant select, insert, delete on public.favorites to authenticated;

-- ============ NÁVŠTĚVY PROFILU ============
create table if not exists public.profile_views (
  viewer uuid not null references public.profiles(id) on delete cascade,
  viewed uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (viewer, viewed),
  check (viewer <> viewed)
);
create index if not exists profile_views_viewed on public.profile_views (viewed, viewed_at desc);
alter table public.profile_views enable row level security;
drop policy if exists "návštěvy – moje" on public.profile_views;
create policy "návštěvy – moje" on public.profile_views for select using ((select auth.uid()) in (viewer, viewed));
grant select on public.profile_views to authenticated;

create or replace function public.view_profile(p_target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or me = p_target or private.is_blocked(me, p_target) then return; end if;
  -- v inkognitu nezanecháš stopu
  if exists (select 1 from public.profiles where id = me and incognito) then return; end if;
  insert into public.profile_views (viewer, viewed, viewed_at) values (me, p_target, now())
    on conflict (viewer, viewed) do update set viewed_at = now();
end $$;

-- ============ SOUKROMÉ ALBUM ============
create table if not exists public.album_photos (
  id bigint generated always as identity primary key,
  owner uuid not null references public.profiles(id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists album_photos_owner on public.album_photos (owner, created_at);
create table if not exists public.album_shares (
  owner uuid not null references public.profiles(id) on delete cascade,
  viewer uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner, viewer),
  check (owner <> viewer)
);

create or replace function private.album_shared(p_owner uuid, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.album_shares s where s.owner = p_owner and s.viewer = p_viewer)
     and not private.is_blocked(p_owner, p_viewer);
$$;
create or replace function private.album_folder_visible(p_folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_folder = auth.uid()::text
      or exists (select 1 from public.album_shares s
                 where s.owner::text = p_folder and s.viewer = auth.uid()
                   and not private.is_blocked(s.owner, s.viewer));
$$;
grant execute on function private.album_shared(uuid, uuid) to authenticated;
grant execute on function private.album_folder_visible(text) to authenticated;

alter table public.album_photos enable row level security;
drop policy if exists "album – vidí majitel a sdílení" on public.album_photos;
create policy "album – vidí majitel a sdílení" on public.album_photos for select
  using (owner = (select auth.uid()) or private.album_shared(owner, (select auth.uid())));
drop policy if exists "album – přidat vlastní" on public.album_photos;
create policy "album – přidat vlastní" on public.album_photos for insert
  with check (owner = (select auth.uid()) and split_part(path, '/', 1) = (select auth.uid())::text);
drop policy if exists "album – smazat vlastní" on public.album_photos;
create policy "album – smazat vlastní" on public.album_photos for delete using (owner = (select auth.uid()));
grant select, insert, delete on public.album_photos to authenticated;

create or replace function private.album_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.album_photos where owner = new.owner) >= 12 then
    raise exception 'Do soukromého alba se vejde nejvýš 12 fotek.';
  end if;
  return new;
end $$;
drop trigger if exists album_limit on public.album_photos;
create trigger album_limit before insert on public.album_photos for each row execute function private.album_limit();

alter table public.album_shares enable row level security;
drop policy if exists "sdílení alba – moje" on public.album_shares;
create policy "sdílení alba – moje" on public.album_shares for select using ((select auth.uid()) in (owner, viewer));
grant select on public.album_shares to authenticated;

-- soukromý bucket: číst jen majitel a ti, komu album sdílí
insert into storage.buckets (id, name, public) values ('albums', 'albums', false) on conflict (id) do nothing;
drop policy if exists "album – nahrát do vlastní složky" on storage.objects;
create policy "album – nahrát do vlastní složky" on storage.objects for insert to authenticated
  with check (bucket_id = 'albums' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "album – smazat vlastní" on storage.objects;
create policy "album – smazat vlastní" on storage.objects for delete to authenticated
  using (bucket_id = 'albums' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "album – číst sdílené" on storage.objects;
create policy "album – číst sdílené" on storage.objects for select to authenticated
  using (bucket_id = 'albums' and private.album_folder_visible((storage.foldername(name))[1]));

-- ============ ZPRÁVY: druh, poloha, album ============
alter table public.messages add column if not exists kind text not null default 'text';
alter table public.messages add column if not exists lat double precision;
alter table public.messages add column if not exists lng double precision;
update public.messages set kind = 'image' where image_path is not null and kind = 'text';
alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'image', 'location', 'album'));
alter table public.messages drop constraint if exists messages_check1;
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check check (
  case kind
    when 'text' then char_length(body) > 0
    when 'image' then image_path is not null
    when 'location' then lat between -90 and 90 and lng between -180 and 180
    else true end);

-- album se do chatu dostane jen přes share_album (aby sdílení opravdu existovalo)
drop policy if exists "zprávy – poslat" on public.messages;
create policy "zprávy – poslat" on public.messages for insert with check (
  sender = (select auth.uid()) and read_at is null and kind <> 'album'
  and not private.is_blocked(sender, recipient));

create or replace function public.share_album(p_viewer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nepřihlášen'; end if;
  if me = p_viewer or private.is_blocked(me, p_viewer) then raise exception 'Tomuhle člověku album sdílet nejde.'; end if;
  if not exists (select 1 from public.album_photos where owner = me) then
    raise exception 'Soukromé album je prázdné. Přidej do něj fotky v Profilu.';
  end if;
  insert into public.album_shares (owner, viewer) values (me, p_viewer) on conflict do nothing;
  insert into public.messages (sender, recipient, body, kind) values (me, p_viewer, '', 'album');
end $$;

create or replace function public.unshare_album(p_viewer uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.album_shares where owner = auth.uid() and viewer = p_viewer;
$$;

-- ============ SWIPE: super like a vrácení ============
alter table public.swipes add column if not exists super boolean not null default false;
alter table public.taps drop constraint if exists taps_kind_check;
alter table public.taps add constraint taps_kind_check check (kind in ('hi', 'flame', 'wink', 'super'));
-- super like posílá jen funkce swipe()
drop policy if exists "tapy – poslat" on public.taps;
create policy "tapy – poslat" on public.taps for insert with check (
  from_id = (select auth.uid()) and kind <> 'super' and not private.is_blocked(from_id, to_id));

drop function if exists public.swipe(uuid, boolean);
create or replace function public.swipe(p_target uuid, p_liked boolean, p_super boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); matched boolean := false; demo boolean; supers int;
begin
  if me is null then raise exception 'Nepřihlášen'; end if;
  if me = p_target or private.is_blocked(me, p_target) then return false; end if;
  if p_super then
    if private.my_plan() <> 'plus' then raise exception 'Super like je součástí NEXO+.'; end if;
    select count(*) into supers from public.swipes
      where swiper = me and super and created_at >= date_trunc('day', now() at time zone 'Europe/Prague') at time zone 'Europe/Prague';
    if supers >= 5 then raise exception 'Dnes už jsi poslal 5 super liků. Další zítra.'; end if;
    p_liked := true;
  end if;
  insert into public.swipes (swiper, target, liked, super) values (me, p_target, p_liked, coalesce(p_super, false))
    on conflict (swiper, target) do update set liked = excluded.liked, super = excluded.super, created_at = now();
  if p_super then
    insert into public.taps (from_id, to_id, kind) values (me, p_target, 'super');
  end if;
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

create or replace function public.undo_swipe() returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s record;
begin
  if me is null then raise exception 'Nepřihlášen'; end if;
  if private.my_plan() <> 'plus' then raise exception 'Vrácení swipu je součástí NEXO+.'; end if;
  select * into s from public.swipes where swiper = me and created_at > now() - interval '24 hours'
    order by created_at desc limit 1;
  if not found then raise exception 'Není co vrátit.'; end if;
  if s.liked and not exists (select 1 from public.messages
      where (sender = me and recipient = s.target) or (sender = s.target and recipient = me)) then
    delete from public.matches where user_a = least(me, s.target) and user_b = greatest(me, s.target);
  end if;
  if s.super then
    delete from public.taps where from_id = me and to_id = s.target and kind = 'super' and created_at >= s.created_at - interval '1 minute';
  end if;
  delete from public.swipes where swiper = me and target = s.target;
  return s.target;
end $$;

-- ============ ZRUŠIT MATCH ============
create or replace function public.unmatch(p_other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Nepřihlášen'; end if;
  delete from public.matches where user_a = least(me, p_other) and user_b = greatest(me, p_other);
  -- aby se match hned zase nevytvořil
  insert into public.swipes (swiper, target, liked) values (me, p_other, false)
    on conflict (swiper, target) do update set liked = false, super = false, created_at = now();
  delete from public.messages where (sender = me and recipient = p_other) or (sender = p_other and recipient = me);
  delete from public.album_shares where (owner = me and viewer = p_other) or (owner = p_other and viewer = me);
end $$;

-- Blokace navíc ruší sdílení alb, oblíbení a návštěvy.
create or replace function public.on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.matches
   where user_a = least(new.blocker, new.blocked) and user_b = greatest(new.blocker, new.blocked);
  delete from public.album_shares
   where (owner = new.blocker and viewer = new.blocked) or (owner = new.blocked and viewer = new.blocker);
  delete from public.favorites
   where (user_id = new.blocker and target = new.blocked) or (user_id = new.blocked and target = new.blocker);
  delete from public.profile_views
   where (viewer = new.blocker and viewed = new.blocked) or (viewer = new.blocked and viewed = new.blocker);
  return new;
end $$;

-- ============ OKOLÍ: inkognito, prozkoumat čtvrť, oblíbení, nováčci ============
drop function if exists public.nearby(jsonb, integer, integer, boolean);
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
           else public.distance_m((select lat from me), (select lng from me), l.lat, l.lng) end as dist,
      exists (select 1 from public.favorites fv where fv.user_id = auth.uid() and fv.target = p.id) as fav
    from public.profiles p
    left join public.locations l on l.user_id = p.id
    cross join f
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.show_in_grid and not p.incognito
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
    case when c.hide_distance or c.dist is null then null
         when c.dist < 1000 then (round(c.dist / 10) * 10)::int
         else (round(c.dist / 100) * 100)::int end,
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
    case when p.hide_distance or (select lat from me) is null or l.lat is null then null
         else (select case when d < 1000 then (round(d / 10) * 10)::int else (round(d / 100) * 100)::int end
               from (select public.distance_m((select lat from me), (select lng from me), l.lat, l.lng) as d) x) end,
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

-- Kdo mě lajkl (a já jsem ho ještě neswipnul), kdo mě viděl, moji oblíbení.
create or replace function public.interest() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'likes', coalesce((select jsonb_agg(jsonb_build_object('id', s.swiper, 'at', s.created_at, 'super', s.super) order by s.super desc, s.created_at desc)
      from public.swipes s
      where s.target = auth.uid() and s.liked
        and not exists (select 1 from public.swipes m where m.swiper = auth.uid() and m.target = s.swiper)
        and not private.is_blocked(auth.uid(), s.swiper)), '[]'::jsonb),
    'views', coalesce((select jsonb_agg(jsonb_build_object('id', v.viewer, 'at', v.viewed_at) order by v.viewed_at desc)
      from (select * from public.profile_views where viewed = auth.uid() and viewed_at > now() - interval '30 days'
            order by viewed_at desc limit 100) v
      where not private.is_blocked(auth.uid(), v.viewer)), '[]'::jsonb),
    'favorites', coalesce((select jsonb_agg(jsonb_build_object('id', f.target, 'at', f.created_at) order by f.created_at desc)
      from public.favorites f where f.user_id = auth.uid() and not private.is_blocked(auth.uid(), f.target)), '[]'::jsonb)
  ) where auth.uid() is not null;
$$;

-- ============ KONVERZACE: druh poslední zprávy ============
drop function if exists public.conversations();
create or replace function public.conversations()
returns table (other uuid, display_name text, photos text[], last_body text, last_has_image boolean, last_at timestamptz,
  last_from_me boolean, unread integer, is_match boolean, online boolean, is_demo boolean, last_kind text, last_read boolean)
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
    mt.id is not null, p.last_active > now() - interval '5 minutes', p.is_demo, lm.kind, lm.read_at is not null
  from partners pr
  join public.profiles p on p.id = pr.other
  left join lateral (select * from mine where mine.other = pr.other order by created_at desc limit 1) lm on true
  left join public.matches mt on mt.user_a = least(auth.uid(), pr.other) and mt.user_b = greatest(auth.uid(), pr.other)
  where not private.is_blocked(auth.uid(), pr.other)
  order by 6 desc nulls last;
$$;

-- Tester: vyčistit i nové věci
create or replace function public.tester_reset_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n_sw int; n_ma int; n_ta int; n_me int; n_ti int; n_x int := 0; k int;
begin
  perform private.require_role('admin', 'tester');
  delete from public.swipes where swiper = me or target = me; get diagnostics n_sw = row_count;
  delete from public.matches where me in (user_a, user_b); get diagnostics n_ma = row_count;
  delete from public.taps where me in (from_id, to_id); get diagnostics n_ta = row_count;
  delete from public.messages where me in (sender, recipient); get diagnostics n_me = row_count;
  delete from public.tickets where user_id = me; get diagnostics n_ti = row_count;
  delete from public.favorites where user_id = me or target = me; get diagnostics k = row_count; n_x := n_x + k;
  delete from public.profile_views where viewer = me or viewed = me; get diagnostics k = row_count; n_x := n_x + k;
  delete from public.album_shares where owner = me or viewer = me; get diagnostics k = row_count; n_x := n_x + k;
  perform private.audit('tester.reset', 'member', me::text,
    format('Tester vyčistil svá data: %s swipů, %s matchů, %s tapů, %s zpráv, %s vstupenek, %s dalších záznamů', n_sw, n_ma, n_ta, n_me, n_ti, n_x));
  return jsonb_build_object('swipes', n_sw, 'matches', n_ma, 'taps', n_ta, 'messages', n_me, 'tickets', n_ti, 'other', n_x);
end $$;

grant execute on function public.view_profile(uuid), public.share_album(uuid), public.unshare_album(uuid),
  public.swipe(uuid, boolean, boolean), public.undo_swipe(), public.unmatch(uuid),
  public.nearby(jsonb, integer, integer, boolean), public.profile_cards(uuid[]), public.interest(), public.conversations()
  to authenticated;
revoke execute on function public.view_profile(uuid), public.share_album(uuid), public.unshare_album(uuid),
  public.swipe(uuid, boolean, boolean), public.undo_swipe(), public.unmatch(uuid), public.profile_cards(uuid[]), public.interest()
  from public, anon;

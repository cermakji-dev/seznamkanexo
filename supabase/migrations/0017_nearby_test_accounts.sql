-- Queero — okolí: testovací účty založené v administraci (Testování) jsou vidět i bez souhlasu
-- s citlivými údaji; skuteční lidé dál až po souhlasu (0016). Ukázkové profily beze změny.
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

-- NEXO 0002: role (správce, moderátor, tester), záznam změn, obsah webu, moderace seznamky,
-- nástroje pro testery a statistiky. Oprávnění hlídá databáze, ne jen administrace.

-- ============ ROLE ============
alter table public.members add column if not exists roles text[] not null default '{}';
alter table public.members drop constraint if exists members_roles_check;
alter table public.members add constraint members_roles_check check (roles <@ array['admin', 'moderator', 'tester']::text[]);
alter table public.members add column if not exists is_test boolean not null default false;
update public.members set roles = array_append(roles, 'admin') where is_admin and not ('admin' = any(roles));

-- is_admin zůstává kvůli zpětné kompatibilitě (make-admin.sh, starší kód) a řídí se rolí admin
create or replace function private.sync_member_roles() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.is_admin is distinct from old.is_admin and new.roles is not distinct from old.roles then
    new.roles := case when new.is_admin then array_append(array_remove(new.roles, 'admin'), 'admin') else array_remove(new.roles, 'admin') end;
  end if;
  new.roles := array(select distinct r from unnest(new.roles) r order by r);
  new.is_admin := 'admin' = any(new.roles);
  return new;
end $$;
drop trigger if exists members_sync_roles on public.members;
create trigger members_sync_roles before insert or update on public.members for each row execute function private.sync_member_roles();

create or replace function private.has_role(variadic p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.roles && p_roles from public.members m where m.user_id = auth.uid()), false);
$$;
revoke execute on function private.has_role(text[]) from public;
grant execute on function private.has_role(text[]) to anon, authenticated;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('admin');
$$;

create or replace function private.require_role(variadic p_roles text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role(variadic p_roles) then raise exception 'Na tohle nemáš oprávnění.'; end if;
end $$;
revoke execute on function private.require_role(text[]) from public, anon;
grant execute on function private.require_role(text[]) to authenticated;

-- ============ ZÁZNAM ZMĚN ============
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_email text,
  action text not null,
  target_type text,
  target_id text,
  summary text not null default '',
  details jsonb not null default '{}'
);
create index if not exists audit_log_at on public.audit_log (at desc);
alter table public.audit_log enable row level security;   -- bez politik: čte se jen přes admin_audit()

create or replace function private.audit(p_action text, p_type text, p_id text, p_summary text, p_details jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, actor_email, action, target_type, target_id, summary, details)
  values (auth.uid(), (select u.email::text from auth.users u where u.id = auth.uid()), p_action, p_type, p_id, coalesce(p_summary, ''), coalesce(p_details, '{}'));
$$;
revoke execute on function private.audit(text, text, text, text, jsonb) from public, anon, authenticated;

-- změny akcí (vkládá je administrace přímo do tabulky)
create or replace function private.audit_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit('event.create', 'event', new.id::text, 'Nová akce: ' || new.title, to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    perform private.audit('event.update', 'event', new.id::text, 'Upravena akce: ' || new.title,
      jsonb_build_object('před', to_jsonb(old), 'po', to_jsonb(new)));
  else
    perform private.audit('event.delete', 'event', old.id::text, 'Smazána akce: ' || old.title, to_jsonb(old));
  end if;
  return null;
end $$;
drop trigger if exists events_audit on public.events;
create trigger events_audit after insert or update or delete on public.events for each row execute function private.audit_events();

create or replace function public.admin_audit(p_search text default '', p_limit int default 200)
returns table (id bigint, at timestamptz, actor_email text, action text, target_type text, target_id text, summary text, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin');
  return query
    select a.id, a.at, a.actor_email, a.action, a.target_type, a.target_id, a.summary, a.details
    from public.audit_log a
    where coalesce(p_search, '') = '' or a.summary ilike '%' || p_search || '%' or a.actor_email ilike '%' || p_search || '%' or a.action ilike '%' || p_search || '%'
    order by a.at desc, a.id desc limit least(greatest(p_limit, 1), 1000);
end $$;
revoke execute on function public.admin_audit(text, int) from public, anon;
grant execute on function public.admin_audit(text, int) to authenticated;

-- ============ ÚČET: role ============
drop function if exists public.my_account();
create function public.my_account()
returns table (user_id uuid, email text, member_no bigint, plan text, plan_until timestamptz, is_admin boolean, roles text[], is_test boolean, display_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, m.member_no, private.my_plan(), m.plan_until, m.is_admin, m.roles, m.is_test, p.display_name, m.created_at
  from public.members m join auth.users u on u.id = m.user_id left join public.profiles p on p.id = m.user_id
  where m.user_id = auth.uid();
$$;
revoke execute on function public.my_account() from public, anon;
grant execute on function public.my_account() to authenticated;

-- ============ ODBAVENÍ: správce a tester ============
create or replace function public.admin_check_in(p_code text, p_mark_paid boolean default false, p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text; t public.tickets; ev public.events; who text; mail text; result text;
begin
  perform private.require_role('admin', 'tester');
  c := upper(regexp_replace(coalesce(p_code, ''), '^\s*NEXO-T:', '', 'i'));
  c := regexp_replace(c, '[^A-Z0-9]', '', 'g');
  if char_length(c) = 8 then c := substr(c, 1, 4) || '-' || substr(c, 5, 4); end if;
  select * into t from public.tickets where code = c for update;
  if not found then return jsonb_build_object('result', 'not_found', 'code', c); end if;
  select * into ev from public.events where id = t.event_id;
  select p.display_name into who from public.profiles p where p.id = t.user_id;
  select u.email::text into mail from auth.users u where u.id = t.user_id;
  if t.status = 'cancelled' then result := 'cancelled';
  elsif t.status = 'checked_in' then result := 'already';
  elsif t.status = 'reserved' and not p_mark_paid then result := 'unpaid';
  elsif not p_confirm then result := 'ready';
  else
    update public.tickets set status = 'checked_in', checked_in_at = now(), checked_in_by = auth.uid(),
      paid_at = coalesce(paid_at, now()) where id = t.id returning * into t;
    result := 'checked_in';
    perform private.audit('ticket.check_in', 'ticket', t.id::text,
      'Odbaveno ' || t.qty || '× ' || ev.title || ' (' || coalesce(who, mail) || ')' || case when t.total_czk > 0 then ', ' || t.total_czk || ' Kč' else '' end,
      jsonb_build_object('code', t.code));
  end if;
  return jsonb_build_object('result', result, 'code', t.code, 'ticket_id', t.id, 'status', t.status, 'qty', t.qty,
    'total_czk', t.total_czk, 'checked_in_at', t.checked_in_at, 'event_title', ev.title, 'event_venue', ev.venue,
    'event_starts_at', ev.starts_at, 'name', coalesce(who, split_part(mail, '@', 1)), 'email', mail);
end $$;

create or replace function public.admin_set_ticket(p_ticket uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tickets; ev text;
begin
  perform private.require_role('admin');
  if p_status not in ('reserved', 'paid', 'cancelled', 'checked_in') then raise exception 'Neplatný stav.'; end if;
  select * into t from public.tickets where id = p_ticket;
  if not found then raise exception 'Vstupenka neexistuje.'; end if;
  update public.tickets set status = p_status,
    paid_at = case when p_status in ('paid', 'checked_in') then coalesce(paid_at, now()) when p_status = 'reserved' then null else paid_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else null end,
    checked_in_at = case when p_status = 'checked_in' then coalesce(checked_in_at, now()) else null end,
    checked_in_by = case when p_status = 'checked_in' then coalesce(checked_in_by, auth.uid()) else null end
  where id = p_ticket;
  select title into ev from public.events where id = t.event_id;
  perform private.audit('ticket.status', 'ticket', p_ticket::text, 'Vstupenka ' || t.code || ' (' || ev || '): ' || t.status || ' → ' || p_status);
end $$;

-- ============ ČLENOVÉ A ROLE ============
drop function if exists public.admin_members(text);
create function public.admin_members(p_search text default '')
returns table (user_id uuid, email text, display_name text, member_no bigint, plan text, plan_until timestamptz, roles text[], is_test boolean,
  created_at timestamptz, last_active timestamptz, is_demo boolean, reports int, tickets int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin');
  return query
    select m.user_id, u.email::text, p.display_name, m.member_no, m.plan, m.plan_until, m.roles, m.is_test, m.created_at, p.last_active,
      coalesce(p.is_demo, false),
      (select count(*)::int from public.reports r where r.reported = m.user_id and r.resolved_at is null),
      (select count(*)::int from public.tickets t where t.user_id = m.user_id and t.status <> 'cancelled')
    from public.members m join auth.users u on u.id = m.user_id left join public.profiles p on p.id = m.user_id
    where coalesce(p_search, '') = '' or u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%'
      or m.member_no::text = p_search
    order by (m.roles <> '{}') desc, m.created_at desc
    limit 300;
end $$;
revoke execute on function public.admin_members(text) from public, anon;
grant execute on function public.admin_members(text) to authenticated;

drop function if exists public.admin_set_member(uuid, text, timestamptz, boolean);
create function public.admin_set_member(p_user uuid, p_plan text, p_plan_until timestamptz, p_roles text[])
returns void language plpgsql security definer set search_path = '' as $$
declare prev public.members; mail text;
begin
  perform private.require_role('admin');
  if p_plan not in ('free', 'adfree', 'plus') then raise exception 'Neplatný tarif.'; end if;
  if not (coalesce(p_roles, '{}') <@ array['admin', 'moderator', 'tester']::text[]) then raise exception 'Neplatná role.'; end if;
  if p_user = auth.uid() and not ('admin' = any(coalesce(p_roles, '{}'))) then raise exception 'Sám sobě správce odebrat nemůžeš.'; end if;
  select * into prev from public.members where user_id = p_user;
  if not found then raise exception 'Člen neexistuje.'; end if;
  update public.members set plan = p_plan, plan_until = p_plan_until, roles = coalesce(p_roles, '{}') where user_id = p_user;
  select email::text into mail from auth.users where id = p_user;
  perform private.audit('member.update', 'member', p_user::text,
    'Člen ' || mail || ': tarif ' || prev.plan || ' → ' || p_plan || ', role [' || array_to_string(prev.roles, ', ') || '] → [' || array_to_string(coalesce(p_roles, '{}'), ', ') || ']',
    jsonb_build_object('plan_until', p_plan_until));
end $$;
revoke execute on function public.admin_set_member(uuid, text, timestamptz, text[]) from public, anon;
grant execute on function public.admin_set_member(uuid, text, timestamptz, text[]) to authenticated;

create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.members; mail text; nm text;
begin
  perform private.require_role('admin', 'moderator');
  if p_user = auth.uid() then raise exception 'Sám sebe smazat nemůžeš.'; end if;
  select * into target from public.members where user_id = p_user;
  if target.roles <> '{}' and not private.has_role('admin') then raise exception 'Účet s rolí může smazat jen správce.'; end if;
  select email::text into mail from auth.users where id = p_user;
  select display_name into nm from public.profiles where id = p_user;
  perform private.audit('member.delete', 'member', p_user::text, 'Smazán účet ' || coalesce(nm || ' ', '') || '(' || coalesce(mail, '?') || ')');
  delete from auth.users where id = p_user;
end $$;

-- ============ NAHLÁŠENÍ ============
alter table public.reports add column if not exists resolved_at timestamptz;
alter table public.reports add column if not exists resolved_by uuid references auth.users(id) on delete set null;
alter table public.reports add column if not exists resolution text;

drop function if exists public.admin_reports();
create function public.admin_reports(p_open_only boolean default true)
returns table (id bigint, created_at timestamptz, reason text, details text,
  reported uuid, reported_name text, reported_email text, reported_hidden boolean, reported_reports int, reporter_name text,
  resolved_at timestamptz, resolution text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin', 'moderator');
  return query
    select r.id, r.created_at, r.reason, r.details, r.reported, rp.display_name, ru.email::text, not coalesce(rp.show_in_grid, true),
      (select count(*)::int from public.reports x where x.reported = r.reported),
      coalesce(pp.display_name, 'Neznámý'), r.resolved_at, r.resolution
    from public.reports r
    left join public.profiles rp on rp.id = r.reported left join auth.users ru on ru.id = r.reported
    left join public.profiles pp on pp.id = r.reporter
    where not p_open_only or r.resolved_at is null
    order by r.resolved_at is not null, r.created_at desc limit 300;
end $$;
revoke execute on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;

create or replace function public.admin_resolve_report(p_id bigint, p_resolution text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role('admin', 'moderator');
  update public.reports set resolved_at = now(), resolved_by = auth.uid(), resolution = left(coalesce(p_resolution, ''), 500) where id = p_id;
  if not found then raise exception 'Nahlášení neexistuje.'; end if;
  perform private.audit('report.resolve', 'report', p_id::text, 'Vyřešeno nahlášení #' || p_id || coalesce(': ' || nullif(p_resolution, ''), ''));
end $$;
revoke execute on function public.admin_resolve_report(bigint, text) from public, anon;
grant execute on function public.admin_resolve_report(bigint, text) to authenticated;

create or replace function public.admin_hide_profile(p_user uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  perform private.require_role('admin', 'moderator');
  update public.profiles set show_in_grid = not p_hidden where id = p_user returning display_name into nm;
  if not found then raise exception 'Profil neexistuje.'; end if;
  perform private.audit(case when p_hidden then 'profile.hide' else 'profile.show' end, 'profile', p_user::text,
    case when p_hidden then 'Skryt profil ' else 'Znovu zobrazen profil ' end || nm);
end $$;

-- ============ SEZNAMKA: ověření, fotky, přehled profilů ============
alter table public.profiles add column if not exists verified boolean not null default false;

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
      new.verified := old.verified;   -- ověřit může jen moderace (přes funkci)
    end if;
    if new.birthdate <> old.birthdate then
      raise exception 'Datum narození nelze změnit';
    end if;
  else
    new.is_demo := coalesce(new.is_demo, false) and current_user in ('postgres', 'supabase_admin');
    new.verified := coalesce(new.verified, false) and current_user in ('postgres', 'supabase_admin');
  end if;
  return new;
end $$;

create or replace function public.admin_profiles(p_search text default '', p_filter text default 'all')
returns table (id uuid, display_name text, age int, email text, bio text, photos text[], tags text[], looking_for text[],
  verified boolean, hidden boolean, is_demo boolean, is_test boolean, created_at timestamptz, last_active timestamptz, open_reports int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin', 'moderator');
  return query
    select p.id, p.display_name, date_part('year', age(p.birthdate))::int, u.email::text, p.bio, p.photos, p.tags, p.looking_for,
      p.verified, not p.show_in_grid, p.is_demo, coalesce(m.is_test, false), p.created_at, p.last_active,
      (select count(*)::int from public.reports r where r.reported = p.id and r.resolved_at is null)
    from public.profiles p join auth.users u on u.id = p.id left join public.members m on m.user_id = p.id
    where (coalesce(p_search, '') = '' or p.display_name ilike '%' || p_search || '%' or u.email ilike '%' || p_search || '%')
      and case p_filter
            when 'reported' then exists (select 1 from public.reports r where r.reported = p.id and r.resolved_at is null)
            when 'unverified' then not p.verified and not p.is_demo
            when 'verified' then p.verified
            when 'hidden' then not p.show_in_grid
            when 'demo' then p.is_demo
            when 'photos' then cardinality(p.photos) > 0
            else true end
    order by (select count(*) from public.reports r where r.reported = p.id and r.resolved_at is null) desc, p.created_at desc
    limit 300;
end $$;
revoke execute on function public.admin_profiles(text, text) from public, anon;
grant execute on function public.admin_profiles(text, text) to authenticated;

create or replace function public.admin_set_verified(p_user uuid, p_verified boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  perform private.require_role('admin', 'moderator');
  update public.profiles set verified = p_verified where id = p_user returning display_name into nm;
  if not found then raise exception 'Profil neexistuje.'; end if;
  perform private.audit(case when p_verified then 'profile.verify' else 'profile.unverify' end, 'profile', p_user::text,
    case when p_verified then 'Ověřen profil ' else 'Zrušeno ověření profilu ' end || nm);
end $$;
revoke execute on function public.admin_set_verified(uuid, boolean) from public, anon;
grant execute on function public.admin_set_verified(uuid, boolean) to authenticated;

-- odebrání fotky z profilu (soubor smaže administrace přes Storage, politika níže)
create or replace function public.admin_remove_photo(p_user uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  perform private.require_role('admin', 'moderator');
  update public.profiles set photos = array_remove(photos, p_path) where id = p_user returning display_name into nm;
  if not found then raise exception 'Profil neexistuje.'; end if;
  perform private.audit('profile.photo_remove', 'profile', p_user::text, 'Odebrána fotka z profilu ' || nm, jsonb_build_object('path', p_path));
end $$;
revoke execute on function public.admin_remove_photo(uuid, text) from public, anon;
grant execute on function public.admin_remove_photo(uuid, text) to authenticated;

drop policy if exists "fotky – mazání moderací" on storage.objects;
create policy "fotky – mazání moderací" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and private.has_role('admin', 'moderator'));

-- seznamka ukazuje odznak ověřeného profilu
drop function if exists public.nearby(jsonb, int, int, boolean);
create function public.nearby(
  p_filters jsonb default '{}'::jsonb, p_limit int default 60, p_offset int default 0, p_exclude_swiped boolean default false
) returns table (
  id uuid, display_name text, age int, bio text, tags text[], looking_for text[],
  height_cm int, weight_kg int, photos text[], distance_m int, online boolean,
  last_active timestamptz, is_demo boolean,
  body_type text, "position" text, tribes text[], relationship text, meet_at text[], nsfw text,
  hiv_status text, last_tested date, gender text, pronouns text, smoking text, languages text[], verified boolean
) language sql stable security definer set search_path = '' as $$
  with f as (
    select
      coalesce((p_filters->>'online')::boolean, false) as online,
      coalesce((p_filters->>'has_photo')::boolean, false) as has_photo,
      coalesce((p_filters->>'verified')::boolean, false) as only_verified,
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
    c.hiv_status, c.last_tested, c.gender, c.pronouns, c.smoking, c.languages, c.verified
  from cand c cross join f
  where c.age_y between f.min_age and f.max_age
    and (f.max_km is null or c.dist is null or c.dist <= f.max_km * 1000)
  order by c.dist nulls last, c.last_active desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;
revoke execute on function public.nearby(jsonb, int, int, boolean) from public, anon;
grant execute on function public.nearby(jsonb, int, int, boolean) to authenticated;

-- ============ OBSAH WEBU ============
create table if not exists public.site_content (
  key text primary key check (key ~ '^[a-z_]{2,40}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.site_content enable row level security;
drop policy if exists "obsah – čtou všichni" on public.site_content;
create policy "obsah – čtou všichni" on public.site_content for select to anon, authenticated using (true);
grant select on public.site_content to anon, authenticated;

create or replace function public.admin_set_content(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare prev_val jsonb;
begin
  perform private.require_role('admin');
  if p_value is null or jsonb_typeof(p_value) <> 'object' then raise exception 'Neplatný obsah.'; end if;
  if octet_length(p_value::text) > 50000 then raise exception 'Obsah je příliš dlouhý.'; end if;
  select value into prev_val from public.site_content where key = p_key;
  insert into public.site_content (key, value, updated_at, updated_by) values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  perform private.audit('content.update', 'content', p_key, 'Upraven obsah webu: ' || p_key, jsonb_build_object('před', prev_val, 'po', p_value));
end $$;
revoke execute on function public.admin_set_content(text, jsonb) from public, anon;
grant execute on function public.admin_set_content(text, jsonb) to authenticated;

-- ============ STATISTIKY ============
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.require_role('admin', 'moderator', 'tester');
  select jsonb_build_object(
    'users_total', (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id and p.is_demo)),
    'users_new_7d', (select count(*) from auth.users u where u.created_at > now() - interval '7 days' and not exists (select 1 from public.profiles p where p.id = u.id and p.is_demo)),
    'profiles_total', (select count(*) from public.profiles where not is_demo),
    'profiles_demo', (select count(*) from public.profiles where is_demo),
    'profiles_hidden', (select count(*) from public.profiles where not show_in_grid),
    'profiles_verified', (select count(*) from public.profiles where verified),
    'online_now', (select count(*) from public.profiles where not is_demo and last_active > now() - interval '5 minutes'),
    'active_24h', (select count(*) from public.profiles where not is_demo and last_active > now() - interval '24 hours'),
    'active_7d', (select count(*) from public.profiles where not is_demo and last_active > now() - interval '7 days'),
    'matches_total', (select count(*) from public.matches),
    'matches_7d', (select count(*) from public.matches where created_at > now() - interval '7 days'),
    'messages_24h', (select count(*) from public.messages where created_at > now() - interval '24 hours'),
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'taps_7d', (select count(*) from public.taps where created_at > now() - interval '7 days'),
    'events_upcoming', (select count(*) from public.events where published and starts_at > now()),
    'tickets_upcoming', (select coalesce(sum(t.qty), 0) from public.tickets t join public.events e on e.id = t.event_id where t.status <> 'cancelled' and e.starts_at > now()),
    'tickets_unpaid', (select coalesce(sum(t.qty), 0) from public.tickets t join public.events e on e.id = t.event_id where t.status = 'reserved' and e.starts_at > now()),
    'checked_in_30d', (select coalesce(sum(qty), 0) from public.tickets where status = 'checked_in' and checked_in_at > now() - interval '30 days'),
    'revenue_30d', (select coalesce(sum(total_czk), 0) from public.tickets where status = 'checked_in' and checked_in_at > now() - interval '30 days'),
    'reports_open', (select count(*) from public.reports where resolved_at is null),
    'plans', (select jsonb_object_agg(plan, n) from (select plan, count(*) n from public.members group by plan) x),
    'staff', (select count(*) from public.members where roles <> '{}'),
    'signups_14d', (select jsonb_agg(jsonb_build_object('day', d::date, 'n',
        (select count(*) from auth.users u where (u.created_at at time zone 'Europe/Prague')::date = d::date
           and not exists (select 1 from public.profiles p where p.id = u.id and p.is_demo))) order by d)
      from generate_series((now() at time zone 'Europe/Prague')::date - 13, (now() at time zone 'Europe/Prague')::date, interval '1 day') d)
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

-- ============ NÁSTROJE PRO TESTERY ============
create or replace function public.tester_set_my_plan(p_plan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role('admin', 'tester');
  if p_plan not in ('free', 'adfree', 'plus') then raise exception 'Neplatný tarif.'; end if;
  update public.members set plan = p_plan, plan_until = null where user_id = auth.uid();
  perform private.audit('tester.plan', 'member', auth.uid()::text, 'Tester si přepnul tarif na ' || p_plan);
end $$;
revoke execute on function public.tester_set_my_plan(text) from public, anon;
grant execute on function public.tester_set_my_plan(text) to authenticated;

create or replace function private.random_prague_location(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.locations (user_id, lat, lng)
  values (p_user, 50.0755 + (random() - 0.5) * 0.07, 14.4378 + (random() - 0.5) * 0.11)
  on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now();
$$;
revoke execute on function private.random_prague_location(uuid) from public, anon, authenticated;

-- testovací účet (přihlásit se jím jde, je označený is_test)
create or replace function public.tester_create_account(p_email text, p_password text, p_name text, p_age int default 28)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid; e text := lower(trim(p_email));
begin
  perform private.require_role('admin', 'tester');
  if p_age < 18 or p_age > 99 then raise exception 'Věk musí být 18 až 99.'; end if;
  perform public.test_signup(e, p_password);
  select id into uid from auth.users where email = e;
  update public.members set is_test = true where user_id = uid;
  insert into public.profiles (id, display_name, birthdate, bio, looking_for)
  values (uid, left(coalesce(nullif(trim(p_name), ''), split_part(e, '@', 1)), 30), (current_date - make_interval(years => p_age, days => 40))::date,
          'Testovací účet.', '{date,friends}');
  perform private.random_prague_location(uid);
  perform private.audit('tester.create_account', 'member', uid::text, 'Testovací účet ' || e);
  return uid;
end $$;
revoke execute on function public.tester_create_account(text, text, text, int) from public, anon;
grant execute on function public.tester_create_account(text, text, text, int) to authenticated;

-- ukázkový profil (nedá se do něj přihlásit; lajkuje zpět a odpovídá v chatu)
create or replace function public.tester_create_demo(p_name text, p_age int, p_bio text default '', p_position text default null,
  p_tribes text[] default '{}', p_looking text[] default '{date,friends}', p_tags text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := gen_random_uuid();
begin
  perform private.require_role('admin', 'tester');
  if coalesce(trim(p_name), '') = '' then raise exception 'Zadej jméno.'; end if;
  if p_age < 18 or p_age > 99 then raise exception 'Věk musí být 18 až 99.'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', 'demo.' || replace(uid::text, '-', '') || '@nexo.invalid',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}', '{"demo":true}', now(), now());
  insert into public.profiles (id, display_name, birthdate, bio, position, tribes, looking_for, tags, is_demo, last_active)
  values (uid, left(trim(p_name), 30), (current_date - make_interval(years => p_age, days => 40))::date, left(coalesce(p_bio, ''), 500),
          p_position, coalesce(p_tribes, '{}'), coalesce(nullif(p_looking, '{}'), '{date}'), coalesce(p_tags, '{}'), true, now());
  perform private.random_prague_location(uid);
  perform private.audit('tester.create_demo', 'profile', uid::text, 'Ukázkový profil ' || trim(p_name));
  return uid;
end $$;
revoke execute on function public.tester_create_demo(text, int, text, text, text[], text[], text[]) from public, anon;
grant execute on function public.tester_create_demo(text, int, text, text, text[], text[], text[]) to authenticated;

create or replace function public.tester_list()
returns table (user_id uuid, kind text, display_name text, email text, age int, created_at timestamptz, last_active timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin', 'tester');
  return query
    select u.id, case when p.is_demo then 'demo' else 'test' end, p.display_name,
      case when p.is_demo then null else u.email::text end, date_part('year', age(p.birthdate))::int, u.created_at, p.last_active
    from auth.users u left join public.profiles p on p.id = u.id left join public.members m on m.user_id = u.id
    where coalesce(p.is_demo, false) or coalesce(m.is_test, false)
    order by u.created_at desc;
end $$;
revoke execute on function public.tester_list() from public, anon;
grant execute on function public.tester_list() to authenticated;

create or replace function public.tester_delete(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text; ok boolean;
begin
  perform private.require_role('admin', 'tester');
  select coalesce(p.is_demo, false) or coalesce(m.is_test, false), p.display_name into ok, nm
  from auth.users u left join public.profiles p on p.id = u.id left join public.members m on m.user_id = u.id where u.id = p_user;
  if not coalesce(ok, false) then raise exception 'Smazat tady jde jen ukázkový nebo testovací účet.'; end if;
  if p_user = auth.uid() then raise exception 'Sám sebe smazat nemůžeš.'; end if;
  perform private.audit('tester.delete', 'member', p_user::text, 'Smazán ukázkový/testovací účet ' || coalesce(nm, ''));
  delete from auth.users where id = p_user;
end $$;
revoke execute on function public.tester_delete(uuid) from public, anon;
grant execute on function public.tester_delete(uuid) to authenticated;

-- vyčistit vlastní testovací stopy (swipy, matche, tapy, zprávy, vstupenky)
create or replace function public.tester_reset_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n_sw int; n_ma int; n_ta int; n_me int; n_ti int;
begin
  perform private.require_role('admin', 'tester');
  delete from public.swipes where swiper = me or target = me; get diagnostics n_sw = row_count;
  delete from public.matches where me in (user_a, user_b); get diagnostics n_ma = row_count;
  delete from public.taps where me in (from_id, to_id); get diagnostics n_ta = row_count;
  delete from public.messages where me in (sender, recipient); get diagnostics n_me = row_count;
  delete from public.tickets where user_id = me; get diagnostics n_ti = row_count;
  perform private.audit('tester.reset', 'member', me::text,
    format('Tester vyčistil svá data: %s swipů, %s matchů, %s tapů, %s zpráv, %s vstupenek', n_sw, n_ma, n_ta, n_me, n_ti));
  return jsonb_build_object('swipes', n_sw, 'matches', n_ma, 'taps', n_ta, 'messages', n_me, 'tickets', n_ti);
end $$;
revoke execute on function public.tester_reset_me() from public, anon;
grant execute on function public.tester_reset_me() to authenticated;

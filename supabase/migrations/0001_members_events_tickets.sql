-- NEXO: členové (tarif, číslo průkazu, admin), akce a vstupenky.
-- Platby zatím nejsou: placená vstupenka je "reserved" a platí se u vstupu (admin ji při odbavení označí jako zaplacenou).

-- ============ ČLENOVÉ ============
create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  member_no bigint generated always as identity unique,
  plan text not null default 'free' check (plan in ('free', 'adfree', 'plus')),
  plan_until timestamptz,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.is_admin from public.members m where m.user_id = auth.uid()), false);
$$;
revoke execute on function private.is_admin() from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;  -- pro anonyma vrací false (používá ho RLS u akcí)

-- aktuální tarif přihlášeného (vypršelé placené tarify = free)
create or replace function private.my_plan() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when m.plan_until is not null and m.plan_until < now() then 'free' else m.plan end
                   from public.members m where m.user_id = auth.uid()), 'free');
$$;
revoke execute on function private.my_plan() from public, anon;
grant execute on function private.my_plan() to authenticated;

drop policy if exists "členové – vlastní nebo admin" on public.members;
create policy "členové – vlastní nebo admin" on public.members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
drop policy if exists "členové – admin upravuje" on public.members;
create policy "členové – admin upravuje" on public.members for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- každý nový účet = člen
create or replace function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.members (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function private.on_new_user() from public, anon, authenticated;
drop trigger if exists nexo_on_new_user on auth.users;
create trigger nexo_on_new_user after insert on auth.users for each row execute function private.on_new_user();
insert into public.members (user_id) select id from auth.users on conflict do nothing;

-- ============ AKCE ============
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  venue text not null check (venue in ('heaven', 'pitch', 'nexo')),
  title text not null check (char_length(title) between 2 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default 'Party' check (char_length(category) between 1 and 40),
  starts_at timestamptz not null,
  ends_at timestamptz check (ends_at is null or ends_at > starts_at),
  price_czk int not null default 0 check (price_czk between 0 and 100000),
  capacity int check (capacity is null or capacity between 1 and 100000),
  members_only boolean not null default false,
  priority_until timestamptz,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists events_starts_at on public.events (starts_at);
alter table public.events enable row level security;

drop policy if exists "akce – zveřejněné vidí všichni" on public.events;
create policy "akce – zveřejněné vidí všichni" on public.events for select to anon, authenticated
  using (published or private.is_admin());
drop policy if exists "akce – admin vkládá" on public.events;
create policy "akce – admin vkládá" on public.events for insert to authenticated with check (private.is_admin());
drop policy if exists "akce – admin upravuje" on public.events;
create policy "akce – admin upravuje" on public.events for update to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists "akce – admin maže" on public.events;
create policy "akce – admin maže" on public.events for delete to authenticated using (private.is_admin());

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists events_touch on public.events;
create trigger events_touch before update on public.events for each row execute function private.touch_updated_at();

-- ============ VSTUPENKY ============
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  qty int not null check (qty between 1 and 4),
  unit_price int not null check (unit_price >= 0),
  total_czk int not null check (total_czk >= 0),
  status text not null default 'reserved' check (status in ('reserved', 'paid', 'cancelled', 'checked_in')),
  code text not null unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  cancelled_at timestamptz,
  checked_in_at timestamptz,
  checked_in_by uuid references auth.users(id) on delete set null
);
create unique index if not exists tickets_one_active on public.tickets (event_id, user_id) where status <> 'cancelled';
create index if not exists tickets_user on public.tickets (user_id);
alter table public.tickets enable row level security;

drop policy if exists "vstupenky – vlastní nebo admin" on public.tickets;
create policy "vstupenky – vlastní nebo admin" on public.tickets for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
drop policy if exists "vstupenky – admin upravuje" on public.tickets;
create policy "vstupenky – admin upravuje" on public.tickets for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- cena pro konkrétní tarif
create or replace function private.price_for(p_price int, p_venue text, p_plan text) returns int
language sql immutable set search_path = '' as $$
  select case when p_plan = 'plus' and p_price > 0
              then round(p_price * (case when p_venue = 'nexo' then 0.9 else 0.8 end))::int
              else p_price end;
$$;

-- Program (veřejný): akce + obsazenost + moje vstupenka + cena pro mě
create or replace function public.event_list(p_from timestamptz default now() - interval '6 hours', p_venue text default null, p_limit int default 100)
returns table (
  id uuid, venue text, title text, description text, category text, starts_at timestamptz, ends_at timestamptz,
  price_czk int, my_price int, capacity int, taken int, members_only boolean, priority_until timestamptz,
  my_ticket_id uuid, my_ticket_status text, my_ticket_qty int
) language sql stable security definer set search_path = '' as $$
  select e.id, e.venue, e.title, e.description, e.category, e.starts_at, e.ends_at,
    e.price_czk, private.price_for(e.price_czk, e.venue, private.my_plan()), e.capacity,
    coalesce((select sum(t.qty)::int from public.tickets t where t.event_id = e.id and t.status <> 'cancelled'), 0),
    e.members_only, e.priority_until,
    mt.id, mt.status, mt.qty
  from public.events e
  left join lateral (
    select t.id, t.status, t.qty from public.tickets t
    where t.event_id = e.id and t.user_id = auth.uid() and t.status <> 'cancelled' limit 1
  ) mt on true
  where e.published and e.starts_at >= p_from and (p_venue is null or e.venue = p_venue or (p_venue = 'pitch' and e.venue = 'nexo'))
  order by e.starts_at
  limit least(greatest(p_limit, 1), 300);
$$;
grant execute on function public.event_list(timestamptz, text, int) to anon, authenticated;

-- Rezervace vstupenky
create or replace function public.book_ticket(p_event uuid, p_qty int default 1)
returns public.tickets language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ev public.events; plan text := private.my_plan(); taken int; price int; t public.tickets; c text; b bytea; i int;
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'Pro rezervaci se přihlas.'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 4 then raise exception 'Najednou lze rezervovat 1 až 4 vstupenky.'; end if;
  select * into ev from public.events where id = p_event for update;
  if not found or not ev.published then raise exception 'Akce neexistuje.'; end if;
  if ev.starts_at < now() then raise exception 'Akce už začala.'; end if;
  if ev.members_only and plan <> 'plus' then raise exception 'Tahle akce je jen pro členy NEXO+.'; end if;
  if ev.priority_until is not null and ev.priority_until > now() and plan <> 'plus' then
    raise exception 'Registrace se pro nečleny otevře %.', to_char(ev.priority_until at time zone 'Europe/Prague', 'DD. MM. "v" HH24:MI');
  end if;
  if exists (select 1 from public.tickets where event_id = p_event and user_id = me and status <> 'cancelled') then
    raise exception 'Na tuhle akci už vstupenku máš.';
  end if;
  if ev.capacity is not null then
    select coalesce(sum(qty), 0) into taken from public.tickets where event_id = p_event and status <> 'cancelled';
    if taken + p_qty > ev.capacity then
      if ev.capacity - taken <= 0 then raise exception 'Vyprodáno.'; end if;
      raise exception 'Volných míst zbývá: %.', ev.capacity - taken;
    end if;
  end if;
  price := private.price_for(ev.price_czk, ev.venue, plan);
  loop
    b := extensions.gen_random_bytes(8); c := '';
    for i in 0..7 loop
      c := c || substr(abc, 1 + (get_byte(b, i) % 32), 1);
      if i = 3 then c := c || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.tickets where code = c);
  end loop;
  insert into public.tickets (event_id, user_id, qty, unit_price, total_czk, status, code, paid_at)
  values (p_event, me, p_qty, price, price * p_qty, case when price = 0 then 'paid' else 'reserved' end, c,
          case when price = 0 then now() end)
  returning * into t;
  return t;
end $$;
revoke execute on function public.book_ticket(uuid, int) from public, anon;
grant execute on function public.book_ticket(uuid, int) to authenticated;

-- Zrušení vlastní vstupenky (jen před začátkem akce a před odbavením)
create or replace function public.cancel_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tickets; ev public.events;
begin
  select * into t from public.tickets where id = p_ticket and user_id = auth.uid() for update;
  if not found then raise exception 'Vstupenka neexistuje.'; end if;
  if t.status not in ('reserved', 'paid') then raise exception 'Tuhle vstupenku už zrušit nejde.'; end if;
  select * into ev from public.events where id = t.event_id;
  if ev.starts_at < now() then raise exception 'Akce už začala.'; end if;
  update public.tickets set status = 'cancelled', cancelled_at = now() where id = p_ticket;
end $$;
revoke execute on function public.cancel_ticket(uuid) from public, anon;
grant execute on function public.cancel_ticket(uuid) to authenticated;

-- Moje vstupenky (s názvem akce)
create or replace function public.my_tickets()
returns table (id uuid, code text, status text, qty int, total_czk int, created_at timestamptz, paid_at timestamptz, checked_in_at timestamptz,
  event_id uuid, title text, venue text, starts_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.code, t.status, t.qty, t.total_czk, t.created_at, t.paid_at, t.checked_in_at, e.id, e.title, e.venue, e.starts_at
  from public.tickets t join public.events e on e.id = t.event_id
  where t.user_id = auth.uid()
  order by (e.starts_at < now() - interval '12 hours'), e.starts_at;
$$;
revoke execute on function public.my_tickets() from public, anon;
grant execute on function public.my_tickets() to authenticated;

-- Můj účet
create or replace function public.my_account()
returns table (user_id uuid, email text, member_no bigint, plan text, plan_until timestamptz, is_admin boolean, display_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, m.member_no, private.my_plan(), m.plan_until, m.is_admin, p.display_name, m.created_at
  from public.members m join auth.users u on u.id = m.user_id left join public.profiles p on p.id = m.user_id
  where m.user_id = auth.uid();
$$;
revoke execute on function public.my_account() from public, anon;
grant execute on function public.my_account() to authenticated;

-- ============ ADMINISTRACE ============
create or replace function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Jen pro administrátory.'; end if;
end $$;
revoke execute on function private.require_admin() from public, anon;
grant execute on function private.require_admin() to authenticated;

-- Odbavení u vstupu podle kódu (z QR nebo ručně)
create or replace function public.admin_check_in(p_code text, p_mark_paid boolean default false, p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text; t public.tickets; ev public.events; who text; mail text; result text;
begin
  perform private.require_admin();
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
  end if;
  return jsonb_build_object('result', result, 'code', t.code, 'ticket_id', t.id, 'status', t.status, 'qty', t.qty,
    'total_czk', t.total_czk, 'checked_in_at', t.checked_in_at, 'event_title', ev.title, 'event_venue', ev.venue,
    'event_starts_at', ev.starts_at, 'name', coalesce(who, split_part(mail, '@', 1)), 'email', mail);
end $$;
revoke execute on function public.admin_check_in(text, boolean, boolean) from public, anon;
grant execute on function public.admin_check_in(text, boolean, boolean) to authenticated;

-- Vstupenky na akci (pro admina)
create or replace function public.admin_event_tickets(p_event uuid)
returns table (id uuid, code text, status text, qty int, total_czk int, created_at timestamptz, paid_at timestamptz, checked_in_at timestamptz,
  user_id uuid, name text, email text, member_no bigint, plan text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select t.id, t.code, t.status, t.qty, t.total_czk, t.created_at, t.paid_at, t.checked_in_at,
      t.user_id, coalesce(p.display_name, split_part(u.email::text, '@', 1)), u.email::text, m.member_no, m.plan
    from public.tickets t join auth.users u on u.id = t.user_id
    left join public.profiles p on p.id = t.user_id left join public.members m on m.user_id = t.user_id
    where t.event_id = p_event order by t.created_at;
end $$;
revoke execute on function public.admin_event_tickets(uuid) from public, anon;
grant execute on function public.admin_event_tickets(uuid) to authenticated;

-- Změna stavu vstupenky adminem
create or replace function public.admin_set_ticket(p_ticket uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_status not in ('reserved', 'paid', 'cancelled', 'checked_in') then raise exception 'Neplatný stav.'; end if;
  update public.tickets set status = p_status,
    paid_at = case when p_status in ('paid', 'checked_in') then coalesce(paid_at, now()) when p_status = 'reserved' then null else paid_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else null end,
    checked_in_at = case when p_status = 'checked_in' then coalesce(checked_in_at, now()) else null end,
    checked_in_by = case when p_status = 'checked_in' then coalesce(checked_in_by, auth.uid()) else null end
  where id = p_ticket;
  if not found then raise exception 'Vstupenka neexistuje.'; end if;
end $$;
revoke execute on function public.admin_set_ticket(uuid, text) from public, anon;
grant execute on function public.admin_set_ticket(uuid, text) to authenticated;

-- Přehled akcí pro admina (včetně nezveřejněných a minulých) se statistikou
create or replace function public.admin_events(p_past boolean default false)
returns table (id uuid, venue text, title text, description text, category text, starts_at timestamptz, ends_at timestamptz,
  price_czk int, capacity int, members_only boolean, priority_until timestamptz, published boolean,
  reserved int, paid int, checked_in int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select e.id, e.venue, e.title, e.description, e.category, e.starts_at, e.ends_at, e.price_czk, e.capacity,
      e.members_only, e.priority_until, e.published,
      coalesce(sum(t.qty) filter (where t.status = 'reserved'), 0)::int,
      coalesce(sum(t.qty) filter (where t.status = 'paid'), 0)::int,
      coalesce(sum(t.qty) filter (where t.status = 'checked_in'), 0)::int
    from public.events e left join public.tickets t on t.event_id = e.id
    where p_past or e.starts_at >= now() - interval '12 hours'
    group by e.id
    order by case when p_past then -extract(epoch from e.starts_at) else extract(epoch from e.starts_at) end;
end $$;
revoke execute on function public.admin_events(boolean) from public, anon;
grant execute on function public.admin_events(boolean) to authenticated;

-- Členové pro admina
create or replace function public.admin_members(p_search text default '')
returns table (user_id uuid, email text, display_name text, member_no bigint, plan text, plan_until timestamptz, is_admin boolean,
  created_at timestamptz, is_demo boolean, reports int, tickets int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select m.user_id, u.email::text, p.display_name, m.member_no, m.plan, m.plan_until, m.is_admin, m.created_at,
      coalesce(p.is_demo, false),
      (select count(*)::int from public.reports r where r.reported = m.user_id),
      (select count(*)::int from public.tickets t where t.user_id = m.user_id and t.status <> 'cancelled')
    from public.members m join auth.users u on u.id = m.user_id left join public.profiles p on p.id = m.user_id
    where coalesce(p_search, '') = '' or u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%'
      or m.member_no::text = p_search
    order by m.created_at desc
    limit 200;
end $$;
revoke execute on function public.admin_members(text) from public, anon;
grant execute on function public.admin_members(text) to authenticated;

create or replace function public.admin_set_member(p_user uuid, p_plan text, p_plan_until timestamptz, p_admin boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_plan not in ('free', 'adfree', 'plus') then raise exception 'Neplatný tarif.'; end if;
  if p_user = auth.uid() and not p_admin then raise exception 'Sám sobě admina odebrat nemůžeš.'; end if;
  update public.members set plan = p_plan, plan_until = p_plan_until, is_admin = p_admin where user_id = p_user;
  if not found then raise exception 'Člen neexistuje.'; end if;
end $$;
revoke execute on function public.admin_set_member(uuid, text, timestamptz, boolean) from public, anon;
grant execute on function public.admin_set_member(uuid, text, timestamptz, boolean) to authenticated;

-- Nahlášené profily
create or replace function public.admin_reports()
returns table (id bigint, created_at timestamptz, reason text, details text,
  reported uuid, reported_name text, reported_email text, reported_hidden boolean, reporter_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select r.id, r.created_at, r.reason, r.details, r.reported, rp.display_name, ru.email::text, not coalesce(rp.show_in_grid, true),
      coalesce(pp.display_name, 'Neznámý')
    from public.reports r
    left join public.profiles rp on rp.id = r.reported left join auth.users ru on ru.id = r.reported
    left join public.profiles pp on pp.id = r.reporter
    order by r.created_at desc limit 300;
end $$;
revoke execute on function public.admin_reports() from public, anon;
grant execute on function public.admin_reports() to authenticated;

create or replace function public.admin_hide_profile(p_user uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.profiles set show_in_grid = not p_hidden where id = p_user;
end $$;
revoke execute on function public.admin_hide_profile(uuid, boolean) from public, anon;
grant execute on function public.admin_hide_profile(uuid, boolean) to authenticated;

create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_user = auth.uid() then raise exception 'Sám sebe smazat nemůžeš.'; end if;
  delete from auth.users where id = p_user;
end $$;
revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

grant select on public.members, public.events, public.tickets to authenticated;
grant select on public.events to anon;
grant insert, update, delete on public.events to authenticated;
grant update on public.members, public.tickets to authenticated;

-- ============ PRVNÍ PROGRAM (jen pokud je prázdný) ============
insert into public.events (venue, title, description, category, starts_at, price_czk, capacity, members_only, priority_until)
select v.venue, v.title, v.description, v.category,
       (date_trunc('day', now() at time zone 'Europe/Prague') + v.d * interval '1 day' + v.t::interval) at time zone 'Europe/Prague',
       v.price, v.cap, v.mo,
       case when v.prio then (date_trunc('day', now() at time zone 'Europe/Prague') + (v.d - 7) * interval '1 day' + interval '12 hours') at time zone 'Europe/Prague' end
from (values
  ('pitch', 'Speed Dating 25–35', '8 minut, 10 rande, jeden večer. Moderuje tým NEXO.', 'Speed dating', 2, time '19:00', 190, 30, false, false),
  ('pitch', 'Drag Bingo s Lady Vltava', 'Bingo, glitter a nejlepší hlášky v Praze.', 'Drag show', 4, time '20:00', 150, 80, false, false),
  ('heaven', 'NEXO Night', 'Hlavní noc s rezidentními DJs a světelnou show.', 'Party', 6, time '22:00', 250, 400, false, false),
  ('pitch', 'Komunitní večer: Coming out stories', 'Bezpečný prostor pro sdílení příběhů. Vstup zdarma.', 'Komunita', 8, time '18:30', 0, 60, false, false),
  ('heaven', 'Black Room', 'Uzavřená noc jen pro členy NEXO+. Dress code: černá.', 'Party', 13, time '23:00', 300, 200, true, false),
  ('pitch', 'Speed Dating 35+', 'Seznamovací večer pro zralejší ročníky.', 'Speed dating', 15, time '19:00', 190, 24, false, false),
  ('heaven', 'Pop Divas Night', 'Celou noc největší popové hity. Karaoke stage od půlnoci.', 'Party', 20, time '22:00', 250, 400, false, false),
  ('nexo', 'NEXO Gala', 'Velký večer celé komunity. Členové NEXO+ mají týden přednost.', 'Speciální večer', 27, time '20:00', 590, 250, false, true)
) as v(venue, title, description, category, d, t, price, cap, mo, prio)
where not exists (select 1 from public.events);

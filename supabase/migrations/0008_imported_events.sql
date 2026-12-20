-- Akce převzaté automaticky z webů podniků (Heaven, The Pitch, Friends).
-- Import běží na serveru (deploy/import_events.py, spouští ho deploy/update.sh), zapisuje přes private.import_events().

alter table public.events add column if not exists source text check (source is null or source in ('heaven', 'pitch', 'friends'));
alter table public.events add column if not exists source_url text;
alter table public.events add column if not exists image_url text check (image_url is null or image_url ~ '^https://');
alter table public.events add column if not exists bookable boolean not null default true;
alter table public.events add column if not exists price_note text check (price_note is null or char_length(price_note) <= 120);
alter table public.events add column if not exists source_seen_at timestamptz;
create unique index if not exists events_source_url on public.events (source_url) where source_url is not null;

-- Na převzaté akce se vstupenky kupují u podniku, ne přes NEXO (správce to může u akce změnit).
create or replace function private.ticket_bookable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.events e where e.id = new.event_id and not e.bookable) then
    raise exception 'Na tuhle akci se vstupenky kupují přímo u podniku.';
  end if;
  return new;
end $$;
drop trigger if exists ticket_bookable on public.tickets;
create trigger ticket_bookable before insert on public.tickets for each row execute function private.ticket_bookable();

-- Záznam každého stahování, ať je v administraci vidět, jestli import funguje.
create table if not exists public.import_runs (
  id bigint generated always as identity primary key,
  source text not null,
  ran_at timestamptz not null default now(),
  ok boolean not null,
  found int not null default 0,
  created int not null default 0,
  updated int not null default 0,
  hidden int not null default 0,
  message text not null default ''
);
alter table public.import_runs enable row level security;  -- čte se jen přes admin_import_status()
create index if not exists import_runs_source on public.import_runs (source, ran_at desc);

-- Uložení jednoho běhu importu. p_items: [{url, title, starts_at, ends_at, description, image, price_note, category}]
create or replace function private.import_events(p_source text, p_ok boolean, p_items jsonb, p_message text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it jsonb; n_new int := 0; n_upd int := 0; n_hide int := 0; t0 timestamptz := now(); was_new boolean;
begin
  if p_source not in ('heaven', 'pitch', 'friends') then raise exception 'Neznámý zdroj %', p_source; end if;
  if p_ok then
    for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      continue when coalesce(it->>'url', '') !~ '^https://' or coalesce(it->>'title', '') = '' or (it->>'starts_at') is null;
      insert into public.events as e (venue, title, description, category, starts_at, ends_at, price_czk, bookable,
          price_note, image_url, source, source_url, source_seen_at, published)
        values (p_source, left(it->>'title', 120), left(coalesce(it->>'description', ''), 2000), left(coalesce(nullif(it->>'category', ''), 'Akce'), 40),
          (it->>'starts_at')::timestamptz,
          case when (it->>'ends_at')::timestamptz > (it->>'starts_at')::timestamptz then (it->>'ends_at')::timestamptz end,
          0, false, left(nullif(it->>'price_note', ''), 120),
          case when it->>'image' ~ '^https://' then it->>'image' end,
          p_source, it->>'url', t0, true)
      on conflict (source_url) where source_url is not null do update set
        title = excluded.title, description = excluded.description, starts_at = excluded.starts_at, ends_at = excluded.ends_at,
        price_note = excluded.price_note, image_url = coalesce(excluded.image_url, e.image_url), source_seen_at = t0, updated_at = now()
        -- published, bookable, cena a kapacita zůstávají, jak je nastavil správce
      returning (xmax = 0) into was_new;
      if was_new then n_new := n_new + 1; else n_upd := n_upd + 1; end if;
    end loop;
    -- Budoucí akce, které z webu podniku zmizely, skrýt (jen když tenhle běh něco našel, aby výpadek webu nic nesmazal).
    if n_new + n_upd > 0 then
      update public.events set published = false, updated_at = now()
        where source = p_source and published and starts_at > now() and (source_seen_at is null or source_seen_at < t0)
          and not exists (select 1 from public.tickets t where t.event_id = events.id and t.status <> 'cancelled');
      get diagnostics n_hide = row_count;
    end if;
  end if;
  insert into public.import_runs (source, ok, found, created, updated, hidden, message)
    values (p_source, p_ok, jsonb_array_length(coalesce(p_items, '[]'::jsonb)), n_new, n_upd, n_hide, left(coalesce(p_message, ''), 500));
  delete from public.import_runs where ran_at < now() - interval '30 days';
  return jsonb_build_object('created', n_new, 'updated', n_upd, 'hidden', n_hide);
end $$;
revoke execute on function private.import_events(text, boolean, jsonb, text) from public, anon, authenticated;

-- Stav importu pro administraci: poslední běh každého zdroje.
create or replace function public.admin_import_status()
returns table (source text, ran_at timestamptz, ok boolean, found int, created int, updated int, hidden int, message text, upcoming int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin');
  return query
    select s.src, r.ran_at, r.ok, r.found, r.created, r.updated, r.hidden, r.message,
      (select count(*)::int from public.events e where e.source = s.src and e.published and e.starts_at > now())
    from unnest(array['heaven', 'pitch', 'friends']) as s(src)
    left join lateral (select * from public.import_runs x where x.source = s.src order by x.ran_at desc limit 1) r on true;
end $$;
revoke execute on function public.admin_import_status() from public, anon;
grant execute on function public.admin_import_status() to authenticated;

-- Program na webu: navíc odkaz, obrázek a jestli jde rezervovat přes NEXO.
drop function if exists public.event_list(timestamptz, text, int);
create function public.event_list(p_from timestamptz default now() - interval '6 hours', p_venue text default null, p_limit int default 100)
returns table (
  id uuid, venue text, title text, description text, category text, starts_at timestamptz, ends_at timestamptz,
  price_czk int, my_price int, capacity int, taken int, members_only boolean, priority_until timestamptz,
  my_ticket_id uuid, my_ticket_status text, my_ticket_qty int,
  bookable boolean, source_url text, image_url text, price_note text
) language sql stable security definer set search_path = '' as $$
  select e.id, e.venue, e.title, e.description, e.category, e.starts_at, e.ends_at,
    e.price_czk, private.price_for(e.price_czk, e.venue, private.my_plan()), e.capacity,
    coalesce((select sum(t.qty)::int from public.tickets t where t.event_id = e.id and t.status <> 'cancelled'), 0),
    e.members_only, e.priority_until,
    mt.id, mt.status, mt.qty,
    e.bookable, e.source_url, e.image_url, e.price_note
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

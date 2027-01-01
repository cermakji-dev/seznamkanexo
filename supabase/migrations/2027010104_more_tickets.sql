-- Vstupenky jde dokupovat. Výhody Queero+ (sleva, přednost, akce jen pro členy) platí jen na jednu vstupenku na akci,
-- další jsou za plnou cenu. Bez Queero+ stojí každá stejně.
drop index if exists public.tickets_one_active;
create index if not exists tickets_event_user on public.tickets (event_id, user_id) where status <> 'cancelled';

create or replace function public.book_ticket(p_event uuid, p_qty int default 1)
returns public.tickets language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ev public.events; plan text := private.my_plan(); taken int; mine int; total int; t public.tickets; c text; b bytea; i int;
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'Pro rezervaci se přihlas.'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 4 then raise exception 'Najednou lze rezervovat 1 až 4 vstupenky.'; end if;
  -- Zámek akce drží i součet mých vstupenek, dvě souběžné objednávky slevu nezdvojí.
  select * into ev from public.events where id = p_event for update;
  if not found or not ev.published then raise exception 'Akce neexistuje.'; end if;
  if ev.starts_at < now() then raise exception 'Akce už začala.'; end if;
  if ev.members_only and plan <> 'plus' then raise exception 'Tahle akce je jen pro členy Queero+.'; end if;
  if ev.priority_until is not null and ev.priority_until > now() and plan <> 'plus' then
    raise exception 'Registrace se pro nečleny otevře %.', to_char(ev.priority_until at time zone 'Europe/Prague', 'DD. MM. "v" HH24:MI');
  end if;
  select coalesce(sum(qty), 0) into mine from public.tickets where event_id = p_event and user_id = me and status <> 'cancelled';
  if mine + p_qty > 8 then raise exception 'Na jednu akci můžeš mít nejvýš 8 vstupenek.'; end if;
  if (ev.members_only or coalesce(ev.priority_until > now(), false)) and mine + p_qty > 1 then
    raise exception 'Členská výhoda platí jen na jednu vstupenku.';
  end if;
  if ev.capacity is not null then
    select coalesce(sum(qty), 0) into taken from public.tickets where event_id = p_event and status <> 'cancelled';
    if taken + p_qty > ev.capacity then
      if ev.capacity - taken <= 0 then raise exception 'Vyprodáno.'; end if;
      raise exception 'Volných míst zbývá: %.', ev.capacity - taken;
    end if;
  end if;
  total := ev.price_czk * p_qty;
  -- Sleva jen na jednu vstupenku, a jen pokud ji na téhle akci ještě nemám.
  if not exists (select 1 from public.tickets where event_id = p_event and user_id = me and status <> 'cancelled' and total_czk < ev.price_czk * qty) then
    total := total - ev.price_czk + private.price_for(ev.price_czk, ev.venue, plan);
  end if;
  loop
    b := extensions.gen_random_bytes(8); c := '';
    for i in 0..7 loop
      c := c || substr(abc, 1 + (get_byte(b, i) % 32), 1);
      if i = 3 then c := c || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.tickets where code = c);
  end loop;
  insert into public.tickets (event_id, user_id, qty, unit_price, total_czk, status, code, paid_at)
  values (p_event, me, p_qty, ev.price_czk, total, case when total = 0 then 'paid' else 'reserved' end, c,
          case when total = 0 then now() end)
  returning * into t;
  return t;
end $$;

-- Program: moje vstupenky se sčítají a po využité slevě se ukazuje plná cena.
do $$
declare def text := pg_get_functiondef('public.event_list(timestamptz,text,int)'::regprocedure); before text;
begin
  before := def;
  def := replace(def, 'private.price_for(e.price_czk, e.venue, private.my_plan())',
    'case when mt.discounted then e.price_czk else private.price_for(e.price_czk, e.venue, private.my_plan()) end');
  if def = before then raise exception 'event_list: cena nenalezena'; end if;
  before := def;
  def := regexp_replace(def, 'select t\.id, t\.status, t\.qty from public\.tickets t.*?limit 1',
    $q$select (array_agg(t.id order by t.created_at))[1] as id,
      (array_agg(t.status order by (t.status = 'reserved') desc, t.created_at))[1] as status,
      sum(t.qty)::int as qty, bool_or(t.total_czk < e.price_czk * t.qty) as discounted
    from public.tickets t where t.event_id = e.id and t.user_id = auth.uid() and t.status <> 'cancelled'$q$);
  if def = before then raise exception 'event_list: moje vstupenka nenalezena'; end if;
  execute def;
end $$;

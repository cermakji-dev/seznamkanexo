-- Prodej vstupenky u dveří na e-mail Queero účtu. Platbu vybírá obsluha na místě, tady se jen zapisuje.
-- Akce převzaté z webu podniku nejde rezervovat online, u dveří je ale prodat lze.
create or replace function private.ticket_bookable() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('queero.door_sale', true), '') <> '1'
     and exists (select 1 from public.events e where e.id = new.event_id and not e.bookable) then
    raise exception 'Vstupenky na tuhle akci prodává podnik.';
  end if;
  return new;
end $$;

-- p_confirm = false jen ukáže, komu a za kolik. p_unit_price platí jen u akcí bez ceny.
create or replace function public.door_sell(p_event uuid, p_email text, p_qty int default 1, p_confirm boolean default false,
  p_check_in boolean default true, p_unit_price int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ev public.events; buyer uuid; mail text; who text; m public.members; plan text; unit int; total int; mine int; taken int;
  pending text; t public.tickets; c text; b bytea; i int;
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  perform private.require_role('admin', 'tester', 'door');
  if p_qty is null or p_qty < 1 or p_qty > 4 then raise exception 'Najednou lze prodat 1 až 4 vstupenky.'; end if;
  select * into ev from public.events where id = p_event for update;
  if not found or not ev.published then raise exception 'Akce neexistuje.'; end if;
  select u.id, u.email::text into buyer, mail from auth.users u where lower(u.email::text) = lower(trim(p_email));
  if buyer is null then raise exception 'K tomuhle e-mailu není žádný účet.'; end if;
  select * into m from public.members where user_id = buyer;
  plan := case when m.plan is null or m.plan_until < now() then 'free' else m.plan end;
  if ev.members_only and plan <> 'plus' then raise exception 'Tahle akce je jen pro členy Queero+.'; end if;
  select coalesce(display_name, split_part(mail, '@', 1)) into who from public.profiles where id = buyer;
  select coalesce(sum(qty), 0), max(code) filter (where status in ('reserved', 'paid')) into mine, pending
    from public.tickets where event_id = p_event and user_id = buyer and status <> 'cancelled';
  if mine + p_qty > 8 then raise exception 'Na jednu akci může mít účet nejvýš 8 vstupenek.'; end if;
  if ev.members_only and mine + p_qty > 1 then raise exception 'Na akci pro členy je jen jedna vstupenka na účet.'; end if;
  if ev.capacity is not null then
    select coalesce(sum(qty), 0) into taken from public.tickets where event_id = p_event and status <> 'cancelled';
    if taken + p_qty > ev.capacity then raise exception 'Volných míst zbývá: %.', greatest(ev.capacity - taken, 0); end if;
  end if;
  unit := ev.price_czk;
  if unit = 0 and p_unit_price is not null then
    if p_unit_price not between 0 and 10000 then raise exception 'Neplatná cena.'; end if;
    unit := p_unit_price;
  end if;
  total := unit * p_qty;
  if not exists (select 1 from public.tickets where event_id = p_event and user_id = buyer and status <> 'cancelled' and total_czk < unit_price * qty) then
    total := total - unit + private.price_for(unit, ev.venue, plan);
  end if;
  if not p_confirm then
    return jsonb_build_object('name', coalesce(who, split_part(mail, '@', 1)), 'email', mail, 'plan', plan, 'total', total,
      'unit', unit, 'has', mine, 'pending_code', pending);
  end if;
  loop
    b := extensions.gen_random_bytes(8); c := '';
    for i in 0..7 loop
      c := c || substr(abc, 1 + (get_byte(b, i) % 32), 1);
      if i = 3 then c := c || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.tickets where code = c);
  end loop;
  perform set_config('queero.door_sale', '1', true);
  insert into public.tickets (event_id, user_id, qty, unit_price, total_czk, status, code, paid_at, checked_in_at, checked_in_by)
  values (p_event, buyer, p_qty, unit, total, case when p_check_in then 'checked_in' else 'paid' end, c, now(),
          case when p_check_in then now() end, case when p_check_in then auth.uid() end)
  returning * into t;
  perform set_config('queero.door_sale', '', true);
  perform private.audit('ticket.door_sale', 'ticket', t.id::text, 'Prodej u dveří: ' || p_qty || '× ' || ev.title || ' pro ' || mail,
    jsonb_build_object('částka', total));
  return jsonb_build_object('name', coalesce(who, split_part(mail, '@', 1)), 'email', mail, 'total', total, 'code', c, 'checked_in', p_check_in);
end $$;
revoke all on function public.door_sell(uuid, text, int, boolean, boolean, int) from public, anon;
grant execute on function public.door_sell(uuid, text, int, boolean, boolean, int) to authenticated;

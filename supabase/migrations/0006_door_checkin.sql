-- Kontrola vstupenek jako samostatná aplikace /vstup/ a nová role „door“ (Vstup):
-- obsluha u dveří smí jen odbavovat, do administrace nevidí.

-- ============ ROLE ============
alter table public.members drop constraint if exists members_roles_check;
alter table public.members add constraint members_roles_check check (roles <@ array['admin', 'moderator', 'tester', 'door']::text[]);

create or replace function public.admin_set_member(p_user uuid, p_plan text, p_plan_until timestamptz, p_roles text[])
returns void language plpgsql security definer set search_path = '' as $$
declare prev public.members; mail text;
begin
  perform private.require_role('admin');
  if p_plan not in ('free', 'adfree', 'plus') then raise exception 'Neplatný tarif.'; end if;
  if not (coalesce(p_roles, '{}') <@ array['admin', 'moderator', 'tester', 'door']::text[]) then raise exception 'Neplatná role.'; end if;
  if p_user = auth.uid() and not ('admin' = any(coalesce(p_roles, '{}'))) then raise exception 'Sám sobě správce odebrat nemůžeš.'; end if;
  select * into prev from public.members where user_id = p_user;
  if not found then raise exception 'Člen neexistuje.'; end if;
  update public.members set plan = p_plan, plan_until = p_plan_until, roles = coalesce(p_roles, '{}') where user_id = p_user;
  select email::text into mail from auth.users where id = p_user;
  perform private.audit('member.update', 'member', p_user::text,
    'Člen ' || mail || ': tarif ' || prev.plan || ' → ' || p_plan || ', role [' || array_to_string(prev.roles, ', ') || '] → [' || array_to_string(coalesce(p_roles, '{}'), ', ') || ']',
    jsonb_build_object('plan_until', p_plan_until));
end $$;

-- ============ ODBAVENÍ ============
-- Stejná logika jako dřív, navíc smí role „door“ a vrací event_id (kontrola, že vstupenka je na správnou akci).
create or replace function public.admin_check_in(p_code text, p_mark_paid boolean default false, p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text; t public.tickets; ev public.events; who text; mail text; result text;
begin
  perform private.require_role('admin', 'tester', 'door');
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
    'total_czk', t.total_czk, 'checked_in_at', t.checked_in_at, 'event_id', ev.id, 'event_title', ev.title, 'event_venue', ev.venue,
    'event_starts_at', ev.starts_at, 'name', coalesce(who, split_part(mail, '@', 1)), 'email', mail);
end $$;

-- Akce pro obsluhu u dveří: co běží nebo začne v nejbližších dnech, s počty lidí.
create or replace function public.door_events()
returns table (id uuid, title text, venue text, starts_at timestamptz, capacity int,
  booked int, checked_in int, unpaid int, unpaid_czk int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin', 'tester', 'door');
  return query
    select e.id, e.title, e.venue, e.starts_at, e.capacity,
      coalesce(sum(t.qty) filter (where t.status <> 'cancelled'), 0)::int,
      coalesce(sum(t.qty) filter (where t.status = 'checked_in'), 0)::int,
      coalesce(sum(t.qty) filter (where t.status = 'reserved'), 0)::int,
      coalesce(sum(t.total_czk) filter (where t.status = 'reserved'), 0)::int
    from public.events e
    left join public.tickets t on t.event_id = e.id
    where e.starts_at > now() - interval '14 hours' and e.starts_at < now() + interval '7 days'
    group by e.id
    order by e.starts_at;
end $$;

-- Vstupenky jedné akce pro seznam u dveří (hledání podle jména, e-mailu nebo kódu).
create or replace function public.door_tickets(p_event uuid, p_search text default '')
returns table (id uuid, code text, status text, qty int, total_czk int, name text, email text, checked_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || lower(trim(coalesce(p_search, ''))) || '%';
begin
  perform private.require_role('admin', 'tester', 'door');
  return query
    select t.id, t.code, t.status, t.qty, t.total_czk,
      coalesce(p.display_name, split_part(u.email::text, '@', 1)), u.email::text, t.checked_in_at, t.created_at
    from public.tickets t
    left join public.profiles p on p.id = t.user_id
    left join auth.users u on u.id = t.user_id
    where t.event_id = p_event and t.status <> 'cancelled'
      and (q = '%%' or lower(coalesce(p.display_name, '')) like q or lower(u.email::text) like q
           or lower(replace(t.code, '-', '')) like replace(q, '-', ''))
    order by (t.status = 'checked_in'), t.checked_in_at desc nulls last, lower(coalesce(p.display_name, u.email::text))
    limit 300;
end $$;

revoke execute on function public.admin_set_member(uuid, text, timestamptz, text[]), public.admin_check_in(text, boolean, boolean),
  public.door_events(), public.door_tickets(uuid, text) from public, anon;
grant execute on function public.admin_set_member(uuid, text, timestamptz, text[]), public.admin_check_in(text, boolean, boolean),
  public.door_events(), public.door_tickets(uuid, text) to authenticated;

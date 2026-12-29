-- Karta Členové ukazuje jen ručně vybrané lidi z karty Seznamka (a vždy správce a obsluhu).
-- Hledání v Členech dál najde kterýkoli účet. Nic se nemaže.
alter table public.members add column if not exists listed boolean not null default false;

create or replace function public.admin_members(p_search text default '')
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
    where case when coalesce(p_search, '') = '' then m.listed or m.roles <> '{}'
      else u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%' or m.member_no::text = p_search end
    order by (m.roles <> '{}') desc, m.created_at desc
    limit 300;
end $$;
revoke execute on function public.admin_members(text) from public, anon;
grant execute on function public.admin_members(text) to authenticated;

create or replace function public.admin_listed_members() returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin');
  return coalesce((select array_agg(user_id) from public.members where listed), '{}');
end $$;
revoke execute on function public.admin_listed_members() from public, anon;
grant execute on function public.admin_listed_members() to authenticated;

create or replace function public.admin_set_listed(p_user uuid, p_listed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  perform private.require_role('admin');
  update public.members set listed = p_listed where user_id = p_user;
  if not found then raise exception 'Účet neexistuje.'; end if;
  select display_name into nm from public.profiles where id = p_user;
  perform private.audit(case when p_listed then 'member.list' else 'member.unlist' end, 'member', p_user::text,
    case when p_listed then 'Přidán do členů: ' else 'Odebrán z členů: ' end || coalesce(nm, p_user::text));
end $$;
revoke execute on function public.admin_set_listed(uuid, boolean) from public, anon;
grant execute on function public.admin_set_listed(uuid, boolean) to authenticated;

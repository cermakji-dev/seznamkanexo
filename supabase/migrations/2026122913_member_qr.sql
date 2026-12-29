-- Členský QR kód: náhodný (z členského čísla se nedá odvodit), ověřuje ho obsluha na /vstup/.
alter table public.members add column if not exists card_code text not null
  default upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
create unique index if not exists members_card_code on public.members(card_code);

create or replace function public.my_card() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', 'QUEERO-M:' || m.card_code, 'member_no', m.member_no, 'plan', private.my_plan(),
    'name', coalesce(p.display_name, split_part(u.email::text, '@', 1)))
  from public.members m join auth.users u on u.id = m.user_id left join public.profiles p on p.id = m.user_id
  where m.user_id = auth.uid();
$$;
revoke execute on function public.my_card() from public, anon;
grant execute on function public.my_card() to authenticated;

create or replace function public.door_member(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c text; m public.members; who text; plan text;
begin
  perform private.require_role('admin', 'tester', 'door');
  c := upper(regexp_replace(coalesce(p_code, ''), '^\s*QUEERO-M:|[^A-Za-z0-9]', '', 'gi'));
  select * into m from public.members where card_code = c;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  select coalesce(p.display_name, split_part(u.email::text, '@', 1)) into who
    from auth.users u left join public.profiles p on p.id = u.id where u.id = m.user_id;
  plan := case when m.plan_until is not null and m.plan_until < now() then 'free' else m.plan end;
  return jsonb_build_object('result', 'member', 'name', who, 'member_no', m.member_no, 'plan', plan, 'plan_until', m.plan_until,
    -- vstupenky člena na akce, které běží nebo brzy začnou
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'qty', t.qty, 'status', t.status, 'title', e.title, 'starts_at', e.starts_at) order by e.starts_at)
      from public.tickets t join public.events e on e.id = t.event_id
      where t.user_id = m.user_id and t.status <> 'cancelled'
        and e.starts_at > now() - interval '14 hours' and e.starts_at < now() + interval '7 days'), '[]'));
end $$;
revoke execute on function public.door_member(text) from public, anon;
grant execute on function public.door_member(text) to authenticated;

-- Karty do peněženek vyrobené bez QR kódu se vyrobí znovu.
update private.q_wallet set package = null, google = null, google_no = null;

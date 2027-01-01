set session_replication_role = replica;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000e001', 'bar@test.cz');
set session_replication_role = origin;
insert into public.venue_partners(user_id, venue) values ('00000000-0000-0000-0000-00000000e001', 'b52');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000e001', false);
do $$
declare id uuid;
begin
  id := public.partner_add_event('b52', jsonb_build_object('title', 'Karaoke', 'starts_at', now() + interval '2 days'));
  assert jsonb_array_length(public.partner_events('b52')) = 1, 'akce chybí';
  begin perform public.partner_add_event('lemon', jsonb_build_object('title', 'Cizí', 'starts_at', now() + interval '2 days')); raise 'prošlo';
  exception when others then assert sqlerrm like '%přístup%', sqlerrm; end;
  perform public.partner_remove_event(id);
  assert jsonb_array_length(public.partner_events('b52')) = 0, 'akce nezmizela';
  raise notice 'OK venue events';
end $$;

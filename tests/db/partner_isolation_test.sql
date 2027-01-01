-- Správce klubu smí jen na svůj podnik, do věcí Queero ne.
set session_replication_role = replica;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000f001', 'klub@test.cz');
set session_replication_role = origin;
insert into public.venue_partners(user_id, venue) values ('00000000-0000-0000-0000-00000000f001', 'heaven');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f001', false);
do $$
declare q text; ok boolean; n int;
begin
  foreach q in array array[
    $q$select public.admin_set_content('home', '{"claim":"x"}')$q$,
    $q$select public.admin_set_member(auth.uid(), 'plus', null, array['admin'])$q$,
    $q$select * from public.admin_members('')$q$,
    $q$select public.admin_stats()$q$,
    $q$select public.ads_access('klub@test.cz', 'pitch', true)$q$,
    $q$select public.ads_review(1, 'approved')$q$,
    $q$select public.queero_admin_set_feature('voice', false)$q$,
    $q$select public.partner_save_info('pitch', '{"lead":"x"}')$q$,
    $q$select public.partner_save_photos('pitch', '', '{}')$q$,
    $q$select public.partner_add_event('pitch', '{"title":"abc","starts_at":"2028-01-01"}')$q$,
    $q$insert into public.events(venue, title, starts_at) values ('heaven', 'x', now())$q$,
    $q$insert into public.venue_partners(user_id, venue) values (auth.uid(), 'pitch')$q$,
    $q$insert into public.site_content(key, value) values ('zzz', '{}')$q$
  ] loop
    ok := false;
    begin execute q; exception when others then ok := true; end;
    assert ok, 'Prošlo, a nemělo: ' || q;
  end loop;
  update public.members set plan = 'plus' where user_id = auth.uid(); get diagnostics n = row_count; assert n = 0, 'změnil si tarif';
  perform public.partner_save_info('heaven', '{"lead":"Náš klub"}');
  perform public.partner_save_photos('heaven', '', array['https://x.cz/storage/v1/object/public/venues/heaven/1.jpg']);
  raise notice 'OK partner isolation';
exception when insufficient_privilege then
  raise notice 'OK partner isolation (update members zakázán)';
end $$;

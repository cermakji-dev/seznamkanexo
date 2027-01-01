-- Fotky podniku z portálu: hlavní fotka a galerie. Zapisuje jen do fotek vlastního podniku.
create or replace function public.partner_save_photos(p_venue text, p_photo text, p_gallery text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare u text; cur jsonb;
begin
  if not private.manages(p_venue) then raise exception 'K tomuhle podniku nemáš přístup.'; end if;
  if coalesce(cardinality(p_gallery), 0) > 6 then raise exception 'Do galerie se vejde nejvýš 6 fotek.'; end if;
  foreach u in array coalesce(p_gallery, '{}') || array[coalesce(p_photo, '')] loop
    if u <> '' and (u !~ '^https?://[^\s"''<>]+$' or position('/storage/v1/object/public/venues/' in u) = 0) then raise exception 'Fotku nahraj přes formulář.'; end if;
  end loop;
  perform pg_advisory_xact_lock(hashtext('site_content'));
  select value into cur from public.site_content where key = 'photos';
  insert into public.site_content(key, value, updated_by) values ('photos', coalesce(cur, '{}') || jsonb_build_object(p_venue, coalesce(p_photo, '')), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  select value into cur from public.site_content where key = 'gallery';
  insert into public.site_content(key, value, updated_by) values ('gallery', coalesce(cur, '{}') || jsonb_build_object(p_venue, array_to_string(coalesce(p_gallery, '{}'), ' ')), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  perform private.audit('partner.photos', 'venue', p_venue, 'Upraveny fotky podniku ' || p_venue, jsonb_build_object('hlavní', p_photo, 'galerie', p_gallery));
end $$;
revoke all on function public.partner_save_photos(text, text, text[]) from public, anon;
grant execute on function public.partner_save_photos(text, text, text[]) to authenticated;

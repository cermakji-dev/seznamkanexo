-- Každý podnik má vlastní stránku s programem, stejně jako kluby.
alter table public.events drop constraint if exists events_venue_check;
alter table public.events add constraint events_venue_check check (venue = any (private.venue_keys() || array['nexo']));

alter table public.events drop constraint if exists events_source_check;
alter table public.events add constraint events_source_check check (source is null or source in ('heaven', 'pitch', 'friends', 'pianobar', 'partner'));

-- Program Piano Baru se přebírá z jeho webu.
do $$
declare f record; def text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname, p.proname) in (('private','import_events'), ('public','admin_import_status')) loop
    def := pg_get_functiondef(f.oid);
    if position('''pianobar''' in def) > 0 then continue; end if;
    if position('''heaven'', ''pitch'', ''friends''' in def) = 0 then raise exception 'Funkce % vypadá jinak, než se čeká.', f.proname; end if;
    execute replace(def, '''heaven'', ''pitch'', ''friends''', '''heaven'', ''pitch'', ''friends'', ''pianobar''');
  end loop;
end $$;

-- Akce, které si podnik přidá sám. Vstupenky se na ně přes Queero neprodávají.
create or replace function public.partner_events(p_venue text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.manages(p_venue) then raise exception 'K tomuhle podniku nemáš přístup.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'own', e.source = 'partner') order by e.starts_at)
    from public.events e where e.venue = p_venue and e.published and e.starts_at > now() - interval '6 hours'), '[]'::jsonb);
end $$;

create or replace function public.partner_add_event(p_venue text, p_event jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t text := trim(coalesce(p_event->>'title', '')); d text := trim(coalesce(p_event->>'description', ''));
  price text := nullif(trim(p_event->>'price_note'), ''); img text := nullif(trim(p_event->>'image_url'), '');
  starts timestamptz := (p_event->>'starts_at')::timestamptz; new_id uuid;
begin
  if not private.manages(p_venue) then raise exception 'K tomuhle podniku nemáš přístup.'; end if;
  if char_length(t) not between 3 and 120 or char_length(d) > 600 or char_length(price) > 120 or (t || d || coalesce(price, '')) ~ '[<>]' then
    raise exception 'Zkontroluj název (3–120 znaků) a délku textů.';
  end if;
  if starts is null or starts < now() or starts > now() + interval '1 year' then raise exception 'Začátek musí být v budoucnu, nejdál za rok.'; end if;
  if img is not null and position('/storage/v1/object/public/venues/' || p_venue || '/' in img) = 0 then raise exception 'Obrázek nahraj přes formulář.'; end if;
  if (select count(*) from public.events where venue = p_venue and source = 'partner' and published and starts_at > now()) >= 60 then
    raise exception 'Podnik už má vypsaných 60 akcí.';
  end if;
  insert into public.events (venue, title, description, category, starts_at, price_czk, bookable, price_note, image_url, source, published)
    values (p_venue, t, d, 'Akce', starts, 0, false, price, img, 'partner', true) returning id into new_id;
  perform private.audit('partner.event', 'event', new_id::text, 'Přidána akce: ' || t, jsonb_build_object('podnik', p_venue));
  return new_id;
end $$;

-- Podnik může skrýt jen akci, kterou sám přidal.
create or replace function public.partner_remove_event(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ev public.events;
begin
  select * into ev from public.events where id = p_id and source = 'partner';
  if not found or not private.manages(ev.venue) then raise exception 'Akce neexistuje.'; end if;
  update public.events set published = false, updated_at = now() where id = p_id;
  perform private.audit('partner.event', 'event', p_id::text, 'Skryta akce: ' || ev.title, jsonb_build_object('podnik', ev.venue));
end $$;

revoke all on function public.partner_events(text), public.partner_add_event(text, jsonb), public.partner_remove_event(uuid) from public, anon;
grant execute on function public.partner_events(text), public.partner_add_event(text, jsonb), public.partner_remove_event(uuid) to authenticated;

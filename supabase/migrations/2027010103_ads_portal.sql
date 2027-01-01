-- Portál pro podniky (queero.eu/podniky) a Queero Ads.
-- Přístup k podniku přiděluje správce. Údaje si podnik mění sám (se záznamem), reklamy schvaluje správce.
create table if not exists public.venue_partners (
  user_id uuid not null references auth.users(id) on delete cascade,
  venue text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, venue)
);
create table if not exists public.ads (
  id bigint generated always as identity primary key,
  venue text not null,
  title text not null check (char_length(title) between 3 and 60),
  body text not null default '' check (char_length(body) <= 140),
  url text not null,
  image_url text,
  placements text[] not null check (cardinality(placements) > 0 and placements <@ array['web','komunita','dating']),
  starts date not null,
  ends date not null,
  price_czk int not null default 0 check (price_czk >= 0),
  paid boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected','stopped')),
  note text not null default '',
  views bigint not null default 0,
  clicks bigint not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.venue_partners enable row level security;
alter table public.ads enable row level security;
revoke all on public.venue_partners, public.ads from anon, authenticated;

create or replace function private.venue_keys() returns text[] language sql immutable set search_path = '' as $$
  select array['heaven','pitch','friends','b52','pianobar','saints','flirt','hacko','butbar','lemon','ikarus','qcafe','kacecko','triocasci','stud','ostrava']::text[];
$$;
create or replace function private.manages(p_venue text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_venue = any(private.venue_keys()) and (private.has_role('admin')
    or exists (select 1 from public.venue_partners v where v.user_id = auth.uid() and v.venue = p_venue));
$$;
revoke execute on function private.manages(text) from public, anon;
grant execute on function private.manages(text) to authenticated;

drop policy if exists "místa – nahrává podnik" on storage.objects;
create policy "místa – nahrává podnik" on storage.objects for insert to authenticated
  with check (bucket_id = 'venues' and private.manages((storage.foldername(name))[1]));

create or replace function public.partner_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); boss boolean := private.has_role('admin'); mine text[];
begin
  if me is null then raise exception 'Nejdřív se přihlas.'; end if;
  mine := case when boss then private.venue_keys()
    else array(select venue from public.venue_partners where user_id = me order by venue) end;
  return jsonb_build_object('admin', boss, 'venues', to_jsonb(mine),
    'ads', coalesce((select jsonb_agg(to_jsonb(a) - 'created_by' order by a.created_at desc) from public.ads a where a.venue = any(mine)), '[]'),
    'partners', case when boss then coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'venue', v.venue) order by v.venue, u.email)
      from public.venue_partners v join auth.users u on u.id = v.user_id), '[]') else '[]'::jsonb end);
end $$;

create or replace function public.ads_access(p_email text, p_venue text, p_grant boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  perform private.require_role('admin');
  if not (p_venue = any(private.venue_keys())) then raise exception 'Neznámý podnik.'; end if;
  select id into target from auth.users where lower(email) = lower(trim(p_email));
  if target is null then raise exception 'Účet s tímhle e-mailem neexistuje. Podnik si ho musí nejdřív založit.'; end if;
  if p_grant then insert into public.venue_partners(user_id, venue) values (target, p_venue) on conflict do nothing;
  else delete from public.venue_partners where user_id = target and venue = p_venue; end if;
  perform private.audit('partner.access', 'venue', p_venue, case when p_grant then 'Přidán' else 'Odebrán' end || ' přístup k podniku ' || p_venue, jsonb_build_object('účet', target));
end $$;

-- Popisy a informace: projeví se hned, starý i nový stav zůstává v záznamu změn.
create or replace function public.partner_save_info(p_venue text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k text; v text; clean jsonb := '{}'; club boolean := p_venue in ('heaven','pitch','friends'); prev jsonb; cur jsonb;
begin
  if not private.manages(p_venue) then raise exception 'K tomuhle podniku nemáš přístup.'; end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' then raise exception 'Neplatný obsah.'; end if;
  for k, v in select key, trim(value) from jsonb_each_text(p_value) loop
    if k not in ('lead','hours','where','phone','web','instagram','regular','short','copy','address','url','photo') then raise exception 'Neplatné pole.'; end if;
    if char_length(v) > 1500 or v ~ '[<>]' then raise exception 'Text je moc dlouhý nebo obsahuje nepovolené znaky.'; end if;
    if k in ('web','url') and v <> '' and v !~ '^https://[^\s"'']+$' then raise exception 'Web musí začínat https://'; end if;
    if k = 'photo' and v <> '' and (v !~ '^https?://[^\s"'']+$' or position('/storage/v1/object/public/venues/' in v) = 0) then raise exception 'Fotku nahraj přes formulář.'; end if;
    clean := clean || jsonb_build_object(k, v);
  end loop;
  perform pg_advisory_xact_lock(hashtext('site_content'));
  if clean ? 'photo' then
    select value into cur from public.site_content where key = 'photos';
    insert into public.site_content(key, value, updated_by) values ('photos', coalesce(cur, '{}') || jsonb_build_object(p_venue, clean->>'photo'), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  if club then
    select value into prev from public.site_content where key = p_venue;
    insert into public.site_content(key, value, updated_by) values (p_venue, coalesce(prev, '{}') || (clean - 'photo' - 'short' - 'copy' - 'address' - 'url'), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
    if clean ? 'short' then
      select value into cur from public.site_content where key = 'places';
      insert into public.site_content(key, value, updated_by) values ('places', coalesce(cur, '{}') || jsonb_build_object(p_venue, clean->>'short'), auth.uid())
      on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
    end if;
  else
    select value into cur from public.site_content where key = 'venue_info';
    prev := cur->p_venue;
    insert into public.site_content(key, value, updated_by) values ('venue_info', coalesce(cur, '{}') || jsonb_build_object(p_venue, clean - 'photo'), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  perform private.audit('partner.info', 'venue', p_venue, 'Upraveny údaje podniku ' || p_venue, jsonb_build_object('před', prev, 'po', clean));
end $$;

create or replace function public.partner_save_ad(p_venue text, p_ad jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare d_start date; days int := (p_ad->>'days')::int; img text := nullif(trim(p_ad->>'image_url'), ''); price int; new_id bigint;
  today date := (now() at time zone 'Europe/Prague')::date;
begin
  if not private.manages(p_venue) then raise exception 'K tomuhle podniku nemáš přístup.'; end if;
  d_start := coalesce((p_ad->>'starts')::date, today);
  if days is null or days not in (7, 30) then raise exception 'Vyber délku 7 nebo 30 dní.'; end if;
  if d_start < today or d_start > today + 180 then raise exception 'Začátek musí být od dneška do půl roku.'; end if;
  if coalesce(trim(p_ad->>'url'), '') !~ '^https://[^\s"''<>]+$' then raise exception 'Odkaz musí začínat https://'; end if;
  if coalesce(p_ad->>'title', '') || coalesce(p_ad->>'body', '') ~ '[<>]' then raise exception 'Text obsahuje nepovolené znaky.'; end if;
  if img is not null and (img !~ '^https?://[^\s"''<>]+$' or position('/storage/v1/object/public/venues/' || p_venue || '/' in img) = 0) then raise exception 'Obrázek nahraj přes formulář.'; end if;
  if (select count(*) from public.ads where venue = p_venue and status = 'pending') >= 10 then raise exception 'Na schválení už čeká 10 reklam.'; end if;
  select coalesce((value->>(case when days = 7 then 'week' else 'month' end))::int, 0) into price from public.site_content where key = 'ads_prices';
  insert into public.ads(venue, title, body, url, image_url, placements, starts, ends, price_czk, created_by)
  values (p_venue, trim(p_ad->>'title'), trim(coalesce(p_ad->>'body', '')), trim(p_ad->>'url'), img,
    array(select jsonb_array_elements_text(p_ad->'placements')), d_start, d_start + days - 1, coalesce(price, 0), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.partner_stop_ad(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.ads;
begin
  select * into a from public.ads where id = p_id for update;
  if not found or not private.manages(a.venue) then raise exception 'K téhle reklamě nemáš přístup.'; end if;
  update public.ads set status = 'stopped' where id = p_id;
end $$;

create or replace function public.ads_review(p_id bigint, p_decision text, p_price int default null, p_note text default '', p_paid boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.ads; today date := (now() at time zone 'Europe/Prague')::date;
begin
  perform private.require_role('admin');
  if p_decision not in ('approved','rejected','paid') then raise exception 'Neplatné rozhodnutí.'; end if;
  select * into a from public.ads where id = p_id for update;
  if not found then raise exception 'Reklama neexistuje.'; end if;
  if p_decision = 'paid' then update public.ads set paid = coalesce(p_paid, true) where id = p_id;
  else
    if a.status <> 'pending' then raise exception 'Tahle reklama už není ke schválení.'; end if;
    -- Pozdní schválení posune období, aby podnik nepřišel o zaplacené dny.
    update public.ads set status = p_decision, note = left(coalesce(p_note, ''), 300), price_czk = coalesce(p_price, price_czk),
      starts = greatest(starts, today), ends = greatest(starts, today) + (ends - starts) where id = p_id;
  end if;
  perform private.audit('ads.' || p_decision, 'ad', p_id::text, 'Reklama „' || a.title || '“: ' || p_decision, jsonb_build_object('podnik', a.venue));
end $$;

create or replace function public.ads_public(p_place text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  -- Ad-Free a Queero+ nemají v seznamce reklamy.
  if p_place = 'dating' and (auth.uid() is null or private.my_plan() in ('adfree','plus')) then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'url', url, 'image_url', image_url))
    from public.ads where status = 'approved' and p_place = any(placements)
      and (now() at time zone 'Europe/Prague')::date between starts and ends), '[]');
end $$;

-- Jen součty, nic o tom, kdo se díval nebo klikl.
create or replace function public.ads_hit(p_id bigint, p_kind text) returns void
language sql security definer set search_path = '' as $$
  update public.ads set views = views + (p_kind = 'view')::int, clicks = clicks + (p_kind = 'click')::int
  where id = p_id and status = 'approved' and (now() at time zone 'Europe/Prague')::date between starts and ends;
$$;

revoke execute on function public.partner_home(), public.ads_access(text,text,boolean), public.partner_save_info(text,jsonb),
  public.partner_save_ad(text,jsonb), public.partner_stop_ad(bigint), public.ads_review(bigint,text,int,text,boolean),
  public.ads_public(text), public.ads_hit(bigint,text) from public, anon;
grant execute on function public.partner_home(), public.ads_access(text,text,boolean), public.partner_save_info(text,jsonb),
  public.partner_save_ad(text,jsonb), public.partner_stop_ad(bigint), public.ads_review(bigint,text,int,text,boolean) to authenticated;
grant execute on function public.ads_public(text), public.ads_hit(bigint,text) to anon, authenticated;

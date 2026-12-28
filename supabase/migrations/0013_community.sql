-- Community content is only visible inside the authenticated app.
create table if not exists private.nexo_community_posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('moment','activity','room')),
  category text not null,
  body text not null default '' check (char_length(body)<=1000),
  place text not null default '' check (char_length(place)<=100),
  starts_at timestamptz,
  image_bytes bytea,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (image_bytes is null or (kind='moment' and octet_length(image_bytes)<=600000)),
  check (length(body)>0 or image_bytes is not null)
);
create index if not exists nexo_community_feed_idx on private.nexo_community_posts(kind,category,created_at desc);
create index if not exists nexo_community_author_idx on private.nexo_community_posts(author,created_at desc);
create index if not exists nexo_community_expiry_idx on private.nexo_community_posts(expires_at);
alter table private.nexo_community_posts enable row level security;
revoke all on private.nexo_community_posts from public,anon,authenticated;

create or replace function private.nexo_community_visible(p_author uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(select 1 from public.profiles where id=auth.uid())
    and (p_author=auth.uid() or (
      exists(select 1 from public.profiles where id=p_author and show_in_grid and not incognito)
      and not private.is_blocked(auth.uid(),p_author)));
$$;
revoke all on function private.nexo_community_visible(uuid) from public,anon,authenticated;

create or replace function public.nexo_community_feed(p_kind text,p_category text default '') returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
    select c.id,c.author,c.kind,c.category,c.body,c.place,c.starts_at,c.created_at,c.expires_at,
      c.image_bytes is not null as has_image,p.display_name,p.photos
    from private.nexo_community_posts c join public.profiles p on p.id=c.author
    where c.kind=p_kind and c.expires_at>now() and (p_kind<>'room' or c.category=p_category)
      and private.nexo_community_visible(c.author)
    order by c.created_at desc limit 50
  ) r;
$$;

create or replace function public.nexo_community_publish(p_kind text,p_category text,p_body text,p_place text default '',p_starts_at timestamptz default null,p_image text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); entry uuid; payload bytea; expiry timestamptz; body_text text:=btrim(coalesce(p_body,'')); place_text text:=btrim(coalesce(p_place,''));
begin
  if me is null or not exists(select 1 from public.profiles where id=me and show_in_grid and not incognito) then
    raise exception 'Přispívat lze pouze s viditelným profilem.';
  end if;
  -- Serialize publishing per account; enforce limits even with concurrent requests.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 107));
  if p_kind not in ('moment','activity','room') or p_kind is null or char_length(body_text)>1000 or char_length(place_text)>100 then
    raise exception 'Neplatný příspěvek.';
  end if;
  if p_kind='moment' then
    if p_category is distinct from '' or p_starts_at is not null or place_text<>'' then raise exception 'Neplatná momentka.'; end if;
    if (select count(*) from private.nexo_community_posts where author=me and kind='moment' and created_at>now()-interval '24 hours')>=3 then raise exception 'Můžeš přidat nejvýše tři aktivní momentky.'; end if;
    expiry:=now()+interval '24 hours';
    if p_image is not null then
      if length(p_image)>800000 then raise exception 'Fotografie je příliš velká.'; end if;
      payload:=decode(p_image,'base64');
      if octet_length(payload)<4 or octet_length(payload)>600000 or substring(payload from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'Neplatná fotografie.'; end if;
    end if;
  elsif p_kind='activity' then
    if p_category is null or p_category not in ('coffee','gaming','walk','sport','culture','other') or place_text='' or p_image is not null then raise exception 'Vyber kategorii a napiš město nebo oblast.'; end if;
    if p_starts_at is not null and (p_starts_at<=now() or p_starts_at>now()+interval '30 days') then raise exception 'Vyber termín v příštích 30 dnech.'; end if;
    if (select count(*) from private.nexo_community_posts where author=me and kind='activity' and expires_at>now())>=3 then raise exception 'Můžeš mít nejvýše tři aktivní aktivity.'; end if;
    expiry:=coalesce(p_starts_at+interval '1 day',now()+interval '7 days');
  else
    if p_category is null or p_category not in ('lounge','gaming','music','travel') or p_image is not null or place_text<>'' or p_starts_at is not null then raise exception 'Neplatná místnost.'; end if;
    if (select count(*) from private.nexo_community_posts where author=me and kind='room' and created_at>now()-interval '1 minute')>=10 then raise exception 'Zpomal trochu a zkus to za chvíli.'; end if;
    expiry:=now()+interval '7 days';
  end if;
  if body_text='' and payload is null then raise exception 'Napiš něco nebo přidej fotografii.'; end if;
  insert into private.nexo_community_posts(author,kind,category,body,place,starts_at,image_bytes,expires_at)
    values(me,p_kind,p_category,body_text,place_text,p_starts_at,payload,expiry) returning id into entry;
  return entry;
end;
$$;

create or replace function public.nexo_community_photo(p_id uuid) returns text
language sql stable security definer set search_path='' as $$
  select encode(c.image_bytes,'base64') from private.nexo_community_posts c
  where c.id=p_id and c.kind='moment' and c.expires_at>now() and private.nexo_community_visible(c.author);
$$;

create or replace function public.nexo_community_delete(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  delete from private.nexo_community_posts where id=p_id and author=auth.uid();
  return found;
end;
$$;

create or replace function public.nexo_community_report(p_id uuid,p_reason text,p_details text default '') returns boolean
language plpgsql security definer set search_path='' as $$
declare c private.nexo_community_posts%rowtype;
begin
  select * into c from private.nexo_community_posts where id=p_id and expires_at>now() and private.nexo_community_visible(author);
  if not found or c.author=auth.uid() then raise exception 'Příspěvek není dostupný.'; end if;
  if p_reason not in ('fake','spam','harassment','underage','inappropriate','other') or p_reason is null then raise exception 'Neplatný důvod.'; end if;
  insert into public.reports(reporter,reported,reason,details) values(auth.uid(),c.author,(jsonb_populate_record(null::public.reports,jsonb_build_object('reason',p_reason))).reason,
    left('Komunita / '||c.kind||' / '||c.id::text|| E'\n' || left(c.body,300)|| E'\n' ||coalesce(p_details,''),1000));
  return true;
end;
$$;
-- Existing periodic maintenance also physically removes expired moments and old community content.
create or replace function public.nexo_purge_expired_chat_photos() returns void
language sql security definer set search_path='' as $$
  delete from private.nexo_ephemeral_media where expires_at<=clock_timestamp();
  delete from private.nexo_community_posts where expires_at<=clock_timestamp();
$$;

revoke all on function public.nexo_community_feed(text,text),public.nexo_community_publish(text,text,text,text,timestamptz,text),public.nexo_community_photo(uuid),public.nexo_community_delete(uuid),public.nexo_community_report(uuid,text,text) from public,anon;
grant execute on function public.nexo_community_feed(text,text),public.nexo_community_publish(text,text,text,text,timestamptz,text),public.nexo_community_photo(uuid),public.nexo_community_delete(uuid),public.nexo_community_report(uuid,text,text) to authenticated;
create or replace function public.nexo_community_hub_ready() returns boolean language sql stable set search_path='' as $$select true;$$;
grant execute on function public.nexo_community_hub_ready() to anon,authenticated;

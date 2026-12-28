-- Moments only. Keep existing content until its original expiry.
create table if not exists private.nexo_moment_hearts (
  post_id uuid not null references private.nexo_community_posts(id) on delete cascade,
  reactor uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id,reactor)
);
alter table private.nexo_moment_hearts enable row level security;
revoke all on private.nexo_moment_hearts from public,anon,authenticated;

-- Counts only include visible members who have not blocked the author (or vice versa).
create or replace function private.nexo_moment_heart_count(p_id uuid,p_author uuid) returns integer
language sql stable security definer set search_path='' as $$
  select count(*)::integer from private.nexo_moment_hearts h
  where h.post_id=p_id and private.nexo_community_visible(h.reactor)
    and not private.is_blocked(h.reactor,p_author);
$$;
revoke all on function private.nexo_moment_heart_count(uuid,uuid) from public,anon,authenticated;

create or replace function public.nexo_community_feed(p_kind text,p_category text default '') returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
    select c.id,c.author,c.kind,c.category,c.body,c.place,c.starts_at,c.created_at,c.expires_at,
      c.image_bytes is not null as has_image,p.display_name,p.photos,
      private.nexo_moment_heart_count(c.id,c.author) as heart_count,
      exists(select 1 from private.nexo_moment_hearts h where h.post_id=c.id and h.reactor=auth.uid()) as hearted
    from private.nexo_community_posts c join public.profiles p on p.id=c.author
    where p_kind='moment' and c.kind='moment' and c.expires_at>now()
      and private.nexo_community_visible(c.author)
    order by c.created_at desc limit 50
  ) r;
$$;

create or replace function public.nexo_community_publish(p_kind text,p_category text,p_body text,p_place text default '',p_starts_at timestamptz default null,p_image text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); entry uuid; payload bytea; body_text text:=btrim(coalesce(p_body,''));
begin
  if me is null or not exists(select 1 from public.profiles where id=me and show_in_grid and not incognito) then
    raise exception 'Přispívat lze pouze s viditelným profilem.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,107));
  if p_kind is distinct from 'moment' or p_category is distinct from '' or p_starts_at is not null
     or btrim(coalesce(p_place,''))<>'' or char_length(body_text)>1000 then raise exception 'Neplatná momentka.'; end if;
  if (select count(*) from private.nexo_community_posts where author=me and kind='moment' and created_at>now()-interval '24 hours')>=3 then
    raise exception 'Můžeš přidat nejvýše tři aktivní momentky.';
  end if;
  if p_image is not null then
    if length(p_image)>800000 then raise exception 'Fotografie je příliš velká.'; end if;
    payload:=decode(p_image,'base64');
    if octet_length(payload)<4 or octet_length(payload)>600000 or substring(payload from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'Neplatná fotografie.'; end if;
  end if;
  if body_text='' and payload is null then raise exception 'Napiš něco nebo přidej fotografii.'; end if;
  insert into private.nexo_community_posts(author,kind,category,body,place,starts_at,image_bytes,expires_at)
    values(me,'moment','',body_text,'',null,payload,now()+interval '24 hours') returning id into entry;
  return entry;
end;
$$;

create or replace function public.nexo_moment_heart(p_id uuid,p_liked boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); poster uuid;
begin
  if me is null or p_liked is null then raise exception 'Neplatná reakce.'; end if;
  -- Lock the parent so expiry/deletion and simultaneous reactions cannot create orphaned rows.
  select c.author into poster from private.nexo_community_posts c
   where c.id=p_id and c.kind='moment' and c.expires_at>clock_timestamp() and private.nexo_community_visible(c.author)
   for update;
  if not found or poster=me then raise exception 'Momentka není dostupná.'; end if;
  if p_liked then
    if not exists(select 1 from public.profiles where id=me and show_in_grid and not incognito) then
      raise exception 'Reagovat můžeš s viditelným profilem.';
    end if;
    insert into private.nexo_moment_hearts(post_id,reactor) values(p_id,me) on conflict do nothing;
  else
    delete from private.nexo_moment_hearts where post_id=p_id and reactor=me;
  end if;
  return jsonb_build_object('heart_count',private.nexo_moment_heart_count(p_id,poster),
    'hearted',exists(select 1 from private.nexo_moment_hearts where post_id=p_id and reactor=me));
end;
$$;

-- Show only accounts explicitly blocked by the caller, even if ordinary profile
-- visibility rules prevent joining their profile through the public API.
create or replace function public.nexo_blocked_accounts() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',b.blocked,'display_name',coalesce(nullif(p.display_name,''),'Nedostupný účet'))
      order by p.display_name,b.blocked),'[]'::jsonb)
  from public.blocks b left join public.profiles p on p.id=b.blocked
  where auth.uid() is not null and b.blocker=auth.uid();
$$;

create or replace function public.nexo_unblock_account(p_other uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_other is null then return false; end if;
  delete from public.blocks where blocker=auth.uid() and blocked=p_other;
  return found;
end;
$$;

revoke all on function public.nexo_moment_heart(uuid,boolean),public.nexo_blocked_accounts(),public.nexo_unblock_account(uuid) from public,anon;
grant execute on function public.nexo_moment_heart(uuid,boolean),public.nexo_blocked_accounts(),public.nexo_unblock_account(uuid) to authenticated;
-- Public, read-only readiness flag for deployment health check; no member information.
create or replace function public.nexo_moments_reactions_ready() returns boolean language sql stable set search_path='' as $$select true;$$;
grant execute on function public.nexo_moments_reactions_ready() to anon,authenticated;

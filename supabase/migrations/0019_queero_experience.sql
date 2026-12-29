-- Private account preferences, conversation tools and voice notes.
create table if not exists private.queero_preferences (
  owner uuid primary key references public.profiles(id) on delete cascade,
  inbox_mode text not null default 'all' check (inbox_mode in ('all','matches')),
  photo_mode text not null default 'all' check (photo_mode in ('all','matches','none')),
  hide_health boolean not null default false,
  prompt text not null default '' check (char_length(prompt)<=240),
  sort_shared boolean not null default false
);
create table if not exists private.queero_chat_options (
  owner uuid not null references public.profiles(id) on delete cascade,
  peer uuid not null references public.profiles(id) on delete cascade,
  muted boolean not null default false,
  draft text not null default '' check(char_length(draft)<=2000),
  primary key(owner,peer), check(owner<>peer)
);
create table if not exists private.queero_hidden_profiles (
  owner uuid not null references public.profiles(id) on delete cascade,
  peer uuid not null references public.profiles(id) on delete cascade,
  primary key(owner,peer), check(owner<>peer)
);
create table if not exists private.queero_filter_presets (
  owner uuid not null references public.profiles(id) on delete cascade,
  name text not null check(char_length(name) between 1 and 40),
  filters jsonb not null check(jsonb_typeof(filters)='object' and octet_length(filters::text)<=6000),
  primary key(owner,name)
);
create table if not exists private.queero_moment_views (
  post_id uuid not null references private.nexo_community_posts(id) on delete cascade,
  viewer uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(), primary key(post_id,viewer)
);
create table if not exists private.queero_voice (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  mime text not null check(mime in ('audio/webm','audio/ogg','audio/mp4')),
  duration_ms integer not null check(duration_ms between 200 and 61000),
  audio_bytes bytea not null check(octet_length(audio_bytes) between 10 and 1200000)
);
alter table private.queero_preferences enable row level security;
alter table private.queero_chat_options enable row level security;
alter table private.queero_hidden_profiles enable row level security;
alter table private.queero_filter_presets enable row level security;
alter table private.queero_moment_views enable row level security;
alter table private.queero_voice enable row level security;
revoke all on private.queero_preferences,private.queero_chat_options,private.queero_hidden_profiles,private.queero_filter_presets,private.queero_moment_views,private.queero_voice from public,anon,authenticated;

create or replace function public.queero_experience_state() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'settings',coalesce((select to_jsonb(p)-'owner' from private.queero_preferences p where owner=auth.uid()),'{}'::jsonb),
   'muted',coalesce((select jsonb_agg(peer) from private.queero_chat_options where owner=auth.uid() and muted),'[]'::jsonb),
   'hidden',coalesce((select jsonb_agg(jsonb_build_object('id',h.peer,'name',p.display_name)) from private.queero_hidden_profiles h join public.profiles p on p.id=h.peer where h.owner=auth.uid()),'[]'::jsonb),
   'presets',coalesce((select jsonb_agg(jsonb_build_object('name',name,'filters',filters) order by name) from private.queero_filter_presets where owner=auth.uid()),'[]'::jsonb)
 ) where auth.uid() is not null;
$$;
create or replace function public.queero_set_preferences(p_inbox text,p_photo text,p_health boolean,p_prompt text,p_shared boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'Přihlas se.'; end if;
 insert into private.queero_preferences(owner,inbox_mode,photo_mode,hide_health,prompt,sort_shared)
 values(me,p_inbox,p_photo,p_health,btrim(coalesce(p_prompt,'')),p_shared)
 on conflict(owner) do update set inbox_mode=excluded.inbox_mode,photo_mode=excluded.photo_mode,
 hide_health=excluded.hide_health,prompt=excluded.prompt,sort_shared=excluded.sort_shared;
 return true;
end $$;
create or replace function public.queero_chat_option(p_peer uuid,p_muted boolean default null,p_draft text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); result jsonb;
begin
 if me is null or p_peer is null or me=p_peer or private.is_blocked(me,p_peer) then raise exception 'Konverzace není dostupná.'; end if;
 if p_muted is not null or p_draft is not null then
   insert into private.queero_chat_options(owner,peer,muted,draft) values(me,p_peer,coalesce(p_muted,false),coalesce(p_draft,''))
   on conflict(owner,peer) do update set muted=coalesce(p_muted,queero_chat_options.muted),draft=coalesce(p_draft,queero_chat_options.draft);
 end if;
 select jsonb_build_object('muted',muted,'draft',draft) into result from private.queero_chat_options where owner=me and peer=p_peer;
 return coalesce(result,jsonb_build_object('muted',false,'draft',''));
end $$;
create or replace function public.queero_hide_profile(p_peer uuid,p_hide boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null or p_peer is null or me=p_peer or p_hide is null then raise exception 'Neplatný profil.'; end if;
 if p_hide then insert into private.queero_hidden_profiles(owner,peer) values(me,p_peer) on conflict do nothing;
 else delete from private.queero_hidden_profiles where owner=me and peer=p_peer; end if;
 return p_hide;
end $$;
create or replace function public.queero_filter_preset(p_name text,p_filters jsonb default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); nm text:=btrim(p_name);
begin
 if me is null or nm is null or char_length(nm) not between 1 and 40 then raise exception 'Neplatný název.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text,920));
 if p_filters is null then delete from private.queero_filter_presets where owner=me and name=nm;
 else
   if (select count(*) from private.queero_filter_presets where owner=me and name<>nm)>=10 then raise exception 'Nejvýše 10 sad filtrů.'; end if;
   insert into private.queero_filter_presets(owner,name,filters) values(me,nm,p_filters)
   on conflict(owner,name) do update set filters=excluded.filters;
 end if;
 return true;
end $$;
create or replace function public.queero_profile_prompt(p_peer uuid) returns text
language sql stable security definer set search_path='' as $$
 select p.prompt from private.queero_preferences p
 where p.owner=p_peer and auth.uid() is not null and exists(select 1 from public.profile_cards(array[p_peer]))
 and (p_peer=auth.uid() or exists(select 1 from public.profiles r where r.id=p_peer and r.sensitive_consent_at is not null));
$$;
create or replace function public.queero_search_chat(p_peer uuid,p_query text) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb)
 from (select id::text as id,sender,body,created_at from public.messages
   where auth.uid() is not null and char_length(btrim(p_query)) between 2 and 100
   and ((sender=auth.uid() and recipient=p_peer) or (sender=p_peer and recipient=auth.uid()))
   and strpos(lower(body),lower(btrim(p_query)))>0
   order by created_at desc limit 50) r;
$$;

-- Incoming-message preferences apply to every sender, not only the web UI.
create or replace function private.queero_message_preferences() returns trigger
language plpgsql security definer set search_path='' as $$
declare p private.queero_preferences%rowtype; matched boolean;
begin
 select * into p from private.queero_preferences where owner=new.recipient;
 if not found then return new; end if;
 select exists(select 1 from public.matches where user_a=least(new.sender,new.recipient) and user_b=greatest(new.sender,new.recipient)) into matched;
 if p.inbox_mode='matches' and not matched and not exists(select 1 from public.messages where sender=new.recipient and recipient=new.sender)
 then raise exception 'Tento účet přijímá nové konverzace pouze od matchů.'; end if;
 if (new.image_path is not null or new.kind='image') and (p.photo_mode='none' or (p.photo_mode='matches' and not matched))
 then raise exception 'Příjemce má omezené přijímání fotografií.'; end if;
 return new;
end $$;
drop trigger if exists queero_message_preferences on public.messages;
create trigger queero_message_preferences before insert on public.messages for each row execute function private.queero_message_preferences();

alter table public.messages add column if not exists voice_id uuid references private.queero_voice(id) on delete set null;
create unique index if not exists queero_message_voice_idx on public.messages(voice_id) where voice_id is not null;
create or replace function private.queero_voice_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.voice_id is distinct from old.voice_id and not (new.voice_id is null and pg_trigger_depth()>1) then raise exception 'Hlasovou zprávu nelze změnit.'; end if;
 if new.voice_id is not null and not exists(select 1 from private.queero_voice v where v.id=new.voice_id and v.sender=new.sender and v.recipient=new.recipient) then raise exception 'Nedostupná hlasová zpráva.'; end if;
 return new;
end $$;
create trigger queero_voice_guard before insert or update of voice_id on public.messages for each row execute function private.queero_voice_guard();
create or replace function private.queero_voice_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin if old.voice_id is not null then delete from private.queero_voice where id=old.voice_id; end if; return old; end $$;
create trigger queero_voice_cleanup after delete on public.messages for each row execute function private.queero_voice_cleanup();
create or replace function public.queero_send_voice(p_peer uuid,p_mime text,p_duration integer,p_audio text,p_nonce uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); ref uuid; msg public.messages%rowtype; payload bytea;
begin
 if me is null or p_peer is null or me=p_peer or private.is_blocked(me,p_peer) then raise exception 'Konverzace není dostupná.'; end if;
 if p_nonce is null or p_audio is null or length(p_audio)>1600000 then raise exception 'Hlasová zpráva je příliš velká.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text,921));
 select * into msg from public.messages where sender=me and client_nonce=p_nonce;
 if found then
   if msg.recipient<>p_peer or msg.voice_id is null then raise exception 'Neplatná zpráva.'; end if;
   return to_jsonb(msg);
 end if;
 if (select count(*) from public.messages where sender=me and voice_id is not null and created_at>now()-interval '1 minute')>=6 then raise exception 'Počkej chvíli před další hlasovou zprávou.'; end if;
 payload:=decode(p_audio,'base64');
 if not ((p_mime='audio/webm' and substring(payload from 1 for 4)=decode('1a45dfa3','hex'))
   or (p_mime='audio/ogg' and substring(payload from 1 for 4)=convert_to('OggS','UTF8'))
   or (p_mime='audio/mp4' and substring(payload from 5 for 4)=convert_to('ftyp','UTF8'))) then raise exception 'Nepodporovaný zvuk.'; end if;
 insert into private.queero_voice(sender,recipient,mime,duration_ms,audio_bytes) values(me,p_peer,p_mime,p_duration,payload) returning id into ref;
 insert into public.messages(sender,recipient,body,kind,client_nonce,voice_id) values(me,p_peer,'Hlasová zpráva','text',p_nonce,ref) returning * into msg;
 return to_jsonb(msg);
end $$;
create or replace function public.queero_voice_data(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('mime',v.mime,'audio',encode(v.audio_bytes,'base64'),'duration',v.duration_ms)
 from private.queero_voice v join public.messages m on m.voice_id=v.id
 where v.id=p_id and auth.uid() in (v.sender,v.recipient) and not private.is_blocked(v.sender,v.recipient);
$$;

create or replace function public.queero_moment_seen(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then return false; end if;
 insert into private.queero_moment_views(post_id,viewer)
 select c.id,me from private.nexo_community_posts c where c.id=p_id and c.kind='moment' and c.expires_at>now() and c.author<>me and private.nexo_community_visible(c.author)
 on conflict do nothing;
 return found;
end $$;
create or replace function public.queero_moment_activity(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('viewers',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'at',v.viewed_at)) from private.queero_moment_views v join public.profiles p on p.id=v.viewer where v.post_id=c.id and not private.is_blocked(c.author,v.viewer)),'[]'::jsonb),
 'hearts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name)) from private.nexo_moment_hearts h join public.profiles p on p.id=h.reactor where h.post_id=c.id and not private.is_blocked(c.author,h.reactor)),'[]'::jsonb))
 from private.nexo_community_posts c where c.id=p_id and c.author=auth.uid() and c.expires_at>now();
$$;
create or replace function public.queero_my_sessions() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'created_at',s.created_at,'updated_at',s.updated_at,'agent',left(coalesce(to_jsonb(s)->>'user_agent',''),300),'current',s.id::text=coalesce(auth.jwt()->>'session_id',''))
 order by s.updated_at desc),'[]'::jsonb) from auth.sessions s where s.user_id=auth.uid();
$$;
create or replace function public.queero_experience_ready() returns boolean language sql stable set search_path='' as $$select true;$$;
revoke all on function public.queero_experience_state(),public.queero_set_preferences(text,text,boolean,text,boolean),public.queero_chat_option(uuid,boolean,text),public.queero_hide_profile(uuid,boolean),public.queero_filter_preset(text,jsonb),public.queero_profile_prompt(uuid),public.queero_search_chat(uuid,text),public.queero_send_voice(uuid,text,integer,text,uuid),public.queero_voice_data(uuid),public.queero_moment_seen(uuid),public.queero_moment_activity(uuid),public.queero_my_sessions() from public,anon;
grant execute on function public.queero_experience_state(),public.queero_set_preferences(text,text,boolean,text,boolean),public.queero_chat_option(uuid,boolean,text),public.queero_hide_profile(uuid,boolean),public.queero_filter_preset(text,jsonb),public.queero_profile_prompt(uuid),public.queero_search_chat(uuid,text),public.queero_send_voice(uuid,text,integer,text,uuid),public.queero_voice_data(uuid),public.queero_moment_seen(uuid),public.queero_moment_activity(uuid),public.queero_my_sessions() to authenticated;
grant execute on function public.queero_experience_ready() to anon,authenticated;

-- Apply privacy and discovery options in the existing server-side query.
create or replace function public.nearby(p_filters jsonb default '{}'::jsonb, p_limit integer default 60, p_offset integer default 0, p_exclude_swiped boolean default false)
returns table (id uuid, display_name text, age integer, bio text, tags text[], looking_for text[], height_cm integer, weight_kg integer,
  photos text[], distance_m integer, online boolean, last_active timestamptz, is_demo boolean, body_type text, "position" text,
  tribes text[], relationship text, meet_at text[], nsfw text, hiv_status text, last_tested date, gender text, pronouns text,
  smoking text, languages text[], verified boolean, favorite boolean, is_new boolean, has_album boolean)
language sql stable security definer set search_path = '' as $$
  with f as (
    select
      coalesce((p_filters->>'online')::boolean, false) as online,
      coalesce((p_filters->>'has_photo')::boolean, false) as has_photo,
      coalesce((p_filters->>'verified')::boolean, false) as only_verified,
      coalesce((p_filters->>'favorites')::boolean, false) as only_fav,
      coalesce((p_filters->>'min_age')::int, 18) as min_age,
      coalesce((p_filters->>'max_age')::int, 99) as max_age,
      (p_filters->>'max_km')::double precision as max_km,
      (p_filters->>'min_height')::int as min_h, (p_filters->>'max_height')::int as max_h,
      (p_filters->>'min_weight')::int as min_w, (p_filters->>'max_weight')::int as max_w,
      private.jarr(p_filters->'looking') as looking,
      private.jarr(p_filters->'positions') as positions,
      private.jarr(p_filters->'body_types') as body_types,
      private.jarr(p_filters->'tribes') as tribes,
      private.jarr(p_filters->'relationship') as relationship,
      private.jarr(p_filters->'meet_at') as meet_at,
      private.jarr(p_filters->'nsfw') as nsfw,
      private.jarr(p_filters->'gender') as gender,
      -- prozkoumat jinou čtvrť: vzdálenosti od zvoleného bodu
      case when jsonb_typeof(p_filters->'at') = 'object'
            and (p_filters->'at'->>'lat')::double precision between -90 and 90
            and (p_filters->'at'->>'lng')::double precision between -180 and 180
           then (p_filters->'at'->>'lat')::double precision end as at_lat,
      case when jsonb_typeof(p_filters->'at') = 'object'
            and (p_filters->'at'->>'lat')::double precision between -90 and 90
            and (p_filters->'at'->>'lng')::double precision between -180 and 180
           then (p_filters->'at'->>'lng')::double precision end as at_lng
  ), me as (
    select coalesce(f.at_lat, l.lat) as lat, coalesce(f.at_lng, l.lng) as lng
    from f left join public.locations l on l.user_id = auth.uid()
  ), cand as (
    select p.*, date_part('year', age(p.birthdate))::int as age_y,
      case when (select lat from me) is null or l.lat is null then null
           else private.fuzzy_distance_m((select lat from me), (select lng from me), l.lat, l.lng) end as dist,
      exists (select 1 from public.favorites fv where fv.user_id = auth.uid() and fv.target = p.id) as fav
    from public.profiles p
    left join public.locations l on l.user_id = p.id
    cross join f
    where auth.uid() is not null
      and p.id <> auth.uid()
      and not exists(select 1 from private.queero_hidden_profiles h where h.owner=auth.uid() and h.peer=p.id)
      and p.show_in_grid and not p.incognito
      -- bez souhlasu se v okolí neukazuje (ukázkové profily a testovací účty z administrace ano)
      and (p.sensitive_consent_at is not null or p.is_demo or exists (select 1 from public.members m where m.user_id = p.id and m.is_test))
      and not private.is_blocked(auth.uid(), p.id)
      and (not p_exclude_swiped or not exists (select 1 from public.swipes s where s.swiper = auth.uid() and s.target = p.id))
      and (not f.online or p.last_active > now() - interval '5 minutes')
      and (not f.has_photo or cardinality(p.photos) > 0)
      and (not f.only_verified or p.verified)
      and (f.min_h is null or p.height_cm >= f.min_h) and (f.max_h is null or p.height_cm <= f.max_h)
      and (f.min_w is null or p.weight_kg >= f.min_w) and (f.max_w is null or p.weight_kg <= f.max_w)
      and (f.looking is null or p.looking_for && f.looking)
      and (f.positions is null or p.position = any(f.positions))
      and (f.body_types is null or p.body_type = any(f.body_types))
      and (f.tribes is null or p.tribes && f.tribes)
      and (f.relationship is null or p.relationship = any(f.relationship))
      and (f.meet_at is null or p.meet_at && f.meet_at)
      and (f.nsfw is null or p.nsfw = any(f.nsfw))
      and (f.gender is null or p.gender = any(f.gender))
  )
  select c.id, c.display_name, c.age_y, c.bio, c.tags, c.looking_for, c.height_cm, c.weight_kg, c.photos,
    case when c.hide_distance then null else c.dist end,
    c.last_active > now() - interval '5 minutes', c.last_active, c.is_demo,
    c.body_type, c.position, c.tribes, c.relationship, c.meet_at, c.nsfw,
    case when coalesce((select hide_health from private.queero_preferences where owner=c.id),false) then null else c.hiv_status end,
    case when coalesce((select hide_health from private.queero_preferences where owner=c.id),false) then null else c.last_tested end, c.gender, c.pronouns, c.smoking, c.languages, c.verified,
    c.fav, c.created_at > now() - interval '7 days',
    exists (select 1 from public.album_photos a where a.owner = c.id)
  from cand c cross join f
  where c.age_y between f.min_age and f.max_age
    and (f.max_km is null or c.dist is null or c.dist <= f.max_km * 1000)
    and (not f.only_fav or c.fav)
  order by case when coalesce((select sort_shared from private.queero_preferences where owner=auth.uid()),false) then (select count(*) from unnest(c.tags) t(tag) where t.tag=any(coalesce((select tags from public.profiles where id=auth.uid()), ARRAY[]::text[]))) else 0 end desc, c.dist nulls last, c.last_active desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;


create or replace function public.profile_cards(p_ids uuid[])
returns table (id uuid, display_name text, age integer, bio text, tags text[], looking_for text[], height_cm integer, weight_kg integer,
  photos text[], distance_m integer, online boolean, last_active timestamptz, is_demo boolean, body_type text, "position" text,
  tribes text[], relationship text, meet_at text[], nsfw text, hiv_status text, last_tested date, gender text, pronouns text,
  smoking text, languages text[], verified boolean, favorite boolean, is_new boolean, has_album boolean,
  album_shared_with_me boolean, i_shared_album boolean, is_match boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select l.lat, l.lng from public.locations l where l.user_id = auth.uid())
  select p.id, p.display_name, date_part('year', age(p.birthdate))::int, p.bio, p.tags, p.looking_for, p.height_cm, p.weight_kg, p.photos,
    case when p.hide_distance then null
         else private.fuzzy_distance_m((select lat from me), (select lng from me), l.lat, l.lng) end,
    p.last_active > now() - interval '5 minutes', p.last_active, p.is_demo,
    p.body_type, p.position, p.tribes, p.relationship, p.meet_at, p.nsfw,
    case when p.id<>auth.uid() and coalesce((select hide_health from private.queero_preferences where owner=p.id),false) then null else p.hiv_status end,
    case when p.id<>auth.uid() and coalesce((select hide_health from private.queero_preferences where owner=p.id),false) then null else p.last_tested end, p.gender, p.pronouns, p.smoking, p.languages, p.verified,
    exists (select 1 from public.favorites fv where fv.user_id = auth.uid() and fv.target = p.id),
    p.created_at > now() - interval '7 days',
    exists (select 1 from public.album_photos a where a.owner = p.id),
    private.album_shared(p.id, auth.uid()),
    exists (select 1 from public.album_shares s where s.owner = auth.uid() and s.viewer = p.id),
    exists (select 1 from public.matches m where m.user_a = least(auth.uid(), p.id) and m.user_b = greatest(auth.uid(), p.id))
  from unnest(p_ids) with ordinality as i(pid, ord)
  join public.profiles p on p.id = i.pid
  left join public.locations l on l.user_id = p.id
  where auth.uid() is not null and (p.id = auth.uid() or not private.is_blocked(auth.uid(), p.id))
  order by i.ord;
$$;


-- Private audiences for momentky. A null audience preserves existing public-to-members moments.
alter table private.nexo_community_posts add column if not exists audience uuid[];
create or replace function private.queero_moment_visible(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.nexo_community_posts c where c.id=p_id and c.kind='moment' and c.expires_at>now() and private.nexo_community_visible(c.author)
 and (c.author=auth.uid() or c.audience is null or auth.uid()=any(c.audience)));
$$;
revoke all on function private.queero_moment_visible(uuid) from public,anon,authenticated;
create or replace function public.queero_publish_moment(p_body text,p_image text,p_audience uuid[] default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare ref uuid; me uuid:=auth.uid();
begin
 if p_audience is not null and (cardinality(p_audience) not between 1 and 50
 or exists(select 1 from unnest(p_audience) a(id) where a.id is null or a.id=me or private.is_blocked(me,a.id)
 or not exists(select 1 from public.conversations() c where c.other=a.id))) then raise exception 'Vyber nejvýše 50 dostupných konverzací.'; end if;
 ref:=public.nexo_community_publish('moment','',p_body,'',null,p_image);
 update private.nexo_community_posts set audience=p_audience where id=ref and author=me;
 return ref;
end $$;
revoke all on function public.queero_publish_moment(text,text,uuid[]) from public,anon;
grant execute on function public.queero_publish_moment(text,text,uuid[]) to authenticated;

create or replace function public.nexo_community_feed(p_kind text,p_category text default '') returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
    select c.id,c.author,c.kind,c.category,c.body,c.place,c.starts_at,c.created_at,c.expires_at,
      c.image_bytes is not null as has_image, c.audience is not null as restricted,p.display_name,p.photos,
      private.nexo_moment_heart_count(c.id,c.author) as heart_count,
      exists(select 1 from private.nexo_moment_hearts h where h.post_id=c.id and h.reactor=auth.uid()) as hearted
    from private.nexo_community_posts c join public.profiles p on p.id=c.author
    where p_kind='moment' and c.kind='moment' and c.expires_at>now()
      and private.queero_moment_visible(c.id)
    order by c.created_at desc limit 50
  ) r;
$$;

create or replace function public.nexo_community_photo(p_id uuid) returns text
language sql stable security definer set search_path='' as $$
  select encode(c.image_bytes,'base64') from private.nexo_community_posts c
  where c.id=p_id and c.kind='moment' and c.expires_at>now() and private.queero_moment_visible(c.id);
$$;

create or replace function public.nexo_moment_heart(p_id uuid,p_liked boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); poster uuid;
begin
  if me is null or p_liked is null then raise exception 'Neplatná reakce.'; end if;
  -- Lock the parent so expiry/deletion and simultaneous reactions cannot create orphaned rows.
  select c.author into poster from private.nexo_community_posts c
   where c.id=p_id and c.kind='moment' and c.expires_at>clock_timestamp() and private.queero_moment_visible(c.id)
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

create or replace function public.nexo_community_report(p_id uuid,p_reason text,p_details text default '') returns boolean
language plpgsql security definer set search_path='' as $$
declare c private.nexo_community_posts%rowtype;
begin
  select * into c from private.nexo_community_posts where id=p_id and expires_at>now() and private.queero_moment_visible(id);
  if not found or c.author=auth.uid() then raise exception 'Příspěvek není dostupný.'; end if;
  if p_reason not in ('fake','spam','harassment','underage','inappropriate','other') or p_reason is null then raise exception 'Neplatný důvod.'; end if;
  insert into public.reports(reporter,reported,reason,details) values(auth.uid(),c.author,(jsonb_populate_record(null::public.reports,jsonb_build_object('reason',p_reason))).reason,
    left('Komunita / '||c.kind||' / '||c.id::text|| E'\n' || left(c.body,300)|| E'\n' ||coalesce(p_details,''),1000));
  return true;
end;
$$;
create or replace function public.queero_moment_seen(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then return false; end if;
 insert into private.queero_moment_views(post_id,viewer)
 select c.id,me from private.nexo_community_posts c where c.id=p_id and c.kind='moment' and c.expires_at>now() and c.author<>me and private.queero_moment_visible(c.id)
 on conflict do nothing;
 return found;
end $$;

-- Runtime switches and operational counters, without returning private content.
create table if not exists private.queero_runtime_flags (
  name text primary key check(name in ('voice','moments')),
  enabled boolean not null default true
);
alter table private.queero_runtime_flags enable row level security;
revoke all on private.queero_runtime_flags from public,anon,authenticated;
create or replace function public.queero_feature_flags() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('voice',coalesce((select enabled from private.queero_runtime_flags where name='voice'),true),
 'moments',coalesce((select enabled from private.queero_runtime_flags where name='moments'),true)) where auth.uid() is not null;
$$;
create or replace function public.queero_admin_set_feature(p_name text,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('admin');
 insert into private.queero_runtime_flags(name,enabled) values(p_name,p_enabled) on conflict(name) do update set enabled=excluded.enabled;
 perform private.audit('feature.update','feature',p_name,'Změna funkce: '||p_name,jsonb_build_object('enabled',p_enabled));
 return p_enabled;
end $$;
create or replace function public.queero_admin_operations() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_role('admin','moderator','tester');
 return jsonb_build_object('at',now(),'voice_24h',(select count(*) from public.messages where voice_id is not null and created_at>now()-interval '24 hours'),
 'moments_active',(select count(*) from private.nexo_community_posts where kind='moment' and expires_at>now()),
 'flags',public.queero_feature_flags());
end $$;
create or replace function private.queero_runtime_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='queero_voice' then
 if not coalesce((select enabled from private.queero_runtime_flags where name='voice'),true) then raise exception 'Hlasové zprávy jsou dočasně vypnuté.'; end if;
 elsif tg_table_name='nexo_community_posts' then
 if not coalesce((select enabled from private.queero_runtime_flags where name='moments'),true) then raise exception 'Přidávání momentek je dočasně vypnuté.'; end if;
 end if;
 return new;
end $$;
create trigger queero_voice_enabled before insert on private.queero_voice for each row execute function private.queero_runtime_guard();
create trigger queero_moments_enabled before insert on private.nexo_community_posts for each row execute function private.queero_runtime_guard();
revoke all on function public.queero_feature_flags(),public.queero_admin_set_feature(text,boolean),public.queero_admin_operations() from public,anon;
grant execute on function public.queero_feature_flags(),public.queero_admin_set_feature(text,boolean),public.queero_admin_operations() to authenticated;

revoke all on function private.queero_message_preferences(),private.queero_voice_guard(),private.queero_voice_cleanup(),private.queero_runtime_guard() from public,anon,authenticated;

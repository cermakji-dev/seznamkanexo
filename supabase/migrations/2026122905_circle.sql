-- All community reads are authenticated and filtered by visibility and blocks.
create table if not exists private.q_circle (
 actor uuid not null references public.profiles(id) on delete cascade,
 kind text not null, topic text not null check(length(topic) between 1 and 250),
 info jsonb not null default '{}', edited timestamptz not null default now(),
 primary key(actor,kind,topic)
);
create index if not exists q_circle_topics on private.q_circle(kind,topic,edited);
revoke all on private.q_circle from anon,authenticated,public;
alter table private.q_circle enable row level security;
create or replace function public.q_circle(op text, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); k text:=args->>'kind'; t text:=args->>'topic';
 d jsonb:=coalesce(args->'info','{}'); v jsonb; a jsonb; staff boolean; visible boolean;
 target uuid; dt timestamptz; img bytea;
begin
 if me is null then raise exception 'Login required';end if;
 select to_jsonb(x) into a from public.my_account() x where x.user_id=me;
 staff:=coalesce(a->'roles' ? 'admin',false) or coalesce(a->>'is_admin'='true',false);
 select show_in_grid and not incognito and not is_demo into visible from public.profiles where id=me;
 if op='signals' and staff then
   return coalesce((select jsonb_agg(row_to_json(z)) from (
    select p.id,p.display_name,count(distinct r.reporter) as flags
    from public.profiles p join public.reports r on p.id=r.reported
    where r.reason in ('fake','spam') and not p.is_demo group by p.id,p.display_name
    having count(distinct r.reporter)>=2 order by count(distinct r.reporter) desc limit 40) z),'[]');
 elsif op='queue' and staff then
   return coalesce((select jsonb_agg(row_to_json(z)) from (
    select c.actor,c.kind,c.topic,c.info-'image' as info,p.display_name,p.photos[1] as photo,c.edited
    from private.q_circle c join public.profiles p on p.id=c.actor
    where c.kind in ('verify','event','offer') order by c.edited desc limit 200) z),'[]');
 elsif op='selfie' and staff then
   return coalesce((select info->'image' from private.q_circle where actor=(args->>'id')::uuid and kind='verify' and topic='self'),'null');
 elsif op='review' and staff and k in ('event','offer','verify') then
   target:=(args->>'id')::uuid;
   perform 1 from private.q_circle where actor=target and kind=k and topic=t and edited=(args->>'edited')::timestamptz for update;
   if not found then raise exception 'Stale review'; end if;
   if args->>'decision'='yes' and k='event' then
     update private.q_circle set info=info||'{"approved":true}'::jsonb where actor=target and kind=k and topic=t;
   else
     if args->>'decision'='yes' and k='verify' then perform public.admin_set_verified(p_user=>target,p_verified=>true); end if;
     delete from private.q_circle where actor=target and kind=k and topic=t;
     if k='event' then delete from private.q_circle where kind='join' and topic='event:'||t;end if;
   end if;
   return 'true';
 elsif op='board' then
   return jsonb_build_object('items',coalesce((select jsonb_agg(row_to_json(z)) from (
    select c.kind,c.topic,c.info,c.actor=me as mine,p.display_name from private.q_circle c
    join public.profiles p on p.id=c.actor
    where (c.kind='event' and (c.info->>'start')::timestamptz>now() and (c.actor=me or (c.info->>'approved'='true' and p.show_in_grid and not p.incognito and not private.is_blocked(me,c.actor))))
    or (c.kind='offer' and (c.info->>'until')::date>=current_date)
    order by c.edited desc limit 150) z),'[]'),
   'ratings',coalesce((select jsonb_object_agg(topic,row_to_json(z)) from (
     select topic, round(avg((info->>'score')::int),1) as score,count(*) as votes,max((info->>'score')::int) filter(where actor=me) as mine
     from private.q_circle where kind='rating' group by topic) z),'{}'),
   'joined',coalesce((select jsonb_agg(topic) from private.q_circle where kind='join' and actor=me),'[]'));
 elsif op='people' then
   if not exists(select from private.q_circle where actor=me and kind='join' and topic=t) or visible is not true then raise exception 'Members only';end if;
   return coalesce((select jsonb_agg(row_to_json(z)) from (
    select p.id,p.display_name from private.q_circle c join public.profiles p on p.id=c.actor
    where c.kind='join' and c.topic=t and p.show_in_grid and not p.incognito and not private.is_blocked(me,p.id)
    order by c.edited desc limit 150) z),'[]');
 elsif op='extra' then
   return coalesce((select jsonb_object_agg(p.id,c.info)
    from public.profiles p join private.q_circle c on p.id=c.actor
    where c.kind='extra' and p.id=(args->>'id')::uuid and (p.id=me or (p.show_in_grid and not p.incognito and not private.is_blocked(me,p.id)))),'{}');
 elsif op='boosts' then
   return coalesce((select jsonb_agg(c.actor) from private.q_circle c join public.profiles p on p.id=c.actor where kind='boost' and c.edited>now()-interval '30 minutes' and p.show_in_grid and not p.incognito and not private.is_blocked(me,p.id) and args->'ids' ? p.id::text),'[]');
 elsif op='mine' then
   return coalesce((select jsonb_object_agg(kind,case when kind='verify' then 'true'::jsonb else info end) from private.q_circle where actor=me and topic='self'),'{}');
 elsif op='leave' and k in ('join','rating','verify','event','extra') then
   delete from private.q_circle where actor=me and kind=k and topic=t;
   if found and k='event' then delete from private.q_circle where kind='join' and topic='event:'||t;end if;
   return 'true';
 end if;
 if op is distinct from 'save' then raise exception 'Invalid request';end if;
 perform pg_advisory_xact_lock(hashtext(me::text));
 if k='join' and visible and (t like 'event:%' or t in ('group:games','group:sport','group:furry','group:travel','group:music')) then
   if (select count(*) from private.q_circle where actor=me and kind=k)>=150 then raise exception 'Limit';end if;
   v:='{}';
 elsif k='rating' and visible and t in ('Q Café','KáCéčko','Tři ocásci · Základna','Heaven Club','Friends','The Pitch') and (d->>'score')::int between 1 and 5 then
   v:=jsonb_build_object('score',(d->>'score')::int);
 elsif k='event' and visible then
   dt:=(d->>'start')::timestamptz;
   if dt is null or dt<=now() or dt>now()+interval '1 year' or coalesce(length(trim(d->>'title')),0)<3 or coalesce(length(trim(d->>'place')),0)<3 then raise exception 'Invalid event';end if;
   if (select count(*) from private.q_circle where actor=me and kind=k and edited>now()-interval '1 day')>=3 then raise exception 'Limit';end if;
   t:=gen_random_uuid()::text;
   v:=jsonb_build_object('title',left(d->>'title',70),'place',left(d->>'place',100),'start',dt,'body',left(d->>'body',450),'approved',false);
 elsif k='offer' and staff and (d->>'until')::date>=current_date then
   t:=gen_random_uuid()::text;
   v:=jsonb_build_object('title',left(d->>'title',80),'body',left(d->>'body',400),'until',(d->>'until')::date);
 elsif k='extra' then
   t:='self';v:=jsonb_build_object('question',left(d->>'question',110),'answer',left(d->>'answer',240),'song',left(d->>'song',100),'spotify',case when d->>'spotify' ~ '^[A-Za-z0-9]{22}$' then d->>'spotify' end);
 elsif k='boost' and visible and a->>'plan'='plus' then
   if exists(select from private.q_circle where actor=me and kind=k and edited>now()-interval '24 hours') then raise exception 'Limit';end if;
   t:='self';v:=jsonb_build_object('until',now()+interval '30 minutes');
 elsif k='verify' and visible and length(d->>'image') between 100 and 750000 then
   img:=decode(d->>'image','base64');
   if substring(img from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'Invalid JPEG'; end if;
   t:='self';v:=jsonb_build_object('image',d->>'image','gesture',left(d->>'gesture',60));
 else raise exception 'Not allowed';end if;
 insert into private.q_circle(actor,kind,topic,info) values(me,k,t,v)
 on conflict(actor,kind,topic) do update set info=excluded.info,edited=now();
 return 'true';
end $$;
revoke all on function public.q_circle(text,jsonb) from public,anon;
grant execute on function public.q_circle(text,jsonb) to authenticated;

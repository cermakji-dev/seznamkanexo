create table if not exists private.q_devices(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
 endpoint text unique not null, muted jsonb not null default '[]', since timestamptz not null default now(),renewed timestamptz not null default now());
alter table private.q_devices enable row level security;
revoke all on private.q_devices from public,anon,authenticated;
create table if not exists private.q_vapid(id boolean primary key default true, public_key text not null, ready timestamptz not null default now());
revoke all on private.q_vapid from public,anon,authenticated;
create or replace function public.q_notifications(action text, device text default '', silenced jsonb default '[]') returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k text;
begin
 if u is null then raise exception 'Login required';end if;
 select public_key into k from private.q_vapid where id and ready>now()-interval '15 minutes';
 if action='key' then return k;end if;
 if action='off' then delete from private.q_devices where owner_id=u and endpoint=device;return 'ok';end if;
 if action='others' then delete from private.q_devices where owner_id=u and endpoint<>device;return 'ok';end if;
 if jsonb_typeof(silenced)<>'array' or length(silenced::text)>50000 then raise exception 'Invalid';end if;
 if action='mute' then update private.q_devices set muted=silenced where owner_id=u;return 'ok';end if;
 if action is distinct from 'on' or k is null or length(device)>1600 or device !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|([a-z0-9-]+\.)?web\.push\.apple\.com)/[a-zA-Z0-9_:/?=%.&~-]+$' then raise exception 'Unsupported device';end if;
 perform pg_advisory_xact_lock(hashtext(u::text));
 delete from private.q_devices where owner_id=u and renewed<now()-interval '90 days';
 if (select count(*) from private.q_devices where owner_id=u and endpoint<>device)>=8 then raise exception 'Limit';end if;
 insert into private.q_devices(owner_id,endpoint,muted) values(u,device,silenced)
 on conflict(endpoint) do update set owner_id=u,muted=silenced,renewed=now(),since=now();
 return 'ok';
end $$;
revoke all on function public.q_notifications(text,text,jsonb) from public,anon;
grant execute on function public.q_notifications(text,text,jsonb) to authenticated;

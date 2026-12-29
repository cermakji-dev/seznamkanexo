-- Private beta: fail closed on missing configuration, preserve existing users.
create table if not exists private.queero_access (
  singleton boolean primary key default true check(singleton),
  closed boolean not null default true
);
insert into private.queero_access(singleton,closed) values(true,true) on conflict do nothing;
alter table private.queero_access enable row level security;
revoke all on private.queero_access from public,anon,authenticated;

create or replace function public.queero_access_closed()
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select closed from private.queero_access where singleton),true);
$$;
revoke all on function public.queero_access_closed() from public;
grant execute on function public.queero_access_closed() to anon,authenticated,service_role;

-- Independently of the browser and even the built-in GoTrue signup route.
-- Staff-created test accounts still work, through the existing role-checked RPC.
create or replace function private.queero_signup_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.queero_access_closed()
     and not private.has_role('admin','tester') then
    raise exception 'Registrace je uzavřena. Přístup je pouze pro existující účty.' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function private.queero_signup_guard() from public,anon,authenticated;
drop trigger if exists queero_signup_guard on auth.users;
create trigger queero_signup_guard before insert on auth.users
for each row execute function private.queero_signup_guard();

-- Even the formerly public event and content endpoints must not expose data.
create policy queero_events_anon_guard on public.events as restrictive for select to anon
using (not public.queero_access_closed());
create policy queero_content_anon_guard on public.site_content as restrictive for select to anon
using (not public.queero_access_closed());
revoke execute on function public.event_list(timestamptz,text,int) from public,anon;
grant execute on function public.event_list(timestamptz,text,int) to authenticated,service_role;

-- Central guard for the entire REST API. Only the access-mode probe is public.
create or replace function private.queero_api_guard()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if public.queero_access_closed()
     and auth.uid() is null
     and coalesce(auth.role(),'') <> 'service_role'
     and coalesce(current_setting('request.path',true),'') <> '/rpc/queero_access_closed' then
    raise exception 'Přístup pouze po přihlášení.' using errcode='42501';
  end if;
end $$;
revoke all on function private.queero_api_guard() from public;
grant execute on function private.queero_api_guard() to anon,authenticated,service_role;
grant usage on schema private to service_role;
-- Do not silently overwrite an unrelated existing database pre-request hook.
do $$
begin
  if exists(select 1 from pg_db_role_setting s
    join pg_roles r on r.oid=s.setrole
    cross join lateral unnest(s.setconfig) as cfg(v)
    where r.rolname='authenticator' and cfg.v like 'pgrst.db_pre_request=%'
      and cfg.v <> 'pgrst.db_pre_request=private.queero_api_guard') then
    raise exception 'Existující PostgREST pre-request hook vyžaduje ruční integraci.';
  end if;
end $$;
alter role authenticator set pgrst.db_pre_request = 'private.queero_api_guard';
notify pgrst,'reload config';
notify pgrst,'reload schema';

-- Real profile photos are never public files, including in the open mode.
-- Authenticated clients obtain them via Storage with the session JWT.
update storage.buckets set public=false where id='photos';
create policy queero_photos_authenticated_guard on storage.objects as restrictive for select to public
using (bucket_id <> 'photos' or (auth.uid() is not null and split_part(name,'/',2) <> 'chat'));
create policy queero_photos_authenticated_read on storage.objects for select to authenticated
using (bucket_id='photos' and split_part(name,'/',2) <> 'chat');

create or replace function public.queero_admin_set_access(p_closed boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform private.require_role('admin');
  if p_closed is null then raise exception 'Neplatný režim.'; end if;
  update private.queero_access set closed=p_closed where singleton;
  if p_closed then
    revoke execute on function public.event_list(timestamptz,text,int) from anon;
  else
    grant execute on function public.event_list(timestamptz,text,int) to anon;
  end if;
  perform private.audit('site.access','site','access','Změna přístupu do Queero',jsonb_build_object('closed',p_closed));
  return p_closed;
end $$;
revoke all on function public.queero_admin_set_access(boolean) from public,anon;
grant execute on function public.queero_admin_set_access(boolean) to authenticated;

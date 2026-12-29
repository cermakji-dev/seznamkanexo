alter table public.profiles drop constraint if exists profiles_gender_check;
alter table public.profiles add constraint profiles_gender_check
  check (gender in ('man','woman','trans_man','trans_woman','nonbinary','genderqueer','other'));
alter table public.profiles add column if not exists discover_gender text not null default 'any'
  check (discover_gender in ('men','women','any'));

-- Only assign identities to the previously unclassified synthetic batch.
with demo as (
  select p.id, row_number() over(order by p.id) as n
  from public.profiles p join auth.users u on u.id=p.id
  where p.is_demo and u.raw_app_meta_data->>'demo_batch'='queero100_v1'
)
update public.profiles p set
  gender=case when d.n%10=0 then 'nonbinary' when d.n%2=0 then 'woman' else 'man' end,
  display_name=case when d.n%10=0 then 'Alex '||d.n
    when d.n%2=0 then (array['Anna','Eva','Tereza','Mia','Klára','Nela','Jana','Lucie','Eliška','Adéla','Petra','Magda','Julie','Lenka','Laura','Sára','Marie','Olga','Veronika','Kateřina','Zuzana','Iveta','Alice','Barbora','Nina'])[((d.n/2-1)%25+1)::int]||case when d.n<=50 then ' K.' else ' R.' end
    else p.display_name end,
  bio=replace(p.bio,'Kam bys vyrazil na víkend?', 'Kam o víkendu?')
from demo d where p.id=d.id and p.gender is null;

create table if not exists private.queero_support (
  id bigint generated always as identity primary key,
  sender uuid not null references auth.users(id) on delete cascade,
  body text not null check(length(body) between 5 and 2000),
  sent_at timestamptz not null default now()
);
revoke all on private.queero_support from public, anon, authenticated;
create index if not exists queero_support_owner on private.queero_support(sender,sent_at);
create or replace function public.queero_support_send(p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid := auth.uid();
begin
  if who is null then raise exception 'Login required'; end if;
  perform pg_advisory_xact_lock(hashtext(who::text));
  if (select count(*) from private.queero_support where sender=who and sent_at>now()-interval '1 hour')>=5
    then raise exception 'support_limit'; end if;
  insert into private.queero_support(sender,body) values(who,btrim(p_body));
end $$;
create or replace function public.queero_support_inbox()
returns table(ticket bigint, email text, message text, created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.my_account() a where a.user_id=auth.uid()
    and (to_jsonb(a)->'roles' ? 'admin' or to_jsonb(a)->>'is_admin'='true')
  ) then raise exception 'Admin required'; end if;
  return query select t.id,u.email::text,t.body,t.sent_at from private.queero_support t
    join auth.users u on u.id=t.sender order by t.id desc;
end $$;
revoke all on function public.queero_support_send(text), public.queero_support_inbox() from public,anon;
grant execute on function public.queero_support_send(text), public.queero_support_inbox() to authenticated;

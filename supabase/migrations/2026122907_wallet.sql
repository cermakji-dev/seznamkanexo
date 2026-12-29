create table if not exists private.q_wallet(
 owner_id uuid primary key references auth.users(id) on delete cascade, member_no bigint not null,
 requested timestamptz not null default now(), package bytea);
alter table private.q_wallet enable row level security;
revoke all on private.q_wallet from public,anon,authenticated;
create table if not exists private.q_wallet_status(id boolean primary key default true, ready timestamptz not null);
revoke all on private.q_wallet_status from public,anon,authenticated;
create or replace function public.q_wallet_card(request_card boolean default false) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a jsonb; n bigint; pkg bytea;
begin
 if u is null then raise exception 'Login required';end if;
 select to_jsonb(x) into a from public.my_account() x where x.user_id=u;
 n:=(a->>'member_no')::bigint;
 if n is null or a->>'plan' is distinct from 'plus' then return 'disabled';end if;
 select package into pkg from private.q_wallet where owner_id=u and member_no=n;
 if pkg is not null then return encode(pkg,'base64'); end if;
 if not exists(select from private.q_wallet_status where ready>now()-interval '15 minutes') then return 'disabled';end if;
 if request_card then
 insert into private.q_wallet(owner_id,member_no) values(u,n) on conflict(owner_id) do update set member_no=n,package=null,requested=now() where private.q_wallet.member_no<>n;
 return 'pending';
 end if;
 return 'available';
end $$;
revoke all on function public.q_wallet_card(boolean) from public,anon;
grant execute on function public.q_wallet_card(boolean) to authenticated;

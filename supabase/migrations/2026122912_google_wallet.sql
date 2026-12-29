-- Google Wallet: stejná fronta jako u Apple Wallet, odkaz „Přidat do Peněženky Google“ podepisuje server.
alter table private.q_wallet add column if not exists google text;
alter table private.q_wallet add column if not exists google_no bigint;
alter table private.q_wallet add column if not exists google_requested boolean not null default false;
alter table private.q_wallet_status add column if not exists google_ready timestamptz;

create or replace function public.q_google_wallet(request_card boolean default false) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a jsonb; n bigint; link text;
begin
 if u is null then raise exception 'Login required';end if;
 select to_jsonb(x) into a from public.my_account() x where x.user_id=u;
 n:=(a->>'member_no')::bigint;
 if n is null or a->>'plan' is distinct from 'plus' then return 'disabled';end if;
 select google into link from private.q_wallet where owner_id=u and google_no=n;
 if link is not null then return link; end if;
 if not exists(select from private.q_wallet_status where google_ready>now()-interval '15 minutes') then return 'disabled';end if;
 if exists(select from private.q_wallet where owner_id=u and member_no=n and google_requested) then return 'pending';end if;
 if request_card then
  insert into private.q_wallet as w(owner_id,member_no,google_requested) values(u,n,true)
   on conflict(owner_id) do update set google_requested=true, member_no=n,
    package=case when w.member_no=n then w.package end;
  return 'pending';
 end if;
 return 'available';
end $$;
revoke all on function public.q_google_wallet(boolean) from public,anon;
grant execute on function public.q_google_wallet(boolean) to authenticated;

-- Optional short-lived availability and account-private conversation pins.
create table if not exists private.nexo_member_moods (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  mood text not null check (mood in ('chat','coffee','date','walk','night','friends')),
  expires_at timestamptz not null
);
create table if not exists private.nexo_chat_pins (
  user_id uuid not null references public.profiles(id) on delete cascade,
  other_id uuid not null references public.profiles(id) on delete cascade,
  pinned_at timestamptz not null default now(),
  primary key(user_id, other_id),
  check (user_id <> other_id)
);
alter table private.nexo_member_moods enable row level security;
alter table private.nexo_chat_pins enable row level security;
revoke all on private.nexo_member_moods, private.nexo_chat_pins from public, anon, authenticated;

create or replace function public.nexo_social_state() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'mood', (select jsonb_build_object('mood',m.mood,'expires_at',m.expires_at)
      from private.nexo_member_moods m where m.user_id=auth.uid() and m.expires_at>now()),
    'pins', coalesce((select jsonb_agg(p.other_id order by p.pinned_at)
      from private.nexo_chat_pins p where p.user_id=auth.uid()
        and not private.is_blocked(p.user_id,p.other_id)), '[]'::jsonb)
  ) where auth.uid() is not null;
$$;

create or replace function public.nexo_set_mood(p_mood text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); expiry timestamptz := now()+interval '24 hours';
begin
  if me is null then raise exception 'Přihlas se.'; end if;
  if p_mood is null then
    delete from private.nexo_member_moods where user_id=me;
    return null;
  end if;
  if p_mood not in ('chat','coffee','date','walk','night','friends') then raise exception 'Neplatná nálada.'; end if;
  if not exists(select 1 from public.profiles where id=me and show_in_grid and not incognito) then
    raise exception 'Náladu lze sdílet pouze s viditelným profilem.';
  end if;
  insert into private.nexo_member_moods(user_id,mood,expires_at) values(me,p_mood,expiry)
  on conflict(user_id) do update set mood=excluded.mood,expires_at=excluded.expires_at;
  return jsonb_build_object('mood',p_mood,'expires_at',expiry);
end;
$$;

create or replace function public.nexo_profile_moods(p_ids uuid[])
returns table(user_id uuid,mood text,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select m.user_id,m.mood,m.expires_at
  from private.nexo_member_moods m
  join public.profiles p on p.id=m.user_id
  where auth.uid() is not null and cardinality(p_ids)<=100
    and m.user_id=any(p_ids) and m.expires_at>now()
    and (m.user_id=auth.uid() or (p.show_in_grid and not p.incognito
      and not private.is_blocked(auth.uid(),m.user_id)));
$$;

create or replace function public.nexo_set_chat_pin(p_other uuid,p_pin boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid();
begin
  if me is null or p_other is null or me=p_other or p_pin is null then raise exception 'Neplatná konverzace.'; end if;
  if p_pin then
    if not exists(select 1 from public.conversations() c where c.other=p_other) then
      raise exception 'Připnout lze pouze existující konverzaci.';
    end if;
    insert into private.nexo_chat_pins(user_id,other_id) values(me,p_other) on conflict do nothing;
  else
    delete from private.nexo_chat_pins where user_id=me and other_id=p_other;
  end if;
  return p_pin;
end;
$$;

revoke all on function public.nexo_social_state(), public.nexo_set_mood(text), public.nexo_profile_moods(uuid[]), public.nexo_set_chat_pin(uuid,boolean) from public, anon;
grant execute on function public.nexo_social_state(), public.nexo_set_mood(text), public.nexo_profile_moods(uuid[]), public.nexo_set_chat_pin(uuid,boolean) to authenticated;
create or replace function public.nexo_community_ready() returns boolean language sql stable set search_path='' as $$select true;$$;
grant execute on function public.nexo_community_ready() to anon, authenticated;

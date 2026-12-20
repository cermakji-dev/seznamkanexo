-- Additive, transactional chat upgrade. Existing messages remain unchanged.
do $$
declare id_type text;
begin
  select pg_catalog.format_type(a.atttypid, a.atttypmod) into id_type
  from pg_catalog.pg_attribute a
  where a.attrelid = 'public.messages'::regclass and a.attname = 'id' and not a.attisdropped;
  execute format('alter table public.messages add column if not exists reply_to %s references public.messages(id) on delete set null', id_type);
end $$;

alter table public.messages add column if not exists reactions jsonb not null default '{}'::jsonb;
alter table public.messages add column if not exists delivered_at timestamptz;
alter table public.messages add column if not exists client_nonce uuid;
create unique index if not exists messages_sender_nonce_idx on public.messages(sender, client_nonce) where client_nonce is not null;

-- Prevent linking a reply to another conversation or spoofing receipts/reactions.
create or replace function private.nexo_chat_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.reactions := '{}'::jsonb;
    new.delivered_at := null;
    if new.reply_to is not null and not exists (
      select 1 from public.messages m where m.id = new.reply_to
        and ((m.sender = new.sender and m.recipient = new.recipient)
          or (m.sender = new.recipient and m.recipient = new.sender))
    ) then raise exception 'Odpověď musí patřit do stejné konverzace.'; end if;
  elsif current_user in ('authenticated', 'anon') then
    if (new.reply_to is distinct from old.reply_to and not (new.reply_to is null and pg_trigger_depth() > 1)) or new.reactions is distinct from old.reactions
      or new.delivered_at is distinct from old.delivered_at or new.client_nonce is distinct from old.client_nonce
      or new.sender is distinct from old.sender or new.recipient is distinct from old.recipient then
      raise exception 'Neplatná změna zprávy.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists nexo_chat_guard on public.messages;
create trigger nexo_chat_guard before insert or update on public.messages
for each row execute function private.nexo_chat_guard();

create or replace function public.nexo_chat_reaction(p_id text, p_emoji text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); mid public.messages.id%TYPE; result jsonb;
begin
  if me is null then raise exception 'Přihlas se.'; end if;
  if p_emoji is not null and p_emoji not in ('❤️','😂','😍','👍','🔥','😮','😢') then
    raise exception 'Neplatná reakce.';
  end if;
  mid := p_id;
  update public.messages m set reactions =
    case when p_emoji is null then m.reactions - me::text
      else jsonb_set(m.reactions, array[me::text], to_jsonb(p_emoji), true) end
  where m.id = mid and me in (m.sender, m.recipient)
    and not private.is_blocked(m.sender, m.recipient)
  returning m.reactions into result;
  if not found then raise exception 'Zpráva není dostupná.'; end if;
  return result;
end $$;

create or replace function public.nexo_mark_delivered(p_other uuid default null)
returns void language sql security definer set search_path = '' as $$
  update public.messages set delivered_at = now()
  where recipient = auth.uid() and delivered_at is null and read_at is null
    and (p_other is null or sender = p_other);
$$;

create or replace function public.nexo_chat_features() returns boolean
language sql stable set search_path = '' as $$ select true; $$;
revoke all on function public.nexo_chat_reaction(text,text),public.nexo_mark_delivered(uuid) from public, anon;
grant execute on function public.nexo_chat_reaction(text,text),public.nexo_mark_delivered(uuid) to authenticated;
grant execute on function public.nexo_chat_features() to anon,authenticated;

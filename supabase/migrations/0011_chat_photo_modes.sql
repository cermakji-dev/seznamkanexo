alter table public.messages add column if not exists image_mode text not null default 'normal';
alter table public.messages add column if not exists image_expires_at timestamptz;
alter table public.messages add column if not exists image_opened_at timestamptz;
alter table public.messages add column if not exists image_revoked_at timestamptz;
alter table public.messages add constraint nexo_image_mode check (image_mode in ('normal','once','timed'));
create unique index nexo_ephemeral_path_unique on public.messages(image_path) where image_mode <> 'normal';

-- Temporary photos have no Storage URL. Only an authenticated, atomic RPC can retrieve the bytes.
create table private.nexo_ephemeral_media (
  path text primary key,
  sender uuid not null,
  recipient uuid not null,
  mode text not null check (mode in ('once','timed')),
  expires_at timestamptz,
  bytes bytea not null check (octet_length(bytes) between 4 and 2097152)
);
alter table private.nexo_ephemeral_media enable row level security;
revoke all on private.nexo_ephemeral_media from public, anon, authenticated;

create or replace function private.nexo_chat_attachment_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.image_path is distinct from old.image_path and auth.uid() is not null then
      raise exception 'Fotografii odeslané zprávy nelze změnit.';
    end if;
    if new.image_path is not distinct from old.image_path then return new; end if;
  end if;
  if new.image_mode <> 'normal' then
    if new.image_path is null or new.kind <> 'image' or not exists (
      select 1 from private.nexo_ephemeral_media e where e.path = new.image_path
        and e.sender = new.sender and e.recipient = new.recipient and e.mode = new.image_mode
        and e.expires_at is not distinct from new.image_expires_at
    ) then raise exception 'Neplatná dočasná fotografie.'; end if;
  elsif new.image_path is not null and (
    split_part(new.image_path,'/',1) <> new.sender::text or split_part(new.image_path,'/',2) <> 'chat'
    or not exists(select 1 from storage.objects o where o.bucket_id='chat-media' and o.name=new.image_path)
  ) then raise exception 'Fotografie není dostupná v soukromém úložišti.'; end if;
  return new;
end $$;

create function private.nexo_photo_metadata_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op = 'INSERT' then
      if new.image_mode <> 'normal' or new.image_expires_at is not null or new.image_opened_at is not null or new.image_revoked_at is not null then
        raise exception 'Neplatný režim fotografie.';
      end if;
    elsif new.image_mode is distinct from old.image_mode or new.image_expires_at is distinct from old.image_expires_at
       or new.image_opened_at is distinct from old.image_opened_at or new.image_revoked_at is distinct from old.image_revoked_at then
      raise exception 'Neplatná změna fotografie.';
    end if;
  end if;
  return new;
end $$;
create trigger nexo_photo_metadata_guard before insert or update on public.messages
for each row execute function private.nexo_photo_metadata_guard();

create or replace function private.nexo_chat_media_read(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    split_part(p_name,'/',1)=auth.uid()::text or exists (
      select 1 from public.messages m where m.image_path=p_name and m.recipient=auth.uid()
        and split_part(p_name,'/',1)=m.sender::text and m.image_mode='normal'
        and m.image_revoked_at is null and not private.is_blocked(m.sender,m.recipient)
    )
  );
$$;

create function public.nexo_send_ephemeral_photo(p_recipient uuid, p_body text, p_mode text, p_hours integer, p_nonce uuid, p_reply text, p_base64 text)
returns public.messages language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); result public.messages; media_path text; expiry timestamptz; reply public.messages.id%TYPE; payload bytea;
begin
  if me is null or p_recipient is null or me=p_recipient or private.is_blocked(me,p_recipient) then raise exception 'Příjemce není dostupný.'; end if;
  if p_nonce is null or p_mode not in ('once','timed') or p_mode is null or (p_mode='timed' and (p_hours is null or p_hours not in (1,24,168))) then raise exception 'Neplatný režim.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text || p_nonce::text,0));
  select * into result from public.messages where sender=me and client_nonce=p_nonce;
  if found then return result; end if;
  if length(p_base64)>2796204 or length(coalesce(p_body,''))>2000 then raise exception 'Příliš velká fotografie nebo zpráva.'; end if;
  payload := pg_catalog.decode(p_base64,'base64');
  if payload is null or octet_length(payload)<4 or substring(payload from 1 for 2)<>decode('ffd8','hex') then raise exception 'Neplatná fotografie.'; end if;
  if p_reply is not null then reply := p_reply; end if;
  expiry := case when p_mode='timed' then now() + make_interval(hours=>p_hours) else null end;
  media_path := me::text || '/ephemeral/' || p_nonce::text || '.jpg';
  insert into private.nexo_ephemeral_media(path,sender,recipient,mode,expires_at,bytes) values(media_path,me,p_recipient,p_mode,expiry,payload);
  insert into public.messages(sender,recipient,body,kind,image_path,image_mode,image_expires_at,client_nonce,reply_to)
    values(me,p_recipient,coalesce(p_body,''),'image',media_path,p_mode,expiry,p_nonce,reply) returning * into result;
  return result;
end $$;

create function public.nexo_open_ephemeral_photo(p_id text) returns text
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); mid public.messages.id%TYPE; msg public.messages; payload bytea;
begin
  if me is null then raise exception 'Přihlas se.'; end if;
  mid:=p_id;
  select * into msg from public.messages where id=mid and me in (sender,recipient) for update;
  if not found or msg.image_mode='normal' or msg.image_revoked_at is not null
     or (msg.image_expires_at is not null and msg.image_expires_at<=clock_timestamp())
     or (msg.image_mode='once' and msg.image_opened_at is not null)
     or private.is_blocked(msg.sender,msg.recipient) then raise exception 'Fotografie již není dostupná.'; end if;
  select bytes into payload from private.nexo_ephemeral_media where path=msg.image_path;
  if payload is null then raise exception 'Fotografie již není dostupná.'; end if;
  if msg.image_mode='once' and me=msg.recipient then
    delete from private.nexo_ephemeral_media where path=msg.image_path;
    update public.messages set image_opened_at=clock_timestamp() where id=mid;
  end if;
  return encode(payload,'base64');
end $$;

create function public.nexo_revoke_chat_photo(p_id text) returns text
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); mid public.messages.id%TYPE; msg public.messages;
begin
  mid:=p_id;
  select * into msg from public.messages where id=mid and sender=me and image_path is not null for update;
  if not found then raise exception 'Fotografie není dostupná.'; end if;
  update public.messages set image_revoked_at=coalesce(image_revoked_at,clock_timestamp()) where id=mid;
  delete from private.nexo_ephemeral_media where path=msg.image_path;
  return case when msg.image_mode='normal' then msg.image_path else null end;
end $$;

create function private.nexo_delete_ephemeral_photo() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.image_mode <> 'normal' then delete from private.nexo_ephemeral_media where path=old.image_path; end if;
  return old;
end $$;
create trigger nexo_delete_ephemeral_photo after delete on public.messages for each row execute function private.nexo_delete_ephemeral_photo();

create function public.nexo_purge_expired_chat_photos() returns void language sql security definer set search_path='' as $$
  delete from private.nexo_ephemeral_media where expires_at<=clock_timestamp();
$$;
revoke all on function public.nexo_send_ephemeral_photo(uuid,text,text,integer,uuid,text,text),public.nexo_open_ephemeral_photo(text),public.nexo_revoke_chat_photo(text),public.nexo_purge_expired_chat_photos() from public,anon,authenticated;
grant execute on function public.nexo_send_ephemeral_photo(uuid,text,text,integer,uuid,text,text),public.nexo_open_ephemeral_photo(text),public.nexo_revoke_chat_photo(text) to authenticated;
grant execute on function public.nexo_purge_expired_chat_photos() to service_role;
create function public.nexo_photo_modes_ready() returns boolean language sql stable set search_path='' as $$ select true; $$;
grant execute on function public.nexo_photo_modes_ready() to anon,authenticated;

-- Chat attachments are separate from public-facing profile photos.
insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', false)
on conflict (id) do update set public = false;

create index if not exists messages_image_path_idx on public.messages(image_path) where image_path is not null;

create or replace function private.nexo_chat_media_read(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or exists (
      select 1 from public.messages m
      where m.image_path = p_name and m.recipient = auth.uid()
        and split_part(p_name, '/', 1) = m.sender::text
        and not private.is_blocked(m.sender, m.recipient)
    )
  );
$$;
revoke all on function private.nexo_chat_media_read(text) from public;
grant execute on function private.nexo_chat_media_read(text) to authenticated, anon;

-- Restrictive policies also protect against any broader existing storage policies.
create policy nexo_chat_media_select_guard on storage.objects as restrictive for select
  to public using (bucket_id <> 'chat-media' or private.nexo_chat_media_read(name));
create policy nexo_chat_media_select on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and private.nexo_chat_media_read(name));
create policy nexo_chat_media_insert_guard on storage.objects as restrictive for insert to public
  with check (
    not (bucket_id = 'photos' and split_part(name, '/', 2) = 'chat')
    and (bucket_id <> 'chat-media' or (
      auth.uid() is not null and name ~ ('^' || auth.uid()::text || '/chat/[0-9a-f-]{36}[.]jpg$')
    ))
  );
create policy nexo_chat_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and name ~ ('^' || auth.uid()::text || '/chat/[0-9a-f-]{36}[.]jpg$'));
create policy nexo_chat_media_update_guard on storage.objects as restrictive for update to public
  using (bucket_id <> 'chat-media' and not (bucket_id = 'photos' and split_part(name, '/', 2) = 'chat'))
  with check (bucket_id <> 'chat-media' and not (bucket_id = 'photos' and split_part(name, '/', 2) = 'chat'));
create policy nexo_chat_media_delete_guard on storage.objects as restrictive for delete to public
  using (bucket_id <> 'chat-media' or split_part(name, '/', 1) = auth.uid()::text);
create policy nexo_chat_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and split_part(name, '/', 1) = auth.uid()::text);

-- A recipient cannot fabricate a reference to somebody else's private photo.
create or replace function private.nexo_chat_attachment_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.image_path is distinct from old.image_path and auth.uid() is not null then
      raise exception 'Fotografii odeslané zprávy nelze změnit.';
    end if;
    if new.image_path is not distinct from old.image_path then return new; end if;
  end if;
  if new.image_path is not null and (
    split_part(new.image_path, '/', 1) <> new.sender::text
    or split_part(new.image_path, '/', 2) <> 'chat'
    or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = new.image_path)
  ) then raise exception 'Fotografie není dostupná v soukromém úložišti.'; end if;
  return new;
end $$;
revoke all on function private.nexo_chat_attachment_guard() from public;
create trigger nexo_chat_attachment_guard before insert or update of image_path on public.messages
for each row execute function private.nexo_chat_attachment_guard();

-- Deployment health only: no user or object information is returned.
create or replace function public.nexo_chat_media_ready()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from storage.buckets where id = 'chat-media' and not public)
   and not exists (select 1 from storage.objects where bucket_id = 'photos' and split_part(name, '/', 2) = 'chat');
$$;
grant execute on function public.nexo_chat_media_ready() to anon, authenticated;

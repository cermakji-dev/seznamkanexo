-- Fotky klubů a míst pro web. Nahrává je jen správce, vidí je každý, kdo zná adresu.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('venues', 'venues', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists "místa – nahrává správce" on storage.objects;
create policy "místa – nahrává správce" on storage.objects for insert to authenticated
  with check (bucket_id = 'venues' and private.has_role('admin'));

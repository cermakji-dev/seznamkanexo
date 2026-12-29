-- A single durable consent timestamp per own profile, independent of browser/device.
-- Keep the existing immutable timestamp and never accept on behalf of another account.
create or replace function public.queero_sensitive_consent(p_accept boolean default false)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  accepted_at timestamptz;
begin
  if owner_id is null then
    raise exception 'Přihlášení je vyžadováno' using errcode = '42501';
  end if;
  if p_accept is true then
    update public.profiles
      set sensitive_consent_at = now()
      where id = owner_id and sensitive_consent_at is null;
  end if;
  select p.sensitive_consent_at into accepted_at
    from public.profiles p where p.id = owner_id;
  if not found then
    raise exception 'Profil nebyl nalezen' using errcode = 'P0002';
  end if;
  return accepted_at;
end;
$$;
revoke all on function public.queero_sensitive_consent(boolean) from public, anon;
grant execute on function public.queero_sensitive_consent(boolean) to authenticated;

-- One transaction via deploy/migrate.sh. Only whole years persist.
alter table public.profiles add column if not exists age_years integer;
alter table public.profiles alter column birthdate drop not null;

-- Legacy tester/seed functions and cached clients still submit a date.
-- Convert before row validation and never allow the value into storage.
create or replace function private.queero_age_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.birthdate is not null then
    if not isfinite(new.birthdate) then raise exception 'Invalid age'; end if;
    new.age_years := extract(year from age(current_date,new.birthdate))::integer;
    new.birthdate := null;
  end if;
  if new.age_years is null or new.age_years < 18 then
    raise exception 'Queero je pouze pro osoby starší 18 let';
  end if;
  if new.age_years > 99 then
    if tg_op='INSERT' then raise exception 'Invalid age'; end if;
    if old.birthdate is null and new.age_years is distinct from old.age_years then
      raise exception 'Invalid age';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.queero_age_only() from public,anon,authenticated;
drop trigger if exists aa_queero_age_only on public.profiles;
create trigger aa_queero_age_only before insert or update on public.profiles
  for each row execute function private.queero_age_only();

-- Preserve the installed versions of discovery, privacy and moderation functions.
-- Only change age(date) expressions in routines that read profile birthdates.
do $upgrade$
declare f record; src text; updated text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','private') and p.prokind='f'
      and p.prosrc ilike '%birthdate%' and p.proname <> 'queero_age_only'
  loop
    src := pg_get_functiondef(f.oid);
    updated := regexp_replace(src,
      '\mage\s*\(\s*(?:(?:current_date|now\(\))\s*,\s*)?([a-z_][a-z_0-9]*\.)?birthdate\s*\)',
      'make_interval(years => \1age_years)', 'gi');
    if updated <> src then execute updated; end if;
  end loop;
end $upgrade$;

update public.profiles
set age_years=extract(year from age(current_date,birthdate))::integer, birthdate=null
where birthdate is not null;
alter table public.profiles alter column age_years set not null;
alter table public.profiles drop constraint if exists queero_age_only_check;
alter table public.profiles add constraint queero_age_only_check
  check (birthdate is null and age_years >= 18);
do $verify$
begin
  if exists(select from public.profiles where birthdate is not null or age_years is null or age_years<18)
     or exists(select from pg_proc where pronamespace='public'::regnamespace
       and proname in ('nearby','profile_cards') and prosrc ilike '%birthdate%') then
    raise exception 'Incomplete age migration';
  end if;
end $verify$;

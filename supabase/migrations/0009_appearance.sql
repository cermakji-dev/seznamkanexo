-- Appearance is private per account and is never part of public dating profiles.
create table if not exists public.member_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  appearance text not null default 'dark' check (appearance in ('dark','light','color','system'))
);
alter table public.member_preferences drop constraint if exists member_preferences_appearance_check;
alter table public.member_preferences add constraint member_preferences_appearance_check check (appearance in ('dark','light','color','system'));
alter table public.member_preferences enable row level security;
revoke all on public.member_preferences from anon, authenticated;
grant select, insert, update on public.member_preferences to authenticated;
drop policy if exists "appearance own select" on public.member_preferences;
create policy "appearance own select" on public.member_preferences for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "appearance own insert" on public.member_preferences;
create policy "appearance own insert" on public.member_preferences for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "appearance own update" on public.member_preferences;
create policy "appearance own update" on public.member_preferences for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

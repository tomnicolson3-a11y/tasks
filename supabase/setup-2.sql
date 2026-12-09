-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Adds a private calendar link for each person, used by Apple Calendar sync.

create table if not exists public.feeds (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  token      text not null unique,
  created_at timestamptz not null default now()
);

alter table public.feeds enable row level security;

create policy "Read own feed"   on public.feeds for select using ((select auth.uid()) = user_id);
create policy "Add own feed"    on public.feeds for insert with check ((select auth.uid()) = user_id);
create policy "Delete own feed" on public.feeds for delete using ((select auth.uid()) = user_id);

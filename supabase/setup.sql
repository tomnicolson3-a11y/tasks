-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Creates one table for your pages and tasks; each person can only see and change their own rows.

create table if not exists public.items (
  id         text primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists items_user_id_idx on public.items (user_id);

alter table public.items enable row level security;

create policy "Read own items"   on public.items for select using ((select auth.uid()) = user_id);
create policy "Add own items"    on public.items for insert with check ((select auth.uid()) = user_id);
create policy "Change own items" on public.items for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own items" on public.items for delete using ((select auth.uid()) = user_id);

-- Live updates, so a change on your phone appears on your computer right away.
alter publication supabase_realtime add table public.items;

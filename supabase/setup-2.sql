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

-- Access for signed-in users (this project doesn't expose new tables automatically).
grant select, insert, update, delete on public.items to authenticated;
grant select, insert, delete on public.feeds to authenticated;
grant select, insert, update, delete on public.items, public.feeds to service_role;

-- The database stamps every change with its own clock, so devices can ask for
-- "what changed since my last sync" without trusting their own (possibly wrong) clocks.
create or replace function public.items_stamp() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists items_stamp on public.items;
create trigger items_stamp before insert or update on public.items for each row execute function public.items_stamp();
create index if not exists items_user_updated_idx on public.items (user_id, updated_at);

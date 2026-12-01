-- Optional private research notes, one owner per row.
create table if not exists public.research_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
alter table public.research_notes enable row level security;
revoke all on public.research_notes from public, anon, authenticated;
grant select, insert (body), delete on public.research_notes to authenticated;
drop policy if exists "Read own research notes" on public.research_notes;
create policy "Read own research notes" on public.research_notes for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Create own research notes" on public.research_notes;
create policy "Create own research notes" on public.research_notes for insert to authenticated with check ((select auth.uid())=user_id);
drop policy if exists "Delete own research notes" on public.research_notes;
create policy "Delete own research notes" on public.research_notes for delete to authenticated using ((select auth.uid())=user_id);
create index if not exists research_notes_user_date on public.research_notes (user_id,created_at desc);

-- Admin-published, publicly readable demonstration catalog revisions.
create table if not exists public.research_catalogs (
  id text primary key,
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  published boolean not null default false
);
alter table public.research_catalogs enable row level security;
revoke all on public.research_catalogs from public, anon, authenticated;
grant select on public.research_catalogs to anon, authenticated;
drop policy if exists "Read published catalogs" on public.research_catalogs;
create policy "Read published catalogs" on public.research_catalogs for select to anon, authenticated using (published);

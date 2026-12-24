-- daily-planner · Supabase schema
-- 在 Supabase 控制台 → SQL Editor 里整段粘贴运行一次即可（可重复执行）
-- 规则：每个登录用户只能读写自己那一行；一行存整份 app 文档。

create table if not exists public.planner_docs (
  owner_id   uuid primary key references auth.users (id) on delete cascade,
  doc        jsonb not null default '{}'::jsonb,
  rev        integer not null default 0,
  device     text,
  updated_at timestamptz not null default now()
);

alter table public.planner_docs enable row level security;

drop policy if exists "planner_docs_select_own" on public.planner_docs;
create policy "planner_docs_select_own"
  on public.planner_docs for select
  using (auth.uid() = owner_id);

drop policy if exists "planner_docs_insert_own" on public.planner_docs;
create policy "planner_docs_insert_own"
  on public.planner_docs for insert
  with check (auth.uid() = owner_id);

drop policy if exists "planner_docs_update_own" on public.planner_docs;
create policy "planner_docs_update_own"
  on public.planner_docs for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "planner_docs_delete_own" on public.planner_docs;
create policy "planner_docs_delete_own"
  on public.planner_docs for delete
  using (auth.uid() = owner_id);

grant select, insert, update, delete on public.planner_docs to authenticated;

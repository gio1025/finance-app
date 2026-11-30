-- Phase 1: categories + description_categories (no seed data)

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.description_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null,
  category_id uuid references public.categories(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, description)
);

alter table public.categories enable row level security;
alter table public.description_categories enable row level security;

drop policy if exists "categories own rows" on public.categories;
create policy "categories own rows" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "description_categories own rows" on public.description_categories;
create policy "description_categories own rows" on public.description_categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

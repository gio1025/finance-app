create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  target numeric(12, 2) check (target is null or target > 0),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.savings_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  amount numeric(12, 2) not null check (amount <> 0),
  created_at timestamptz not null default now(),
  foreign key (user_id, goal_id)
    references public.savings_goals (user_id, id)
    on delete cascade
);

create index if not exists savings_goals_user_created_idx
  on public.savings_goals (user_id, created_at desc);
create index if not exists savings_movements_user_goal_created_idx
  on public.savings_movements (user_id, goal_id, created_at desc);

alter table public.savings_goals enable row level security;
alter table public.savings_movements enable row level security;

drop policy if exists "Users manage their own savings goals" on public.savings_goals;
create policy "Users manage their own savings goals"
  on public.savings_goals for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users read their own savings movements" on public.savings_movements;
create policy "Users read their own savings movements"
  on public.savings_movements for select to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.savings_goals to authenticated;
grant select on public.savings_movements to authenticated;

create or replace function public.move_savings(p_goal_id uuid, p_amount numeric)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_goal_exists boolean;
  v_entry_balance numeric;
  v_user_saved numeric;
  v_goal_saved numeric;
begin
  if v_user_id is null then
    raise exception 'Sign in to move money to savings.';
  end if;
  if p_amount is null or p_amount = 0 or p_amount <> round(p_amount, 2)
    or p_amount::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'Enter a nonzero amount with up to two decimal places.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));

  select exists (
    select 1
    from public.savings_goals
    where id = p_goal_id and user_id = v_user_id
  ) into v_goal_exists;
  if not v_goal_exists then
    raise exception 'Savings goal not found.';
  end if;

  select coalesce(sum(case when type = 'income' then amount else -amount end), 0)
    into v_entry_balance
    from public.budget_entries
    where user_id = v_user_id;

  select coalesce(sum(amount), 0)
    into v_user_saved
    from public.savings_movements
    where user_id = v_user_id;

  select coalesce(sum(amount), 0)
    into v_goal_saved
    from public.savings_movements
    where user_id = v_user_id and goal_id = p_goal_id;

  if p_amount > 0 then
    if p_amount > v_entry_balance - v_user_saved then
      raise exception 'There is not enough available balance for this transfer.';
    end if;
  else
    if -p_amount > v_goal_saved then
      raise exception 'This withdrawal is greater than the amount saved.';
    end if;
  end if;

  insert into public.savings_movements (user_id, goal_id, amount)
    values (v_user_id, p_goal_id, p_amount);

  return v_goal_saved + p_amount;
end;
$$;

create or replace function public.delete_savings_goal(p_goal_id uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_saved numeric;
begin
  if v_user_id is null then
    raise exception 'Sign in to delete a savings goal.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));

  select coalesce(sum(amount), 0)
    into v_saved
    from public.savings_movements
    where user_id = v_user_id and goal_id = p_goal_id;

  delete from public.savings_goals
    where user_id = v_user_id and id = p_goal_id;
  if not found then
    raise exception 'Savings goal not found.';
  end if;

  return v_saved;
end;
$$;

revoke all on function public.move_savings(uuid, numeric) from public, anon, authenticated;
revoke all on function public.delete_savings_goal(uuid) from public, anon, authenticated;
grant execute on function public.move_savings(uuid, numeric) to authenticated;
grant execute on function public.delete_savings_goal(uuid) to authenticated;

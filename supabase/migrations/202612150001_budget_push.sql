-- Additive; existing attendance and expenses stay untouched.
begin;
create table if not exists public.nufri_budget_push (
  user_id uuid primary key references auth.users(id) on delete cascade,
  subscription jsonb not null check (
    jsonb_typeof(subscription) = 'object'
    and coalesce(length(subscription::text) <= 4096,false)
    and coalesce((subscription->>'endpoint') ~ '^https://web[.]push[.]apple[.]com/[A-Za-z0-9_/%.-]+$',false)
    and coalesce((subscription#>>'{keys,p256dh}') ~ '^B[A-Za-z0-9_-]{86}$',false)
    and coalesce((subscription#>>'{keys,auth}') ~ '^[A-Za-z0-9_-]{22}$',false)
  )
);
create unique index if not exists nufri_budget_push_endpoint on public.nufri_budget_push ((subscription->>'endpoint'));
alter table public.nufri_budget_push enable row level security;
revoke all on public.nufri_budget_push from public, anon, authenticated;
grant select, insert, update, delete on public.nufri_budget_push to authenticated, service_role;
drop policy if exists own_budget_push on public.nufri_budget_push;
create policy own_budget_push on public.nufri_budget_push for all to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.nufri_budget_push_runs (
  user_id uuid not null references auth.users(id) on delete cascade,
  run_date date not null,
  outcome text not null default 'claimed' check(outcome in ('claimed','submitted','expired','failed')),
  primary key(user_id,run_date)
);
alter table public.nufri_budget_push_runs enable row level security;
revoke all on public.nufri_budget_push_runs from public, anon, authenticated;
grant select, insert, update, delete on public.nufri_budget_push_runs to service_role;

create or replace function public.nufri_budget_targets(p_date date, p_after uuid default null)
returns table(user_id uuid, subscription jsonb)
language sql stable set search_path = ''
as $$
  select s.user_id,s.subscription from public.nufri_budget_push s
  join public.attendance_months m on m.user_id=s.user_id
    and m.storage_key='nufri-settings-v1-budget-'||to_char(p_date+2,'YYYY-MM')
  where (p_after is null or s.user_id>p_after)
    and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(m.payload)='array' then m.payload else '[]'::jsonb end) item
      where item->>'due'=to_char(p_date+2,'YYYY-MM-DD') and item->'paidOn'='null'::jsonb and item->'paidLegacy' is distinct from 'true'::jsonb)
    and not exists(select 1 from public.nufri_budget_push_runs r where r.user_id=s.user_id and r.run_date=p_date)
  order by s.user_id limit 100;
$$;
revoke execute on function public.nufri_budget_targets(date,uuid) from public,anon,authenticated;
grant execute on function public.nufri_budget_targets(date,uuid) to service_role;

create or replace function public.nufri_budget_claim(p_user uuid,p_date date,p_endpoint text)
returns boolean language sql volatile set search_path=''
as $$
  with claim as (
    insert into public.nufri_budget_push_runs(user_id,run_date)
    select s.user_id,p_date from public.nufri_budget_push s join public.attendance_months m
      on m.user_id=s.user_id and m.storage_key='nufri-settings-v1-budget-'||to_char(p_date+2,'YYYY-MM')
    where s.user_id=p_user and s.subscription->>'endpoint'=p_endpoint
      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(m.payload)='array' then m.payload else '[]'::jsonb end) item
        where item->>'due'=to_char(p_date+2,'YYYY-MM-DD') and item->'paidOn'='null'::jsonb and item->'paidLegacy' is distinct from 'true'::jsonb)
    on conflict do nothing returning 1
  ) select exists(select 1 from claim);
$$;
revoke execute on function public.nufri_budget_claim(uuid,date,text) from public,anon,authenticated;
grant execute on function public.nufri_budget_claim(uuid,date,text) to service_role;
commit;

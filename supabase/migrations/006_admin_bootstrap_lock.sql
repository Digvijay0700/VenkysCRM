create table if not exists public.admin_bootstrap_control (
  singleton boolean primary key default true check (singleton = true),
  status text not null default 'available'
    check (status in ('available', 'in_progress', 'completed')),
  claimed_at timestamptz,
  completed_at timestamptz
);

insert into public.admin_bootstrap_control (singleton, status)
values (true, 'available')
on conflict (singleton) do nothing;

alter table public.admin_bootstrap_control enable row level security;

revoke all on public.admin_bootstrap_control from anon, authenticated;
grant all on public.admin_bootstrap_control to service_role;

create or replace function public.claim_initial_admin_setup()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean;
begin
  update public.admin_bootstrap_control
  set status = 'in_progress',
      claimed_at = now()
  where singleton = true
    and (
      status = 'available'
      or (
        status = 'in_progress'
        and claimed_at < now() - interval '10 minutes'
      )
    )
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

create or replace function public.complete_initial_admin_setup()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_rows integer;
begin
  update public.admin_bootstrap_control
  set status = 'completed',
      completed_at = now()
  where singleton = true
    and status = 'in_progress';

  get diagnostics updated_rows = row_count;
  return updated_rows = 1;
end;
$$;

create or replace function public.release_initial_admin_setup()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_rows integer;
begin
  update public.admin_bootstrap_control
  set status = 'available',
      claimed_at = null
  where singleton = true
    and status = 'in_progress';

  get diagnostics updated_rows = row_count;
  return updated_rows = 1;
end;
$$;

revoke all on function public.claim_initial_admin_setup() from public, anon, authenticated;
revoke all on function public.complete_initial_admin_setup() from public, anon, authenticated;
revoke all on function public.release_initial_admin_setup() from public, anon, authenticated;

grant execute on function public.claim_initial_admin_setup() to service_role;
grant execute on function public.complete_initial_admin_setup() to service_role;
grant execute on function public.release_initial_admin_setup() to service_role;

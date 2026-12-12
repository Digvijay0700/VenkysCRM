-- Bala Industries CRM: Admin and Employee roles

-- 1. Create user profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  role text not null default 'employee'
    check (role in ('admin', 'employee')),
  created_at timestamptz not null default now()
);

-- 2. Function to read the logged-in user's role
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.profiles
  where id = (select auth.uid())
  limit 1;
$$;

grant execute on function public.current_user_role() to authenticated;

-- 3. Enable Row Level Security
alter table public.profiles enable row level security;

grant select, update on public.profiles to authenticated;

-- 4. Users can view their own profile; admins can view all profiles
create policy "View own profile or all profiles as admin"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or (select public.current_user_role()) = 'admin'
);

-- 5. Only admins can update profiles and roles
create policy "Only admins can update profiles"
on public.profiles
for update
to authenticated
using (
  (select public.current_user_role()) = 'admin'
)
with check (
  (select public.current_user_role()) = 'admin'
);

-- 6. Automatically create an employee profile for new accounts
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'employee')
  on conflict (id) do update
  set email = excluded.email;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- 7. Add profiles for existing Supabase accounts
insert into public.profiles (id, email, role)
select id, email, 'employee'
from auth.users
on conflict (id) do update
set email = excluded.email;

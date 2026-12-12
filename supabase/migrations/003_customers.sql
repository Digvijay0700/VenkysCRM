create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  company_name text,
  phone text not null,
  email text,
  location text,
  address text,
  notes text,
  created_by uuid not null default auth.uid()
    references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customers_created_by_idx
on public.customers(created_by);

create index if not exists customers_created_at_idx
on public.customers(created_at desc);

alter table public.customers enable row level security;

grant select, insert, update, delete
on public.customers to authenticated;

drop policy if exists "Admins view all customers" on public.customers;
create policy "Admins view all customers"
on public.customers for select
to authenticated
using ((select public.current_user_role()) = 'admin');

drop policy if exists "Employees view own customers" on public.customers;
create policy "Employees view own customers"
on public.customers for select
to authenticated
using (created_by = (select auth.uid()));

drop policy if exists "Create customers" on public.customers;
create policy "Create customers"
on public.customers for insert
to authenticated
with check (
  (select public.current_user_role()) = 'admin'
  or created_by = (select auth.uid())
);

drop policy if exists "Update customers" on public.customers;
create policy "Update customers"
on public.customers for update
to authenticated
using (
  (select public.current_user_role()) = 'admin'
  or created_by = (select auth.uid())
)
with check (
  (select public.current_user_role()) = 'admin'
  or created_by = (select auth.uid())
);

drop policy if exists "Admins delete customers" on public.customers;
create policy "Admins delete customers"
on public.customers for delete
to authenticated
using ((select public.current_user_role()) = 'admin');

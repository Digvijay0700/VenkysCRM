create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  company_name text,
  phone text not null,
  email text,
  source text not null check (
    source in (
      'Direct Call',
      'Email',
      'Website',
      'Existing Customer',
      'Sales Representative',
      'WhatsApp'
    )
  ),
  product text,
  quantity text,
  location text,
  status text not null default 'New' check (
    status in (
      'New',
      'Contacted',
      'Follow-up',
      'Qualified',
      'Converted',
      'Lost'
    )
  ),
  notes text,
  follow_up_date date,
  created_by uuid not null default auth.uid()
    references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists enquiries_created_by_idx
on public.enquiries(created_by);

create index if not exists enquiries_created_at_idx
on public.enquiries(created_at desc);

alter table public.enquiries enable row level security;

grant select, insert, update, delete
on public.enquiries to authenticated;

drop policy if exists "Admins view all enquiries" on public.enquiries;
create policy "Admins view all enquiries"
on public.enquiries for select
to authenticated
using ((select public.current_user_role()) = 'admin');

drop policy if exists "Employees view own enquiries" on public.enquiries;
create policy "Employees view own enquiries"
on public.enquiries for select
to authenticated
using (created_by = (select auth.uid()));

drop policy if exists "Create enquiries" on public.enquiries;
create policy "Create enquiries"
on public.enquiries for insert
to authenticated
with check (
  (select public.current_user_role()) = 'admin'
  or created_by = (select auth.uid())
);

drop policy if exists "Update enquiries" on public.enquiries;
create policy "Update enquiries"
on public.enquiries for update
to authenticated
using (
  (select public.current_user_role()) = 'admin'
  or created_by = (select auth.uid())
)
with check (
  (select public.current_user_role()) = 'admin'
  or created_by = (select auth.uid())
);

drop policy if exists "Admins delete enquiries" on public.enquiries;
create policy "Admins delete enquiries"
on public.enquiries for delete
to authenticated
using ((select public.current_user_role()) = 'admin');

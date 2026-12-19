begin;

alter table public.customers
  add column if not exists is_archived boolean not null default false;

alter table public.enquiries
  add column if not exists is_archived boolean not null default false;

create index if not exists idx_customers_is_archived
  on public.customers (is_archived);

create index if not exists idx_enquiries_is_archived
  on public.enquiries (is_archived);

commit;

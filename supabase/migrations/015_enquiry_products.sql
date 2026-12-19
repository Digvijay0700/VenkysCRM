begin;

create table if not exists public.enquiry_products (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  product_name text not null check (length(trim(product_name)) > 0),
  category text,
  description text,
  quantity text,
  unit text,
  requirements text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists enquiry_products_enquiry_idx
  on public.enquiry_products(enquiry_id, position);
alter table public.enquiry_products enable row level security;
drop policy if exists "CRM users manage enquiry products" on public.enquiry_products;
create policy "CRM users manage enquiry products" on public.enquiry_products
for all to authenticated using (
  exists (select 1 from public.enquiries e where e.id = enquiry_id
    and (public.current_user_role() = 'admin' or e.assigned_to = auth.uid()))
) with check (
  exists (select 1 from public.enquiries e where e.id = enquiry_id
    and (public.current_user_role() = 'admin' or e.assigned_to = auth.uid()))
);

insert into public.enquiry_products(enquiry_id, product_name, quantity, position)
select e.id, e.product, e.quantity, 0 from public.enquiries e
where nullif(trim(e.product), '') is not null
and not exists (select 1 from public.enquiry_products p where p.enquiry_id=e.id);
commit;

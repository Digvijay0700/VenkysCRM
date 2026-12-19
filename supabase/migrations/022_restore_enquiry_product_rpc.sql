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
drop policy if exists quotation_enquiry_products_access on public.enquiry_products;
create policy quotation_enquiry_products_access
on public.enquiry_products
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id))
)
with check (
  public.is_active_marketing_admin()
  or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id))
);
drop policy if exists quotation_enquiry_products_guard on public.enquiry_products;
create policy quotation_enquiry_products_guard
on public.enquiry_products
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id))
)
with check (
  public.is_active_marketing_admin()
  or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id))
);
grant select, insert, update, delete on public.enquiry_products to authenticated;

-- Migration 018 syncs quotation lines through this RPC so existing enquiry
-- workflows keep their product rows. Some deployed databases do not have the
-- original helper from migration 016, so restore its compatible behavior here.
create or replace function public.replace_enquiry_products(
  p_enquiry_id uuid,
  p_products jsonb
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_first jsonb;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin()
    or public.can_access_enquiry(p_enquiry_id)
  ) then
    raise exception 'You are not allowed to change this enquiry.';
  end if;

  if p_products is null or jsonb_typeof(p_products) <> 'array'
     or jsonb_array_length(p_products) = 0 then
    raise exception 'An enquiry must have at least one quotation product.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_products) as line(value)
    where nullif(trim(coalesce(value->>'product_name', '')), '') is null
  ) then
    raise exception 'Every quotation product must have a name.';
  end if;

  v_first := p_products->0;

  delete from public.enquiry_products
  where enquiry_id = p_enquiry_id;

  insert into public.enquiry_products(
    enquiry_id, product_name, category, description, quantity, unit,
    requirements, position
  )
  select
    p_enquiry_id,
    trim(value->>'product_name'),
    nullif(trim(value->>'category'), ''),
    nullif(trim(value->>'description'), ''),
    nullif(trim(value->>'quantity'), ''),
    nullif(trim(value->>'unit'), ''),
    nullif(trim(value->>'requirements'), ''),
    position::integer
  from jsonb_array_elements(p_products) with ordinality as lines(value, position);

  update public.enquiries
  set product = nullif(trim(v_first->>'product_name'), ''),
      quantity = nullif(trim(v_first->>'quantity'), ''),
      updated_at = now()
  where id = p_enquiry_id;
end;
$$;

revoke all on function public.replace_enquiry_products(uuid, jsonb)
  from public, anon;
grant execute on function public.replace_enquiry_products(uuid, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
commit;

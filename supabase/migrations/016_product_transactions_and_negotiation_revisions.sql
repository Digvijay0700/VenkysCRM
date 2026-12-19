begin;

alter table public.negotiations
  add column if not exists customer_decision text,
  add column if not exists follow_up_type text,
  add column if not exists revision_reason text,
  add column if not exists requested_changes text,
  add column if not exists relevant_products text,
  add column if not exists quantity_changes text,
  add column if not exists price_discount_changes text,
  add column if not exists next_follow_up_date date,
  add column if not exists quotation_request_id uuid references public.quotation_requests(id) on delete restrict,
  add column if not exists quotation_revision_id uuid references public.quotation_updates(id) on delete restrict;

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
  v_count integer;
  v_first jsonb;
  v_product_name text;
  v_quantity text;
begin
  if p_enquiry_id is null or p_products is null or jsonb_typeof(p_products) <> 'array' then
    raise exception 'An enquiry and product list are required.';
  end if;

  if not (
    public.is_active_marketing_admin()
    or public.can_access_enquiry(p_enquiry_id)
  ) then
    raise exception 'You are not allowed to change this enquiry.';
  end if;

  select count(*) into v_count
  from jsonb_array_elements(p_products)
  where nullif(trim(coalesce(value->>'product_name', '')), '') is not null;

  if v_count = 0 or v_count <> jsonb_array_length(p_products) then
    raise exception 'Every product row must contain a product name.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_products) as items(value)
    where trim(coalesce(value->>'quantity', '')) !~ '^[0-9]+([[:space:]]+[[:alpha:]]+)?$'
       or substring(trim(value->>'quantity') from '^[0-9]+')::numeric <= 0
       or substring(trim(value->>'quantity') from '^[0-9]+')::numeric > 9223372036854775807
  ) then
    raise exception 'Every product row must have a positive whole-number quantity.';
  end if;

  v_first := p_products->0;
  v_product_name := nullif(trim(v_first->>'product_name'), '');
  v_quantity := nullif(trim(v_first->>'quantity'), '');

  -- Replacement and legacy-field synchronization are one transaction.
  delete from public.enquiry_products where enquiry_id = p_enquiry_id;

  insert into public.enquiry_products(
    enquiry_id, product_name, category, description, quantity, unit, requirements, position
  )
  select
    p_enquiry_id,
    trim(value->>'product_name'),
    nullif(trim(value->>'category'), ''),
    nullif(trim(value->>'description'), ''),
    nullif(trim(value->>'quantity'), ''),
    nullif(trim(value->>'unit'), ''),
    nullif(trim(value->>'requirements'), ''),
    position
  from jsonb_array_elements(p_products) with ordinality as items(value, position);

  update public.enquiries
  set product = v_product_name,
      quantity = v_quantity,
      updated_at = now()
  where id = p_enquiry_id;
end;
$$;

revoke all on function public.replace_enquiry_products(uuid, jsonb) from public, anon;
grant execute on function public.replace_enquiry_products(uuid, jsonb) to authenticated;

create or replace function public.create_enquiry_with_products(
  p_customer_id uuid,
  p_customer_name text,
  p_company_name text,
  p_phone text,
  p_email text,
  p_source text,
  p_location text,
  p_notes text,
  p_follow_up_date date,
  p_products jsonb,
  p_request_details text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_enquiry_id uuid;
  v_first jsonb;
  v_product_name text;
  v_quantity text;
  v_count integer;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin()
    or public.is_active_marketing_employee()
  ) then
    raise exception 'An active Marketing account is required.';
  end if;

  if p_products is null or jsonb_typeof(p_products) <> 'array'
     or jsonb_array_length(p_products) = 0 then
    raise exception 'At least one product is required.';
  end if;

  select count(*) into v_count
  from jsonb_array_elements(p_products)
  where nullif(trim(coalesce(value->>'product_name', '')), '') is not null;
  if v_count <> jsonb_array_length(p_products) then
    raise exception 'Every product row must contain a product name.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_products) as items(value)
    where trim(coalesce(value->>'quantity', '')) !~ '^[0-9]+([[:space:]]+[[:alpha:]]+)?$'
       or substring(trim(value->>'quantity') from '^[0-9]+')::numeric <= 0
       or substring(trim(value->>'quantity') from '^[0-9]+')::numeric > 9223372036854775807
  ) then
    raise exception 'Every product row must have a positive whole-number quantity.';
  end if;

  v_first := p_products->0;
  v_product_name := nullif(trim(v_first->>'product_name'), '');
  v_quantity := nullif(trim(v_first->>'quantity'), '');

  insert into public.enquiries(
    customer_id, customer_name, company_name, phone, email, source,
    product, quantity, location, status, notes, follow_up_date,
    created_by, assigned_to
  )
  values (
    p_customer_id, trim(p_customer_name), nullif(trim(p_company_name), ''),
    trim(p_phone), nullif(trim(p_email), ''), p_source,
    v_product_name, v_quantity, nullif(trim(p_location), ''),
    'Waiting for Sales Quotation', nullif(trim(p_notes), ''),
    p_follow_up_date, auth.uid(), auth.uid()
  )
  returning id into v_enquiry_id;

  insert into public.enquiry_products(
    enquiry_id, product_name, category, description, quantity, unit, requirements, position
  )
  select
    v_enquiry_id,
    trim(value->>'product_name'),
    nullif(trim(value->>'category'), ''),
    nullif(trim(value->>'description'), ''),
    nullif(trim(value->>'quantity'), ''),
    nullif(trim(value->>'unit'), ''),
    nullif(trim(value->>'requirements'), ''),
    position
  from jsonb_array_elements(p_products) with ordinality as items(value, position);

  insert into public.quotation_requests(
    enquiry_id, requested_by, request_details, status
  )
  values (
    v_enquiry_id, auth.uid(), nullif(trim(p_request_details), ''), 'Sent to Sales'
  );

  if p_follow_up_date is not null then
    insert into public.follow_ups(
      enquiry_id, employee_id, scheduled_date, notes
    )
    values (
      v_enquiry_id, auth.uid(), p_follow_up_date, 'Initial follow-up'
    );
  end if;

  return v_enquiry_id;
end;
$$;

revoke all on function public.create_enquiry_with_products(uuid,text,text,text,text,text,text,text,date,jsonb,text) from public, anon;
grant execute on function public.create_enquiry_with_products(uuid,text,text,text,text,text,text,text,date,jsonb,text) to authenticated;

drop policy if exists "enquiry_products_active_assignment_guard" on public.enquiry_products;
create policy "enquiry_products_active_assignment_guard"
on public.enquiry_products
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and public.can_access_enquiry(enquiry_id)
  )
)
with check (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and public.can_access_enquiry(enquiry_id)
  )
);

commit;

begin;

create or replace function public.submit_sales_quote_request(
  p_enquiry_id uuid,
  p_products jsonb,
  p_request_details text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request_id uuid;
  v_details text;
begin
  if auth.uid() is null or not public.is_active_marketing_employee()
     or not public.can_access_enquiry(p_enquiry_id) then
    raise exception 'An active employee assigned to this enquiry is required.';
  end if;
  if p_products is null or jsonb_typeof(p_products) <> 'array'
     or jsonb_array_length(p_products) = 0 then
    raise exception 'Add at least one product and quantity for Sales.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_products)
      as item(product_name text, quantity text)
    where nullif(trim(product_name), '') is null
       or nullif(trim(quantity), '') is null
  ) then
    raise exception 'Every item needs a product name and quantity.';
  end if;

  perform public.replace_enquiry_products(p_enquiry_id, p_products);

  select concat_ws(E'\n',
    nullif(trim(p_request_details), ''),
    'Pricing request — Marketing has supplied products and quantities. Sales to complete all pricing and tax fields.'
  ) into v_details;

  insert into public.quotation_requests(
    enquiry_id, requested_by, request_details, status
  ) values (
    p_enquiry_id, auth.uid(), v_details, 'Sent to Sales'
  ) returning id into v_request_id;

  update public.enquiries
  set status = 'Waiting for Sales Quotation', updated_at = now()
  where id = p_enquiry_id
    and status not in ('Won', 'Lost');

  if not found then
    raise exception 'This enquiry is no longer active and cannot be sent to Sales.';
  end if;

  return v_request_id;
end;
$$;

revoke all on function public.submit_sales_quote_request(uuid, jsonb, text)
  from public, anon;
grant execute on function public.submit_sales_quote_request(uuid, jsonb, text)
  to authenticated;

notify pgrst, 'reload schema';
commit;

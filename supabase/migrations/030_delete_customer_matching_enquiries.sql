begin;

create or replace function public.admin_delete_customer(p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enquiry_ids uuid[];
  v_request_ids uuid[];
  v_quote_ids uuid[];
  v_deleted_enquiries integer;
begin
  if auth.uid() is null or not public.is_active_marketing_admin() then
    raise exception 'Only an active Admin can permanently delete customers.';
  end if;

  perform 1 from public.customers where id = p_customer_id for update;
  if not found then raise exception 'Customer not found.'; end if;

  -- Include directly linked leads plus unlinked leads whose contact identity
  -- matches this customer. Phone matching removes formatting/country code.
  with customer_identity as (
    select lower(btrim(c.customer_name)) as customer_name,
      lower(btrim(coalesce(c.company_name, ''))) as company_name,
      lower(btrim(coalesce(c.email, ''))) as email,
      case when length(digits.phone_digits) = 12 and left(digits.phone_digits, 2) = '91'
        then substr(digits.phone_digits, 3) else digits.phone_digits end as phone
    from public.customers c
    cross join lateral (select regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') as phone_digits) digits
    where c.id = p_customer_id
  ), enquiry_identity as (
    select e.id,
      lower(btrim(e.customer_name)) as customer_name,
      lower(btrim(coalesce(e.company_name, ''))) as company_name,
      lower(btrim(coalesce(e.email, ''))) as email,
      case when length(digits.phone_digits) = 12 and left(digits.phone_digits, 2) = '91'
        then substr(digits.phone_digits, 3) else digits.phone_digits end as phone
    from public.enquiries e
    cross join lateral (select regexp_replace(coalesce(e.phone, ''), '[^0-9]', '', 'g') as phone_digits) digits
  )
  select coalesce(array_agg(e.id), '{}'::uuid[]) into v_enquiry_ids
  from public.enquiries e
  join enquiry_identity ei on ei.id = e.id
  cross join customer_identity ci
  where e.customer_id = p_customer_id
    or (ci.phone <> '' and ei.phone = ci.phone)
    or (ci.email <> '' and ei.email = ci.email)
    or (ci.company_name <> '' and ei.customer_name = ci.customer_name
        and ei.company_name = ci.company_name);

  select coalesce(array_agg(id), '{}'::uuid[]) into v_request_ids
  from public.quotation_requests where enquiry_id = any(v_enquiry_ids);

  select coalesce(array_agg(id), '{}'::uuid[]) into v_quote_ids
  from public.quotations
  where customer_id = p_customer_id or enquiry_id = any(v_enquiry_ids);

  delete from public.activity_logs
  where record_id = p_customer_id or record_id = any(v_enquiry_ids)
     or record_id = any(v_request_ids) or record_id = any(v_quote_ids);
  delete from public.notifications where enquiry_id = any(v_enquiry_ids);
  delete from public.advance_payments where enquiry_id = any(v_enquiry_ids);
  delete from public.enquiry_assignment_history where enquiry_id = any(v_enquiry_ids);
  delete from public.follow_ups where enquiry_id = any(v_enquiry_ids);
  delete from public.hold_requests where enquiry_id = any(v_enquiry_ids);
  delete from public.negotiations where enquiry_id = any(v_enquiry_ids);
  delete from public.sales_handovers where enquiry_id = any(v_enquiry_ids);
  delete from public.quotation_updates
    where quotation_request_id = any(v_request_ids) or quotation_id = any(v_quote_ids);
  delete from public.quotation_requests where id = any(v_request_ids);
  delete from public.quotations where id = any(v_quote_ids);
  delete from public.enquiries where id = any(v_enquiry_ids);
  get diagnostics v_deleted_enquiries = row_count;
  delete from public.customers where id = p_customer_id;

  return jsonb_build_object('customer_id', p_customer_id,
    'deleted_enquiries', v_deleted_enquiries);
end;
$$;

notify pgrst, 'reload schema';
commit;

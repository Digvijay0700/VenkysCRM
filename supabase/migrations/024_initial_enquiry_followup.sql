begin;

-- Keep enquiry creation and its first reminder atomic. The marketing employee
-- who creates the enquiry owns the initial follow-up task.
create or replace function public.create_customer_enquiry(
  p_customer_name text,
  p_company_name text,
  p_phone text,
  p_email text,
  p_location text,
  p_source text,
  p_notes text,
  p_follow_up_date date
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_customer uuid;
  v_enquiry uuid;
begin
  if auth.uid() is null or not public.is_active_marketing_employee() then
    raise exception 'Active employee account required';
  end if;

  if nullif(trim(p_customer_name), '') is null
     or nullif(trim(p_phone), '') is null then
    raise exception 'Customer name and phone are required';
  end if;

  if p_source not in (
    'Direct Call', 'Email', 'Website', 'Existing Customer',
    'Sales Representative', 'WhatsApp'
  ) then
    raise exception 'Choose a valid enquiry source';
  end if;

  select c.id into v_customer
  from public.customers c
  where regexp_replace(c.phone, '\D', '', 'g') =
        regexp_replace(p_phone, '\D', '', 'g')
  limit 1;

  if v_customer is null then
    insert into public.customers(
      customer_name, company_name, phone, email, location, notes, created_by
    ) values (
      trim(p_customer_name), nullif(trim(p_company_name), ''), trim(p_phone),
      nullif(trim(p_email), ''), nullif(trim(p_location), ''),
      nullif(trim(p_notes), ''), auth.uid()
    ) returning id into v_customer;
  end if;

  insert into public.enquiries(
    customer_id, customer_name, company_name, phone, email, source, location,
    notes, follow_up_date, status, product, quantity, created_by, assigned_to
  ) values (
    v_customer, trim(p_customer_name), nullif(trim(p_company_name), ''),
    trim(p_phone), nullif(trim(p_email), ''), p_source,
    nullif(trim(p_location), ''), nullif(trim(p_notes), ''),
    p_follow_up_date, 'New', null, null, auth.uid(), auth.uid()
  ) returning id into v_enquiry;

  if p_follow_up_date is not null then
    insert into public.follow_ups(
      enquiry_id, employee_id, scheduled_date, notes
    ) values (
      v_enquiry, auth.uid(), p_follow_up_date,
      'Initial follow-up after enquiry capture'
    );
  end if;

  perform public.log_new_customer_enquiry(v_enquiry);

  return jsonb_build_object(
    'customer_id', v_customer,
    'enquiry_id', v_enquiry
  );
end;
$$;

revoke all on function public.create_customer_enquiry(
  text, text, text, text, text, text, text, date
) from public, anon;
grant execute on function public.create_customer_enquiry(
  text, text, text, text, text, text, text, date
) to authenticated;

notify pgrst, 'reload schema';
commit;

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

  select coalesce(array_agg(id), '{}'::uuid[]) into v_enquiry_ids
  from public.enquiries where customer_id = p_customer_id;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_request_ids
  from public.quotation_requests where enquiry_id = any(v_enquiry_ids);

  select coalesce(array_agg(id), '{}'::uuid[]) into v_quote_ids
  from public.quotations
  where customer_id = p_customer_id or enquiry_id = any(v_enquiry_ids);

  delete from public.activity_logs
  where record_id = p_customer_id
     or record_id = any(v_enquiry_ids)
     or record_id = any(v_request_ids)
     or record_id = any(v_quote_ids);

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

revoke all on function public.admin_delete_customer(uuid) from public, anon;
grant execute on function public.admin_delete_customer(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;

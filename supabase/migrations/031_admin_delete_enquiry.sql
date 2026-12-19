begin;

create or replace function public.admin_delete_enquiry(p_enquiry_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_ids uuid[];
  v_quote_ids uuid[];
begin
  if auth.uid() is null or not public.is_active_marketing_admin() then
    raise exception 'Only an active Admin can permanently delete enquiries.';
  end if;

  perform 1 from public.enquiries where id = p_enquiry_id for update;
  if not found then raise exception 'Enquiry not found.'; end if;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_request_ids
  from public.quotation_requests where enquiry_id = p_enquiry_id;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_quote_ids
  from public.quotations where enquiry_id = p_enquiry_id;

  delete from public.activity_logs
  where record_id = p_enquiry_id
     or record_id = any(v_request_ids)
     or record_id = any(v_quote_ids);
  delete from public.notifications where enquiry_id = p_enquiry_id;
  delete from public.advance_payments where enquiry_id = p_enquiry_id;
  delete from public.enquiry_assignment_history where enquiry_id = p_enquiry_id;
  delete from public.follow_ups where enquiry_id = p_enquiry_id;
  delete from public.hold_requests where enquiry_id = p_enquiry_id;
  delete from public.negotiations where enquiry_id = p_enquiry_id;
  delete from public.sales_handovers where enquiry_id = p_enquiry_id;
  delete from public.quotation_updates
    where quotation_request_id = any(v_request_ids) or quotation_id = any(v_quote_ids);
  delete from public.quotation_requests where id = any(v_request_ids);
  delete from public.quotations where id = any(v_quote_ids);
  delete from public.enquiry_products where enquiry_id = p_enquiry_id;
  delete from public.enquiries where id = p_enquiry_id;

  return jsonb_build_object('deleted_enquiry_id', p_enquiry_id);
end;
$$;

revoke all on function public.admin_delete_enquiry(uuid) from public, anon;
grant execute on function public.admin_delete_enquiry(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

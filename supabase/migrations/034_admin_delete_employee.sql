begin;

-- Remove a team account while keeping company records and transferring any
-- employee ownership or attribution to the active Admin performing the action.
create or replace function public.admin_prepare_employee_delete(p_employee_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_role text;
  v_assigned_enquiries integer := 0;
begin
  if v_admin_id is null or not public.is_active_marketing_admin() then
    raise exception 'Only an active Admin can permanently delete team accounts.';
  end if;

  if p_employee_id is null or p_employee_id = v_admin_id then
    raise exception 'You cannot delete your own account.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_employee_id
  for update;

  if v_role is null or v_role not in ('employee', 'sales') then
    raise exception 'Team account not found.';
  end if;

  update public.profiles set is_active = false where id = p_employee_id;

  update public.enquiries
  set created_by = v_admin_id
  where created_by = p_employee_id;

  update public.enquiries
  set assigned_to = v_admin_id
  where assigned_to = p_employee_id;
  get diagnostics v_assigned_enquiries = row_count;

  update public.customers
  set created_by = v_admin_id
  where created_by = p_employee_id;

  update public.quotations
  set created_by = v_admin_id
  where created_by = p_employee_id;

  update public.enquiry_assignment_history
  set previous_employee_id = case when previous_employee_id = p_employee_id then v_admin_id else previous_employee_id end,
      new_employee_id = case when new_employee_id = p_employee_id then v_admin_id else new_employee_id end,
      changed_by = case when changed_by = p_employee_id then v_admin_id else changed_by end
  where previous_employee_id = p_employee_id
     or new_employee_id = p_employee_id
     or changed_by = p_employee_id;

  update public.follow_ups set employee_id = v_admin_id where employee_id = p_employee_id;
  update public.quotation_requests set requested_by = v_admin_id where requested_by = p_employee_id;
  update public.quotation_updates set created_by = v_admin_id where created_by = p_employee_id;
  update public.negotiations set employee_id = v_admin_id where employee_id = p_employee_id;
  update public.advance_payments set recorded_by = v_admin_id where recorded_by = p_employee_id;
  update public.sales_handovers set handed_over_by = v_admin_id where handed_over_by = p_employee_id;

  update public.hold_requests
  set requested_by = case when requested_by = p_employee_id then v_admin_id else requested_by end,
      decided_by = case when decided_by = p_employee_id then v_admin_id else decided_by end
  where requested_by = p_employee_id or decided_by = p_employee_id;

  delete from public.notifications where employee_id = p_employee_id;
  update public.activity_logs set user_id = v_admin_id where user_id = p_employee_id;
  update public.sales_request_links set created_by = v_admin_id where created_by = p_employee_id;

  return jsonb_build_object('transferred_enquiries', v_assigned_enquiries);
end;
$$;

revoke all on function public.admin_prepare_employee_delete(uuid) from public, anon;
grant execute on function public.admin_prepare_employee_delete(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;

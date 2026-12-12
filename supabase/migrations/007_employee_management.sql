
begin;

-- 1. Secure employee enquiry reassignment
create or replace function public.admin_reassign_enquiry(
  p_enquiry_id uuid,
  p_new_employee_id uuid,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid;
  v_previous_employee_id uuid;
  v_history_id uuid;
begin
  -- Verify the caller is an active Admin.
  v_admin_id := auth.uid();

  if v_admin_id is null or not exists (
    select 1
    from public.profiles p
    where p.id = v_admin_id
      and p.role = 'admin'
      and p.is_active = true
  ) then
    raise exception 'Only active Admins can reassign enquiries.';
  end if;

  -- Lock the enquiry while reassignment is performed.
  select e.assigned_to
  into v_previous_employee_id
  from public.enquiries e
  where e.id = p_enquiry_id
  for update;

  if not found then
    raise exception 'Enquiry not found.';
  end if;

  -- Verify the new owner is an active Employee.
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_new_employee_id
      and p.role = 'employee'
      and p.is_active = true
  ) then
    raise exception 'The selected employee is inactive or invalid.';
  end if;

  if v_previous_employee_id = p_new_employee_id then
    raise exception 'The enquiry is already assigned to this employee.';
  end if;

  -- Change the enquiry owner.
  update public.enquiries
  set assigned_to = p_new_employee_id,
      updated_at = now()
  where id = p_enquiry_id;

  -- Permanently record the reassignment.
  insert into public.enquiry_assignment_history (
    enquiry_id,
    previous_employee_id,
    new_employee_id,
    changed_by,
    reason
  )
  values (
    p_enquiry_id,
    v_previous_employee_id,
    p_new_employee_id,
    v_admin_id,
    nullif(trim(p_reason), '')
  )
  returning id into v_history_id;

  -- Record the action in the activity log.
  insert into public.activity_logs (
    user_id,
    record_type,
    record_id,
    action,
    old_values,
    new_values
  )
  values (
    v_admin_id,
    'enquiry',
    p_enquiry_id,
    'reassigned',
    jsonb_build_object('assigned_to', v_previous_employee_id),
    jsonb_build_object('assigned_to', p_new_employee_id)
  );

  return v_history_id;
end;
$$;

-- Only authenticated users may invoke the function.
-- The function itself verifies Admin authorization.
revoke all on function public.admin_reassign_enquiry(uuid, uuid, text)
from public, anon;

grant execute on function public.admin_reassign_enquiry(uuid, uuid, text)
to authenticated;

commit;

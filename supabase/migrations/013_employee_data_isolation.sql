begin;

alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.enquiries enable row level security;
alter table public.enquiry_assignment_history enable row level security;
alter table public.follow_ups enable row level security;
alter table public.quotation_requests enable row level security;
alter table public.quotation_updates enable row level security;
alter table public.negotiations enable row level security;
alter table public.advance_payments enable row level security;
alter table public.sales_handovers enable row level security;
alter table public.hold_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.products enable row level security;
alter table public.admin_bootstrap_control enable row level security;

create or replace function public.can_access_customer(
  p_customer_id uuid,
  p_created_by uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'employee'
      and p.is_active = true
      and (
        exists (
          select 1
          from public.enquiries e
          where e.customer_id = p_customer_id
            and e.assigned_to = p.id
        )
        -- Allow INSERT ... RETURNING for a newly-created, not-yet-linked customer.
        or (
          p_created_by = p.id
          and not exists (
            select 1
            from public.enquiries e
            where e.customer_id = p_customer_id
          )
        )
      )
  );
$$;

create or replace function public.can_access_customer(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.customers c
    where c.id = p_customer_id
      and public.can_access_customer(c.id, c.created_by)
  );
$$;

revoke all on function public.can_access_customer(uuid) from public, anon;
revoke all on function public.can_access_customer(uuid, uuid) from public, anon;
grant execute on function public.can_access_customer(uuid) to authenticated;
grant execute on function public.can_access_customer(uuid, uuid) to authenticated;

-- A restrictive guard also constrains any additional permissive policy that
-- may exist in a deployed database outside this checked-in migration chain.
drop policy if exists "profiles_employee_isolation_guard" on public.profiles;
create policy "profiles_employee_isolation_guard"
on public.profiles
as restrictive
for all to authenticated
using (
  id = (select auth.uid())
  or public.is_active_marketing_admin()
)
with check (
  id = (select auth.uid())
  or public.is_active_marketing_admin()
);

revoke insert, update, delete on public.profiles from anon, authenticated;

revoke all privileges on table public.profiles from public, anon;
revoke all privileges on table public.customers from public, anon;
revoke all privileges on table public.enquiries from public, anon;
revoke all privileges on table public.enquiry_assignment_history from public, anon;
revoke all privileges on table public.follow_ups from public, anon;
revoke all privileges on table public.quotation_requests from public, anon;
revoke all privileges on table public.quotation_updates from public, anon;
revoke all privileges on table public.negotiations from public, anon;
revoke all privileges on table public.sales_handovers from public, anon;
revoke all privileges on table public.hold_requests from public, anon;
revoke all privileges on table public.notifications from public, anon;
revoke all privileges on table public.activity_logs from public, anon;
revoke all privileges on table public.products from public, anon;

grant select on public.enquiry_assignment_history to authenticated;
grant select, insert on public.sales_handovers to authenticated;
grant select on public.activity_logs to authenticated;
grant select, update on public.profiles to service_role;
grant select, insert on public.activity_logs to service_role;

-- Customers: replace department-wide employee access with current assignment access.
drop policy if exists "customers_select_marketing" on public.customers;
drop policy if exists "customers_insert_employee" on public.customers;
drop policy if exists "customers_update_employee" on public.customers;
drop policy if exists "customers_employee_select_assigned" on public.customers;
drop policy if exists "customers_employee_insert_own" on public.customers;
drop policy if exists "customers_employee_update_assigned" on public.customers;
drop policy if exists "Admins view all customers" on public.customers;
drop policy if exists "Employees view own customers" on public.customers;
drop policy if exists "Create customers" on public.customers;
drop policy if exists "Update customers" on public.customers;
drop policy if exists "Admins delete customers" on public.customers;

create policy "customers_employee_select_assigned"
on public.customers
for select to authenticated
using (
  public.is_active_marketing_employee()
  and public.can_access_customer(id, created_by)
);

create policy "customers_employee_insert_own"
on public.customers
for insert to authenticated
with check (
  public.is_active_marketing_employee()
  and created_by = (select auth.uid())
);

create policy "customers_employee_update_assigned"
on public.customers
for update to authenticated
using (
  public.is_active_marketing_employee()
  and public.can_access_customer(id, created_by)
)
with check (
  public.is_active_marketing_employee()
  and public.can_access_customer(id, created_by)
);

drop policy if exists "customers_employee_isolation_guard" on public.customers;
drop policy if exists "customers_employee_delete_guard" on public.customers;
create policy "customers_employee_isolation_guard"
on public.customers
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and public.can_access_customer(id, created_by)
  )
)
with check (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and public.can_access_customer(id, created_by)
  )
);

create policy "customers_employee_delete_guard"
on public.customers
as restrictive
for delete to authenticated
using (public.is_active_marketing_admin());

-- Enquiries: assignment, not creator, is the employee's access boundary.
drop policy if exists "enquiries_select_marketing" on public.enquiries;
drop policy if exists "enquiries_insert_employee" on public.enquiries;
drop policy if exists "enquiries_update_assigned_employee" on public.enquiries;
drop policy if exists "enquiries_employee_select_assigned" on public.enquiries;
drop policy if exists "enquiries_employee_insert_assigned" on public.enquiries;
drop policy if exists "enquiries_employee_update_assigned" on public.enquiries;
drop policy if exists "Admins view all enquiries" on public.enquiries;
drop policy if exists "Employees view own enquiries" on public.enquiries;
drop policy if exists "Create enquiries" on public.enquiries;
drop policy if exists "Update enquiries" on public.enquiries;
drop policy if exists "Admins delete enquiries" on public.enquiries;

create policy "enquiries_employee_select_assigned"
on public.enquiries
for select to authenticated
using (
  public.is_active_marketing_employee()
  and assigned_to = (select auth.uid())
);

create policy "enquiries_employee_insert_assigned"
on public.enquiries
for insert to authenticated
with check (
  public.is_active_marketing_employee()
  and created_by = (select auth.uid())
  and assigned_to = (select auth.uid())
  and (
    customer_id is null
    or public.can_access_customer(customer_id)
  )
);

create policy "enquiries_employee_update_assigned"
on public.enquiries
for update to authenticated
using (
  public.is_active_marketing_employee()
  and assigned_to = (select auth.uid())
)
with check (
  public.is_active_marketing_employee()
  and assigned_to = (select auth.uid())
  and (
    customer_id is null
    or public.can_access_customer(customer_id)
  )
);

drop policy if exists "enquiries_employee_isolation_guard" on public.enquiries;
drop policy if exists "enquiries_employee_delete_guard" on public.enquiries;
create policy "enquiries_employee_isolation_guard"
on public.enquiries
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and assigned_to = (select auth.uid())
  )
)
with check (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and assigned_to = (select auth.uid())
    and (
      customer_id is null
      or public.can_access_customer(customer_id)
    )
  )
);

create policy "enquiries_employee_delete_guard"
on public.enquiries
as restrictive
for delete to authenticated
using (public.is_active_marketing_admin());

create or replace function public.prevent_employee_customer_admin_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_marketing_admin() then
    if tg_op = 'UPDATE' and (
      to_jsonb(new)->'created_by' is distinct from to_jsonb(old)->'created_by'
      or to_jsonb(new)->'is_archived' is distinct from to_jsonb(old)->'is_archived'
    ) then
      raise exception 'Only an active Admin can change customer ownership or archive status.';
    end if;

    if to_jsonb(new)->'is_archived' = 'true'::jsonb then
      raise exception 'Only an active Admin can archive customers.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists prevent_employee_customer_admin_changes
on public.customers;
create trigger prevent_employee_customer_admin_changes
before insert or update on public.customers
for each row execute function public.prevent_employee_customer_admin_changes();

create or replace function public.prevent_employee_enquiry_admin_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_marketing_admin() then
    if tg_op = 'UPDATE' and (
      to_jsonb(new)->'created_by' is distinct from to_jsonb(old)->'created_by'
      or to_jsonb(new)->'assigned_to' is distinct from to_jsonb(old)->'assigned_to'
      or to_jsonb(new)->'is_archived' is distinct from to_jsonb(old)->'is_archived'
    ) then
      raise exception 'Only an active Admin can change enquiry ownership or archive status.';
    end if;

    if to_jsonb(new)->'is_archived' = 'true'::jsonb then
      raise exception 'Only an active Admin can archive enquiries.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists prevent_employee_enquiry_admin_changes
on public.enquiries;
create trigger prevent_employee_enquiry_admin_changes
before insert or update on public.enquiries
for each row execute function public.prevent_employee_enquiry_admin_changes();

create or replace function public.transfer_pending_followups_on_reassignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_to is distinct from old.assigned_to
     and new.assigned_to is not null then
    update public.follow_ups
    set employee_id = new.assigned_to,
        updated_at = now()
    where enquiry_id = new.id
      and is_completed = false
      and employee_id is distinct from new.assigned_to;
  end if;

  return new;
end;
$$;

drop trigger if exists transfer_pending_followups_on_reassignment
on public.enquiries;
create trigger transfer_pending_followups_on_reassignment
after update of assigned_to on public.enquiries
for each row execute function public.transfer_pending_followups_on_reassignment();

create or replace function public.audit_enquiry_assignment_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_history_id uuid;
  v_reason text;
begin
  if new.assigned_to is not distinct from old.assigned_to then
    return new;
  end if;

  v_actor_id := (select auth.uid());
  if v_actor_id is null or not public.is_active_marketing_admin() then
    raise exception 'Only an active Admin can change enquiry ownership.';
  end if;

  v_reason := nullif(current_setting('bala.assignment_reason', true), '');

  insert into public.enquiry_assignment_history (
    enquiry_id,
    previous_employee_id,
    new_employee_id,
    changed_by,
    reason
  ) values (
    new.id,
    old.assigned_to,
    new.assigned_to,
    v_actor_id,
    v_reason
  )
  returning id into v_history_id;

  insert into public.activity_logs (
    user_id,
    record_type,
    record_id,
    action,
    old_values,
    new_values
  ) values (
    v_actor_id,
    'enquiry',
    new.id,
    'reassigned',
    jsonb_build_object('assigned_to', old.assigned_to),
    jsonb_build_object('assigned_to', new.assigned_to)
  );

  perform set_config('bala.assignment_history_id', v_history_id::text, true);
  return new;
end;
$$;

drop trigger if exists audit_enquiry_assignment_change on public.enquiries;
create trigger audit_enquiry_assignment_change
after update of assigned_to on public.enquiries
for each row execute function public.audit_enquiry_assignment_change();

-- Keep the RPC API while making the trigger the sole source of reassignment audit rows.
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
  v_admin_id := (select auth.uid());

  if v_admin_id is null or not public.is_active_marketing_admin() then
    raise exception 'Only active Admins can reassign enquiries.';
  end if;

  select e.assigned_to
  into v_previous_employee_id
  from public.enquiries e
  where e.id = p_enquiry_id
  for update;

  if not found then
    raise exception 'Enquiry not found.';
  end if;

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

  perform set_config(
    'bala.assignment_reason',
    coalesce(nullif(trim(p_reason), ''), ''),
    true
  );
  perform set_config('bala.assignment_history_id', '', true);

  update public.enquiries
  set assigned_to = p_new_employee_id,
      updated_at = now()
  where id = p_enquiry_id;

  v_history_id := nullif(
    current_setting('bala.assignment_history_id', true),
    ''
  )::uuid;
  perform set_config('bala.assignment_reason', '', true);
  perform set_config('bala.assignment_history_id', '', true);

  if v_history_id is null then
    raise exception 'Enquiry reassignment audit was not recorded.';
  end if;

  return v_history_id;
end;
$$;

-- Only the current assignee may view an enquiry's assignment history.
drop policy if exists "assignment_history_employee_select"
on public.enquiry_assignment_history;
drop policy if exists "assignment_history_employee_select_assigned"
on public.enquiry_assignment_history;

create policy "assignment_history_employee_select_assigned"
on public.enquiry_assignment_history
for select to authenticated
using (
  public.is_active_marketing_employee()
  and public.can_access_enquiry(enquiry_id)
);

drop policy if exists "assignment_history_employee_isolation_guard"
on public.enquiry_assignment_history;
create policy "assignment_history_employee_isolation_guard"
on public.enquiry_assignment_history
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

revoke insert, update, delete
on public.enquiry_assignment_history
from anon, authenticated;

drop policy if exists "follow_ups_employee_isolation_guard" on public.follow_ups;
create policy "follow_ups_employee_isolation_guard"
on public.follow_ups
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
    and employee_id = (select auth.uid())
  )
);

drop policy if exists "quotation_requests_employee_isolation_guard"
on public.quotation_requests;
create policy "quotation_requests_employee_isolation_guard"
on public.quotation_requests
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

drop policy if exists "quotation_updates_employee_isolation_guard"
on public.quotation_updates;
create policy "quotation_updates_employee_isolation_guard"
on public.quotation_updates
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and public.can_access_quotation_request(quotation_request_id)
  )
)
with check (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and public.can_access_quotation_request(quotation_request_id)
  )
);

drop policy if exists "negotiations_employee_isolation_guard"
on public.negotiations;
create policy "negotiations_employee_isolation_guard"
on public.negotiations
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
    and employee_id = (select auth.uid())
  )
);

drop policy if exists "sales_handovers_employee_isolation_guard"
on public.sales_handovers;
create policy "sales_handovers_employee_isolation_guard"
on public.sales_handovers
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
    and handed_over_by = (select auth.uid())
  )
);

drop policy if exists "sales_handovers_admin_insert"
on public.sales_handovers;
create policy "sales_handovers_admin_insert"
on public.sales_handovers
for insert
to authenticated
with check (
  public.is_active_marketing_admin()
  and handed_over_by = (select auth.uid())
);

create or replace function public.enforce_sales_handover_eligibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enquiry_status text;
  v_assigned_to uuid;
  v_assigned_role text;
begin
  if auth.uid() is null
     or new.handed_over_by is distinct from (select auth.uid()) then
    raise exception 'The handover actor must be the authenticated user.';
  end if;

  select e.status, e.assigned_to, p.role
  into v_enquiry_status, v_assigned_to, v_assigned_role
  from public.enquiries e
  join public.profiles p on p.id = e.assigned_to
  where e.id = new.enquiry_id
  for update of e;

  if not found then
    raise exception 'Enquiry not found.';
  end if;

  if v_assigned_role is null or v_assigned_role not in ('employee', 'admin') then
    raise exception 'A sales handover requires an enquiry assigned to an Employee or Admin.';
  end if;

  if not (
    public.is_active_marketing_admin()
    or (
      public.is_active_marketing_employee()
      and v_assigned_to is not distinct from (select auth.uid())
    )
  ) then
    raise exception 'Only an active Admin or the active assigned employee can create a handover.';
  end if;

  if v_enquiry_status <> 'Won' then
    raise exception 'A sales handover requires a Won enquiry.';
  end if;

  if not exists (
    select 1
    from public.advance_payments p
    where p.enquiry_id = new.enquiry_id
      and p.amount > 0
      and p.payment_date is not null
      and length(trim(p.transaction_reference)) > 0
  ) then
    raise exception 'A sales handover requires a valid advance payment.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_sales_handover_eligibility
on public.sales_handovers;
create trigger enforce_sales_handover_eligibility
before insert on public.sales_handovers
for each row execute function public.enforce_sales_handover_eligibility();

drop policy if exists "hold_requests_employee_isolation_guard"
on public.hold_requests;
create policy "hold_requests_employee_isolation_guard"
on public.hold_requests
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
    and requested_by = (select auth.uid())
    and status = 'Pending'
    and decided_by is null
    and decided_at is null
    and hold_until is null
  )
);

-- A notification tied to reassigned work is visible only to its current assignee.
drop policy if exists "notifications_employee_select" on public.notifications;
drop policy if exists "notifications_employee_update" on public.notifications;
drop policy if exists "notifications_employee_select_assigned" on public.notifications;
drop policy if exists "notifications_employee_update_assigned" on public.notifications;

create policy "notifications_employee_select_assigned"
on public.notifications
for select to authenticated
using (
  public.is_active_marketing_employee()
  and employee_id = (select auth.uid())
  and (enquiry_id is null or public.can_access_enquiry(enquiry_id))
);

create policy "notifications_employee_update_assigned"
on public.notifications
for update to authenticated
using (
  public.is_active_marketing_employee()
  and employee_id = (select auth.uid())
  and (enquiry_id is null or public.can_access_enquiry(enquiry_id))
)
with check (
  public.is_active_marketing_employee()
  and employee_id = (select auth.uid())
  and (enquiry_id is null or public.can_access_enquiry(enquiry_id))
);

drop policy if exists "notifications_employee_isolation_guard" on public.notifications;
create policy "notifications_employee_isolation_guard"
on public.notifications
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and employee_id = (select auth.uid())
    and (enquiry_id is null or public.can_access_enquiry(enquiry_id))
  )
)
with check (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and employee_id = (select auth.uid())
    and (enquiry_id is null or public.can_access_enquiry(enquiry_id))
  )
);

-- Keep an employee's own log private once the referenced work is reassigned.
drop policy if exists "activity_logs_employee_select" on public.activity_logs;
drop policy if exists "activity_logs_employee_select_assigned" on public.activity_logs;

create policy "activity_logs_employee_select_assigned"
on public.activity_logs
for select to authenticated
using (
  public.is_active_marketing_employee()
  and user_id = (select auth.uid())
  and (
    (record_type = 'enquiry' and public.can_access_enquiry(record_id))
    or (record_type = 'customer' and public.can_access_customer(record_id))
  )
);

drop policy if exists "activity_logs_employee_isolation_guard" on public.activity_logs;
create policy "activity_logs_employee_isolation_guard"
on public.activity_logs
as restrictive
for all to authenticated
using (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and user_id = (select auth.uid())
    and (
      (record_type = 'enquiry' and public.can_access_enquiry(record_id))
      or (record_type = 'customer' and public.can_access_customer(record_id))
    )
  )
)
with check (
  public.is_active_marketing_admin()
  or (
    public.is_active_marketing_employee()
    and user_id = (select auth.uid())
    and (
      (record_type = 'enquiry' and public.can_access_enquiry(record_id))
      or (record_type = 'customer' and public.can_access_customer(record_id))
    )
  )
);

revoke insert, update, delete on public.activity_logs from anon, authenticated;

-- Payment amounts are not available through direct table reads, including for
-- admins. Admins retrieve complete rows through the checked RPC below.
drop policy if exists "advance_payments_employee_insert" on public.advance_payments;
drop policy if exists "advance_payments_employee_isolation_guard" on public.advance_payments;
create policy "advance_payments_employee_isolation_guard"
on public.advance_payments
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

drop policy if exists "advance_payments_direct_insert_guard" on public.advance_payments;
drop policy if exists "advance_payments_direct_update_guard" on public.advance_payments;
drop policy if exists "advance_payments_direct_delete_guard" on public.advance_payments;
create policy "advance_payments_direct_insert_guard"
on public.advance_payments
as restrictive
for insert to authenticated
with check (false);
create policy "advance_payments_direct_update_guard"
on public.advance_payments
as restrictive
for update to authenticated
using (false)
with check (false);
create policy "advance_payments_direct_delete_guard"
on public.advance_payments
as restrictive
for delete to authenticated
using (false);

revoke all privileges on table public.advance_payments
from public, anon, authenticated;

grant select (
  id,
  enquiry_id,
  payment_date,
  transaction_reference,
  recorded_by,
  created_at
)
on public.advance_payments to authenticated;

-- Shared catalogue data is visible to active marketing users; only active
-- admins may write it even if a broader permissive policy is present.
drop policy if exists "products_employee_isolation_guard" on public.products;
create policy "products_employee_isolation_guard"
on public.products
as restrictive
for all to authenticated
using (public.is_active_marketing_user())
with check (public.is_active_marketing_admin());

create or replace function public.admin_list_advance_payments(
  p_enquiry_id uuid default null
)
returns table (
  id uuid,
  enquiry_id uuid,
  amount numeric,
  payment_date date,
  transaction_reference text,
  payment_proof_path text,
  recorded_by uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_marketing_admin() then
    raise exception 'Only an active Admin can view complete payment records.';
  end if;

  return query
  select
    p.id,
    p.enquiry_id,
    p.amount,
    p.payment_date,
    p.transaction_reference,
    p.payment_proof_path,
    p.recorded_by,
    p.created_at
  from public.advance_payments p
  where p_enquiry_id is null or p.enquiry_id = p_enquiry_id
  order by p.payment_date desc, p.created_at desc;
end;
$$;

revoke all on function public.admin_list_advance_payments(uuid) from public, anon;
grant execute on function public.admin_list_advance_payments(uuid) to authenticated;

-- Payment recording must be limited to the assigned employee or an active Admin.
create or replace function public.record_advance_payment_and_win(
  p_enquiry_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_transaction_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enquiry public.enquiries%rowtype;
  v_quantity_text text;
  v_quantity bigint;
  v_remaining bigint;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin()
    or public.is_active_marketing_employee()
  ) then
    raise exception 'You are not authorized to record this payment.';
  end if;

  if p_amount is null or p_amount <= 0
     or p_payment_date is null
     or nullif(trim(p_transaction_reference), '') is null then
    raise exception 'Enter a valid amount, payment date and transaction reference.';
  end if;

  select e.* into v_enquiry
  from public.enquiries e
  where e.id = p_enquiry_id
  for update;

  if not found then
    raise exception 'Enquiry not found.';
  end if;

  if not public.is_active_marketing_admin()
     and v_enquiry.assigned_to is distinct from (select auth.uid()) then
    raise exception 'You can record payment only for an enquiry assigned to your account.';
  end if;

  if v_enquiry.status = 'Won' then
    raise exception 'This enquiry is already Won. Stock cannot be deducted again.';
  end if;

  if v_enquiry.status <> 'Awaiting Advance Payment' then
    raise exception 'Customer approval is required before recording advance payment.';
  end if;

  if nullif(trim(v_enquiry.product), '') is null then
    raise exception 'This enquiry has no selected product.';
  end if;

  v_quantity_text := trim(coalesce(v_enquiry.quantity, ''));

  if v_quantity_text !~ '^[0-9]+([[:space:]]+[[:alpha:]]+)?$' then
    raise exception 'Enter a whole-number product quantity, such as 100.';
  end if;

  v_quantity := substring(v_quantity_text from '^[0-9]+')::bigint;

  if v_quantity <= 0 then
    raise exception 'Product quantity must be greater than zero.';
  end if;

  update public.products
  set stock_quantity = stock_quantity - v_quantity,
      updated_at = now()
  where name = v_enquiry.product
    and is_active = true
    and stock_quantity >= v_quantity
  returning stock_quantity into v_remaining;

  if not found then
    if not exists (
      select 1 from public.products
      where name = v_enquiry.product and is_active = true
    ) then
      raise exception 'Selected product was not found in active inventory.';
    else
      raise exception 'Insufficient stock for %. Required: %.', v_enquiry.product, v_quantity;
    end if;
  end if;

  insert into public.advance_payments (
    enquiry_id, amount, payment_date, transaction_reference, recorded_by
  ) values (
    p_enquiry_id, p_amount, p_payment_date,
    trim(p_transaction_reference), (select auth.uid())
  );

  update public.enquiries
  set status = 'Won',
      updated_at = now()
  where id = p_enquiry_id;

  insert into public.sales_handovers (
    enquiry_id, handed_over_by, notes
  ) values (
    p_enquiry_id, (select auth.uid()),
    'Automatically handed over to Sales after advance payment and inventory deduction.'
  )
  on conflict (enquiry_id) do nothing;

  return jsonb_build_object(
    'success', true,
    'product', v_enquiry.product,
    'quantity_deducted', v_quantity,
    'remaining_stock', v_remaining
  );
end;
$$;

revoke all on function public.record_advance_payment_and_win(uuid, numeric, date, text)
from public, anon;
grant execute on function public.record_advance_payment_and_win(uuid, numeric, date, text)
to authenticated;

-- Restrict helper and trigger functions to the roles that need to invoke them.
revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

revoke all on function public.is_active_marketing_user() from public, anon;
grant execute on function public.is_active_marketing_user() to authenticated;

revoke all on function public.is_active_marketing_employee() from public, anon;
grant execute on function public.is_active_marketing_employee() to authenticated;

revoke all on function public.is_active_marketing_admin() from public, anon;
grant execute on function public.is_active_marketing_admin() to authenticated;

revoke all on function public.can_access_enquiry(uuid) from public, anon;
grant execute on function public.can_access_enquiry(uuid) to authenticated;

revoke all on function public.can_access_quotation_request(uuid) from public, anon;
grant execute on function public.can_access_quotation_request(uuid) to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.check_enquiry_advance_before_won() from public, anon, authenticated;
revoke all on function public.validate_hold_request_insert() from public, anon, authenticated;
revoke all on function public.prevent_followup_during_active_hold() from public, anon, authenticated;
revoke all on function public.prevent_employee_customer_admin_changes() from public, anon, authenticated;
revoke all on function public.prevent_employee_enquiry_admin_changes() from public, anon, authenticated;
revoke all on function public.transfer_pending_followups_on_reassignment()
from public, anon, authenticated;
revoke all on function public.audit_enquiry_assignment_change()
from public, anon, authenticated;
revoke all on function public.enforce_sales_handover_eligibility()
from public, anon, authenticated;

revoke all on function public.admin_reassign_enquiry(uuid, uuid, text) from public, anon;
grant execute on function public.admin_reassign_enquiry(uuid, uuid, text) to authenticated;

revoke all on function public.decide_hold_request(uuid, boolean, text) from public, anon;
grant execute on function public.decide_hold_request(uuid, boolean, text) to authenticated;

commit;

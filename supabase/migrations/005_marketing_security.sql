begin;

-- 1. Security helper functions

create or replace function public.is_active_marketing_user()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
  );
$$;

create or replace function public.is_active_marketing_employee()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'employee'
      and p.is_active = true
  );
$$;

create or replace function public.is_active_marketing_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.is_active = true
  );
$$;

create or replace function public.can_access_enquiry(p_enquiry_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.enquiries e
    join public.profiles p on p.id = (select auth.uid())
    where e.id = p_enquiry_id
      and e.assigned_to = p.id
      and p.role = 'employee'
      and p.is_active = true
  );
$$;

create or replace function public.can_access_quotation_request(p_request_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.quotation_requests qr
    join public.enquiries e on e.id = qr.enquiry_id
    join public.profiles p on p.id = (select auth.uid())
    where qr.id = p_request_id
      and e.assigned_to = p.id
      and p.role = 'employee'
      and p.is_active = true
  );
$$;

-- 2. Remove existing policies so old permissions cannot override new ones

do $$
declare
  policy_record record;
begin
  for policy_record in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );
  end loop;
end;
$$;

-- 3. Enable RLS on all CRM tables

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
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

-- 4. Profiles: users see their own profile; Admin sees all profiles

create policy "profiles_select_own_or_admin"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or public.is_active_marketing_admin()
);

-- No direct profile updates or deletes.
-- Employee management will use secure server-side functions.

-- 5. Customers: all active Marketing employees can view and manage.
-- Admin can view but cannot change customer records.

create policy "customers_select_marketing"
on public.customers
for select
to authenticated
using (public.is_active_marketing_user());

create policy "customers_insert_employee"
on public.customers
for insert
to authenticated
with check (
  public.is_active_marketing_employee()
  and created_by = (select auth.uid())
);

create policy "customers_update_employee"
on public.customers
for update
to authenticated
using (public.is_active_marketing_employee())
with check (public.is_active_marketing_employee());

-- 6. Enquiries: all active Marketing users can view all enquiries.
-- Employees can create enquiries and edit only their assigned enquiries.

create policy "enquiries_select_marketing"
on public.enquiries
for select
to authenticated
using (public.is_active_marketing_user());

create policy "enquiries_insert_employee"
on public.enquiries
for insert
to authenticated
with check (
  public.is_active_marketing_employee()
  and created_by = (select auth.uid())
  and assigned_to = (select auth.uid())
);

create policy "enquiries_update_assigned_employee"
on public.enquiries
for update
to authenticated
using (
  public.is_active_marketing_employee()
  and assigned_to = (select auth.uid())
)
with check (
  public.is_active_marketing_employee()
  and assigned_to = (select auth.uid())
);

-- No direct enquiry deletion policy.

-- 7. Follow-ups: Admin can view all.
-- Employees can access follow-ups only for their assigned enquiries.

create policy "followups_admin_select"
on public.follow_ups
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "followups_employee_select"
on public.follow_ups
for select
to authenticated
using (public.can_access_enquiry(enquiry_id));

create policy "followups_employee_insert"
on public.follow_ups
for insert
to authenticated
with check (
  public.can_access_enquiry(enquiry_id)
  and employee_id = (select auth.uid())
);

create policy "followups_employee_update"
on public.follow_ups
for update
to authenticated
using (
  public.can_access_enquiry(enquiry_id)
  and employee_id = (select auth.uid())
)
with check (
  public.can_access_enquiry(enquiry_id)
  and employee_id = (select auth.uid())
);

-- 8. Quotation requests

create policy "quotation_requests_admin_select"
on public.quotation_requests
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "quotation_requests_employee_select"
on public.quotation_requests
for select
to authenticated
using (public.can_access_enquiry(enquiry_id));

create policy "quotation_requests_employee_insert"
on public.quotation_requests
for insert
to authenticated
with check (
  public.can_access_enquiry(enquiry_id)
  and requested_by = (select auth.uid())
);

create policy "quotation_requests_employee_update"
on public.quotation_requests
for update
to authenticated
using (public.can_access_enquiry(enquiry_id))
with check (public.can_access_enquiry(enquiry_id));

-- 9. Quotation updates

create policy "quotation_updates_admin_select"
on public.quotation_updates
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "quotation_updates_employee_select"
on public.quotation_updates
for select
to authenticated
using (
  public.can_access_quotation_request(quotation_request_id)
);

create policy "quotation_updates_employee_insert"
on public.quotation_updates
for insert
to authenticated
with check (
  public.can_access_quotation_request(quotation_request_id)
  and created_by = (select auth.uid())
);

-- 10. Negotiations

create policy "negotiations_admin_select"
on public.negotiations
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "negotiations_employee_select"
on public.negotiations
for select
to authenticated
using (public.can_access_enquiry(enquiry_id));

create policy "negotiations_employee_insert"
on public.negotiations
for insert
to authenticated
with check (
  public.can_access_enquiry(enquiry_id)
  and employee_id = (select auth.uid())
);

-- 11. Advance payments

create policy "advance_payments_admin_select"
on public.advance_payments
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "advance_payments_employee_select"
on public.advance_payments
for select
to authenticated
using (public.can_access_enquiry(enquiry_id));

create policy "advance_payments_employee_insert"
on public.advance_payments
for insert
to authenticated
with check (
  public.can_access_enquiry(enquiry_id)
  and recorded_by = (select auth.uid())
);

-- No direct payment update or deletion policy.

-- 12. Sales handovers

create policy "sales_handovers_admin_select"
on public.sales_handovers
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "sales_handovers_employee_select"
on public.sales_handovers
for select
to authenticated
using (public.can_access_enquiry(enquiry_id));

create policy "sales_handovers_employee_insert"
on public.sales_handovers
for insert
to authenticated
with check (
  public.can_access_enquiry(enquiry_id)
  and handed_over_by = (select auth.uid())
);

-- 13. Assignment history: department-wide read-only history

create policy "assignment_history_admin_select"
on public.enquiry_assignment_history
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "assignment_history_employee_select"
on public.enquiry_assignment_history
for select
to authenticated
using (public.is_active_marketing_employee());

-- No direct history editing or deletion.

-- 14. Notifications: employees see and update their own notifications.
-- Admin can view all notifications.

create policy "notifications_employee_select"
on public.notifications
for select
to authenticated
using (
  public.is_active_marketing_employee()
  and employee_id = (select auth.uid())
);

create policy "notifications_employee_update"
on public.notifications
for update
to authenticated
using (
  public.is_active_marketing_employee()
  and employee_id = (select auth.uid())
)
with check (
  public.is_active_marketing_employee()
  and employee_id = (select auth.uid())
);

create policy "notifications_admin_select"
on public.notifications
for select
to authenticated
using (public.is_active_marketing_admin());

-- 15. Activity logs: Admin sees all; employees see their own logs.

create policy "activity_logs_admin_select"
on public.activity_logs
for select
to authenticated
using (public.is_active_marketing_admin());

create policy "activity_logs_employee_select"
on public.activity_logs
for select
to authenticated
using (
  public.is_active_marketing_employee()
  and user_id = (select auth.uid())
);

commit;
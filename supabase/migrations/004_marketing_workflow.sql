begin;

-- 1. Employee activation
alter table public.profiles
add column if not exists is_active boolean not null default true;

-- Set the designated CRM Admin account
update public.profiles
set role = 'admin'
where lower(email) = 'mirzabeige@venkeys.in';

-- 2. Enquiry assignment and customer relationship
alter table public.enquiries
add column if not exists customer_id uuid,
add column if not exists assigned_to uuid;

-- Existing enquiries remain assigned to their creators
update public.enquiries
set assigned_to = created_by
where assigned_to is null;

alter table public.enquiries
alter column assigned_to set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'enquiries_customer_id_fkey'
  ) then
    alter table public.enquiries
    add constraint enquiries_customer_id_fkey
    foreign key (customer_id)
    references public.customers(id)
    on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'enquiries_assigned_to_fkey'
  ) then
    alter table public.enquiries
    add constraint enquiries_assigned_to_fkey
    foreign key (assigned_to)
    references public.profiles(id)
    on delete restrict;
  end if;
end $$;

create index if not exists enquiries_customer_id_idx
on public.enquiries(customer_id);

create index if not exists enquiries_assigned_to_idx
on public.enquiries(assigned_to);

-- 3. Update enquiry statuses
alter table public.enquiries
drop constraint if exists enquiries_status_check;

update public.enquiries
set status = 'Negotiation'
where status = 'Qualified';

-- Do not assume old Converted enquiries have received advance payment
update public.enquiries
set status = 'Awaiting Advance Payment'
where status = 'Converted';

alter table public.enquiries
add constraint enquiries_status_check
check (
  status in (
    'New',
    'Contacted',
    'Waiting for Sales Quotation',
    'Quotation Sent to Customer',
    'Negotiation',
    'Follow-up',
    'Awaiting Advance Payment',
    'Won',
    'Lost'
  )
);

-- 4. Enquiry assignment history
create table if not exists public.enquiry_assignment_history (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  previous_employee_id uuid references public.profiles(id) on delete restrict,
  new_employee_id uuid not null references public.profiles(id) on delete restrict,
  changed_by uuid not null references public.profiles(id) on delete restrict,
  reason text,
  changed_at timestamptz not null default now()
);

create index if not exists assignment_history_enquiry_idx
on public.enquiry_assignment_history(enquiry_id, changed_at desc);

-- Record the original assignment of existing enquiries
insert into public.enquiry_assignment_history (
  enquiry_id,
  previous_employee_id,
  new_employee_id,
  changed_by,
  reason
)
select
  e.id,
  null,
  e.assigned_to,
  e.created_by,
  'Initial assignment'
from public.enquiries e
where not exists (
  select 1
  from public.enquiry_assignment_history h
  where h.enquiry_id = e.id
);

-- 5. Follow-up history
create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  employee_id uuid not null references public.profiles(id) on delete restrict,
  scheduled_date date not null,
  customer_response text,
  notes text,
  completed_at timestamptz,
  next_follow_up_date date,
  is_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists follow_ups_enquiry_idx
on public.follow_ups(enquiry_id);

create index if not exists follow_ups_employee_date_idx
on public.follow_ups(employee_id, scheduled_date);

-- 6. Requests sent to Sales
create table if not exists public.quotation_requests (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  request_details text,
  status text not null default 'Draft'
    check (status in ('Draft', 'Sent to Sales', 'Response Received', 'Cancelled')),
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists quotation_requests_enquiry_idx
on public.quotation_requests(enquiry_id);

-- 7. Quotations received from Sales and sent to customers
create table if not exists public.quotation_updates (
  id uuid primary key default gen_random_uuid(),
  quotation_request_id uuid not null references public.quotation_requests(id) on delete restrict,
  received_date date,
  sent_to_customer_date date,
  revision_number integer not null default 1 check (revision_number > 0),
  quotation_reference text,
  notes text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists quotation_updates_request_idx
on public.quotation_updates(quotation_request_id);

-- 8. Negotiation history
create table if not exists public.negotiations (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  employee_id uuid not null references public.profiles(id) on delete restrict,
  discussion_date timestamptz not null default now(),
  customer_response text,
  notes text,
  next_action text,
  created_at timestamptz not null default now()
);

create index if not exists negotiations_enquiry_idx
on public.negotiations(enquiry_id, discussion_date desc);

-- 9. Advance payment records
create table if not exists public.advance_payments (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  payment_date date not null,
  transaction_reference text not null
    check (length(trim(transaction_reference)) > 0),
  payment_proof_path text,
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists advance_payments_enquiry_idx
on public.advance_payments(enquiry_id);

-- 10. Sales handover records
create table if not exists public.sales_handovers (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null unique references public.enquiries(id) on delete restrict,
  handed_over_by uuid not null references public.profiles(id) on delete restrict,
  handed_over_at timestamptz not null default now(),
  notes text
);

-- 11. In-app notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete restrict,
  type text not null
    check (type in ('follow_up_due', 'follow_up_overdue', 'enquiry_assigned', 'system')),
  message text not null,
  enquiry_id uuid references public.enquiries(id) on delete restrict,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_employee_idx
on public.notifications(employee_id, is_read, created_at desc);

-- 12. Activity logs
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete restrict,
  record_type text not null,
  record_id uuid,
  action text not null,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_record_idx
on public.activity_logs(record_type, record_id, created_at desc);

create index if not exists activity_logs_user_idx
on public.activity_logs(user_id, created_at desc);

-- 13. Prevent an enquiry becoming Won without a valid advance payment
create or replace function public.check_enquiry_advance_before_won()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'Won' and not exists (
    select 1
    from public.advance_payments p
    where p.enquiry_id = new.id
      and p.amount > 0
      and p.payment_date is not null
      and length(trim(p.transaction_reference)) > 0
  ) then
    raise exception 'An enquiry requires a recorded advance payment before it can be marked Won.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_advance_before_won on public.enquiries;

create trigger enforce_advance_before_won
before insert or update of status
on public.enquiries
for each row
execute function public.check_enquiry_advance_before_won();

commit;

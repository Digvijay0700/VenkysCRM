begin;

create table public.hold_requests (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (length(trim(reason)) > 0),
  status text not null default 'Pending'
    check (status in ('Pending', 'Approved', 'Rejected')),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id) on delete restrict,
  decided_at timestamptz,
  hold_until timestamptz,
  admin_note text,
  constraint hold_decision_fields_check check (
    (status = 'Pending' and decided_by is null and decided_at is null and hold_until is null)
    or
    (status = 'Approved' and decided_by is not null and decided_at is not null and hold_until is not null)
    or
    (status = 'Rejected' and decided_by is not null and decided_at is not null and hold_until is null)
  )
);

create index hold_requests_enquiry_idx
on public.hold_requests(enquiry_id, requested_at desc);

create index hold_requests_status_idx
on public.hold_requests(status, requested_at desc);

create unique index hold_requests_one_pending_per_enquiry
on public.hold_requests(enquiry_id)
where status = 'Pending';

alter table public.hold_requests enable row level security;

grant select, insert on public.hold_requests to authenticated;

create policy "hold_requests_admin_select"
on public.hold_requests
for select to authenticated
using (public.is_active_marketing_admin());

create policy "hold_requests_employee_select"
on public.hold_requests
for select to authenticated
using (public.can_access_enquiry(enquiry_id));

create policy "hold_requests_employee_insert"
on public.hold_requests
for insert to authenticated
with check (
  public.can_access_enquiry(enquiry_id)
  and requested_by = (select auth.uid())
  and status = 'Pending'
  and decided_by is null
  and decided_at is null
  and hold_until is null
);

create or replace function public.validate_hold_request_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  enquiry_status text;
begin
  select e.status into enquiry_status
  from public.enquiries e
  where e.id = new.enquiry_id;

  if enquiry_status is null then
    raise exception 'Enquiry not found.';
  end if;

  if enquiry_status in ('Won', 'Lost') then
    raise exception 'Won or Lost enquiries cannot be put on Hold.';
  end if;

  if exists (
    select 1
    from public.hold_requests h
    where h.enquiry_id = new.enquiry_id
      and (
        h.status = 'Pending'
        or (h.status = 'Approved' and h.hold_until > now())
      )
  ) then
    raise exception 'A pending request or active Hold already exists.';
  end if;

  return new;
end;
$$;

create trigger validate_hold_request_before_insert
before insert on public.hold_requests
for each row execute function public.validate_hold_request_insert();

create or replace function public.decide_hold_request(
  p_request_id uuid,
  p_approve boolean,
  p_admin_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.hold_requests%rowtype;
  enquiry_status text;
begin
  if not public.is_active_marketing_admin() then
    raise exception 'Only an active Admin can decide Hold requests.';
  end if;

  select * into request_row
  from public.hold_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Hold request not found.';
  end if;

  if request_row.status <> 'Pending' then
    raise exception 'This request has already been decided.';
  end if;

  if p_approve then
    select status into enquiry_status
    from public.enquiries
    where id = request_row.enquiry_id;

    if enquiry_status in ('Won', 'Lost') then
      raise exception 'Won or Lost enquiries cannot be put on Hold.';
    end if;

    if exists (
      select 1 from public.hold_requests h
      where h.enquiry_id = request_row.enquiry_id
        and h.id <> p_request_id
        and h.status = 'Approved'
        and h.hold_until > now()
    ) then
      raise exception 'An active Hold already exists for this enquiry.';
    end if;

    update public.hold_requests
    set status = 'Approved',
        decided_by = (select auth.uid()),
        decided_at = now(),
        hold_until = now() + interval '48 hours',
        admin_note = nullif(trim(p_admin_note), '')
    where id = p_request_id;
  else
    update public.hold_requests
    set status = 'Rejected',
        decided_by = (select auth.uid()),
        decided_at = now(),
        admin_note = nullif(trim(p_admin_note), '')
    where id = p_request_id;
  end if;
end;
$$;

revoke all on function public.decide_hold_request(uuid, boolean, text) from public;
grant execute on function public.decide_hold_request(uuid, boolean, text) to authenticated;


create or replace function public.prevent_followup_during_active_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.hold_requests h
    where h.enquiry_id = new.enquiry_id
      and h.status = 'Approved'
      and h.hold_until > now()
  ) then
    raise exception 'This enquiry is currently on Hold. Follow-up scheduling is paused.';
  end if;
  return new;
end;
$$;

create trigger prevent_followup_during_active_hold_trigger
before insert on public.follow_ups
for each row execute function public.prevent_followup_during_active_hold();

commit;

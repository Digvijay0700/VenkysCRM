begin;

do $$
begin
  if exists (
    select 1
    from public.quotation_updates
    group by quotation_request_id, revision_number
    having count(*) > 1
  ) then
    raise exception 'Duplicate quotation revision numbers exist; resolve them before applying migration 017.';
  end if;
end;
$$;

create unique index if not exists quotation_updates_request_revision_uidx
  on public.quotation_updates(quotation_request_id, revision_number);

create or replace function public.record_quotation_received(
  p_request_id uuid,
  p_received_date date,
  p_reference text,
  p_notes text
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_request public.quotation_requests%rowtype;
  v_revision integer;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin()
    or public.is_active_marketing_employee()
  ) then
    raise exception 'An active Marketing account is required.';
  end if;

  if p_request_id is null or p_received_date is null then
    raise exception 'A quotation request and received date are required.';
  end if;

  select qr.* into v_request
  from public.quotation_requests qr
  where qr.id = p_request_id
  for update;

  if not found then
    raise exception 'The quotation request is unavailable.';
  end if;

  if v_request.status = 'Cancelled' then
    raise exception 'A cancelled quotation request cannot receive a quotation.';
  end if;

  select coalesce(max(qu.revision_number), 0) + 1
  into v_revision
  from public.quotation_updates qu
  where qu.quotation_request_id = p_request_id;

  insert into public.quotation_updates(
    quotation_request_id, received_date, revision_number,
    quotation_reference, notes, created_by
  )
  values (
    p_request_id, p_received_date, v_revision,
    nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), auth.uid()
  );

  update public.quotation_requests
  set status = 'Response Received', updated_at = now()
  where id = p_request_id;

  return v_revision;
end;
$$;

revoke all on function public.record_quotation_received(uuid, date, text, text)
  from public, anon;
grant execute on function public.record_quotation_received(uuid, date, text, text)
  to authenticated;

create or replace function public.prevent_lost_enquiry_reopening()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'Lost'
     and new.status <> 'Lost'
     and not public.is_active_marketing_admin() then
    raise exception 'A Lost enquiry cannot be reopened by an employee.';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_lost_enquiry_reopening()
  from public, anon;
drop trigger if exists prevent_lost_enquiry_reopening
  on public.enquiries;
create trigger prevent_lost_enquiry_reopening
before update of status on public.enquiries
for each row
execute function public.prevent_lost_enquiry_reopening();

create or replace function public.prevent_followup_for_terminal_enquiry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select e.status into v_status
  from public.enquiries e
  where e.id = new.enquiry_id;

  if v_status in ('Lost', 'Won') then
    raise exception 'A follow-up cannot be scheduled for a terminal enquiry.';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_followup_for_terminal_enquiry()
  from public, anon;
drop trigger if exists prevent_followup_for_terminal_enquiry
  on public.follow_ups;
create trigger prevent_followup_for_terminal_enquiry
before insert or update of enquiry_id on public.follow_ups
for each row
execute function public.prevent_followup_for_terminal_enquiry();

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
  v_line record;
  v_quantity_text text;
  v_quantity bigint;
  v_remaining bigint;
  v_total_quantity bigint := 0;
  v_line_count integer := 0;
  v_deductions jsonb := '[]'::jsonb;
  v_first_product text;
  v_first_quantity bigint;
  v_first_remaining bigint;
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

  for v_line in
    select line.product_name, line.quantity
    from (
      select ep.product_name, ep.quantity, ep.position, ep.id::text as line_id
      from public.enquiry_products ep
      where ep.enquiry_id = p_enquiry_id
      union all
      select v_enquiry.product, v_enquiry.quantity, 0, 'legacy'
      where not exists (
        select 1 from public.enquiry_products ep
        where ep.enquiry_id = p_enquiry_id
      )
    ) as line
    order by line.position, line.line_id
  loop
    if nullif(trim(v_line.product_name), '') is null then
      raise exception 'Every enquiry product must have a product name.';
    end if;

    v_quantity_text := trim(coalesce(v_line.quantity, ''));
    if v_quantity_text !~ '^[0-9]+([[:space:]]+[[:alpha:]]+)?$' then
      raise exception 'Enter a whole-number quantity for %, such as 100.', v_line.product_name;
    end if;

    v_quantity := substring(v_quantity_text from '^[0-9]+')::bigint;
    if v_quantity <= 0 then
      raise exception 'Quantity for % must be greater than zero.', v_line.product_name;
    end if;

    update public.products p
    set stock_quantity = p.stock_quantity - v_quantity,
        updated_at = now()
    where p.name = v_line.product_name
      and p.is_active = true
      and p.stock_quantity >= v_quantity
    returning p.stock_quantity into v_remaining;

    if not found then
      if not exists (
        select 1 from public.products p
        where p.name = v_line.product_name and p.is_active = true
      ) then
        raise exception 'Selected product % was not found in active inventory.', v_line.product_name;
      else
        raise exception 'Insufficient stock for %. Required: %.', v_line.product_name, v_quantity;
      end if;
    end if;

    if v_line_count = 0 then
      v_first_product := v_line.product_name;
      v_first_quantity := v_quantity;
      v_first_remaining := v_remaining;
    end if;

    v_line_count := v_line_count + 1;
    v_total_quantity := v_total_quantity + v_quantity;
    v_deductions := v_deductions || jsonb_build_array(jsonb_build_object(
      'product', v_line.product_name,
      'quantity_deducted', v_quantity,
      'remaining_stock', v_remaining
    ));
  end loop;

  if v_line_count = 0 then
    raise exception 'This enquiry has no product details.';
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
    'product', v_first_product,
    'quantity_deducted', v_first_quantity,
    'remaining_stock', v_first_remaining,
    'total_quantity_deducted', v_total_quantity,
    'product_deductions', v_deductions
  );
end;
$$;

revoke all on function public.record_advance_payment_and_win(uuid, numeric, date, text)
  from public, anon;
grant execute on function public.record_advance_payment_and_win(uuid, numeric, date, text)
  to authenticated;

commit;

-- Atomic advance payment, stock deduction, Won status and Sales handover.
create or replace function public.record_advance_payment_and_win(
  p_enquiry_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_transaction_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enquiry public.enquiries%rowtype;
  v_quantity_text text;
  v_quantity bigint;
  v_remaining bigint;
begin
  if auth.uid() is null or not public.is_active_marketing_user() then
    raise exception 'You are not authorized to record this payment.';
  end if;

  if p_amount is null or p_amount <= 0
     or p_payment_date is null
     or nullif(trim(p_transaction_reference), '') is null then
    raise exception 'Enter a valid amount, payment date and transaction reference.';
  end if;

  -- Lock enquiry so two simultaneous requests cannot deduct stock twice.
  select * into v_enquiry
  from public.enquiries
  where id = p_enquiry_id
  for update;

  if not found then
    raise exception 'Enquiry not found.';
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

  -- Atomic stock check and deduction. Fails if stock is insufficient.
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
    trim(p_transaction_reference), auth.uid()
  );

  update public.enquiries
  set status = 'Won',
      updated_at = now()
  where id = p_enquiry_id;

  insert into public.sales_handovers (
    enquiry_id, handed_over_by, notes
  ) values (
    p_enquiry_id, auth.uid(),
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

revoke all on function public.record_advance_payment_and_win(uuid, numeric, date, text) from public;
grant execute on function public.record_advance_payment_and_win(uuid, numeric, date, text) to authenticated;

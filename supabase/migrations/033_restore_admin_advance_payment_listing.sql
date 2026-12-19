begin;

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
  select p.id, p.enquiry_id, p.amount, p.payment_date,
    p.transaction_reference, p.payment_proof_path, p.recorded_by, p.created_at
  from public.advance_payments p
  where p_enquiry_id is null or p.enquiry_id = p_enquiry_id
  order by p.payment_date desc, p.created_at desc;
end;
$$;

revoke all on function public.admin_list_advance_payments(uuid) from public, anon;
grant execute on function public.admin_list_advance_payments(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

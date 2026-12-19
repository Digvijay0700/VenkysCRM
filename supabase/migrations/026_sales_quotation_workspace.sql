begin;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('admin', 'employee', 'sales'));

create or replace function public.is_active_sales_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'sales'
      and p.is_active = true
  );
$$;
revoke all on function public.is_active_sales_user() from public, anon;
grant execute on function public.is_active_sales_user() to authenticated;

alter table public.quotation_updates
  add column if not exists quotation_id uuid
  references public.quotations(id) on delete set null;

-- Sales sees only the requests it needs to price. This SECURITY DEFINER RPC
-- returns request context without giving the Sales role general CRM table access.
create or replace function public.get_sales_quote_queue()
returns jsonb
language plpgsql
stable
security definer
  set search_path = ''
as $$
declare
  v_queue jsonb;
begin
  if auth.uid() is null or not (
    public.is_active_sales_user() or public.is_active_marketing_admin()
  ) then
    raise exception 'Active Sales or Admin account required.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'request', to_jsonb(qr),
      'enquiry', jsonb_build_object(
        'id', e.id,
        'customer_id', e.customer_id,
        'customer_name', e.customer_name,
        'company_name', e.company_name,
        'phone', e.phone,
        'email', e.email,
        'location', e.location,
      'address', c.address,
        'status', e.status,
        'created_at', e.created_at
      ),
      'products', coalesce((
        select jsonb_agg(to_jsonb(ep) order by ep.position, ep.created_at)
        from public.enquiry_products ep
        where ep.enquiry_id = e.id
      ), case when e.product is not null then jsonb_build_array(jsonb_build_object(
        'id', 'legacy-' || e.id::text,
        'enquiry_id', e.id,
        'product_name', e.product,
        'category', null,
        'description', null,
        'quantity', e.quantity,
        'unit', null,
        'requirements', null,
        'position', 1
      )) else '[]'::jsonb end),
      'revisions', coalesce((
        select jsonb_agg(to_jsonb(qu) order by qu.revision_number desc)
        from public.quotation_updates qu
        where qu.quotation_request_id = qr.id
      ), '[]'::jsonb)
    ) order by qr.requested_at desc
  ), '[]'::jsonb)
  into v_queue
  from public.quotation_requests qr
  join public.enquiries e on e.id = qr.enquiry_id
  left join public.customers c on c.id = e.customer_id
  where qr.status in ('Sent to Sales', 'Response Received');

  return v_queue;
end;
$$;
revoke all on function public.get_sales_quote_queue() from public, anon;
grant execute on function public.get_sales_quote_queue() to authenticated;

create or replace function public.return_sales_quotation(
  p_request_id uuid,
  p_quote jsonb,
  p_item_prices jsonb
)
returns jsonb
language plpgsql
security definer
  set search_path = ''
as $$
declare
  v_request public.quotation_requests%rowtype;
  v_enquiry public.enquiries%rowtype;
  v_customer public.customers%rowtype;
  v_quote_id uuid;
  v_revision_id uuid;
  v_revision integer;
  v_quote_number text;
  v_number integer;
  v_year integer := extract(year from current_date)::integer;
  v_item_count integer;
  v_subtotal numeric(14,2);
  v_cgst numeric(14,2);
  v_sgst numeric(14,2);
  v_igst numeric(14,2);
  v_freight numeric(14,2);
  v_total numeric(14,2);
  v_tax_mode text;
  v_received_date date;
begin
  if auth.uid() is null or not (
    public.is_active_sales_user() or public.is_active_marketing_admin()
  ) then
    raise exception 'Active Sales or Admin account required.';
  end if;
  if p_request_id is null or p_quote is null or jsonb_typeof(p_quote) <> 'object'
     or jsonb_typeof(p_item_prices) <> 'array' then
    raise exception 'A quotation request and priced items are required.';
  end if;

  select * into v_request
  from public.quotation_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Quotation request not found.';
  end if;
  if v_request.status <> 'Sent to Sales' then
    raise exception 'This quotation request is no longer available to Sales.';
  end if;

  select * into v_enquiry from public.enquiries where id = v_request.enquiry_id;
  if not found then raise exception 'Linked customer enquiry not found.'; end if;
  if v_enquiry.customer_id is not null then
    select * into v_customer from public.customers where id = v_enquiry.customer_id;
  end if;

  select count(*) into v_item_count
  from public.enquiry_products ep where ep.enquiry_id = v_request.enquiry_id;
  if v_item_count = 0 and v_enquiry.product is not null then v_item_count := 1; end if;
  if v_item_count = 0 or jsonb_array_length(p_item_prices) <> v_item_count then
    raise exception 'Enter pricing for every requested item.';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_item_prices)
      as price(position integer, rate numeric, discount_pct numeric, gst_pct numeric)
    where position is null or rate is null or rate < 0
       or coalesce(discount_pct, 0) < 0 or coalesce(discount_pct, 0) > 100
       or coalesce(gst_pct, 0) < 0 or coalesce(gst_pct, 0) > 100
  ) or (
    select count(distinct position) from jsonb_to_recordset(p_item_prices)
      as price(position integer)
  ) <> v_item_count or (
    select min(position) from jsonb_to_recordset(p_item_prices)
      as price(position integer)
  ) <> 1 or (
    select max(position) from jsonb_to_recordset(p_item_prices)
      as price(position integer)
  ) <> v_item_count then
    raise exception 'Each item needs a valid rate, discount, and GST value.';
  end if;

  if exists (
    select 1 from public.enquiry_products ep
    where ep.enquiry_id = v_request.enquiry_id
      and coalesce(substring(ep.quantity from '^[0-9]+(?:[.][0-9]+)?'), '') = ''
  ) or (v_item_count = 1 and not exists (
    select 1 from public.enquiry_products ep where ep.enquiry_id = v_request.enquiry_id
  ) and coalesce(substring(v_enquiry.quantity from '^[0-9]+(?:[.][0-9]+)?'), '') = '') then
    raise exception 'Requested item quantities must begin with a number before Sales can price them.';
  end if;

  v_tax_mode := coalesce(p_quote->>'tax_mode', 'intra');
  if v_tax_mode not in ('intra', 'inter') then raise exception 'Choose a valid tax mode.'; end if;
  v_freight := coalesce(nullif(p_quote->>'freight', '')::numeric, 0);
  if v_freight < 0 then raise exception 'Freight cannot be negative.'; end if;
  v_received_date := coalesce(nullif(p_quote->>'quotation_date', '')::date, current_date);
  if coalesce(nullif(p_quote->>'valid_until', '')::date, v_received_date + 15) < v_received_date then
    raise exception 'The quotation validity date cannot be before the quotation date.';
  end if;

  with source_items as (
    select row_number() over(order by ep.position, ep.created_at)::integer as position,
      ep.product_name as name,
      concat_ws(E'\n', nullif(ep.description, ''), nullif(ep.requirements, '')) as description,
      substring(ep.quantity from '^[0-9]+(?:[.][0-9]+)?')::numeric as quantity,
      coalesce(nullif(ep.unit, ''), nullif(trim(regexp_replace(ep.quantity, '^[0-9]+([.][0-9]+)?[[:space:]]*', '')), '')) as unit
    from public.enquiry_products ep where ep.enquiry_id = v_request.enquiry_id
    union all
    select 1, v_enquiry.product, null, substring(v_enquiry.quantity from '^[0-9]+(?:[.][0-9]+)?')::numeric,
      nullif(trim(regexp_replace(v_enquiry.quantity, '^[0-9]+([.][0-9]+)?[[:space:]]*', '')), '')
    where not exists (select 1 from public.enquiry_products ep where ep.enquiry_id = v_request.enquiry_id)
      and v_enquiry.product is not null
  ), priced as (
    select source_items.*, coalesce(price.rate, 0) as rate,
      coalesce(price.discount_pct, 0) as discount_pct,
      coalesce(price.gst_pct, 0) as gst_pct,
      round((source_items.quantity * coalesce(price.rate, 0) * (1 - coalesce(price.discount_pct, 0) / 100))::numeric, 2) as line_amount
    from source_items
    join jsonb_to_recordset(p_item_prices)
      as price(position integer, rate numeric, discount_pct numeric, gst_pct numeric, hsn_sac text)
      on price.position = source_items.position
  )
  select coalesce(sum(line_amount), 0),
    coalesce(sum(case when v_tax_mode = 'intra' then round(line_amount * gst_pct / 200, 2) else 0 end), 0),
    coalesce(sum(case when v_tax_mode = 'intra' then round(line_amount * gst_pct / 200, 2) else 0 end), 0),
    coalesce(sum(case when v_tax_mode = 'inter' then round(line_amount * gst_pct / 100, 2) else 0 end), 0)
  into v_subtotal, v_cgst, v_sgst, v_igst from priced;

  v_total := round(v_subtotal + v_cgst + v_sgst + v_igst + v_freight, 2);
  insert into public.quotation_counters as counter(year, last_number)
  values(v_year, 1)
  on conflict(year) do update set last_number = counter.last_number + 1
  returning last_number into v_number;
  v_quote_number := 'QTN-' || v_year || '-' || lpad(v_number::text, 4, '0');

  insert into public.quotations(
    quote_number, enquiry_id, customer_id, status, quotation_date, valid_until,
    reference, prepared_by, bill_to, tax_mode, discount_type, discount_value,
    freight, subtotal, taxable_value, cgst, sgst, igst, grand_total, terms,
    customer_notes, internal_notes, created_by
  ) values (
    v_quote_number, v_request.enquiry_id, v_enquiry.customer_id, 'Draft',
    v_received_date,
    coalesce(nullif(p_quote->>'valid_until', '')::date, v_received_date + 15),
    nullif(trim(p_quote->>'reference'), ''), nullif(trim(p_quote->>'prepared_by'), ''),
    jsonb_build_object('name', v_enquiry.customer_name, 'company', v_enquiry.company_name,
      'phone', v_enquiry.phone, 'email', v_enquiry.email,
      'address', coalesce(v_customer.address, v_customer.location, v_enquiry.location)),
    v_tax_mode, 'amount', 0, v_freight, v_subtotal, v_subtotal,
    v_cgst, v_sgst, v_igst, v_total,
    nullif(trim(p_quote->>'terms'), ''), nullif(trim(p_quote->>'customer_notes'), ''),
    nullif(trim(p_quote->>'internal_notes'), ''), auth.uid()
  ) returning id into v_quote_id;

  with source_items as (
    select row_number() over(order by ep.position, ep.created_at)::integer as position, ep.product_name as name,
      concat_ws(E'\n', nullif(ep.description, ''), nullif(ep.requirements, '')) as description,
      substring(ep.quantity from '^[0-9]+(?:[.][0-9]+)?')::numeric as quantity,
      coalesce(nullif(ep.unit, ''), nullif(trim(regexp_replace(ep.quantity, '^[0-9]+([.][0-9]+)?[[:space:]]*', '')), '')) as unit
    from public.enquiry_products ep where ep.enquiry_id = v_request.enquiry_id
    union all
    select 1, v_enquiry.product, null, substring(v_enquiry.quantity from '^[0-9]+(?:[.][0-9]+)?')::numeric,
      nullif(trim(regexp_replace(v_enquiry.quantity, '^[0-9]+([.][0-9]+)?[[:space:]]*', '')), '')
    where not exists (select 1 from public.enquiry_products ep where ep.enquiry_id = v_request.enquiry_id)
      and v_enquiry.product is not null
  )
  insert into public.quotation_items(
    quotation_id, position, name, description, hsn_sac, quantity, unit,
    rate, discount_pct, gst_pct, line_amount
  )
  select v_quote_id, source_items.position, source_items.name, source_items.description,
    price.hsn_sac, source_items.quantity, source_items.unit, price.rate,
    coalesce(price.discount_pct, 0), coalesce(price.gst_pct, 0),
    round((source_items.quantity * price.rate * (1 - coalesce(price.discount_pct, 0) / 100))::numeric, 2)
  from source_items
  join jsonb_to_recordset(p_item_prices)
    as price(position integer, rate numeric, discount_pct numeric, gst_pct numeric, hsn_sac text)
    on price.position = source_items.position;

  select coalesce(max(revision_number), 0) + 1 into v_revision
  from public.quotation_updates where quotation_request_id = p_request_id;
  insert into public.quotation_updates(
    quotation_request_id, quotation_id, received_date, revision_number,
    quotation_reference, notes, created_by
  ) values (
    p_request_id, v_quote_id, v_received_date, v_revision,
    v_quote_number, nullif(trim(p_quote->>'internal_notes'), ''), auth.uid()
  ) returning id into v_revision_id;

  update public.quotation_requests
  set status = 'Response Received', updated_at = now()
  where id = p_request_id;
  update public.enquiries
  set status = 'Quotation Received from Sales', updated_at = now()
  where id = v_request.enquiry_id and status not in ('Won', 'Lost');

  return jsonb_build_object('quotation_id', v_quote_id, 'revision_id', v_revision_id,
    'quote_number', v_quote_number, 'revision_number', v_revision, 'grand_total', v_total);
end;
$$;
revoke all on function public.return_sales_quotation(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.return_sales_quotation(uuid, jsonb, jsonb) to authenticated;

create or replace function public.mark_returned_quotation_sent(p_revision_id uuid)
returns void
language plpgsql
security definer
  set search_path = ''
as $$
declare
  v_revision public.quotation_updates%rowtype;
  v_enquiry_id uuid;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin() or public.is_active_marketing_employee()
  ) then
    raise exception 'Active Marketing account required.';
  end if;
  select * into v_revision from public.quotation_updates
  where id = p_revision_id and quotation_id is not null for update;
  if not found then raise exception 'Returned quotation was not found.'; end if;
  if v_revision.sent_to_customer_date is not null then
    raise exception 'This quotation has already been sent to the customer.';
  end if;
  select enquiry_id into v_enquiry_id from public.quotations
  where id = v_revision.quotation_id and status = 'Draft' for update;
  if not found then raise exception 'The returned quotation is no longer a draft.'; end if;
  if not public.is_active_marketing_admin()
     and not public.can_access_enquiry(v_enquiry_id) then
    raise exception 'You cannot send a quotation for an unassigned enquiry.';
  end if;
  update public.quotations
  set status = 'Sent', sent_at = now(), sent_channel = 'manual', updated_at = now()
  where id = v_revision.quotation_id;
  update public.quotation_updates
  set sent_to_customer_date = current_date
  where id = p_revision_id and sent_to_customer_date is null;
  update public.enquiries
  set status = 'Quotation Sent to Customer', updated_at = now()
  where id = v_enquiry_id and status not in ('Won', 'Lost');
  insert into public.activity_logs(user_id, record_type, record_id, action)
  values(auth.uid(), 'quotation', v_revision.quotation_id, 'sent');
end;
$$;
revoke all on function public.mark_returned_quotation_sent(uuid) from public, anon;
grant execute on function public.mark_returned_quotation_sent(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;

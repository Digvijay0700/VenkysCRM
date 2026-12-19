begin;

-- Login-free Sales links are scoped to one request and expire after 30 days.
create table if not exists public.sales_request_links (
  request_id uuid primary key references public.quotation_requests(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.sales_request_links enable row level security;
revoke all on public.sales_request_links from public, anon, authenticated;

create or replace function public.create_sales_request_link(p_request_id uuid, p_token text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_enquiry uuid; v_expiry timestamptz := now() + interval '30 days';
begin
  if auth.uid() is null or nullif(trim(p_token), '') is null then raise exception 'Sign in to create a Sales link.'; end if;
  select enquiry_id into v_enquiry from public.quotation_requests
    where id = p_request_id and status = 'Sent to Sales';
  if v_enquiry is null or not (public.is_active_marketing_admin() or public.can_access_enquiry(v_enquiry)) then
    raise exception 'You cannot create a link for this quotation request.';
  end if;
  insert into public.sales_request_links(request_id, token_hash, expires_at, created_by)
    values (p_request_id, md5(p_token), v_expiry, auth.uid())
    on conflict (request_id) do update set token_hash = excluded.token_hash,
      expires_at = excluded.expires_at, created_by = excluded.created_by, created_at = now();
  return v_expiry;
end;
$$;
revoke all on function public.create_sales_request_link(uuid, text) from public, anon;
grant execute on function public.create_sales_request_link(uuid, text) to authenticated;

create or replace function public.get_sales_request_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  select jsonb_build_object(
    'request', jsonb_build_object('id', qr.id, 'request_details', qr.request_details,
      'status', qr.status, 'requested_at', qr.requested_at),
    'enquiry', jsonb_build_object('id', e.id, 'customer_name', e.customer_name,
      'company_name', e.company_name, 'phone', e.phone, 'email', e.email,
      'location', e.location, 'address', c.address),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
      'id', ep.id, 'product_name', ep.product_name, 'category', ep.category,
      'description', ep.description, 'quantity', ep.quantity, 'unit', ep.unit,
      'requirements', ep.requirements, 'position', ep.price_position)
      order by ep.price_position) from (
        select source.*, row_number() over(order by source.position, source.created_at)::integer as price_position
        from public.enquiry_products source where source.enquiry_id = e.id
      ) ep),
      case when e.product is not null then jsonb_build_array(jsonb_build_object(
        'id', 'legacy-' || e.id::text, 'product_name', e.product, 'quantity', e.quantity,
        'unit', null, 'position', 1)) else '[]'::jsonb end)
  ) into v_result
  from public.sales_request_links l
  join public.quotation_requests qr on qr.id = l.request_id
  join public.enquiries e on e.id = qr.enquiry_id
  left join public.customers c on c.id = e.customer_id
  where l.token_hash = md5(coalesce(p_token, '')) and l.expires_at > now()
    and qr.status = 'Sent to Sales';
  if v_result is null then raise exception 'This Sales link is invalid, expired, or already completed.'; end if;
  return v_result;
end;
$$;
revoke all on function public.get_sales_request_by_token(text) from public, anon;
grant execute on function public.get_sales_request_by_token(text) to anon, authenticated;

-- The token RPC temporarily adopts the original requester's valid profile id
-- so the established pricing RPC can create the quote and audit entry.
create or replace function public.is_active_sales_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid())
      and p.role = 'sales' and p.is_active = true)
    or exists (select 1 from public.quotation_requests qr
      where qr.id = nullif(current_setting('app.sales_token_request_id', true), '')::uuid
        and qr.requested_by = (select auth.uid()) and qr.status = 'Sent to Sales');
$$;

create or replace function public.return_sales_quote_by_token(
  p_token text, p_quote jsonb, p_item_prices jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_request_id uuid; v_requester uuid; v_result jsonb;
begin
  select qr.id, qr.requested_by into v_request_id, v_requester
  from public.sales_request_links l join public.quotation_requests qr on qr.id = l.request_id
  where l.token_hash = md5(coalesce(p_token, '')) and l.expires_at > now()
    and qr.status = 'Sent to Sales' for update of qr;
  if v_request_id is null then raise exception 'This Sales link is invalid, expired, or already completed.'; end if;
  perform set_config('request.jwt.claim.sub', v_requester::text, true);
  perform set_config('app.sales_token_request_id', v_request_id::text, true);
  v_result := public.return_sales_quotation(v_request_id, p_quote, p_item_prices);
  return v_result;
end;
$$;
revoke all on function public.return_sales_quote_by_token(text, jsonb, jsonb) from public;
grant execute on function public.return_sales_quote_by_token(text, jsonb, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

begin;

create table public.quotation_counters (
  year integer primary key,
  last_number integer not null default 0 check (last_number >= 0)
);
create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  quote_number text unique,
  revision integer not null default 1,
  parent_quotation_id uuid references public.quotations(id),
  enquiry_id uuid not null references public.enquiries(id),
  customer_id uuid references public.customers(id),
  status text not null default 'Draft' check (status in ('Draft','Sent','Revised','Accepted','Rejected')),
  quotation_date date not null default current_date,
  valid_until date not null default current_date + 15,
  reference text,
  prepared_by text,
  bill_to jsonb not null default '{}'::jsonb,
  tax_mode text not null default 'intra' check (tax_mode in ('intra','inter')),
  discount_type text not null default 'amount' check (discount_type in ('amount','percent')),
  discount_value numeric(14,2) not null default 0,
  freight numeric(14,2) not null default 0,
  round_off numeric(14,2) not null default 0,
  subtotal numeric(14,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  cgst numeric(14,2) not null default 0,
  sgst numeric(14,2) not null default 0,
  igst numeric(14,2) not null default 0,
  grand_total numeric(14,2) not null default 0,
  terms text,
  customer_notes text,
  internal_notes text,
  sent_at timestamptz,
  sent_channel text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  position integer not null,
  product_id uuid references public.products(id),
  name text not null,
  description text,
  hsn_sac text,
  quantity numeric(14,3) not null,
  unit text,
  rate numeric(14,2) not null,
  discount_pct numeric(5,2) not null default 0,
  gst_pct numeric(5,2) not null default 18,
  line_amount numeric(14,2) not null default 0
);
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.quotation_counters enable row level security;
create policy quotation_read on public.quotations for select to authenticated using (
  public.is_active_marketing_admin() or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id))
);
create policy quotation_items_read on public.quotation_items for select to authenticated using (
  exists (select 1 from public.quotations q where q.id=quotation_id and
    (public.is_active_marketing_admin() or (public.is_active_marketing_employee() and public.can_access_enquiry(q.enquiry_id))))
);
grant select on public.quotations, public.quotation_items to authenticated;
revoke all on public.quotation_counters from public, anon, authenticated;

create or replace function public.save_quotation(p_quotation jsonb, p_items jsonb)
returns uuid language plpgsql security invoker set search_path=public as $$
declare
  v_id uuid; v_enquiry uuid := (p_quotation->>'enquiry_id')::uuid; v_year integer := extract(year from current_date)::integer;
  v_number integer; v_sub numeric(14,2); v_taxable numeric(14,2); v_cgst numeric(14,2); v_sgst numeric(14,2); v_igst numeric(14,2); v_total numeric(14,2);
begin
  if auth.uid() is null or not (public.is_active_marketing_admin() or public.is_active_marketing_employee()) then raise exception 'Active CRM account required'; end if;
  if not public.is_active_marketing_admin() and not public.can_access_enquiry(v_enquiry) then raise exception 'You do not have access to this enquiry'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Add at least one quotation item'; end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as i(name text, quantity numeric, rate numeric, discount_pct numeric, gst_pct numeric) where nullif(trim(name),'') is null or quantity<=0 or rate<0 or discount_pct<0 or discount_pct>100 or gst_pct<0) then raise exception 'Invalid quotation item'; end if;
  v_sub := (select coalesce(sum(round((i.quantity*i.rate*(1-i.discount_pct/100))::numeric,2)),0) from jsonb_to_recordset(p_items) as i(quantity numeric,rate numeric,discount_pct numeric));
  v_taxable := greatest(0,v_sub-coalesce((p_quotation->>'discount_value')::numeric,0));
  if p_quotation->>'tax_mode'='inter' then
    v_igst := (select coalesce(sum(round((i.quantity*i.rate*(1-i.discount_pct/100)*i.gst_pct/100)::numeric,2)),0) from jsonb_to_recordset(p_items) as i(quantity numeric,rate numeric,discount_pct numeric,gst_pct numeric)); v_cgst:=0; v_sgst:=0;
  else
    v_igst:=0; v_cgst := (select coalesce(sum(round((i.quantity*i.rate*(1-i.discount_pct/100)*i.gst_pct/200)::numeric,2)),0) from jsonb_to_recordset(p_items) as i(quantity numeric,rate numeric,discount_pct numeric,gst_pct numeric)); v_sgst:=v_cgst;
  end if;
  v_total:=round(v_taxable+v_cgst+v_sgst+v_igst+coalesce((p_quotation->>'freight')::numeric,0),2);
  v_id:=nullif(p_quotation->>'id','')::uuid;
  if v_id is null then
    insert into public.quotation_counters(year,last_number) values(v_year,1) on conflict(year) do update set last_number=quotation_counters.last_number+1 returning last_number into v_number;
    insert into public.quotations(quote_number,enquiry_id,customer_id,quotation_date,valid_until,reference,prepared_by,bill_to,tax_mode,discount_type,discount_value,freight,subtotal,taxable_value,cgst,sgst,igst,grand_total,terms,customer_notes,internal_notes,created_by)
    values('QTN-'||v_year||'-'||lpad(v_number::text,4,'0'),v_enquiry,nullif(p_quotation->>'customer_id','')::uuid,coalesce((p_quotation->>'quotation_date')::date,current_date),coalesce((p_quotation->>'valid_until')::date,current_date+15),p_quotation->>'reference',p_quotation->>'prepared_by',coalesce(p_quotation->'bill_to','{}'),coalesce(p_quotation->>'tax_mode','intra'),coalesce(p_quotation->>'discount_type','amount'),coalesce((p_quotation->>'discount_value')::numeric,0),coalesce((p_quotation->>'freight')::numeric,0),v_sub,v_taxable,v_cgst,v_sgst,v_igst,v_total,p_quotation->>'terms',p_quotation->>'customer_notes',p_quotation->>'internal_notes',auth.uid()) returning id into v_id;
  else
    update public.quotations set reference=p_quotation->>'reference',valid_until=(p_quotation->>'valid_until')::date,prepared_by=p_quotation->>'prepared_by',bill_to=p_quotation->'bill_to',tax_mode=p_quotation->>'tax_mode',discount_type=p_quotation->>'discount_type',discount_value=(p_quotation->>'discount_value')::numeric,freight=(p_quotation->>'freight')::numeric,subtotal=v_sub,taxable_value=v_taxable,cgst=v_cgst,sgst=v_sgst,igst=v_igst,grand_total=v_total,terms=p_quotation->>'terms',customer_notes=p_quotation->>'customer_notes',internal_notes=p_quotation->>'internal_notes',updated_at=now() where id=v_id and status='Draft' and (public.is_active_marketing_admin() or public.can_access_enquiry(enquiry_id));
    if not found then raise exception 'Draft unavailable or already sent'; end if;
  end if;
  delete from public.quotation_items where quotation_id=v_id;
  insert into public.quotation_items(quotation_id,position,product_id,name,description,hsn_sac,quantity,unit,rate,discount_pct,gst_pct,line_amount)
  select v_id,i.position,nullif(i.product_id,'')::uuid,i.name,i.description,i.hsn_sac,i.quantity,i.unit,i.rate,i.discount_pct,i.gst_pct,round(i.quantity*i.rate*(1-i.discount_pct/100),2)
  from jsonb_to_recordset(p_items) as i(position integer,product_id text,name text,description text,hsn_sac text,quantity numeric,unit text,rate numeric,discount_pct numeric,gst_pct numeric);
  perform public.replace_enquiry_products(v_enquiry, coalesce((select jsonb_agg(jsonb_build_object('product_name',x.name,'category',null,'description',x.description,'quantity',x.quantity::text,'unit',x.unit,'requirements','') order by x.position) from public.quotation_items x where x.quotation_id=v_id),'[]'::jsonb));
  insert into public.activity_logs(user_id,record_type,record_id,action,new_values) values(auth.uid(),'quotation',v_id,'saved',jsonb_build_object('quote_number',(select quote_number from public.quotations where id=v_id)));
  return v_id;
end $$;

create or replace function public.mark_quotation_sent(p_quotation_id uuid,p_channel text)
returns void language plpgsql security invoker set search_path=public as $$
declare v_enquiry uuid;
begin
  if p_channel not in ('download','whatsapp','email','manual') then raise exception 'Invalid sent channel'; end if;
  update public.quotations set status='Sent',sent_at=now(),sent_channel=p_channel,updated_at=now()
   where id=p_quotation_id and status='Draft' and (public.is_active_marketing_admin() or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id)))
   returning enquiry_id into v_enquiry;
  if v_enquiry is null then raise exception 'Draft unavailable'; end if;
  update public.enquiries set status='Quotation Sent to Customer',updated_at=now() where id=v_enquiry and status not in ('Won','Lost');
  insert into public.activity_logs(user_id,record_type,record_id,action) values(auth.uid(),'quotation',p_quotation_id,'sent');
end $$;
revoke all on function public.mark_quotation_sent(uuid,text) from public,anon;
grant execute on function public.mark_quotation_sent(uuid,text) to authenticated;

create or replace function public.create_quotation_revision(p_quotation_id uuid)
returns uuid language plpgsql security invoker set search_path=public as $$
declare oldq public.quotations%rowtype; newid uuid;
begin
  select * into oldq from public.quotations where id=p_quotation_id and status in ('Sent','Accepted','Rejected') and (public.is_active_marketing_admin() or (public.is_active_marketing_employee() and public.can_access_enquiry(enquiry_id))) for update;
  if not found then raise exception 'Sent quotation unavailable'; end if;
  update public.quotations set status='Revised',updated_at=now() where id=p_quotation_id;
  insert into public.quotations(enquiry_id,customer_id,status,quotation_date,valid_until,reference,prepared_by,bill_to,tax_mode,discount_type,discount_value,freight,terms,customer_notes,internal_notes,created_by,revision,parent_quotation_id)
  values(oldq.enquiry_id,oldq.customer_id,'Draft',current_date,oldq.valid_until,oldq.reference,oldq.prepared_by,oldq.bill_to,oldq.tax_mode,oldq.discount_type,oldq.discount_value,oldq.freight,oldq.terms,oldq.customer_notes,oldq.internal_notes,auth.uid(),oldq.revision+1,p_quotation_id) returning id into newid;
  insert into public.quotation_items(quotation_id,position,product_id,name,description,hsn_sac,quantity,unit,rate,discount_pct,gst_pct,line_amount)
  select newid,position,product_id,name,description,hsn_sac,quantity,unit,rate,discount_pct,gst_pct,line_amount from public.quotation_items where quotation_id=p_quotation_id;
  return newid;
end $$;
revoke all on function public.create_quotation_revision(uuid) from public,anon;
grant execute on function public.create_quotation_revision(uuid) to authenticated;

revoke all on function public.save_quotation(jsonb,jsonb) from public,anon;
grant execute on function public.save_quotation(jsonb,jsonb) to authenticated;

commit;

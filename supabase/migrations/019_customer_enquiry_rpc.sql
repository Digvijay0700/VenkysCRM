begin;
alter table public.enquiries alter column product drop not null;
alter table public.enquiries alter column quantity drop not null;

create or replace function public.log_new_customer_enquiry(p_enquiry uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_active_marketing_employee() or not public.can_access_enquiry(p_enquiry) then
    raise exception 'Active assigned employee required';
  end if;
  insert into public.activity_logs(user_id,record_type,record_id,action,new_values)
  values(auth.uid(),'enquiry',p_enquiry,'created',jsonb_build_object('status','New'));
end $$;
revoke all on function public.log_new_customer_enquiry(uuid) from public,anon;
grant execute on function public.log_new_customer_enquiry(uuid) to authenticated;

create or replace function public.create_customer_enquiry(
  p_customer_name text,p_company_name text,p_phone text,p_email text,
  p_location text,p_source text,p_notes text,p_follow_up_date date
) returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_customer uuid; v_enquiry uuid;
begin
  if auth.uid() is null or not public.is_active_marketing_employee() then raise exception 'Active employee account required'; end if;
  if nullif(trim(p_customer_name),'') is null or nullif(trim(p_phone),'') is null then raise exception 'Customer name and phone are required'; end if;
  select id into v_customer from public.customers where regexp_replace(phone,'\D','','g')=regexp_replace(p_phone,'\D','','g') limit 1;
  if v_customer is null then
    insert into public.customers(customer_name,company_name,phone,email,location,notes,created_by)
    values(trim(p_customer_name),nullif(trim(p_company_name),''),trim(p_phone),nullif(trim(p_email),''),nullif(trim(p_location),''),nullif(trim(p_notes),''),auth.uid()) returning id into v_customer;
  end if;
  insert into public.enquiries(customer_id,customer_name,company_name,phone,email,source,location,notes,follow_up_date,status,product,quantity,created_by,assigned_to)
  values(v_customer,trim(p_customer_name),nullif(trim(p_company_name),''),trim(p_phone),nullif(trim(p_email),''),p_source,nullif(trim(p_location),''),nullif(trim(p_notes),''),p_follow_up_date,'New',null,null,auth.uid(),auth.uid()) returning id into v_enquiry;
  perform public.log_new_customer_enquiry(v_enquiry);
  return jsonb_build_object('customer_id',v_customer,'enquiry_id',v_enquiry);
end $$;
revoke all on function public.create_customer_enquiry(text,text,text,text,text,text,text,date) from public,anon;
grant execute on function public.create_customer_enquiry(text,text,text,text,text,text,text,date) to authenticated;
notify pgrst, 'reload schema';
commit;

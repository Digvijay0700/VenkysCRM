begin;

-- Activity logs are intentionally read-only to authenticated clients. Allow
-- quotation RPCs to write a log only after checking the caller can access the
-- quotation's enquiry.
create or replace function public.log_quotation_activity(
  p_quotation_id uuid,
  p_action text,
  p_values jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enquiry_id uuid;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin()
    or public.is_active_marketing_employee()
  ) then
    raise exception 'An active Marketing account is required.';
  end if;

  if p_action not in ('saved', 'sent', 'revised') then
    raise exception 'Invalid quotation activity.';
  end if;

  select q.enquiry_id into v_enquiry_id
  from public.quotations q
  where q.id = p_quotation_id;

  if v_enquiry_id is null or not (
    public.is_active_marketing_admin()
    or public.can_access_enquiry(v_enquiry_id)
  ) then
    raise exception 'You do not have access to this quotation.';
  end if;

  insert into public.activity_logs(
    user_id, record_type, record_id, action, new_values
  ) values (
    auth.uid(), 'quotation', p_quotation_id, p_action, p_values
  );
end;
$$;
revoke all on function public.log_quotation_activity(uuid, text, jsonb)
  from public, anon;
grant execute on function public.log_quotation_activity(uuid, text, jsonb)
  to authenticated;

-- Keep save_quotation as SECURITY INVOKER. Replace its direct log-table write
-- with the checked SECURITY DEFINER logger above.
do $$
declare
  v_definition text;
  v_old text := $old$insert into public.activity_logs(user_id,record_type,record_id,action,new_values) values(auth.uid(),'quotation',v_id,'saved',jsonb_build_object('quote_number',(select quote_number from public.quotations where id=v_id)));$old$;
  v_new text := $new$perform public.log_quotation_activity(v_id,'saved',jsonb_build_object('quote_number',(select quote_number from public.quotations where id=v_id)));$new$;
begin
  v_definition := pg_get_functiondef('public.save_quotation(jsonb,jsonb)'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate save_quotation activity write; no changes applied.';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$$;

-- PostgreSQL omits SECURITY INVOKER from pg_get_functiondef because it is the
-- default. Alter the existing guarded RPC directly so its status transition
-- and activity log write run as the function owner, with a pinned empty path.
alter function public.mark_quotation_sent(uuid, text) security definer;
alter function public.mark_quotation_sent(uuid, text) set search_path = '';

notify pgrst, 'reload schema';
commit;

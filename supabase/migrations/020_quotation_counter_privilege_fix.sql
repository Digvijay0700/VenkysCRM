begin;

-- Keep quotation_counters inaccessible to clients. The save RPC needs one
-- narrowly scoped operation that atomically increments the per-year counter.
create or replace function public.next_quotation_number(p_year integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
begin
  if auth.uid() is null or not (
    public.is_active_marketing_admin()
    or public.is_active_marketing_employee()
  ) then
    raise exception 'An active Marketing account is required.';
  end if;

  if p_year < 2000 or p_year > 9999 then
    raise exception 'Invalid quotation year.';
  end if;

  insert into public.quotation_counters(year, last_number)
  values (p_year, 1)
  on conflict (year) do update
    set last_number = public.quotation_counters.last_number + 1
  returning last_number into v_number;

  return v_number;
end;
$$;
revoke all on function public.next_quotation_number(integer) from public, anon;
grant execute on function public.next_quotation_number(integer) to authenticated;

-- Preserve save_quotation's invoker security and checks. Replace only the
-- counter-table write with the protected atomic allocator above.
do $$
declare
  v_definition text;
  v_old text := 'insert into public.quotation_counters(year,last_number) values(v_year,1) on conflict(year) do update set last_number=quotation_counters.last_number+1 returning last_number into v_number;';
  v_new text := 'v_number := public.next_quotation_number(v_year);';
begin
  v_definition := pg_get_functiondef('public.save_quotation(jsonb,jsonb)'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate the counter allocation in save_quotation; no changes applied.';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$$;

notify pgrst, 'reload schema';
commit;

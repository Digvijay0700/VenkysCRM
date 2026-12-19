begin;

grant insert, update on public.quotations to authenticated;
grant insert, update, delete on public.quotation_items to authenticated;

drop policy if exists quotation_employee_insert_draft on public.quotations;
create policy quotation_employee_insert_draft
on public.quotations
for insert to authenticated
with check (
  public.is_active_marketing_employee()
  and created_by = (select auth.uid())
  and status = 'Draft'
  and public.can_access_enquiry(enquiry_id)
);

drop policy if exists quotation_employee_update_draft on public.quotations;
create policy quotation_employee_update_draft
on public.quotations
for update to authenticated
using (
  public.is_active_marketing_employee()
  and status = 'Draft'
  and public.can_access_enquiry(enquiry_id)
)
with check (
  public.is_active_marketing_employee()
  and status = 'Draft'
  and public.can_access_enquiry(enquiry_id)
);

drop policy if exists quotation_item_employee_insert_draft on public.quotation_items;
create policy quotation_item_employee_insert_draft
on public.quotation_items
for insert to authenticated
with check (
  public.is_active_marketing_employee()
  and exists (
    select 1 from public.quotations q
    where q.id = quotation_id
      and q.status = 'Draft'
      and public.can_access_enquiry(q.enquiry_id)
  )
);

drop policy if exists quotation_item_employee_update_draft on public.quotation_items;
create policy quotation_item_employee_update_draft
on public.quotation_items
for update to authenticated
using (
  public.is_active_marketing_employee()
  and exists (
    select 1 from public.quotations q
    where q.id = quotation_id
      and q.status = 'Draft'
      and public.can_access_enquiry(q.enquiry_id)
  )
)
with check (
  public.is_active_marketing_employee()
  and exists (
    select 1 from public.quotations q
    where q.id = quotation_id
      and q.status = 'Draft'
      and public.can_access_enquiry(q.enquiry_id)
  )
);

drop policy if exists quotation_item_employee_delete_draft on public.quotation_items;
create policy quotation_item_employee_delete_draft
on public.quotation_items
for delete to authenticated
using (
  public.is_active_marketing_employee()
  and exists (
    select 1 from public.quotations q
    where q.id = quotation_id
      and q.status = 'Draft'
      and public.can_access_enquiry(q.enquiry_id)
  )
);

notify pgrst, 'reload schema';
commit;

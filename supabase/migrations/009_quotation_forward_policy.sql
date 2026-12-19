-- Employees may record forwarding dates for quotations
-- linked to enquiries assigned to them.
create policy "quotation_updates_employee_update"
on public.quotation_updates
for update
to authenticated
using (
  public.can_access_quotation_request(quotation_request_id)
)
with check (
  public.can_access_quotation_request(quotation_request_id)
);

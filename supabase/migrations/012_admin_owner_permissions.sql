begin;

-- Customers: Admin has full CRUD access.
grant select, insert, update, delete on public.customers to authenticated;

drop policy if exists "customers_admin_all" on public.customers;
create policy "customers_admin_all"
on public.customers
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Enquiries: Admin can create, edit, reassign directly, and delete.
grant select, insert, update, delete on public.enquiries to authenticated;

drop policy if exists "enquiries_admin_all" on public.enquiries;
create policy "enquiries_admin_all"
on public.enquiries
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Follow-ups: Admin can manage all follow-up records.
grant select, insert, update, delete on public.follow_ups to authenticated;

drop policy if exists "followups_admin_all" on public.follow_ups;
create policy "followups_admin_all"
on public.follow_ups
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Quotation requests.
grant select, insert, update, delete on public.quotation_requests to authenticated;

drop policy if exists "quotation_requests_admin_all" on public.quotation_requests;
create policy "quotation_requests_admin_all"
on public.quotation_requests
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Quotations received from Sales and sent to customers.
grant select, insert, update, delete on public.quotation_updates to authenticated;

drop policy if exists "quotation_updates_admin_all" on public.quotation_updates;
create policy "quotation_updates_admin_all"
on public.quotation_updates
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Negotiation records.
grant select, insert, update, delete on public.negotiations to authenticated;

drop policy if exists "negotiations_admin_all" on public.negotiations;
create policy "negotiations_admin_all"
on public.negotiations
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Inventory: Admin can create, edit, deactivate and remove products.
grant select, insert, update, delete on public.products to authenticated;

drop policy if exists "products_admin_all" on public.products;
create policy "products_admin_all"
on public.products
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

-- Notifications: Admin can manage notifications across the department.
grant select, insert, update, delete on public.notifications to authenticated;

drop policy if exists "notifications_admin_all" on public.notifications;
create policy "notifications_admin_all"
on public.notifications
for all to authenticated
using (public.is_active_marketing_admin())
with check (public.is_active_marketing_admin());

commit;

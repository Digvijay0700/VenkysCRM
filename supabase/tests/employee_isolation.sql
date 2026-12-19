begin;

select no_plan();

create function pg_temp.authenticate_as(p_user_id uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_user_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_user_id::text, 'role', 'authenticated')::text,
    true
  );
end;
$$;

insert into auth.users (
  id, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, aud, role
) values
  ('11111111-1111-4111-8111-111111111111', 'digvijay-test@example.invalid', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Digvijay Test"}',
   'authenticated', 'authenticated'),
  ('22222222-2222-4222-8222-222222222222', 'om-test@example.invalid', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Om Test"}',
   'authenticated', 'authenticated'),
  ('33333333-3333-4333-8333-333333333333', 'admin-test@example.invalid', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Admin Test"}',
   'authenticated', 'authenticated');

update public.profiles
set full_name = 'Digvijay Test', role = 'employee', is_active = true
where id = '11111111-1111-4111-8111-111111111111';

update public.profiles
set full_name = 'Om Test', role = 'employee', is_active = true
where id = '22222222-2222-4222-8222-222222222222';

update public.profiles
set full_name = 'CRM Admin Test', role = 'admin', is_active = true
where id = '33333333-3333-4333-8333-333333333333';

insert into public.customers (id, customer_name, phone, created_by)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Digvijay Test Customer', '9000000001',
   '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Om Test Customer', '9000000002',
   '22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'Shared Test Customer', '9000000003',
   '11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'Admin Test Customer', '9000000004',
   '33333333-3333-4333-8333-333333333333'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'Unassigned Test Customer', '9000000005',
   '22222222-2222-4222-8222-222222222222');

insert into public.products (name, category, stock_quantity, is_test_stock)
values ('Employee Isolation Test Product', 'Test', 20, true);

insert into public.enquiries (
  id, customer_name, phone, source, status, product, quantity, created_by,
  customer_id, assigned_to
) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'Digvijay Test Customer', '9000000001',
   'Direct Call', 'New', 'Employee Isolation Test Product', '1',
   '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'Om Test Customer', '9000000002',
   'Direct Call', 'Awaiting Advance Payment', 'Employee Isolation Test Product', '1',
   '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'Shared Test Customer', '9000000003',
   'Existing Customer', 'New', null, null,
   '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4', 'Shared Test Customer', '9000000003',
   'Existing Customer', 'New', null, null,
   '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5', 'Admin Test Customer', '9000000004',
   'Direct Call', 'Awaiting Advance Payment', null, null,
   '33333333-3333-4333-8333-333333333333',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', '33333333-3333-4333-8333-333333333333'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6', 'Admin Employee Test Customer', '9000000006',
   'Direct Call', 'Awaiting Advance Payment', 'Employee Isolation Test Product', '1',
   '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7', 'Manual Handover Test Customer', '9000000007',
   'Direct Call', 'Awaiting Advance Payment', null, null,
   '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8', 'Invalid Handover Test Customer', '9000000008',
   'Direct Call', 'New', null, null,
   '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9', 'Admin Employee Handover Customer', '9000000009',
   'Direct Call', 'Awaiting Advance Payment', null, null,
   '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', '22222222-2222-4222-8222-222222222222');

insert into public.quotation_requests (id, enquiry_id, requested_by, request_details)
values
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
   '11111111-1111-4111-8111-111111111111', 'Synthetic Digvijay request'),
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
   '22222222-2222-4222-8222-222222222222', 'Synthetic Om request');

insert into public.quotation_updates (
  id, quotation_request_id, created_by, quotation_reference
)
values
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
   'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
   '11111111-1111-4111-8111-111111111111', 'TEST-DIG-1'),
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
   'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
   '22222222-2222-4222-8222-222222222222', 'TEST-OM-1');

insert into public.follow_ups (id, enquiry_id, employee_id, scheduled_date, notes)
values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
   '11111111-1111-4111-8111-111111111111', current_date, 'Pending Digvijay test'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
   '22222222-2222-4222-8222-222222222222', current_date, 'Pending Om test');

insert into public.negotiations (id, enquiry_id, employee_id, notes)
values
  ('ffffffff-ffff-4fff-8fff-fffffffffff1',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
   '11111111-1111-4111-8111-111111111111', 'Synthetic Digvijay discussion'),
  ('ffffffff-ffff-4fff-8fff-fffffffffff2',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
   '22222222-2222-4222-8222-222222222222', 'Synthetic Om discussion');

insert into public.advance_payments (
  enquiry_id, amount, payment_date, transaction_reference, recorded_by
)
values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5', 50.00, current_date, 'TEST-ADMIN-HANDOVER',
   '33333333-3333-4333-8333-333333333333'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7', 25.00, current_date, 'TEST-EMPLOYEE-HANDOVER',
   '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9', 35.00, current_date, 'TEST-ADMIN-EMPLOYEE-DIRECT-HANDOVER',
   '22222222-2222-4222-8222-222222222222');

update public.enquiries
set status = 'Won'
where id in (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9'
);

set local role authenticated;
select pg_temp.authenticate_as('11111111-1111-4111-8111-111111111111');

select is((select count(*) from public.enquiries), 2::bigint,
  'Digvijay sees only his two currently assigned enquiries');
select is((select count(*) from public.enquiries where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'), 0::bigint,
  'Digvijay cannot read Om enquiry by UUID');
select is((select count(*) from public.customers), 2::bigint,
  'Digvijay sees assigned customers and the shared customer');
select is((select count(*) from public.customers where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'), 0::bigint,
  'Digvijay cannot read Om-only customer');
select is((select count(*) from public.customers where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'), 1::bigint,
  'A customer shared by assigned enquiries remains visible');
select is((select count(*) from public.quotation_requests), 1::bigint,
  'Digvijay sees only his quotation request');
select is((select count(*) from public.quotation_requests where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'), 0::bigint,
  'Digvijay cannot read Om quotation request by UUID');
select is((select count(*) from public.quotation_updates), 1::bigint,
  'Digvijay sees only his quotation update');
select is((select count(*) from public.quotation_updates where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'), 0::bigint,
  'Digvijay cannot read Om quotation update by UUID');
select is((select count(*) from public.follow_ups), 1::bigint,
  'Digvijay sees only his follow-up');
select is((select count(*) from public.follow_ups where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'), 0::bigint,
  'Digvijay cannot read Om follow-up by UUID');
select is((select count(*) from public.negotiations), 1::bigint,
  'Digvijay sees only his negotiation');
select is((select count(*) from public.negotiations where id = 'ffffffff-ffff-4fff-8fff-fffffffffff2'), 0::bigint,
  'Digvijay cannot read Om negotiation by UUID');
select throws_ok(
  $$select amount from public.advance_payments limit 1$$,
  '42501',
  null,
  'Employees cannot read payment amounts directly'
);
select throws_ok(
  $$update public.enquiries
    set assigned_to = '22222222-2222-4222-8222-222222222222'
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'$$,
  '42501',
  null,
  'Digvijay cannot change enquiry ownership'
);
select throws_ok(
  $$update public.enquiries
    set customer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'$$,
  '42501',
  null,
  'Digvijay cannot attach Om customer to his enquiry'
);

select pg_temp.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*) from public.enquiries), 6::bigint,
  'Om initially sees only enquiries assigned to him');
select is((select count(*) from public.enquiries where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'), 0::bigint,
  'Om cannot read Digvijay enquiry by UUID before reassignment');
select is((select count(*) from public.customers), 3::bigint,
  'Om sees his customers plus the customer shared by assigned enquiries');
select is((select count(*) from public.customers where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'), 0::bigint,
  'Om cannot read Digvijay-only customer');
select is((select count(*) from public.quotation_requests), 1::bigint,
  'Om sees only his quotation request');
select is((select count(*) from public.quotation_requests where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'), 0::bigint,
  'Om cannot read Digvijay quotation request by UUID');
select is((select count(*) from public.follow_ups), 1::bigint,
  'Om sees only his follow-up before reassignment');
select is((select count(*) from public.follow_ups where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'), 0::bigint,
  'Om cannot read Digvijay follow-up by UUID before reassignment');
select is((select count(*) from public.negotiations), 1::bigint,
  'Om sees only his negotiation');
select is((select count(*) from public.negotiations where id = 'ffffffff-ffff-4fff-8fff-fffffffffff1'), 0::bigint,
  'Om cannot read Digvijay negotiation by UUID');
select throws_ok(
  $$select public.record_advance_payment_and_win(
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 10, current_date, 'TEST-CROSS-OWNER'
    )$$,
  'P0001',
  null,
  'Om cannot record payment for Digvijay enquiry'
);

select pg_temp.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select count(*) from public.enquiries), 9::bigint,
  'Admin sees every employee, shared and Admin-assigned enquiry');
select is((select count(*) from public.customers), 5::bigint,
  'Admin sees every customer');
select is((select count(*) from public.quotation_requests), 2::bigint,
  'Admin sees every quotation request');
select is((select count(*) from public.quotation_updates), 2::bigint,
  'Admin sees every quotation update');
select is((select count(*) from public.follow_ups), 2::bigint,
  'Admin sees all pending follow-ups');
select is((select count(*) from public.negotiations), 2::bigint,
  'Admin sees all negotiation records');
select is((select count(*) from public.admin_list_advance_payments(null)), 3::bigint,
  'Admin can read complete payment records through the authorized RPC');

insert into public.enquiries (
  id, customer_name, phone, source, status, created_by, customer_id, assigned_to
) values (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'Direct Reassignment Test Customer',
  '9000000010',
  'Direct Call',
  'New',
  '33333333-3333-4333-8333-333333333333',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  '11111111-1111-4111-8111-111111111111'
);

insert into public.follow_ups (id, enquiry_id, employee_id, scheduled_date, notes)
values (
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  '11111111-1111-4111-8111-111111111111',
  current_date,
  'Pending direct reassignment test'
);

select lives_ok(
  $$select public.admin_reassign_enquiry(
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      '22222222-2222-4222-8222-222222222222',
      'RPC regression test'
    )$$,
  'Admin RPC reassignment succeeds'
);
select is((select count(*) from public.enquiry_assignment_history
  where enquiry_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
    and previous_employee_id = '11111111-1111-4111-8111-111111111111'
    and new_employee_id = '22222222-2222-4222-8222-222222222222'
    and changed_by = '33333333-3333-4333-8333-333333333333'
    and reason = 'RPC regression test'), 1::bigint,
  'RPC reassignment creates exactly one assignment-history row');
select is((select count(*) from public.activity_logs
  where record_type = 'enquiry'
    and record_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
    and action = 'reassigned'
    and user_id = '33333333-3333-4333-8333-333333333333'
    and old_values->>'assigned_to' = '11111111-1111-4111-8111-111111111111'
    and new_values->>'assigned_to' = '22222222-2222-4222-8222-222222222222'), 1::bigint,
  'RPC reassignment creates exactly one activity-log row');
select is((select assigned_to from public.enquiries
  where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  '22222222-2222-4222-8222-222222222222'::uuid,
  'Admin RPC reassignment changes the current enquiry owner');
select is((select employee_id from public.follow_ups
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
  '22222222-2222-4222-8222-222222222222'::uuid,
  'RPC reassignment atomically transfers the pending follow-up');

update public.enquiries
set assigned_to = '22222222-2222-4222-8222-222222222222'
where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is((select count(*) from public.enquiry_assignment_history
  where enquiry_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    and previous_employee_id = '11111111-1111-4111-8111-111111111111'
    and new_employee_id = '22222222-2222-4222-8222-222222222222'
    and changed_by = '33333333-3333-4333-8333-333333333333'
    and reason is null), 1::bigint,
  'Direct Admin reassignment creates exactly one assignment-history row');
select is((select count(*) from public.activity_logs
  where record_type = 'enquiry'
    and record_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    and action = 'reassigned'
    and user_id = '33333333-3333-4333-8333-333333333333'
    and old_values->>'assigned_to' = '11111111-1111-4111-8111-111111111111'
    and new_values->>'assigned_to' = '22222222-2222-4222-8222-222222222222'), 1::bigint,
  'Direct Admin reassignment creates exactly one activity-log row');
select is((select employee_id from public.follow_ups
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'),
  '22222222-2222-4222-8222-222222222222'::uuid,
  'Direct Admin reassignment transfers the pending follow-up');

select pg_temp.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*) from public.enquiries
  where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'), 0::bigint,
  'Previous assignee loses access after reassignment');
select is((select count(*) from public.follow_ups
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'), 0::bigint,
  'Previous assignee loses pending follow-up access after reassignment');
with changed as (
  update public.follow_ups
  set is_completed = true, completed_at = now()
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
  returning id
)
select is((select count(*) from changed), 0::bigint,
  'Previous assignee cannot update a transferred follow-up');

select pg_temp.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*) from public.enquiries
  where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'), 1::bigint,
  'New assignee gains access after reassignment');
select is((select count(*) from public.follow_ups
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
    and employee_id = '22222222-2222-4222-8222-222222222222'), 1::bigint,
  'New assignee can access the transferred pending follow-up');
with changed as (
  update public.follow_ups
  set is_completed = true, completed_at = now()
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
    and is_completed = false
  returning id
)
select is((select count(*) from changed), 1::bigint,
  'New assignee can complete the transferred follow-up');
select ok((
  public.record_advance_payment_and_win(
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    125.00,
    current_date,
    'TEST-OM-AUTO-HANDOVER'
  ) ->> 'success'
)::boolean, 'Assigned employee can atomically record payment, win enquiry and hand over');

select pg_temp.authenticate_as('33333333-3333-4333-8333-333333333333');
select ok((
  public.record_advance_payment_and_win(
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6',
    150.00,
    current_date,
    'TEST-ADMIN-EMPLOYEE-HANDOVER'
  ) ->> 'success'
)::boolean, 'Admin can record payment for an Employee-assigned enquiry');
select is((select amount from public.admin_list_advance_payments(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'
)), 125.00::numeric, 'Admin payment RPC returns the recorded amount');
select throws_ok(
  $$update public.enquiries
    set status = 'Won'
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8'$$,
  'P0001',
  null,
  'An enquiry cannot be marked Won without a valid advance payment'
);
lives_ok(
  $$insert into public.sales_handovers (enquiry_id, handed_over_by, notes)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5',
      '33333333-3333-4333-8333-333333333333',
      'Synthetic Admin direct handover'
    )$$,
  'Admin can directly hand over an eligible Admin-assigned Won enquiry'
);
lives_ok(
  $$insert into public.sales_handovers (enquiry_id, handed_over_by, notes)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9',
      '33333333-3333-4333-8333-333333333333',
      'Synthetic Admin handover of Employee-assigned enquiry'
    )$$,
  'Admin can directly hand over an eligible Employee-assigned Won enquiry'
);

select pg_temp.authenticate_as('22222222-2222-4222-8222-222222222222');
lives_ok(
  $$insert into public.sales_handovers (enquiry_id, handed_over_by, notes)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7',
      '22222222-2222-4222-8222-222222222222',
      'Synthetic employee direct handover'
    )$$,
  'Assigned employee can directly hand over an eligible Won enquiry'
);
select throws_ok(
  $$insert into public.sales_handovers (enquiry_id, handed_over_by, notes)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8',
      '22222222-2222-4222-8222-222222222222',
      'Invalid test handover'
    )$$,
  'P0001',
  null,
  'Employee direct handover is rejected unless the enquiry is Won with valid payment'
);
select throws_ok(
  $$insert into public.sales_handovers (enquiry_id, handed_over_by, notes)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7',
      '22222222-2222-4222-8222-222222222222',
      'Duplicate test handover'
    )$$,
  '23505',
  null,
  'The enquiry uniqueness constraint prevents duplicate handovers'
);

reset role;
select is((select status from public.enquiries
  where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'), 'Won',
  'Successful employee payment marks the enquiry Won');
select is((select recorded_by from public.advance_payments
  where enquiry_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),
  '22222222-2222-4222-8222-222222222222'::uuid,
  'Payment actor is recorded as the assigned employee');
select is((select handed_over_by from public.sales_handovers
  where enquiry_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),
  '22222222-2222-4222-8222-222222222222'::uuid,
  'Automatic handover actor matches the authenticated employee');
select is((select count(*) from public.sales_handovers
  where enquiry_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6'), 1::bigint,
  'Admin payment workflow creates its automatic handover');
select is((select handed_over_by from public.sales_handovers
  where enquiry_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6'),
  '33333333-3333-4333-8333-333333333333'::uuid,
  'Admin automatic handover records the authenticated Admin actor');
select is((select stock_quantity from public.products
  where name = 'Employee Isolation Test Product'), 18::bigint,
  'Both successful payment transactions deduct stock exactly once');
select * from finish();

rollback;

begin;

alter table public.enquiries
  drop constraint if exists enquiries_status_check;

alter table public.enquiries
  add constraint enquiries_status_check
  check (status in (
    'New',
    'Contacted',
    'Waiting for Sales Quotation',
    'Quotation Sent to Customer',
    'Quotation Received from Sales',
    'Negotiation',
    'Follow-up',
    'Awaiting Advance Payment',
    'Won',
    'Lost'
  ));

commit;

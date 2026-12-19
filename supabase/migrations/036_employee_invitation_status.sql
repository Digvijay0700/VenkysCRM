begin;

alter table public.profiles
add column if not exists invitation_status text not null default 'active'
check (invitation_status in ('pending', 'active'));

update public.profiles
set invitation_status = 'pending'
where must_change_password = true;

notify pgrst, 'reload schema';
commit;

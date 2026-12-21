create table public.staffline_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null check(length(full_name) between 1 and 100),
 phone text not null check(length(phone) between 7 and 30),
 alerts boolean not null default true
);
alter table public.staffline_profiles enable row level security;
revoke all on public.staffline_profiles from public, anon, authenticated;
grant select,insert,update on public.staffline_profiles to service_role;

-- Resolve the current verified address at delivery time.
create view public.staffline_recipients as
 select lower(u.email) as email from auth.users u
 join public.staffline_profiles p on p.user_id=u.id
 where p.alerts and u.email_confirmed_at is not null and u.deleted_at is null;
revoke all on public.staffline_recipients from public, anon, authenticated;
grant select on public.staffline_recipients to service_role;

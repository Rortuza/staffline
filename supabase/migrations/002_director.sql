create table public.staffline_director (
 id integer primary key check (id=1),
 email text not null
);
alter table public.staffline_director enable row level security;
revoke all on public.staffline_director from public,anon,authenticated;
grant select on public.staffline_director to service_role;

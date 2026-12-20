create table if not exists public.staffline_workspace (
 id integer primary key check (id = 1),
 revision bigint not null default 0,
 data jsonb not null
);
alter table public.staffline_workspace enable row level security;
revoke all on public.staffline_workspace from public, anon, authenticated;
grant select, insert, update on public.staffline_workspace to service_role;
